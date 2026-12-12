import 'package:cloud_functions/cloud_functions.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/errors/failures.dart';
import 'package:length_factory/core/services/functions_client.dart';
import 'package:length_factory/features/accounts/data/datasources/accounts_remote_data_source.dart';
import 'package:length_factory/features/accounts/data/repositories/accounts_repository_impl.dart';
import 'package:length_factory/features/accounts/domain/usecases/accounts_usecases.dart';
import 'package:length_factory/features/auth/data/models/user_model.dart';
import 'package:length_factory/features/auth/domain/entities/user_entity.dart';
import 'package:mocktail/mocktail.dart';

class _MockFunctions extends Mock implements FirebaseFunctions {}

class _MockCallable extends Mock implements HttpsCallable {}

class _MockResult extends Mock implements HttpsCallableResult<Object?> {}

class _MockRemote extends Mock implements AccountsRemoteDataSource {}

void main() {
  late _MockFunctions functions;
  late _MockCallable callable;
  late RecordPaymentUseCase useCase;
  final customer = UserEntity(
      uid: 'c1', name: 'عميل', phone: '', email: '', role: 'customer', balance: 1053, createdAt: DateTime(2026));

  RecordPaymentParams params(double amount, {String? notes}) =>
      RecordPaymentParams(customer: customer, amount: amount, idempotencyKey: 'key-1', notes: notes);

  setUp(() {
    functions = _MockFunctions();
    callable = _MockCallable();
    when(() => functions.httpsCallable(any(), options: any(named: 'options'))).thenReturn(callable);
    final result = _MockResult();
    when(() => result.data).thenReturn({'entryId': 'e1', 'balanceAfterCents': 53});
    when(() => callable.call<Object?>(any())).thenAnswer((_) async => result);
    useCase = RecordPaymentUseCase(AccountsRepositoryImpl(_MockRemote(), FunctionsClient(functions)));
  });

  test('calls recordPayment with whole cents, the note and the idempotency key', () async {
    final r = await useCase(params(1000.005, notes: '  كاش  '));

    expect(r, const Right<Failure, int>(53));
    verify(() => functions.httpsCallable('recordPayment', options: any(named: 'options'))).called(1);
    verify(() => callable.call<Object?>({
          'customerId': 'c1',
          'amountCents': 100001,
          'idempotencyKey': 'key-1',
          'note': 'كاش',
        })).called(1);
  });

  test('leaves out an empty note', () async {
    await useCase(params(10, notes: '   '));
    verify(() => callable.call<Object?>({'customerId': 'c1', 'amountCents': 1000, 'idempotencyKey': 'key-1'}))
        .called(1);
  });

  test('rejects zero, more than owed, and notes over 300 characters without calling the server', () async {
    expect((await useCase(params(0))).isLeft(), isTrue);
    expect((await useCase(params(1053.01))).isLeft(), isTrue);
    expect((await useCase(params(5, notes: 'x' * 301))).isLeft(), isTrue);
    verifyNever(() => callable.call<Object?>(any()));
  });

  test('maps a server refusal to an Arabic failure', () async {
    when(() => callable.call<Object?>(any())).thenThrow(
      FirebaseFunctionsException(message: 'x', code: 'permission-denied', details: const {'reason': 'FORBIDDEN'}),
    );
    final r = await useCase(params(10));
    expect(r.fold((f) => f, (_) => null), isA<FunctionFailure>());
  });

  group('UserModel balance', () {
    test('prefers the server-kept balanceCents', () {
      expect(UserModel.fromMap(const {'balanceCents': 105350, 'balance': 1}, 'c1').balance, 1053.5);
    });
    test('falls back to the legacy balance', () {
      expect(UserModel.fromMap(const {'balance': 700}, 'c1').balance, 700);
    });
  });
}
