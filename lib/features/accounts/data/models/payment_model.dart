import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/payment_entity.dart';

class PaymentModel extends PaymentEntity {
  const PaymentModel({
    required super.id,
    required super.customerId,
    required super.amount,
    required super.date,
    required super.adminId,
    required super.adminName,
    super.notes,
  });

  factory PaymentModel.fromMap(Map<String, dynamic> map, String documentId) {
    return PaymentModel(
      id: documentId,
      customerId: map['customerId'] as String? ?? '',
      amount: (map['amount'] as num?)?.toDouble() ?? 0,
      date: (map['date'] as Timestamp?)?.toDate() ?? DateTime.now(),
      adminId: map['adminId'] as String? ?? '',
      adminName: map['adminName'] as String? ?? '',
      notes: map['notes'] as String?,
    );
  }

  /// A `ledger` entry of type `payment` (amountCents is negative there).
  factory PaymentModel.fromLedger(Map<String, dynamic> map, String documentId) {
    final actor = map['actor'] is Map ? map['actor'] as Map : const {};
    return PaymentModel(
      id: documentId,
      customerId: map['customerId'] as String? ?? '',
      amount: -((map['amountCents'] as num?) ?? 0) / 100,
      date: (map['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      adminId: actor['uid'] as String? ?? '',
      adminName: actor['name'] as String? ?? '',
      notes: map['note'] as String?,
    );
  }

  Map<String, dynamic> toMap() => {
        'customerId': customerId,
        'amount': amount,
        'date': Timestamp.fromDate(date),
        'adminId': adminId,
        'adminName': adminName,
        'notes': notes,
      };
}
