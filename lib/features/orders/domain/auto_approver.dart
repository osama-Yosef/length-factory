import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

import '../../../core/services/operations_client.dart';

/// T136 — Auto-approval of verified customers' orders while the admin app is open
/// (Spark plan: no server trigger; owner's decision 2026-12-12).
///
/// Watches `awaiting_approval` orders. For an order of an active, verified customer it
/// runs `approveOrder` with `auto: true`, which prices from the catalog inside one
/// transaction and refuses with PRICE_CHANGED when the total differs from what the
/// customer saw — those (and any other failure) stay for the admin to decide.
/// Each order is tried once per app run; two open admin apps are safe because the
/// transaction re-checks the status.
class AutoApprover {
  final FirebaseFirestore _db;
  final OperationsClient _ops;
  final Set<String> _tried = {};
  StreamSubscription<QuerySnapshot<Map<String, dynamic>>>? _sub;
  Future<void> _queue = Future.value();

  AutoApprover(this._db, this._ops);

  bool get isRunning => _sub != null;

  void start() {
    _sub ??= _db
        .collection('orders')
        .where('status', isEqualTo: 'awaiting_approval')
        .snapshots()
        .listen(_onOrders, onError: (Object e) => debugPrint('AutoApprover: $e'));
  }

  Future<void> stop() async {
    await _sub?.cancel();
    _sub = null;
  }

  /// Completes when every order seen so far has been tried (for tests).
  Future<void> get idle => _queue;

  void _onOrders(QuerySnapshot<Map<String, dynamic>> snap) {
    for (final doc in snap.docs) {
      if (!_tried.add(doc.id)) continue;
      _queue = _queue.then((_) => _tryApprove(doc.id, doc.data()));
    }
  }

  Future<void> _tryApprove(String orderId, Map<String, dynamic> order) async {
    try {
      final customerId = order['customerId'] as String?;
      if (customerId == null) return;
      final customer = (await _db.doc('users/$customerId').get()).data();
      if (customer == null || customer['verified'] != true || customer['isActive'] != true) return;
      final r = await _ops.call('approveOrder', {'orderId': orderId, 'auto': true}, (d) => d);
      r.fold((f) => debugPrint('AutoApprover: $orderId left for the admin (${f.message})'), (_) {});
    } catch (e) {
      debugPrint('AutoApprover: $orderId failed: $e');
    }
  }
}
