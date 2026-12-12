import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/features/orders/domain/entities/order_entity.dart';
import 'package:length_factory/features/orders/domain/whatsapp_message.dart';

const black = ColorSnapshot(id: 'black', name: 'أسود مطفي', hex: '#1C1C1E');
const silver = ColorSnapshot(id: 'silver', name: 'فضي', hex: '#C0C4CA');

final order = OrderEntity(
  id: 'o1',
  orderNumber: 'LF-1004',
  customerId: 'c1',
  customerName: 'ورشة بوب',
  customerPhone: '01000000004',
  createdAt: DateTime(2026, 12, 12),
  estimatedReadyDate: DateTime(2026, 12, 17),
  totalPrice: 1110,
  totalCents: 111000,
  customerNote: 'التسليم الصبح',
  items: const [
    OrderItemEntity(
      productId: 'tolo-saqet',
      productName: 'طوله ساقط',
      productImage: '',
      unitPrice: 555,
      quantity: 2,
      thickness: ThicknessSnapshot(id: 't15', label: '1.5 مم', priceCents: 52000),
      bodyColor: black,
      accessoryColor: silver,
      unitPriceCents: 55500,
      lineTotalCents: 111000,
      note: 'بدون شعار',
    ),
  ],
);

void main() {
  test('with prices: exactly the template', () {
    expect(
      WhatsAppMessage.build(order, withPrices: true),
      '🧾 طلب رقم LF-1004\n'
      '👤 ورشة بوب — 01000000004\n'
      '📅 12/12/2026  |  ⏱️ تسليم متوقع: 17/12/2026\n'
      '\n'
      '▫️ طوله ساقط — 1.5 مم\n'
      '   جسم: أسود مطفي | كماليات: فضي\n'
      '   الكمية: 2\n'
      '   💰 555 × 2 = 1,110\n'
      '   📝 بدون شعار\n'
      '\n'
      '💰 الإجمالي: 1,110 ج.م\n'
      '📝 ملاحظات: التسليم الصبح',
    );
  });

  test('without prices: drops every 💰 line and nothing else', () {
    final withP = WhatsAppMessage.build(order, withPrices: true).split('\n');
    final noP = WhatsAppMessage.build(order, withPrices: false);
    expect(noP, isNot(contains('💰')));
    expect(noP.split('\n'), withP.where((l) => !l.contains('💰')).toList());
  });

  test('bundle lines list every model in the bundle', () {
    final bundle = OrderEntity(
      id: 'o2',
      orderNumber: 'LF-1005',
      customerId: 'c1',
      customerName: 'منى',
      customerPhone: '010',
      createdAt: DateTime(2026, 12, 12),
      totalPrice: 900,
      totalCents: 90000,
      items: const [
        OrderItemEntity(
          productId: '',
          productName: 'باكدج',
          productImage: '',
          unitPrice: 900,
          quantity: 1,
          kind: 'bundle',
          offerTitle: 'عرض الاتنين',
          unitPriceCents: 90000,
          lineTotalCents: 90000,
          bundleItems: [
            BundleItemSnapshot(
                modelId: 'a',
                modelName: 'طوله ساقط',
                thickness: ThicknessSnapshot(id: 't1', label: '1 مم'),
                bodyColor: black,
                accessoryColor: silver,
                quantity: 1),
            BundleItemSnapshot(
                modelId: 'b',
                modelName: 'مدوّرة',
                thickness: ThicknessSnapshot(id: 't2', label: '2 مم'),
                bodyColor: silver,
                accessoryColor: black,
                quantity: 1),
          ],
        ),
      ],
    );
    final m = WhatsAppMessage.build(bundle, withPrices: true);
    expect(m, contains('▫️ عرض الاتنين (باكدج)'));
    expect(m, contains('   • طوله ساقط — 1 مم'));
    expect(m, contains('   • مدوّرة — 2 مم'));
    expect(m, isNot(contains('تسليم متوقع'))); // no estimate yet
    expect(m, contains('💰 900 × 1 = 900'));
  });

  test('the link encodes the whole message', () {
    final uri = WhatsAppMessage.link(order, withPrices: false);
    expect(uri.toString(), startsWith('https://wa.me/?text='));
    expect(Uri.decodeComponent(uri.toString().substring('https://wa.me/?text='.length)),
        WhatsAppMessage.build(order, withPrices: false));
  });
}
