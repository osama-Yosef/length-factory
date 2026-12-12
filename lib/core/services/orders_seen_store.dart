import 'package:shared_preferences/shared_preferences.dart';

/// T111 — Remembers on this device when the admin last opened the orders list,
/// so orders that arrived since then get a "جديد" badge.
class OrdersSeenStore {
  static const _key = 'admin_orders_last_seen_ms';

  Future<DateTime?> lastSeen() async {
    final ms = (await SharedPreferences.getInstance()).getInt(_key);
    return ms == null ? null : DateTime.fromMillisecondsSinceEpoch(ms);
  }

  Future<void> markSeen(DateTime at) async =>
      (await SharedPreferences.getInstance()).setInt(_key, at.millisecondsSinceEpoch);
}
