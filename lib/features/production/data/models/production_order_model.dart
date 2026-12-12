import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/production_order_entity.dart';

/// T082 — Reads a `productionOrders` document (see data-model.md → productionOrders).
class ProductionOrderModel {
  ProductionOrderModel._();

  static const _stepFields = {
    ProductionStep.cut: ('cutAt', 'cutBy'),
    ProductionStep.weld: ('weldedAt', 'weldedBy'),
    ProductionStep.paint: ('paintedAt', 'paintedBy'),
  };

  static ProductionOrderEntity fromDoc(DocumentSnapshot<Map<String, dynamic>> doc) {
    final d = doc.data() ?? const <String, dynamic>{};
    final production = (d['production'] as Map?)?.cast<String, dynamic>() ?? const {};

    final steps = <ProductionStep, StepRecord>{};
    for (final entry in _stepFields.entries) {
      final at = _date(production[entry.value.$1]);
      if (at == null) continue;
      final by = (production[entry.value.$2] as Map?) ?? const {};
      steps[entry.key] = StepRecord(at: at, byUid: '${by['uid'] ?? ''}', byName: '${by['name'] ?? ''}');
    }

    return ProductionOrderEntity(
      id: doc.id,
      orderNumber: '${d['orderNumber'] ?? ''}',
      customerName: '${d['customerName'] ?? ''}',
      lines: [
        for (final raw in (d['lines'] as List?) ?? const [])
          if (raw is Map) _line(raw.cast<String, dynamic>()),
      ],
      customerNote: _text(d['customerNote']),
      workerNote: _text(d['workerNote']),
      // A pending server timestamp is null on the first local snapshot.
      queuedAt: _date(d['queuedAt']) ?? DateTime.now(),
      steps: steps,
      lastStep: ProductionStep.fromWire((d['lastStep'] as Map?)?['step']),
    );
  }

  static ProductionLine _line(Map<String, dynamic> m) => ProductionLine(
        modelName: '${m['modelName'] ?? ''}',
        thicknessLabel: '${m['thicknessLabel'] ?? ''}',
        bodyColor: _swatch(m['bodyColor']),
        accessoryColor: _swatch(m['accessoryColor']),
        quantity: (m['quantity'] as num?)?.toInt() ?? 0,
        note: _text(m['note']),
      );

  static ProductionSwatch _swatch(Object? v) {
    final m = v is Map ? v : const {};
    return ProductionSwatch(name: '${m['name'] ?? ''}', hex: '${m['hex'] ?? ''}');
  }

  static DateTime? _date(Object? v) => switch (v) {
        Timestamp t => t.toDate(),
        DateTime d => d,
        _ => null,
      };

  static String? _text(Object? v) {
    final s = v?.toString().trim();
    return (s == null || s.isEmpty) ? null : s;
  }
}
