import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/services/orders_seen_store.dart';
import '../../domain/entities/order_entity.dart';
import '../../domain/usecases/order_usecases.dart';

export '../../../../core/cubit/load_status.dart';

/// Factory stage of an order in production: the next step still to be recorded.
enum ProductionStage {
  toCut('cut', 'لسه ماتقطعش'),
  toWeld('weld', 'اتقطع، مستني اللحام'),
  toPaint('paint', 'اتلحم، مستني الرش');

  final String nextStep;
  final String label;
  const ProductionStage(this.nextStep, this.label);
}

/// Filters combine (AND). `null` means "no filter" for each of them.
class OrdersState extends Equatable {
  final LoadStatus status;
  final List<OrderEntity> orders;
  final String? statusFilter;
  final String query;
  final DateTime? from; // inclusive, start of day
  final DateTime? to; // inclusive, whole day
  final ProductionStage? stage; // only with statusFilter == in_production
  final DateTime? newSince; // orders created after this are "جديد"
  final Set<String> opened; // opened in this session → no longer "جديد"
  final String? error;

  const OrdersState({
    this.status = LoadStatus.loading,
    this.orders = const [],
    this.statusFilter,
    this.query = '',
    this.from,
    this.to,
    this.stage,
    this.newSince,
    this.opened = const {},
    this.error,
  });

  bool get hasDateRange => from != null || to != null;

  bool _inRange(OrderEntity o) {
    if (from != null && o.createdAt.isBefore(from!)) return false;
    if (to != null && !o.createdAt.isBefore(DateTime(to!.year, to!.month, to!.day + 1))) return false;
    return true;
  }

  bool _matchesQuery(OrderEntity o) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return true;
    return o.customerName.toLowerCase().contains(q) ||
        o.orderNumber.toLowerCase().contains(q) ||
        o.customerPhone.contains(q) ||
        o.items.any((i) => i.productName.toLowerCase().contains(q));
  }

  /// Everything but the status (and stage) filter: what the status counts are based on.
  Iterable<OrderEntity> get _base => orders.where((o) => _inRange(o) && _matchesQuery(o));

  List<OrderEntity> get visible {
    Iterable<OrderEntity> list = _base;
    if (statusFilter != null) list = list.where((o) => o.status == statusFilter);
    if (stage != null && statusFilter == OrderStatus.inProduction) {
      list = list.where((o) => o.production.nextStep == stage!.nextStep);
    }
    return list.toList();
  }

  int countOf(String? status) => status == null ? _base.length : _base.where((o) => o.status == status).length;

  int countOfStage(ProductionStage s) =>
      _base.where((o) => o.status == OrderStatus.inProduction && o.production.nextStep == s.nextStep).length;

  bool isNew(OrderEntity o) => newSince != null && o.createdAt.isAfter(newSince!) && !opened.contains(o.id);

  int get newCount => orders.where(isNew).length;

  /// Tab badge: orders that are new since the last visit or still need approval
  /// (ignores the list filters).
  int get attentionCount => orders.where((o) => isNew(o) || o.status == OrderStatus.awaitingApproval).length;

  OrderEntity? byId(String id) {
    for (final o in orders) {
      if (o.id == id) return o;
    }
    return null;
  }

  OrdersState copyWith({
    LoadStatus? status,
    List<OrderEntity>? orders,
    String? Function()? statusFilter,
    String? query,
    DateTime? Function()? from,
    DateTime? Function()? to,
    ProductionStage? Function()? stage,
    DateTime? Function()? newSince,
    Set<String>? opened,
    String? error,
  }) {
    return OrdersState(
      status: status ?? this.status,
      orders: orders ?? this.orders,
      statusFilter: statusFilter != null ? statusFilter() : this.statusFilter,
      query: query ?? this.query,
      from: from != null ? from() : this.from,
      to: to != null ? to() : this.to,
      stage: stage != null ? stage() : this.stage,
      newSince: newSince != null ? newSince() : this.newSince,
      opened: opened ?? this.opened,
      error: error,
    );
  }

  @override
  List<Object?> get props => [status, orders, statusFilter, query, from, to, stage, newSince, opened, error];
}

/// Real-time order list for any role (admin / customer / worker queue).
class OrdersCubit extends Cubit<OrdersState> with SafeEmit {
  final WatchOrdersUseCase _watchOrders;
  final OrdersSeenStore? _seenStore;
  StreamSubscription<List<OrderEntity>>? _sub;
  OrdersQuery? _query;

  OrdersCubit(this._watchOrders, {OrdersSeenStore? seenStore})
      : _seenStore = seenStore,
        super(const OrdersState());

  void watch(OrdersQuery query) {
    _query = query;
    _sub?.cancel();
    safeEmit(state.copyWith(status: LoadStatus.loading));
    _sub = _watchOrders(query).listen(
      (list) => safeEmit(state.copyWith(status: LoadStatus.loaded, orders: list)),
      onError: (Object e) => safeEmit(state.copyWith(status: LoadStatus.error, error: e.toString())),
    );
  }

  /// Admin list: orders since the last visit get "جديد" for this session; the
  /// visit time is saved right away so the next session starts fresh.
  Future<void> trackNewOrders({DateTime? now}) async {
    final store = _seenStore;
    if (store == null) return;
    final last = await store.lastSeen();
    final at = now ?? DateTime.now();
    await store.markSeen(at);
    // First run on this device: nothing is "new" yet.
    safeEmit(state.copyWith(newSince: () => last ?? at));
  }

  void markOpened(String orderId) {
    if (state.opened.contains(orderId)) return;
    safeEmit(state.copyWith(opened: {...state.opened, orderId}));
  }

  void retry() {
    if (_query != null) watch(_query!);
  }

  void setStatusFilter(String? status) => safeEmit(state.copyWith(
        statusFilter: () => status,
        stage: () => null,
      ));

  void setStage(ProductionStage? stage) => safeEmit(state.copyWith(stage: () => stage));

  void setDateRange(DateTime? from, DateTime? to) => safeEmit(state.copyWith(from: () => from, to: () => to));

  void search(String query) => safeEmit(state.copyWith(query: query));

  @override
  Future<void> close() async {
    await _sub?.cancel();
    return super.close();
  }
}
