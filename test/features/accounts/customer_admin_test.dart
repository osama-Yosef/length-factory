import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/features/accounts/data/models/ledger_entry_model.dart';
import 'package:length_factory/features/accounts/domain/repositories/accounts_repository.dart';
import 'package:length_factory/features/accounts/domain/usecases/accounts_usecases.dart';
import 'package:length_factory/features/accounts/presentation/cubit/users_cubit.dart';
import 'package:length_factory/features/auth/data/models/user_model.dart';
import 'package:length_factory/features/auth/domain/entities/user_entity.dart';
import 'package:mocktail/mocktail.dart';

class _Repo extends Mock implements AccountsRepository {}

UserEntity customer(String uid, {double balance = 0, bool verified = false, bool active = true}) => UserEntity(
      uid: uid,
      name: uid,
      phone: '',
      email: '',
      role: 'customer',
      balance: balance,
      verified: verified,
      isActive: active,
      createdAt: DateTime(2026),
    );

void main() {
  late _Repo repo;
  setUp(() => repo = _Repo());

  group('AdjustBalanceUseCase', () {
    AdjustBalanceParams p({double amount = -50, String reason = 'خصم كمية'}) =>
        AdjustBalanceParams(customerId: 'c1', amount: amount, reason: reason, idempotencyKey: 'k');

    test('needs a reason and a non-zero amount, without calling the server', () async {
      final uc = AdjustBalanceUseCase(repo);
      for (final bad in [p(amount: 0), p(amount: 0.001), p(reason: 'اه'), p(reason: '   '), p(reason: 'x' * 301)]) {
        expect((await uc(bad)).isLeft(), isTrue);
      }
      verifyZeroInteractions(repo);
    });

    test('sends cents and the trimmed reason, both directions', () async {
      when(() => repo.adjustBalance(
            customerId: any(named: 'customerId'),
            amountCents: any(named: 'amountCents'),
            reason: any(named: 'reason'),
            idempotencyKey: any(named: 'idempotencyKey'),
          )).thenAnswer((_) async => const Right(9500));
      final uc = AdjustBalanceUseCase(repo);
      expect(await uc(p(amount: -50.5, reason: '  خصم كمية  ')), const Right<Failure, int>(9500));
      verify(() => repo.adjustBalance(customerId: 'c1', amountCents: -5050, reason: 'خصم كمية', idempotencyKey: 'k'))
          .called(1);
      await uc(p(amount: 20));
      verify(() => repo.adjustBalance(customerId: 'c1', amountCents: 2000, reason: 'خصم كمية', idempotencyKey: 'k'))
          .called(1);
    });
  });

  test('suspending a customer goes through the callable; staff stay a direct write', () async {
    when(() => repo.setCustomerActive(any(), any())).thenAnswer((_) async => const Right(unit));
    when(() => repo.setUserActive(any(), any())).thenAnswer((_) async => const Right(unit));
    final uc = SetUserActiveUseCase(repo);
    await uc(const SetUserActiveParams('c1', false, isCustomer: true));
    await uc(const SetUserActiveParams('w1', false));
    verify(() => repo.setCustomerActive('c1', false)).called(1);
    verify(() => repo.setUserActive('w1', false)).called(1);
  });

  group('customer list', () {
    final users = [
      customer('a', balance: 100, verified: true),
      customer('b', balance: -30),
      customer('c', balance: 50, active: false),
    ];
    final s = UsersState(status: LoadStatus.loaded, users: users);

    test('total debt sums positive balances only', () {
      expect(s.totalBalance, 150);
      expect(s.countWhere(CustomerFilter.withDebt), 2);
    });

    test('filters combine', () {
      expect(s.copyWith(filters: {CustomerFilter.unverified}).visible.map((u) => u.uid), ['b', 'c']);
      expect(
          s.copyWith(filters: {CustomerFilter.withDebt, CustomerFilter.unverified}).visible.map((u) => u.uid), ['c']);
      expect(s.copyWith(filters: {CustomerFilter.suspended}).visible.map((u) => u.uid), ['c']);
    });
  });

  test('profile maps verified; ledger entries map actor and reason', () {
    expect(UserModel.fromMap(const {'role': 'customer', 'verified': true}, 'u').verified, isTrue);
    expect(UserModel.fromMap(const {'role': 'customer'}, 'u').verified, isFalse);
    final e = LedgerEntryModel.fromMap({
      'type': 'adjustment',
      'amountCents': -5000,
      'balanceAfterCents': 95000,
      'reason': 'خصم كمية',
      'actor': {'uid': 'boss', 'name': 'المدير', 'role': 'admin'},
      'createdAt': Timestamp.fromDate(DateTime(2026, 12, 12)),
    }, 'e1');
    expect(e.label, 'تسوية');
    expect(e.actorName, 'المدير');
    expect(e.reason, 'خصم كمية');
    expect(e.balanceAfterCents, 95000);
  });
}
