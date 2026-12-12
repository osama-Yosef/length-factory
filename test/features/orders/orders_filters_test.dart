import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/orders/domain/entities/order_entity.dart';
import 'package:length_factory/features/orders/presentation/cubit/orders_cubit.dart';

OrderEntity o(String id, String status, DateTime at, {ProductionProgress p = ProductionProgress.empty}) => OrderEntity(
      id: id,
      orderNumber: id,
      customerId: 'c',
      customerName: 'عميل $id',
      customerPhone: '0',
      items: const [],
      totalPrice: 0,
      status: status,
      createdAt: at,
      production: p,
    );

void main() {
  final d10 = DateTime(2026, 12, 10, 9);
  final d11 = DateTime(2026, 12, 11, 23, 30);
  final d12 = DateTime(2026, 12, 12, 8);
  final orders = [
    o('1', 'awaiting_approval', d12),
    o('2', 'in_production', d11),
    o('3', 'in_production', d11, p: ProductionProgress(cutAt: d11)),
    o('4', 'in_production', d10, p: ProductionProgress(cutAt: d10, weldedAt: d11)),
    o('5', 'ready', d10),
  ];
  final base = OrdersState(status: LoadStatus.loaded, orders: orders);

  test('date range is inclusive of whole days and counts follow it', () {
    final s = base.copyWith(from: () => DateTime(2026, 12, 11), to: () => DateTime(2026, 12, 11));
    expect(s.visible.map((e) => e.id), ['2', '3']);
    expect(s.countOf(null), 2);
    expect(s.countOf('in_production'), 2);
    expect(s.countOf('ready'), 0);
  });

  test('production stage filter uses the next step to record', () {
    final s = base.copyWith(statusFilter: () => 'in_production');
    expect(s.countOfStage(ProductionStage.toCut), 1);
    expect(s.countOfStage(ProductionStage.toWeld), 1);
    expect(s.countOfStage(ProductionStage.toPaint), 1);
    expect(s.copyWith(stage: () => ProductionStage.toWeld).visible.map((e) => e.id), ['3']);
    // the stage is ignored under another status
    expect(base.copyWith(stage: () => ProductionStage.toWeld).visible.length, 5);
  });

  test('"جديد" = created after the last visit and not opened yet; badge adds awaiting', () {
    final s = base.copyWith(newSince: () => DateTime(2026, 12, 11));
    expect(orders.where(s.isNew).map((e) => e.id), ['1', '2', '3']);
    final opened = s.copyWith(opened: {'2'});
    expect(opened.newCount, 2);
    expect(opened.attentionCount, 2); // 1 (new + awaiting) and 3
    expect(base.newCount, 0); // no last visit known → nothing new
  });
}
