import 'package:intl/intl.dart';

import 'entities/order_entity.dart';

/// T112 — The order as a WhatsApp message (contracts/website-ui.md → "تنسيق رسالة الواتساب",
/// FR-027). The copy without prices drops every 💰 line (for the factory or a driver).
class WhatsAppMessage {
  WhatsAppMessage._();

  static final _num = NumberFormat('#,##0.##', 'en');

  /// dd/MM/yyyy with Latin digits (no locale data needed).
  static String _d(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

  static String _money(int cents) => _num.format(cents / 100);
  static String _moneyD(double v) => _num.format(v);

  static String build(OrderEntity o, {required bool withPrices}) {
    final b = StringBuffer()
      ..writeln('🧾 طلب رقم ${o.orderNumber}')
      ..writeln('👤 ${o.customerName} — ${o.customerPhone}')
      ..writeln(o.estimatedReadyDate != null
          ? '📅 ${_d(o.createdAt)}  |  ⏱️ تسليم متوقع: ${_d(o.estimatedReadyDate!)}'
          : '📅 ${_d(o.createdAt)}');

    for (final l in o.items) {
      b.writeln();
      if (l.isBundle) {
        b.writeln('▫️ ${l.offerTitle ?? l.productName} (باكدج)');
        for (final i in l.bundleItems) {
          b
            ..writeln('   • ${i.modelName} — ${i.thickness.label}')
            ..writeln('     جسم: ${i.bodyColor.name} | كماليات: ${i.accessoryColor.name} | ×${i.quantity}');
        }
      } else if (l.hasOptions) {
        b
          ..writeln('▫️ ${l.productName} — ${l.thickness!.label}')
          ..writeln('   جسم: ${l.bodyColor!.name} | كماليات: ${l.accessoryColor!.name}');
      } else {
        b.writeln('▫️ ${l.productName}'); // legacy line
      }
      b.writeln('   الكمية: ${l.quantity}');
      if (withPrices) {
        final unit = l.unitPriceCents != null ? _money(l.unitPriceCents!) : _moneyD(l.unitPrice);
        final total = l.lineTotalCents != null ? _money(l.lineTotalCents!) : _moneyD(l.lineTotal);
        b.writeln('   💰 $unit × ${l.quantity} = $total');
      }
      final note = l.note?.trim();
      if (note != null && note.isNotEmpty) b.writeln('   📝 $note');
    }

    b.writeln();
    if (withPrices) {
      final total = o.totalCents != null ? _money(o.totalCents!) : _moneyD(o.totalPrice);
      b.writeln('💰 الإجمالي: $total ج.م');
    }
    if (o.hasCustomerNote) b.writeln('📝 ملاحظات: ${o.customerNote!.trim()}');
    return b.toString().trimRight();
  }

  /// `https://wa.me/?text=…` — WhatsApp asks which chat to send it to.
  static Uri link(OrderEntity o, {required bool withPrices}) =>
      Uri.parse('https://wa.me/?text=${Uri.encodeComponent(build(o, withPrices: withPrices))}');
}
