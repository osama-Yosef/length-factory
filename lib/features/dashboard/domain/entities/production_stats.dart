import 'package:equatable/equatable.dart';

/// `stats/production` (server-maintained): orders in the factory queue and whether
/// the queue is past the delivery settings' capacity.
class ProductionStats extends Equatable {
  final int openOrders;
  final bool overCapacity;

  const ProductionStats({this.openOrders = 0, this.overCapacity = false});

  factory ProductionStats.fromMap(Map<String, dynamic>? m) => ProductionStats(
        openOrders: ((m?['openOrders'] as num?)?.toInt() ?? 0).clamp(0, 1 << 31),
        overCapacity: m?['overCapacity'] == true,
      );

  @override
  List<Object?> get props => [openOrders, overCapacity];
}
