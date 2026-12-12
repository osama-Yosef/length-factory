import 'package:equatable/equatable.dart';

import '../../../../core/constants/app_constants.dart';

/// A color snapshot on an order line (name + hex + surcharge at order time).
class ColorSnapshot extends Equatable {
  final String id;
  final String name;
  final String hex;
  final int surchargeCents;

  const ColorSnapshot({required this.id, required this.name, required this.hex, this.surchargeCents = 0});

  @override
  List<Object?> get props => [id, name, hex, surchargeCents];
}

/// A thickness snapshot on an order line.
class ThicknessSnapshot extends Equatable {
  final String id;
  final String label;
  final int priceCents;

  const ThicknessSnapshot({required this.id, required this.label, this.priceCents = 0});

  @override
  List<Object?> get props => [id, label, priceCents];
}

/// One model inside a bundle line.
class BundleItemSnapshot extends Equatable {
  final String modelId;
  final String modelName;
  final ThicknessSnapshot thickness;
  final ColorSnapshot bodyColor;
  final ColorSnapshot accessoryColor;
  final int quantity;

  const BundleItemSnapshot({
    required this.modelId,
    required this.modelName,
    required this.thickness,
    required this.bodyColor,
    required this.accessoryColor,
    required this.quantity,
  });

  @override
  List<Object?> get props => [modelId, thickness, bodyColor, accessoryColor, quantity];
}

/// A single line item inside an order — a *snapshot* taken at order time, so
/// history stays correct even if the model or its prices change later.
///
/// v2 lines (website orders) carry thickness, both colors and cents prices.
/// Legacy lines (old app orders) only have product name, image and a double price;
/// for those the v2 fields are null.
class OrderItemEntity extends Equatable {
  final String productId; // v2: modelId (empty for bundle lines)
  final String productName; // v2: modelName (or offer title for bundles)
  final String productImage; // legacy URL, or v2 image publicId
  final double unitPrice; // EGP, for display; v2 = unitPriceCents / 100
  final int quantity;

  // ── v2 fields (null on legacy lines) ──
  final String? lineId;
  final String kind; // 'model' | 'bundle'
  final ThicknessSnapshot? thickness;
  final ColorSnapshot? bodyColor;
  final ColorSnapshot? accessoryColor;
  final int? unitPriceCents;
  final int? discountCents;
  final int? lineTotalCents;
  final List<BundleItemSnapshot> bundleItems;
  final String? offerTitle;
  final String? note;

  const OrderItemEntity({
    required this.productId,
    required this.productName,
    required this.productImage,
    required this.unitPrice,
    required this.quantity,
    this.lineId,
    this.kind = 'model',
    this.thickness,
    this.bodyColor,
    this.accessoryColor,
    this.unitPriceCents,
    this.discountCents,
    this.lineTotalCents,
    this.bundleItems = const [],
    this.offerTitle,
    this.note,
  });

  bool get isBundle => kind == 'bundle';
  bool get hasOptions => thickness != null && bodyColor != null && accessoryColor != null;

  /// Line total in EGP: the server value for v2 lines, price × quantity for legacy.
  double get lineTotal => lineTotalCents != null ? lineTotalCents! / 100 : unitPrice * quantity;

  @override
  List<Object?> get props => [
        productId,
        productName,
        unitPrice,
        quantity,
        lineId,
        kind,
        thickness,
        bodyColor,
        accessoryColor,
        unitPriceCents,
        lineTotalCents,
        bundleItems,
        note,
      ];
}

/// Who did a production step and when (`production.cutBy` etc.).
class ProductionProgress extends Equatable {
  final DateTime? cutAt;
  final DateTime? weldedAt;
  final DateTime? paintedAt;
  final String? cutBy;
  final String? weldedBy;
  final String? paintedBy;

  const ProductionProgress({this.cutAt, this.weldedAt, this.paintedAt, this.cutBy, this.weldedBy, this.paintedBy});

  static const empty = ProductionProgress();

  /// Next step to record: 'cut' → 'weld' → 'paint', or null when all are done.
  String? get nextStep => cutAt == null
      ? 'cut'
      : weldedAt == null
          ? 'weld'
          : paintedAt == null
              ? 'paint'
              : null;

  @override
  List<Object?> get props => [cutAt, weldedAt, paintedAt, cutBy, weldedBy, paintedBy];
}

class OrderEntity extends Equatable {
  final String id;
  final String orderNumber; // short human-friendly number
  final String customerId;
  final String customerName;
  final String customerPhone;
  final List<OrderItemEntity> items;
  final double totalPrice; // EGP for display; v2 = totalCents / 100
  final String status; // OrderStatus
  final String paymentStatus; // PaymentStatus (legacy only; v2 derives it from the balance)
  final String? workerNote; // visible to Admin & Worker only
  final String? customerNote; // optional note written at checkout
  final DateTime createdAt;
  final DateTime? completedAt;

  // ── v2 fields ──
  final int? subtotalCents;
  final int? discountCents;
  final int? totalCents;
  final ProductionProgress production;
  final int? estimatedDays;
  final DateTime? estimatedReadyDate;
  final String? rejectionReason;
  final String? cancelReason;
  final bool legacy;

  const OrderEntity({
    required this.id,
    required this.orderNumber,
    required this.customerId,
    required this.customerName,
    required this.customerPhone,
    required this.items,
    required this.totalPrice,
    this.status = OrderStatus.pending,
    this.paymentStatus = PaymentStatus.unpaid,
    this.workerNote,
    this.customerNote,
    required this.createdAt,
    this.completedAt,
    this.subtotalCents,
    this.discountCents,
    this.totalCents,
    this.production = ProductionProgress.empty,
    this.estimatedDays,
    this.estimatedReadyDate,
    this.rejectionReason,
    this.cancelReason,
    this.legacy = false,
  });

  int get totalItemsCount => items.fold(0, (sum, item) => sum + item.quantity);

  // Status helpers accept both the v2 and the legacy names.
  bool get isPending => status == OrderStatus.awaitingApproval || status == OrderStatus.pending;
  bool get isPreparing => status == OrderStatus.inProduction || status == OrderStatus.preparing;
  bool get isReady => status == OrderStatus.ready;
  bool get isCompleted => status == OrderStatus.delivered || status == OrderStatus.completed;
  bool get isCancelled => status == OrderStatus.cancelled;
  bool get isRejected => status == OrderStatus.rejected;
  bool get isActive => isPending || isPreparing || isReady;
  bool get hasWorkerNote => workerNote != null && workerNote!.trim().isNotEmpty;
  bool get hasCustomerNote => customerNote != null && customerNote!.trim().isNotEmpty;

  /// Allowed next statuses from the current one.
  List<String> get nextStatuses => OrderStatusFlow.next(status);

  @override
  List<Object?> get props => [
        id,
        orderNumber,
        customerId,
        items,
        totalPrice,
        status,
        paymentStatus,
        workerNote,
        customerNote,
        completedAt,
        totalCents,
        production,
        estimatedDays,
        rejectionReason,
        cancelReason,
        legacy,
      ];
}

/// Business rules for order status transitions
/// (mirrors packages/shared/src/status.ts; the server enforces them).
class OrderStatusFlow {
  OrderStatusFlow._();

  static List<String> next(String status) {
    switch (status) {
      // v2
      case OrderStatus.awaitingApproval:
        return const [OrderStatus.inProduction, OrderStatus.rejected, OrderStatus.cancelled];
      case OrderStatus.inProduction:
        return const [OrderStatus.ready, OrderStatus.cancelled];
      case OrderStatus.ready:
        return const [OrderStatus.delivered, OrderStatus.cancelled];
      // legacy (read-only history)
      case OrderStatus.pending:
        return const [OrderStatus.preparing, OrderStatus.cancelled];
      case OrderStatus.preparing:
        return const [OrderStatus.completed, OrderStatus.pending, OrderStatus.cancelled];
      default:
        return const [];
    }
  }

  static bool canMove(String from, String to) => next(from).contains(to);
}
