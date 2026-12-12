import 'package:equatable/equatable.dart';

/// T081 — The factory's view of an order: `productionOrders/{orderId}`.
/// A price-free copy written only by Cloud Functions (no prices, phone or customerId).

/// The three steps, in order (packages/shared/src/status.ts → PRODUCTION_STEPS).
enum ProductionStep {
  cut('cut', 'تم التقطيع', 'التقطيع'),
  weld('weld', 'تم اللحام', 'اللحام'),
  paint('paint', 'تم الرش', 'الرش');

  final String wire;
  final String doneLabel;
  final String stageLabel;
  const ProductionStep(this.wire, this.doneLabel, this.stageLabel);

  static ProductionStep? fromWire(Object? v) {
    for (final s in values) {
      if (s.wire == v) return s;
    }
    return null;
  }
}

class ProductionSwatch extends Equatable {
  final String name;
  final String hex;
  const ProductionSwatch({required this.name, required this.hex});

  @override
  List<Object?> get props => [name, hex];
}

class ProductionLine extends Equatable {
  final String modelName;
  final String thicknessLabel;
  final ProductionSwatch bodyColor;
  final ProductionSwatch accessoryColor;
  final int quantity;
  final String? note;

  const ProductionLine({
    required this.modelName,
    required this.thicknessLabel,
    required this.bodyColor,
    required this.accessoryColor,
    required this.quantity,
    this.note,
  });

  @override
  List<Object?> get props => [modelName, thicknessLabel, bodyColor, accessoryColor, quantity, note];
}

/// Who recorded a step and when.
class StepRecord extends Equatable {
  final DateTime at;
  final String byUid;
  final String byName;
  const StepRecord({required this.at, required this.byUid, required this.byName});

  @override
  List<Object?> get props => [at, byUid, byName];
}

class ProductionOrderEntity extends Equatable {
  final String id; // = orderId
  final String orderNumber;
  final String customerName;
  final List<ProductionLine> lines;
  final String? customerNote;
  final String? workerNote;
  final DateTime queuedAt;
  final Map<ProductionStep, StepRecord> steps;
  final ProductionStep? lastStep;

  const ProductionOrderEntity({
    required this.id,
    required this.orderNumber,
    required this.customerName,
    required this.lines,
    required this.queuedAt,
    this.customerNote,
    this.workerNote,
    this.steps = const {},
    this.lastStep,
  });

  /// The next step to record (null once painted — the order then leaves the queue).
  ProductionStep? get nextStep {
    for (final s in ProductionStep.values) {
      if (!steps.containsKey(s)) return s;
    }
    return null;
  }

  bool isDone(ProductionStep s) => steps.containsKey(s);

  int get totalPieces => lines.fold(0, (sum, l) => sum + l.quantity);

  bool get hasWorkerNote => workerNote != null && workerNote!.trim().isNotEmpty;
  bool get hasCustomerNote => customerNote != null && customerNote!.trim().isNotEmpty;

  @override
  List<Object?> get props =>
      [id, orderNumber, customerName, lines, customerNote, workerNote, queuedAt, steps, lastStep];
}

/// One emission of the live queue. [fromCache] is true while Firestore cannot reach the
/// server: the screen then shows an offline banner and disables the step buttons.
class ProductionQueueSnapshot extends Equatable {
  final List<ProductionOrderEntity> orders;
  final bool fromCache;
  const ProductionQueueSnapshot(this.orders, {this.fromCache = false});

  @override
  List<Object?> get props => [orders, fromCache];
}
