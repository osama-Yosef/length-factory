import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/services/operations_client.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/order_entity.dart';
import '../repositories/order_repository.dart';

// ───────────────────────── Queries ─────────────────────────

sealed class OrdersQuery extends Equatable {
  const OrdersQuery();
  @override
  List<Object?> get props => [];
}

class AllOrdersQuery extends OrdersQuery {
  const AllOrdersQuery();
}

class CustomerOrdersQuery extends OrdersQuery {
  final String customerId;
  const CustomerOrdersQuery(this.customerId);
  @override
  List<Object?> get props => [customerId];
}

class WorkerQueueQuery extends OrdersQuery {
  const WorkerQueueQuery();
}

class WatchOrdersUseCase extends StreamUseCase<List<OrderEntity>, OrdersQuery> {
  final OrderRepository _repo;
  WatchOrdersUseCase(this._repo);

  @override
  Stream<List<OrderEntity>> call(OrdersQuery query) => switch (query) {
        AllOrdersQuery() => _repo.watchAllOrders(),
        CustomerOrdersQuery(:final customerId) => _repo.watchCustomerOrders(customerId),
        WorkerQueueQuery() => _repo.watchWorkerQueue(),
      };
}

// ───────────────────────── Mutations ─────────────────────────

class UpdateOrderStatusParams extends Equatable {
  final OrderEntity order;
  final String newStatus;
  const UpdateOrderStatusParams(this.order, this.newStatus);

  @override
  List<Object?> get props => [order.id, newStatus];
}

class UpdateOrderStatusUseCase extends UseCase<Unit, UpdateOrderStatusParams> {
  final OrderRepository _repo;
  UpdateOrderStatusUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(UpdateOrderStatusParams p) async {
    if (!OrderStatusFlow.canMove(p.order.status, p.newStatus)) {
      return const Left(ValidationFailure('لا يمكن تغيير حالة الطلب بهذا الشكل'));
    }
    return _repo.updateStatus(p.order.id, p.newStatus);
  }
}

class UpdatePaymentStatusParams extends Equatable {
  final String orderId;
  final String paymentStatus;
  const UpdatePaymentStatusParams(this.orderId, this.paymentStatus);

  @override
  List<Object?> get props => [orderId, paymentStatus];
}

class UpdatePaymentStatusUseCase extends UseCase<Unit, UpdatePaymentStatusParams> {
  final OrderRepository _repo;
  UpdatePaymentStatusUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(UpdatePaymentStatusParams p) async {
    if (!PaymentStatus.all.contains(p.paymentStatus)) {
      return const Left(ValidationFailure('حالة دفع غير معروفة'));
    }
    return _repo.updatePaymentStatus(p.orderId, p.paymentStatus);
  }
}

class SetWorkerNoteParams extends Equatable {
  final String orderId;
  final String note;
  const SetWorkerNoteParams(this.orderId, this.note);

  @override
  List<Object?> get props => [orderId, note];
}

class SetWorkerNoteUseCase extends UseCase<Unit, SetWorkerNoteParams> {
  final OrderRepository _repo;
  SetWorkerNoteUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(SetWorkerNoteParams p) => _repo.setWorkerNote(p.orderId, p.note.trim());
}

class DeleteOrderUseCase extends UseCase<Unit, String> {
  final OrderRepository _repo;
  DeleteOrderUseCase(this._repo);

  @override
  Future<Either<Failure, Unit>> call(String orderId) => _repo.deleteOrder(orderId);
}

// ───────────────────────── Approval (T075) ─────────────────────────
// Website orders from new customers wait for the factory. Approving starts production
// on the server (ledger charge + production order, and verifies the customer); the
// app never writes these changes to Firestore directly.

class ApproveOrderUseCase extends UseCase<Unit, String> {
  final OperationsClient _fn;
  ApproveOrderUseCase(this._fn);

  @override
  Future<Either<Failure, Unit>> call(String orderId) => _fn.call('approveOrder', {'orderId': orderId}, (_) => unit);
}

class RejectOrderParams extends Equatable {
  final String orderId;
  final String reason;
  const RejectOrderParams(this.orderId, this.reason);

  @override
  List<Object?> get props => [orderId, reason];
}

class RejectOrderUseCase extends UseCase<Unit, RejectOrderParams> {
  final OperationsClient _fn;
  RejectOrderUseCase(this._fn);

  static const int minReason = 3;
  static const int maxReason = 300;

  @override
  Future<Either<Failure, Unit>> call(RejectOrderParams p) async {
    final reason = p.reason.trim();
    if (reason.length < minReason || reason.length > maxReason) {
      return const Left(ValidationFailure('اكتب سبب الرفض (من 3 لـ 300 حرف)'));
    }
    return _fn.call('rejectOrder', {'orderId': p.orderId, 'reason': reason}, (_) => unit);
  }
}

// ───────────────────────── Cancel / deliver (T110) ─────────────────────────

/// Cancels on the server (callable `cancelOrder`): reverses the charge if there was
/// one and frees the factory slot. Returns the reversed amount in cents (0 if none).
class CancelOrderUseCase extends UseCase<int, RejectOrderParams> {
  final OperationsClient _fn;
  CancelOrderUseCase(this._fn);

  @override
  Future<Either<Failure, int>> call(RejectOrderParams p) async {
    final reason = p.reason.trim();
    if (reason.length < RejectOrderUseCase.minReason || reason.length > RejectOrderUseCase.maxReason) {
      return const Left(ValidationFailure('اكتب سبب الإلغاء (من 3 لـ 300 حرف)'));
    }
    return _fn.call(
      'cancelOrder',
      {'orderId': p.orderId, 'reason': reason},
      (data) => ((data as Map)['reversedCents'] as num?)?.toInt() ?? 0,
    );
  }
}

/// ready → delivered (callable `markDelivered`).
class MarkDeliveredUseCase extends UseCase<Unit, String> {
  final OperationsClient _fn;
  MarkDeliveredUseCase(this._fn);

  @override
  Future<Either<Failure, Unit>> call(String orderId) => _fn.call('markDelivered', {'orderId': orderId}, (_) => unit);
}
