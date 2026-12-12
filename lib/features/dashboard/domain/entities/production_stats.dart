import 'package:equatable/equatable.dart';

/// `publicConfig/delivery`: orders in the factory queue and whether the queue needs
/// more than `maxDays` (same rule as packages/shared/src/delivery.ts `isOverCapacity`).
class ProductionStats extends Equatable {
  final int openOrders;
  final bool overCapacity;

  const ProductionStats({this.openOrders = 0, this.overCapacity = false});

  factory ProductionStats.fromMap(Map<String, dynamic>? m) => ProductionStats(
        openOrders: ((m?['openOrders'] as num?)?.toInt() ?? 0).clamp(0, 1 << 31),
        overCapacity: _over(m),
      );

  static bool _over(Map<String, dynamic>? m) {
    final open = (m?['openOrders'] as num?)?.toInt() ?? 0;
    final base = (m?['baseDays'] as num?)?.toInt() ?? 3;
    final max = (m?['maxDays'] as num?)?.toInt() ?? 8;
    final per = (m?['ordersPerExtraDay'] as num?)?.toInt() ?? 5;
    return base + open ~/ (per < 1 ? 1 : per) > max;
  }

  @override
  List<Object?> get props => [openOrders, overCapacity];
}
