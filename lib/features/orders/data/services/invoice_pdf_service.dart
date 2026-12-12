import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/utils/format_utils.dart';
import '../../domain/entities/order_entity.dart';

/// What to print: the priced invoice for the customer, or the price-free
/// work order ("أمر شغل") for the factory floor (T114).
enum OrderDocument {
  invoice('فاتورة', 'invoice'),
  workOrder('أمر شغل', 'work-order');

  final String label;
  final String fileSlug;
  const OrderDocument(this.label, this.fileSlug);
}

/// One printable row: a model line, or one model inside a bundle.
class _PrintRow {
  final String model;
  final String? thickness;
  final ColorSnapshot? body;
  final ColorSnapshot? accessory;
  final int quantity;
  final String? note;
  final String? bundle;

  const _PrintRow({
    required this.model,
    this.thickness,
    this.body,
    this.accessory,
    required this.quantity,
    this.note,
    this.bundle,
  });
}

/// Builds Arabic (RTL) PDFs for an order and prints / shares them.
class InvoicePdfService {
  pw.ThemeData? _theme;

  static const _primary = PdfColor.fromInt(0xFF1D4ED8);
  static const _border = PdfColor.fromInt(0xFFCBD5E1);
  static const _soft = PdfColor.fromInt(0xFFEFF4FF);
  static const _muted = PdfColor.fromInt(0xFF475569);

  Future<pw.ThemeData> _loadTheme() async {
    return _theme ??= pw.ThemeData.withFont(
      base: await PdfGoogleFonts.cairoRegular(),
      bold: await PdfGoogleFonts.cairoBold(),
    );
  }

  static PdfColor _pdfColor(String hex) {
    final v = int.tryParse(hex.replaceFirst('#', ''), radix: 16);
    return v == null ? PdfColors.grey : PdfColor.fromInt(0xFF000000 | v);
  }

  /// Bundles are expanded into their models; quantities are pieces to make.
  static List<_PrintRow> _rows(OrderEntity order) => [
        for (final l in order.items)
          if (l.isBundle)
            for (final i in l.bundleItems)
              _PrintRow(
                model: i.modelName,
                thickness: i.thickness.label,
                body: i.bodyColor,
                accessory: i.accessoryColor,
                quantity: i.quantity * l.quantity,
                note: l.note,
                bundle: l.offerTitle ?? l.productName,
              )
          else
            _PrintRow(
              model: l.productName,
              thickness: l.thickness?.label,
              body: l.bodyColor,
              accessory: l.accessoryColor,
              quantity: l.quantity,
              note: l.note,
            ),
      ];

  pw.Widget _cell(String text, {bool bold = false, double size = 11, pw.TextAlign align = pw.TextAlign.right}) =>
      pw.Padding(
        padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 5),
        child: pw.Text(
          text,
          textAlign: align,
          style: pw.TextStyle(fontSize: size, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal),
        ),
      );

  pw.Widget _header(OrderEntity order, String title) => pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text(AppConstants.appName,
                  style: const pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold, color: _primary)),
              pw.Text(title, style: const pw.TextStyle(fontSize: 14)),
            ],
          ),
          pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.end,
            children: [
              pw.Text('طلب رقم ${order.orderNumber}',
                  style: const pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold)),
              pw.Text('التاريخ: ${FormatUtils.date(order.createdAt)}'),
              if (order.estimatedReadyDate != null)
                pw.Text('تسليم متوقع: ${FormatUtils.date(order.estimatedReadyDate!)}'),
            ],
          ),
        ],
      );

  pw.Widget _customerBox(OrderEntity order) => pw.Container(
        padding: const pw.EdgeInsets.all(10),
        decoration: pw.BoxDecoration(
          color: _soft,
          border: pw.Border.all(color: _border),
          borderRadius: pw.BorderRadius.circular(6),
        ),
        child: pw.Row(
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Text('العميل: ${order.customerName}', style: const pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text('الهاتف: ${order.customerPhone}'),
          ],
        ),
      );

  static String _describe(_PrintRow r) => [
        if (r.bundle != null) '(${r.bundle})',
        r.model,
        if (r.thickness != null) '— ${r.thickness}',
        if (r.body != null && r.accessory != null) '\nجسم: ${r.body!.name} | كماليات: ${r.accessory!.name}',
        if (r.note != null && r.note!.trim().isNotEmpty) '\nملاحظة: ${r.note}',
      ].join(' ');

  // ── Invoice (with prices) ────────────────────────────────────────────────

  List<pw.Widget> _invoiceBody(OrderEntity order) => [
        pw.Table(
          border: pw.TableBorder.all(color: _border),
          columnWidths: const {
            0: pw.FlexColumnWidth(5),
            1: pw.FlexColumnWidth(1.2),
            2: pw.FlexColumnWidth(2),
            3: pw.FlexColumnWidth(2),
          },
          children: [
            pw.TableRow(
              decoration: const pw.BoxDecoration(color: _soft),
              children: [
                _cell('المنتج', bold: true),
                _cell('الكمية', bold: true, align: pw.TextAlign.center),
                _cell('سعر الوحدة', bold: true),
                _cell('الإجمالي', bold: true),
              ],
            ),
            for (final item in order.items)
              pw.TableRow(children: [
                _cell(item.isBundle
                    ? [
                        '${item.offerTitle ?? item.productName} (باكدج)',
                        for (final i in item.bundleItems)
                          '• ${i.modelName} — ${i.thickness.label} | ${i.bodyColor.name} / ${i.accessoryColor.name} ×${i.quantity}',
                      ].join('\n')
                    : _describe(_PrintRow(
                        model: item.productName,
                        thickness: item.thickness?.label,
                        body: item.bodyColor,
                        accessory: item.accessoryColor,
                        quantity: item.quantity,
                        note: item.note,
                      ))),
                _cell('${item.quantity}', align: pw.TextAlign.center),
                _cell(FormatUtils.currency(item.unitPrice)),
                _cell(FormatUtils.currency(item.lineTotal)),
              ]),
          ],
        ),
        pw.SizedBox(height: 12),
        if (order.discountCents != null && order.discountCents! > 0 && order.subtotalCents != null) ...[
          pw.Row(mainAxisAlignment: pw.MainAxisAlignment.end, children: [
            pw.Text('قبل الخصم: ${FormatUtils.currency(order.subtotalCents! / 100)}   '
                'الخصم: ${FormatUtils.currency(order.discountCents! / 100)}'),
          ]),
          pw.SizedBox(height: 4),
        ],
        pw.Row(
          mainAxisAlignment: pw.MainAxisAlignment.end,
          children: [
            pw.Text(
              'الإجمالي: ${FormatUtils.currency(order.totalPrice)}',
              style: const pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: _primary),
            ),
          ],
        ),
        if (order.hasCustomerNote) ...[
          pw.SizedBox(height: 12),
          pw.Text('ملاحظة العميل: ${order.customerNote}'),
        ],
        pw.SizedBox(height: 32),
        pw.Center(child: pw.Text('شكرًا لتعاملكم معنا', style: const pw.TextStyle(color: _muted))),
      ];

  // ── Work order (no prices, large swatches) ───────────────────────────────

  pw.Widget _bigSwatch(ColorSnapshot? c) {
    if (c == null) return _cell('—');
    return pw.Padding(
      padding: const pw.EdgeInsets.all(6),
      child: pw.Row(children: [
        pw.Container(
          width: 26,
          height: 26,
          decoration: pw.BoxDecoration(
            color: _pdfColor(c.hex),
            shape: pw.BoxShape.circle,
            border: pw.Border.all(color: PdfColors.grey600, width: 1),
          ),
        ),
        pw.SizedBox(width: 6),
        pw.Expanded(
          child: pw.Text(c.name, style: const pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
        ),
      ]),
    );
  }

  List<pw.Widget> _workOrderBody(OrderEntity order) {
    final rows = _rows(order);
    final pieces = rows.fold<int>(0, (s, r) => s + r.quantity);
    return [
      pw.Table(
        border: pw.TableBorder.all(color: _border),
        defaultVerticalAlignment: pw.TableCellVerticalAlignment.middle,
        columnWidths: const {
          0: pw.FlexColumnWidth(3),
          1: pw.FlexColumnWidth(1.3),
          2: pw.FlexColumnWidth(2.4),
          3: pw.FlexColumnWidth(2.4),
          4: pw.FlexColumnWidth(1),
        },
        children: [
          pw.TableRow(
            decoration: const pw.BoxDecoration(color: _soft),
            children: [
              _cell('الموديل', bold: true),
              _cell('التخانة', bold: true),
              _cell('لون الجسم', bold: true),
              _cell('لون الكماليات', bold: true),
              _cell('العدد', bold: true, align: pw.TextAlign.center),
            ],
          ),
          for (final r in rows)
            pw.TableRow(children: [
              _cell(
                [
                  if (r.bundle != null) '(${r.bundle})',
                  r.model,
                  if (r.note != null && r.note!.trim().isNotEmpty) '\nملاحظة: ${r.note}',
                ].join(' '),
                size: 12,
              ),
              _cell(r.thickness ?? '—', bold: true, size: 13),
              _bigSwatch(r.body),
              _bigSwatch(r.accessory),
              _cell('${r.quantity}', bold: true, size: 16, align: pw.TextAlign.center),
            ]),
        ],
      ),
      pw.SizedBox(height: 8),
      pw.Text('إجمالي القطع: $pieces', style: const pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
      if (order.hasCustomerNote) ...[
        pw.SizedBox(height: 10),
        pw.Text('ملاحظة العميل: ${order.customerNote}'),
      ],
      if (order.hasWorkerNote) ...[
        pw.SizedBox(height: 6),
        pw.Text('ملاحظة المصنع: ${order.workerNote}'),
      ],
      pw.SizedBox(height: 24),
      pw.Row(children: [
        for (final step in const ['تم التقطيع', 'تم اللحام', 'تم الرش'])
          pw.Expanded(
            child: pw.Container(
              margin: const pw.EdgeInsets.symmetric(horizontal: 4),
              padding: const pw.EdgeInsets.all(10),
              decoration: pw.BoxDecoration(border: pw.Border.all(color: _border)),
              child: pw.Text('☐ $step'),
            ),
          ),
      ]),
    ];
  }

  Future<Uint8List> build(OrderEntity order, {OrderDocument kind = OrderDocument.invoice}) async {
    final theme = await _loadTheme();
    final doc = pw.Document(title: '${kind.label} ${order.orderNumber}', theme: theme);
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        textDirection: pw.TextDirection.rtl,
        margin: const pw.EdgeInsets.all(32),
        build: (_) => [
          _header(order, kind.label),
          pw.SizedBox(height: 16),
          _customerBox(order),
          pw.SizedBox(height: 16),
          ...(kind == OrderDocument.invoice ? _invoiceBody(order) : _workOrderBody(order)),
        ],
      ),
    );
    return doc.save();
  }

  Future<void> printDocument(OrderEntity order, OrderDocument kind) async {
    final bytes = await build(order, kind: kind);
    await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${kind.fileSlug}-${order.orderNumber}');
  }

  Future<void> shareDocument(OrderEntity order, OrderDocument kind) async {
    final bytes = await build(order, kind: kind);
    await Printing.sharePdf(bytes: bytes, filename: '${kind.fileSlug}-${order.orderNumber}.pdf');
  }
}
