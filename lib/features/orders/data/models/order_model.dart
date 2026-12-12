import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../../core/constants/app_constants.dart';
import '../../domain/entities/order_entity.dart';

Map<String, dynamic> _map(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
int? _int(Object? v) => v is num ? v.toInt() : null;
DateTime? _date(Object? v) => v is Timestamp ? v.toDate() : (v is DateTime ? v : null);

ColorSnapshot? _color(Object? v) {
  final m = _map(v);
  if (m.isEmpty) return null;
  return ColorSnapshot(
    id: m['id'] as String? ?? '',
    name: m['name'] as String? ?? '',
    hex: m['hex'] as String? ?? '',
    surchargeCents: _int(m['surchargeCents']) ?? 0,
  );
}

ThicknessSnapshot? _thickness(Object? v) {
  final m = _map(v);
  if (m.isEmpty) return null;
  return ThicknessSnapshot(
    id: m['id'] as String? ?? '',
    label: m['label'] as String? ?? '',
    priceCents: _int(m['priceCents']) ?? 0,
  );
}

class OrderItemModel extends OrderItemEntity {
  const OrderItemModel({
    required super.productId,
    required super.productName,
    required super.productImage,
    required super.unitPrice,
    required super.quantity,
    super.lineId,
    super.kind,
    super.thickness,
    super.bodyColor,
    super.accessoryColor,
    super.unitPriceCents,
    super.discountCents,
    super.lineTotalCents,
    super.bundleItems,
    super.offerTitle,
    super.note,
  });

  /// Legacy `items[]` entry (old app): double prices, no options.
  factory OrderItemModel.fromMap(Map<String, dynamic> map) {
    return OrderItemModel(
      productId: map['productId'] as String? ?? '',
      productName: map['productName'] as String? ?? '',
      productImage: map['productImage'] as String? ?? '',
      unitPrice: (map['unitPrice'] as num?)?.toDouble() ?? 0,
      quantity: (map['quantity'] as num?)?.toInt() ?? 0,
    );
  }

  /// v2 `lines[]` entry (website orders and migrated legacy orders).
  factory OrderItemModel.fromLine(Map<String, dynamic> m) {
    final unitCents = _int(m['unitPriceCents']) ?? 0;
    final offer = _map(m['offer']);
    final bundleItems = (m['bundleItems'] as List<dynamic>? ?? const [])
        .map((e) => _map(e))
        .map(
          (b) => BundleItemSnapshot(
            modelId: b['modelId'] as String? ?? '',
            modelName: b['modelName'] as String? ?? '',
            thickness: _thickness(b['thickness']) ?? const ThicknessSnapshot(id: '', label: ''),
            bodyColor: _color(b['bodyColor']) ?? const ColorSnapshot(id: '', name: '', hex: ''),
            accessoryColor: _color(b['accessoryColor']) ?? const ColorSnapshot(id: '', name: '', hex: ''),
            quantity: _int(b['quantity']) ?? 0,
          ),
        )
        .toList();
    final kind = m['kind'] as String? ?? 'model';
    return OrderItemModel(
      productId: m['modelId'] as String? ?? '',
      productName: kind == 'bundle' ? (offer['title'] as String? ?? 'باكدج') : (m['modelName'] as String? ?? ''),
      productImage: m['imagePublicId'] as String? ?? m['legacyImageUrl'] as String? ?? '',
      unitPrice: unitCents / 100,
      quantity: _int(m['quantity']) ?? 0,
      lineId: m['lineId'] as String?,
      kind: kind,
      thickness: _thickness(m['thickness']),
      bodyColor: _color(m['bodyColor']),
      accessoryColor: _color(m['accessoryColor']),
      unitPriceCents: unitCents,
      discountCents: _int(m['discountCents']),
      lineTotalCents: _int(m['lineTotalCents']),
      bundleItems: bundleItems,
      offerTitle: offer['title'] as String?,
      note: m['note'] as String?,
    );
  }

  factory OrderItemModel.fromEntity(OrderItemEntity e) => OrderItemModel(
        productId: e.productId,
        productName: e.productName,
        productImage: e.productImage,
        unitPrice: e.unitPrice,
        quantity: e.quantity,
        lineId: e.lineId,
        kind: e.kind,
        thickness: e.thickness,
        bodyColor: e.bodyColor,
        accessoryColor: e.accessoryColor,
        unitPriceCents: e.unitPriceCents,
        discountCents: e.discountCents,
        lineTotalCents: e.lineTotalCents,
        bundleItems: e.bundleItems,
        offerTitle: e.offerTitle,
        note: e.note,
      );

  /// Legacy shape. v2 orders are written only by Cloud Functions (placeOrder).
  Map<String, dynamic> toMap() => {
        'productId': productId,
        'productName': productName,
        'productImage': productImage,
        'unitPrice': unitPrice,
        'quantity': quantity,
      };
}

class OrderModel extends OrderEntity {
  const OrderModel({
    required super.id,
    required super.orderNumber,
    required super.customerId,
    required super.customerName,
    required super.customerPhone,
    required super.items,
    required super.totalPrice,
    super.status,
    super.paymentStatus,
    super.workerNote,
    super.customerNote,
    required super.createdAt,
    super.completedAt,
    super.subtotalCents,
    super.discountCents,
    super.totalCents,
    super.production,
    super.estimatedDays,
    super.estimatedReadyDate,
    super.rejectionReason,
    super.cancelReason,
    super.legacy,
  });

  /// Reads both schemas:
  ///  - v2 (`lines`, `*Cents`, `production`) — website orders and migrated ones;
  ///  - legacy (`items`, `totalPrice` double) — documents not yet migrated.
  factory OrderModel.fromMap(Map<String, dynamic> map, String documentId) {
    final hasLines = map['lines'] is List;
    final items = hasLines
        ? (map['lines'] as List<dynamic>).map((e) => OrderItemModel.fromLine(_map(e))).toList()
        : (map['items'] as List<dynamic>? ?? const []).map((e) => OrderItemModel.fromMap(_map(e))).toList();

    final totalCents = _int(map['totalCents']);
    final production = _map(map['production']);
    String? byName(Object? v) => _map(v)['name'] as String?;

    return OrderModel(
      id: documentId,
      orderNumber: map['orderNumber'] as String? ?? (documentId.length >= 6 ? documentId.substring(0, 6) : documentId),
      customerId: map['customerId'] as String? ?? '',
      customerName: map['customerName'] as String? ?? '',
      customerPhone: map['customerPhone'] as String? ?? map['phone'] as String? ?? '',
      items: items,
      totalPrice: totalCents != null ? totalCents / 100 : (map['totalPrice'] as num?)?.toDouble() ?? 0,
      status: map['status'] as String? ?? OrderStatus.pending,
      paymentStatus: map['paymentStatus'] as String? ?? PaymentStatus.unpaid,
      workerNote: map['workerNote'] as String?,
      customerNote: map['customerNote'] as String?,
      createdAt: _date(map['createdAt']) ?? DateTime.now(),
      completedAt: _date(map['deliveredAt']) ?? _date(map['completedAt']),
      subtotalCents: _int(map['subtotalCents']),
      discountCents: _int(map['discountCents']),
      totalCents: totalCents,
      production: ProductionProgress(
        cutAt: _date(production['cutAt']),
        weldedAt: _date(production['weldedAt']),
        paintedAt: _date(production['paintedAt']),
        cutBy: byName(production['cutBy']),
        weldedBy: byName(production['weldedBy']),
        paintedBy: byName(production['paintedBy']),
      ),
      estimatedDays: _int(map['estimatedDays']),
      estimatedReadyDate: _date(map['estimatedReadyDate']),
      rejectionReason: map['rejectionReason'] as String?,
      cancelReason: map['cancelReason'] as String?,
      legacy: map['legacy'] == true || !hasLines,
    );
  }

  factory OrderModel.fromEntity(OrderEntity e, {String? id}) => OrderModel(
        id: id ?? e.id,
        orderNumber: e.orderNumber,
        customerId: e.customerId,
        customerName: e.customerName,
        customerPhone: e.customerPhone,
        items: e.items,
        totalPrice: e.totalPrice,
        status: e.status,
        paymentStatus: e.paymentStatus,
        workerNote: e.workerNote,
        customerNote: e.customerNote,
        createdAt: e.createdAt,
        completedAt: e.completedAt,
        subtotalCents: e.subtotalCents,
        discountCents: e.discountCents,
        totalCents: e.totalCents,
        production: e.production,
        estimatedDays: e.estimatedDays,
        estimatedReadyDate: e.estimatedReadyDate,
        rejectionReason: e.rejectionReason,
        cancelReason: e.cancelReason,
        legacy: e.legacy,
      );

  /// Legacy shape, kept for the old app screens until they are replaced (T121).
  /// The new rules reject client-written orders; v2 orders go through `placeOrder`.
  Map<String, dynamic> toMap() {
    return {
      'orderNumber': orderNumber,
      'customerId': customerId,
      'customerName': customerName,
      'phone': customerPhone,
      'items': items.map((e) => OrderItemModel.fromEntity(e).toMap()).toList(),
      'totalPrice': totalPrice,
      'status': status,
      'paymentStatus': paymentStatus,
      'workerNote': workerNote,
      'customerNote': customerNote,
      'createdAt': Timestamp.fromDate(createdAt),
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
    };
  }
}
