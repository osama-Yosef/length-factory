import 'package:equatable/equatable.dart';

/// One line of a customer's account history (`ledger/{id}`, immutable).
/// [amountCents] > 0 increases the debt, < 0 decreases it.
class LedgerEntryEntity extends Equatable {
  final String id;
  final String type; // order_charge | payment | adjustment | order_reversal
  final int amountCents;
  final int balanceAfterCents;
  final DateTime date;
  final String actorName;
  final String actorRole;
  final String? reason;
  final String? note;
  final String? orderId;

  const LedgerEntryEntity({
    required this.id,
    required this.type,
    required this.amountCents,
    required this.balanceAfterCents,
    required this.date,
    this.actorName = '',
    this.actorRole = '',
    this.reason,
    this.note,
    this.orderId,
  });

  static const labels = {
    'order_charge': 'طلب',
    'payment': 'دفعة',
    'adjustment': 'تسوية',
    'order_reversal': 'إلغاء طلب',
  };

  String get label => labels[type] ?? type;

  @override
  List<Object?> get props => [id, type, amountCents, balanceAfterCents, date, actorName, reason, note, orderId];
}
