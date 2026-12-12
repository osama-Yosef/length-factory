import 'package:dartz/dartz.dart';

import '../../../../core/errors/error_mapper.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/services/operations_client.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../../domain/entities/ledger_entry_entity.dart';
import '../../domain/entities/payment_entity.dart';
import '../../domain/repositories/accounts_repository.dart';
import '../datasources/accounts_remote_data_source.dart';

class AccountsRepositoryImpl implements AccountsRepository {
  final AccountsRemoteDataSource _remote;
  final OperationsClient _functions;

  AccountsRepositoryImpl(this._remote, this._functions);

  @override
  Stream<List<UserEntity>> watchCustomers() => guardStream(_remote.watchCustomers());

  @override
  Stream<List<UserEntity>> watchStaff() => guardStream(_remote.watchStaff());

  @override
  Stream<List<PaymentEntity>> watchPayments(String customerId) => guardStream(_remote.watchPayments(customerId));

  @override
  Future<Either<Failure, int>> recordPayment({
    required String customerId,
    required int amountCents,
    required String idempotencyKey,
    String? note,
  }) =>
      _functions.call(
        'recordPayment',
        {
          'customerId': customerId,
          'amountCents': amountCents,
          'idempotencyKey': idempotencyKey,
          if (note != null && note.isNotEmpty) 'note': note,
        },
        (data) => ((data as Map)['balanceAfterCents'] as num).toInt(),
      );

  @override
  Future<Either<Failure, Unit>> setUserActive(String uid, bool isActive) => guard(() async {
        await _remote.setUserActive(uid, isActive);
        return unit;
      });

  @override
  Stream<List<LedgerEntryEntity>> watchLedger(String customerId) => guardStream(_remote.watchLedger(customerId));

  @override
  Future<Either<Failure, int>> adjustBalance({
    required String customerId,
    required int amountCents,
    required String reason,
    required String idempotencyKey,
  }) =>
      _functions.call(
        'adjustBalance',
        {'customerId': customerId, 'amountCents': amountCents, 'reason': reason, 'idempotencyKey': idempotencyKey},
        (data) => ((data as Map)['balanceAfterCents'] as num).toInt(),
      );

  @override
  Future<Either<Failure, Unit>> setCustomerActive(String customerId, bool active) =>
      _functions.call('setCustomerActive', {'customerId': customerId, 'active': active}, (_) => unit);

  @override
  Future<Either<Failure, Unit>> setCustomerVerified(String customerId, bool verified) =>
      _functions.call('setCustomerVerified', {'customerId': customerId, 'verified': verified}, (_) => unit);

  @override
  Future<Either<Failure, Unit>> createStaffAccount({
    required String name,
    required String phone,
    required String email,
    required String password,
    required String role,
  }) =>
      guard(() async {
        await _remote.createStaffAccount(
          name: name,
          phone: phone,
          email: email,
          password: password,
          role: role,
        );
        return unit;
      });

  @override
  Future<Either<Failure, Unit>> updateProfile({
    required String uid,
    required String name,
    required String phone,
  }) =>
      guard(() async {
        await _remote.updateProfile(uid: uid, name: name, phone: phone);
        return unit;
      });
}
