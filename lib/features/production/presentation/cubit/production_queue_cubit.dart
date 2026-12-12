import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../../domain/entities/production_order_entity.dart';
import '../../domain/usecases/production_usecases.dart';

/// The step this device just recorded; it can be undone for 5 minutes (FR-039).
class UndoTicket extends Equatable {
  final String orderId;
  final String orderNumber;
  final ProductionStep step;
  final DateTime until;
  const UndoTicket({required this.orderId, required this.orderNumber, required this.step, required this.until});

  @override
  List<Object?> get props => [orderId, step, until];
}

/// A one-off message for a snackbar. [id] makes two identical messages distinct.
class ProductionMessage extends Equatable {
  final int id;
  final String text;
  final bool isError;
  const ProductionMessage(this.id, this.text, {this.isError = false});

  @override
  List<Object?> get props => [id, text, isError];
}

class ProductionQueueState extends Equatable {
  final LoadStatus status;
  final List<ProductionOrderEntity> orders;
  final bool offline;
  final String? error;

  /// Orders with a call in flight: their buttons show a spinner and stay disabled.
  final Set<String> pending;
  final UndoTicket? undo;
  final DateTime now;
  final ProductionMessage? message;

  const ProductionQueueState({
    this.status = LoadStatus.loading,
    this.orders = const [],
    this.offline = false,
    this.error,
    this.pending = const {},
    this.undo,
    required this.now,
    this.message,
  });

  Duration get undoRemaining {
    final u = undo;
    if (u == null) return Duration.zero;
    final left = u.until.difference(now);
    return left.isNegative ? Duration.zero : left;
  }

  bool get canUndo => undo != null && undoRemaining > Duration.zero && !offline;

  ProductionQueueState copyWith({
    LoadStatus? status,
    List<ProductionOrderEntity>? orders,
    bool? offline,
    String? Function()? error,
    Set<String>? pending,
    UndoTicket? Function()? undo,
    DateTime? now,
    ProductionMessage? message,
  }) =>
      ProductionQueueState(
        status: status ?? this.status,
        orders: orders ?? this.orders,
        offline: offline ?? this.offline,
        error: error != null ? error() : this.error,
        pending: pending ?? this.pending,
        undo: undo != null ? undo() : this.undo,
        now: now ?? this.now,
        message: message ?? this.message,
      );

  @override
  List<Object?> get props => [status, orders, offline, error, pending, undo, now, message];
}

/// T083 — Live factory queue with per-order pending state, undo countdown and
/// connection state.
class ProductionQueueCubit extends Cubit<ProductionQueueState> with SafeEmit {
  final WatchProductionQueueUseCase _watch;
  final AdvanceProductionStepUseCase _advance;
  final UndoProductionStepUseCase _undo;
  final SetProductionNoteUseCase _setNote;
  final DateTime Function() _clock;

  static const Duration undoWindow = Duration(minutes: 5);

  StreamSubscription<ProductionQueueSnapshot>? _sub;
  Timer? _ticker;
  int _messageId = 0;

  ProductionQueueCubit(this._watch, this._advance, this._undo, this._setNote, {DateTime Function()? clock})
      : _clock = clock ?? DateTime.now,
        super(ProductionQueueState(now: (clock ?? DateTime.now)()));

  void start() {
    _sub?.cancel();
    safeEmit(state.copyWith(status: LoadStatus.loading, error: () => null));
    _sub = _watch(const NoParams()).listen(
      (snap) => safeEmit(state.copyWith(
        status: LoadStatus.loaded,
        orders: snap.orders,
        offline: snap.fromCache,
        error: () => null,
      )),
      onError: (Object e) => safeEmit(state.copyWith(
        status: LoadStatus.error,
        error: () => e is Failure ? e.message : 'تعذر تحميل طابور التصنيع',
      )),
    );
  }

  void retry() => start();

  Future<void> advance(ProductionOrderEntity order, ProductionStep step) async {
    if (state.pending.contains(order.id)) return;
    if (state.offline) {
      _say('مفيش اتصال. الزرار هيشتغل أول ما النت يرجع.', isError: true);
      return;
    }
    safeEmit(state.copyWith(pending: {...state.pending, order.id}));
    final r = await _advance(AdvanceStepParams(order, step));
    final pending = {...state.pending}..remove(order.id);
    r.fold(
      (f) {
        safeEmit(state.copyWith(pending: pending));
        _say(f.message, isError: true);
      },
      (stage) {
        final now = _clock();
        safeEmit(state.copyWith(
          pending: pending,
          now: now,
          undo: () =>
              UndoTicket(orderId: order.id, orderNumber: order.orderNumber, step: step, until: now.add(undoWindow)),
        ));
        _startTicker();
        _say(stage == 'ready'
            ? 'طلب ${order.orderNumber} خلص وبقى جاهز للتسليم 🎉'
            : '${step.doneLabel} لطلب ${order.orderNumber}');
      },
    );
  }

  Future<void> undoLast() async {
    final ticket = state.undo;
    if (ticket == null || !state.canUndo || state.pending.contains(ticket.orderId)) return;
    safeEmit(state.copyWith(pending: {...state.pending, ticket.orderId}));
    final r = await _undo(ticket.orderId);
    final pending = {...state.pending}..remove(ticket.orderId);
    r.fold(
      (f) {
        // Expired or already undone: the ticket is useless now.
        safeEmit(state.copyWith(pending: pending, undo: () => null));
        _say(f.message, isError: true);
      },
      (_) {
        safeEmit(state.copyWith(pending: pending, undo: () => null));
        _say('اتلغى "${ticket.step.doneLabel}" لطلب ${ticket.orderNumber}');
      },
    );
    _stopTickerIfIdle();
  }

  void dismissUndo() {
    safeEmit(state.copyWith(undo: () => null));
    _stopTickerIfIdle();
  }

  Future<bool> saveNote(ProductionOrderEntity order, String note) async {
    safeEmit(state.copyWith(pending: {...state.pending, order.id}));
    final r = await _setNote(SetProductionNoteParams(order.id, note));
    final pending = {...state.pending}..remove(order.id);
    safeEmit(state.copyWith(pending: pending));
    return r.fold(
      (f) {
        _say(f.message, isError: true);
        return false;
      },
      (_) {
        _say(note.trim().isEmpty ? 'اتمسحت الملاحظة' : 'اتحفظت الملاحظة');
        return true;
      },
    );
  }

  void _say(String text, {bool isError = false}) =>
      safeEmit(state.copyWith(message: ProductionMessage(++_messageId, text, isError: isError)));

  void _startTicker() {
    _ticker ??= Timer.periodic(const Duration(seconds: 1), (_) {
      final now = _clock();
      final u = state.undo;
      if (u != null && !now.isBefore(u.until)) {
        safeEmit(state.copyWith(now: now, undo: () => null));
        _stopTickerIfIdle();
      } else {
        safeEmit(state.copyWith(now: now));
      }
    });
  }

  void _stopTickerIfIdle() {
    if (state.undo == null) {
      _ticker?.cancel();
      _ticker = null;
    }
  }

  @override
  Future<void> close() async {
    _ticker?.cancel();
    await _sub?.cancel();
    return super.close();
  }
}
