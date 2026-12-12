import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../entities/ledger_entry_entity.dart';
import '../entities/payment_entity.dart';

abstract class AccountsRepository {
  Stream<List<UserEntity>> watchCustomers();
  Stream<List<UserEntity>> watchStaff();
  Stream<List<PaymentEntity>> watchPayments(String customerId);

  /// Records a payment and decreases the customer's balance atomically.
  /// Server-side (callable `recordPayment`, FR-023): ledger entry + totals + audit in one
  /// transaction, exactly once per [idempotencyKey]. Returns the balance after, in cents.
  Future<Either<Failure, int>> recordPayment({
    required String customerId,
    required int amountCents,
    required String idempotencyKey,
    String? note,
  });

  Future<Either<Failure, Unit>> setUserActive(String uid, bool isActive);

  /// Every movement on a customer's account (immutable ledger), newest first.
  Stream<List<LedgerEntryEntity>> watchLedger(String customerId);

  /// Callable `adjustBalance` (Acceptance 6.3): a correction with a written reason.
  /// Returns the balance after, in cents.
  Future<Either<Failure, int>> adjustBalance({
    required String customerId,
    required int amountCents,
    required String reason,
    required String idempotencyKey,
  });

  /// Callable `setCustomerActive` (FR-031): also disables sign-in and ends sessions.
  Future<Either<Failure, Unit>> setCustomerActive(String customerId, bool active);

  /// Callable `setCustomerVerified`.
  Future<Either<Failure, Unit>> setCustomerVerified(String customerId, bool verified);

  /// Creates a Firebase Auth account + profile for a Worker / Admin
  /// without signing the current admin out.
  Future<Either<Failure, Unit>> createStaffAccount({
    required String name,
    required String phone,
    required String email,
    required String password,
    required String role,
  });

  Future<Either<Failure, Unit>> updateProfile({
    required String uid,
    required String name,
    required String phone,
  });
}
