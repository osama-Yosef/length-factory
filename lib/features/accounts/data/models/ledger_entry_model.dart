import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/ledger_entry_entity.dart';

class LedgerEntryModel {
  LedgerEntryModel._();

  static LedgerEntryEntity fromMap(Map<String, dynamic> m, String id) {
    final actor = m['actor'] is Map ? m['actor'] as Map : const {};
    return LedgerEntryEntity(
      id: id,
      type: m['type'] as String? ?? '',
      amountCents: (m['amountCents'] as num?)?.toInt() ?? 0,
      balanceAfterCents: (m['balanceAfterCents'] as num?)?.toInt() ?? 0,
      // Pending server timestamp (just written) → now.
      date: (m['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      actorName: actor['name'] as String? ?? '',
      actorRole: actor['role'] as String? ?? '',
      reason: m['reason'] as String?,
      note: m['note'] as String?,
      orderId: m['orderId'] as String?,
    );
  }
}
