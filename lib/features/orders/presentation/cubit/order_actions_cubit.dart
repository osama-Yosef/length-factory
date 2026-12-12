import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/cubit/submission_state.dart';
import '../../../../core/utils/format_utils.dart';
import '../../domain/entities/order_entity.dart';
import '../../domain/usecases/order_usecases.dart';

/// Order mutations used by the Admin screens. Every change goes through a callable:
/// the rules deny any direct write to `orders` (the server keeps the ledger, the
/// factory queue and the order consistent).
class OrderActionsCubit extends Cubit<SubmissionState> with SafeEmit {
  final SetWorkerNoteUseCase _setNote;
  final ApproveOrderUseCase _approve;
  final RejectOrderUseCase _reject;
  final CancelOrderUseCase _cancel;
  final MarkDeliveredUseCase _deliver;

  OrderActionsCubit(
    this._setNote,
    this._approve,
    this._reject,
    this._cancel,
    this._deliver,
  ) : super(const SubmissionInitial());

  /// awaiting_approval → in_production (server: ledger charge, production order, verifies the customer).
  Future<void> approve(OrderEntity order) async {
    safeEmit(const SubmissionLoading());
    final r = await _approve(order.id);
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess('تمت الموافقة على الطلب #${order.orderNumber} ودخل التصنيع')),
    );
  }

  Future<void> reject(OrderEntity order, String reason) async {
    safeEmit(const SubmissionLoading());
    final r = await _reject(RejectOrderParams(order.id, reason));
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess('تم رفض الطلب #${order.orderNumber}')),
    );
  }

  /// Cancels and undoes what the order caused (charge, factory slot).
  Future<void> cancel(OrderEntity order, String reason) async {
    safeEmit(const SubmissionLoading());
    final r = await _cancel(RejectOrderParams(order.id, reason));
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (reversed) => safeEmit(SubmissionSuccess(reversed > 0
          ? 'اتلغى الطلب #${order.orderNumber} ورجع ${FormatUtils.currency(reversed / 100)} لحساب العميل'
          : 'اتلغى الطلب #${order.orderNumber}')),
    );
  }

  Future<void> markDelivered(OrderEntity order) async {
    safeEmit(const SubmissionLoading());
    final r = await _deliver(order.id);
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess('الطلب #${order.orderNumber} اتسلّم')),
    );
  }

  Future<void> saveWorkerNote(OrderEntity order, String note) async {
    safeEmit(const SubmissionLoading());
    final r = await _setNote(SetWorkerNoteParams(order.id, note));
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess(note.trim().isEmpty ? 'تم حذف الملاحظة' : 'تم حفظ الملاحظة')),
    );
  }
}
