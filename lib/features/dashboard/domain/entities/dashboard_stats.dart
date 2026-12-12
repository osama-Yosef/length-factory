import 'package:equatable/equatable.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../../../orders/domain/entities/order_entity.dart';
import '../../../products/domain/entities/product_entity.dart';

/// All admin KPIs, computed purely from the live lists.
class DashboardStats extends Equatable {
  final int activeProducts;
  final int hiddenProducts;
  final int outOfStockProducts;
  final List<ProductEntity> lowStockProducts;

  final int totalCustomers;
  final int customersWithDebt;
  final int totalOutstandingCents;

  final int totalOrders;
  final Map<String, int> ordersByStatus;
  final int todayOrders;

  /// Sales = what was charged: orders in production / ready / delivered (and legacy
  /// orders that were not cancelled). Awaiting, rejected and cancelled orders don't count.
  final int totalSalesCents;
  final int todaySalesCents;

  /// Sales of the last 7 days in cents, oldest first (index 6 = today).
  final List<int> last7DaysSalesCents;
  final List<OrderEntity> recentOrders;

  const DashboardStats({
    required this.activeProducts,
    required this.hiddenProducts,
    required this.outOfStockProducts,
    required this.lowStockProducts,
    required this.totalCustomers,
    required this.customersWithDebt,
    required this.totalOutstandingCents,
    required this.totalOrders,
    required this.ordersByStatus,
    required this.todayOrders,
    required this.totalSalesCents,
    required this.todaySalesCents,
    required this.last7DaysSalesCents,
    required this.recentOrders,
  });

  int count(String status) => ordersByStatus[status] ?? 0;

  double get totalSales => totalSalesCents / 100;
  double get todaySales => todaySalesCents / 100;
  double get totalOutstanding => totalOutstandingCents / 100;
  List<double> get last7DaysSales => [for (final c in last7DaysSalesCents) c / 100];

  /// Cents of an order: the server value for website orders, rounded EGP for legacy ones.
  static int centsOf(OrderEntity o) => o.totalCents ?? (o.totalPrice * 100).round();

  static bool countsAsSale(OrderEntity o) =>
      o.legacy || o.totalCents == null ? !o.isCancelled : OrderStatus.charged.contains(o.status);

  factory DashboardStats.compute({
    required List<ProductEntity> products,
    required List<UserEntity> customers,
    required List<OrderEntity> orders,
    DateTime? now,
  }) {
    final today = _day(now ?? DateTime.now());
    final active = products.where((p) => p.isActive).toList();

    final byStatus = {for (final s in OrderStatus.all) s: 0};
    var totalSales = 0, todaySales = 0;
    var todayOrders = 0;
    final week = List<int>.filled(7, 0);

    for (final o in orders) {
      byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
      final day = _day(o.createdAt);
      final isToday = day == today;
      if (isToday) todayOrders++;
      if (!countsAsSale(o)) continue;
      final cents = centsOf(o);
      totalSales += cents;
      if (isToday) todaySales += cents;
      final diff = today.difference(day).inDays;
      if (diff >= 0 && diff < 7) week[6 - diff] += cents;
    }

    final lowStock = active.where((p) => p.isLowStock || p.isOutOfStock).toList()
      ..sort((a, b) => a.quantity.compareTo(b.quantity));

    final sortedOrders = [...orders]..sort((a, b) => b.createdAt.compareTo(a.createdAt));

    return DashboardStats(
      activeProducts: active.length,
      hiddenProducts: products.length - active.length,
      outOfStockProducts: active.where((p) => p.isOutOfStock).length,
      lowStockProducts: lowStock,
      totalCustomers: customers.length,
      customersWithDebt: customers.where((c) => c.balance > 0).length,
      totalOutstandingCents: customers.fold(0, (s, c) => s + (c.balance > 0 ? (c.balance * 100).round() : 0)),
      totalOrders: orders.length,
      ordersByStatus: byStatus,
      todayOrders: todayOrders,
      totalSalesCents: totalSales,
      todaySalesCents: todaySales,
      last7DaysSalesCents: week,
      recentOrders: sortedOrders.take(5).toList(),
    );
  }

  static DateTime _day(DateTime d) => DateTime(d.year, d.month, d.day);

  @override
  List<Object?> get props => [
        activeProducts,
        hiddenProducts,
        outOfStockProducts,
        lowStockProducts,
        totalCustomers,
        customersWithDebt,
        totalOutstandingCents,
        totalOrders,
        ordersByStatus,
        todayOrders,
        totalSalesCents,
        todaySalesCents,
        last7DaysSalesCents,
        recentOrders,
      ];
}
