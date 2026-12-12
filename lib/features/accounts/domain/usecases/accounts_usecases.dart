import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../entities/ledger_entry_entity.dart';
import '../entities/payment_entity.dart';
import '../repositories/accounts_repository.dart';

class WatchCustomersUseCase extends StreamUseCase<List<UserEntity>, NoParams> {
  final AccountsRepository _repo;
  WatchCustomersUseCase(this._repo);

  @override
  Stream<List<UserEntity>> call(NoParams params) => _repo.watchCustomers();
}

class WatchStaffUseCase extends StreamUseCase<List<UserEntity>, NoParams> {
  final AccountsRepository _repo;
  WatchStaffUseCase(this._repo);

  @override
  Stream<List<UserEntity>> call(NoParams params) => _repo.watchStaff();
}

class WatchPaymentsUseCase extends StreamUseCase<List<PaymentEntity>, String> {
  final AccountsRepository _repo;
  WatchPaymentsUseCase(this._repo);

  @override
  Stream<List<PaymentEntity>> call(String customerId) => _repo.watchPayments(customerId);
}

class RecordPaymentParams extends Equatable {
  final UserEntity customer;
  final double amount;
  final String? notes;

  /// One key per payment form: a retried submit never records the payment twice.
  final String idempotencyKey;

  const RecordPaymentParams({
    required this.customer,
    required this.amount,
    required this.idempotencyKey,
    this.notes,
  });

  @override
  List<Object?> get props => [customer.uid, amount, idempotencyKey, notes];
}

class RecordPaymentUseCase extends UseCase<int, RecordPaymentParams> {
  static const maxNoteLength = 300;

  final AccountsRepository _repo;
  RecordPaymentUseCase(this._repo);

  @override
  Future<Either<Failure, int>> call(RecordPaymentParams p) async {
    final amountCents = (p.amount * 100).round();
    if (amountCents <= 0) {
      return const Left(ValidationFailure('قيمة الدفعة يجب أن تكون أكبر من صفر'));
    }
    if (amountCents > (p.customer.balance * 100).round()) {
      return const Left(ValidationFailure('قيمة الدفعة أكبر من الرصيد المستحق'));
    }
    final note = p.notes?.trim();
    if (note != null && note.length > maxNoteLength) {
      return const Left(ValidationFailure('الملاحظة أطول من 300 حرف'));
    }
    return _repo.recordPayment(
      customerId: p.customer.uid,
      amountCents: amountCents,
      idempotencyKey: p.idempotencyKey,
      note: (note == null || note.isEmpty) ? null : note,
    );
  }
}

class SetUserActiveParams extends Equatable {
  final String uid;
  final bool isActive;

  /// Customers go through the `setCustomerActive` callable (disables sign-in and
  /// revokes sessions); staff profiles are updated directly.
  final bool isCustomer;
  const SetUserActiveParams(this.uid, this.isActive, {this.isCustomer = false});

  @override
  List<Object?> get props => [uid, isActive, isCustomer];
}

class SetUserActiveUseCase extends UseCase<Unit, SetUserActiveParams> {
  final AccountsRepository _repo;
  SetUserActiveUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(SetUserActiveParams p) =>
      p.isCustomer ? _repo.setCustomerActive(p.uid, p.isActive) : _repo.setUserActive(p.uid, p.isActive);
}

class WatchLedgerUseCase {
  final AccountsRepository _repo;
  WatchLedgerUseCase(this._repo);
  Stream<List<LedgerEntryEntity>> call(String customerId) => _repo.watchLedger(customerId);
}

class AdjustBalanceParams extends Equatable {
  final String customerId;

  /// In pounds: positive adds to the debt, negative reduces it.
  final double amount;
  final String reason;
  final String idempotencyKey;

  const AdjustBalanceParams({
    required this.customerId,
    required this.amount,
    required this.reason,
    required this.idempotencyKey,
  });

  @override
  List<Object?> get props => [customerId, amount, reason, idempotencyKey];
}

/// Acceptance 6.3: every adjustment needs a written reason (3..300) and a non-zero amount.
class AdjustBalanceUseCase extends UseCase<int, AdjustBalanceParams> {
  static const minReason = 3;
  static const maxReason = 300;
  final AccountsRepository _repo;
  AdjustBalanceUseCase(this._repo);

  @override
  Future<Either<Failure, int>> call(AdjustBalanceParams p) async {
    final cents = (p.amount * 100).round();
    final reason = p.reason.trim();
    if (cents == 0) return const Left(ValidationFailure('اكتب مبلغ التسوية'));
    if (cents.abs() > 1000000000) return const Left(ValidationFailure('المبلغ كبير جدًا'));
    if (reason.length < minReason) return const Left(ValidationFailure('اكتب سبب التسوية (3 حروف على الأقل)'));
    if (reason.length > maxReason) return const Left(ValidationFailure('السبب لحد 300 حرف'));
    return _repo.adjustBalance(
      customerId: p.customerId,
      amountCents: cents,
      reason: reason,
      idempotencyKey: p.idempotencyKey,
    );
  }
}

class SetCustomerVerifiedUseCase {
  final AccountsRepository _repo;
  SetCustomerVerifiedUseCase(this._repo);
  Future<Either<Failure, Unit>> call(String customerId, bool verified) =>
      _repo.setCustomerVerified(customerId, verified);
}

class CreateStaffParams extends Equatable {
  final String name;
  final String phone;
  final String email;
  final String password;
  final String role;

  const CreateStaffParams({
    required this.name,
    required this.phone,
    required this.email,
    required this.password,
    required this.role,
  });

  @override
  List<Object?> get props => [name, phone, email, role];
}

class CreateStaffAccountUseCase extends UseCase<Unit, CreateStaffParams> {
  final AccountsRepository _repo;
  CreateStaffAccountUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(CreateStaffParams p) async {
    if (!UserRole.staff.contains(p.role)) {
      return const Left(ValidationFailure('الدور يجب أن يكون عامل أو مدير'));
    }
    if (p.name.trim().isEmpty) return const Left(ValidationFailure('الاسم مطلوب'));
    if (p.password.length < AppConstants.minPasswordLength) {
      return const Left(ValidationFailure('كلمة المرور قصيرة جدًا'));
    }
    return _repo.createStaffAccount(
      name: p.name.trim(),
      phone: p.phone.trim(),
      email: p.email.trim(),
      password: p.password,
      role: p.role,
    );
  }
}

class UpdateProfileParams extends Equatable {
  final String uid;
  final String name;
  final String phone;
  const UpdateProfileParams({required this.uid, required this.name, required this.phone});

  @override
  List<Object?> get props => [uid, name, phone];
}

class UpdateProfileUseCase extends UseCase<Unit, UpdateProfileParams> {
  final AccountsRepository _repo;
  UpdateProfileUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(UpdateProfileParams p) async {
    if (p.name.trim().isEmpty) return const Left(ValidationFailure('الاسم مطلوب'));
    return _repo.updateProfile(uid: p.uid, name: p.name.trim(), phone: p.phone.trim());
  }
}
