import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/utils/format_utils.dart';
import '../../domain/entities/production_order_entity.dart';

/// T085 — Printable work order ("أمر تشغيل"). Built from the factory copy, which has
/// no prices, so a price can never end up on paper by mistake.
class WorkOrderPdfService {
  pw.ThemeData? _theme;

  Future<pw.ThemeData> _loadTheme() async => _theme ??= pw.ThemeData.withFont(
        base: await PdfGoogleFonts.cairoRegular(),
        bold: await PdfGoogleFonts.cairoBold(),
      );

  Future<Uint8List> build(ProductionOrderEntity order) async {
    final doc = pw.Document(title: 'أمر تشغيل ${order.orderNumber}', theme: await _loadTheme());
    const border = PdfColor.fromInt(0xFFCBD5E1);
    const soft = PdfColor.fromInt(0xFFEFF4FF);

    pw.Widget cell(String text, {bool bold = false}) => pw.Padding(
          padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 6),
          child: pw.Text(text, style: pw.TextStyle(fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal)),
        );

    pw.Widget swatch(ProductionSwatch s) => pw.Row(children: [
          pw.Container(
            width: 10,
            height: 10,
            decoration: pw.BoxDecoration(
              color: _pdfColor(s.hex),
              shape: pw.BoxShape.circle,
              border: pw.Border.all(color: border),
            ),
          ),
          pw.SizedBox(width: 4),
          pw.Text(s.name),
        ]);

    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        textDirection: pw.TextDirection.rtl,
        margin: const pw.EdgeInsets.all(32),
        build: (_) => [
          pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                pw.Text(AppConstants.appName, style: const pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
                pw.Text('أمر تشغيل', style: const pw.TextStyle(fontSize: 14)),
              ]),
              pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
                pw.Text('طلب ${order.orderNumber}',
                    style: const pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold)),
                pw.Text('العميل: ${order.customerName}'),
                pw.Text('دخل التصنيع: ${FormatUtils.dateTime(order.queuedAt)}'),
              ]),
            ],
          ),
          pw.SizedBox(height: 16),
          pw.Table(
            border: pw.TableBorder.all(color: border),
            columnWidths: const {
              0: pw.FlexColumnWidth(3),
              1: pw.FlexColumnWidth(1.4),
              2: pw.FlexColumnWidth(2),
              3: pw.FlexColumnWidth(2),
              4: pw.FlexColumnWidth(1),
            },
            children: [
              pw.TableRow(
                decoration: const pw.BoxDecoration(color: soft),
                children: [
                  cell('الموديل', bold: true),
                  cell('التخانة', bold: true),
                  cell('لون الجسم', bold: true),
                  cell('لون الكماليات', bold: true),
                  cell('العدد', bold: true),
                ],
              ),
              for (final l in order.lines)
                pw.TableRow(children: [
                  cell(l.note == null ? l.modelName : '${l.modelName}\nملاحظة: ${l.note}'),
                  cell(l.thicknessLabel),
                  pw.Padding(padding: const pw.EdgeInsets.all(6), child: swatch(l.bodyColor)),
                  pw.Padding(padding: const pw.EdgeInsets.all(6), child: swatch(l.accessoryColor)),
                  cell('${l.quantity}', bold: true),
                ]),
            ],
          ),
          pw.SizedBox(height: 8),
          pw.Text('إجمالي القطع: ${order.totalPieces}', style: const pw.TextStyle(fontWeight: pw.FontWeight.bold)),
          if (order.hasCustomerNote) ...[pw.SizedBox(height: 10), pw.Text('ملاحظة العميل: ${order.customerNote}')],
          if (order.hasWorkerNote) ...[pw.SizedBox(height: 6), pw.Text('ملاحظة المصنع: ${order.workerNote}')],
          pw.SizedBox(height: 24),
          pw.Row(children: [
            for (final s in ProductionStep.values)
              pw.Expanded(
                child: pw.Container(
                  margin: const pw.EdgeInsets.symmetric(horizontal: 4),
                  padding: const pw.EdgeInsets.all(10),
                  decoration: pw.BoxDecoration(border: pw.Border.all(color: border)),
                  child: pw.Text('☐ ${s.doneLabel}'),
                ),
              ),
          ]),
        ],
      ),
    );
    return doc.save();
  }

  Future<void> print(ProductionOrderEntity order) async {
    final bytes = await build(order);
    await Printing.layoutPdf(onLayout: (_) async => bytes, name: 'work-order-${order.orderNumber}');
  }

  static PdfColor _pdfColor(String hex) {
    final v = int.tryParse(hex.replaceFirst('#', ''), radix: 16);
    return v == null ? PdfColors.grey : PdfColor.fromInt(0xFF000000 | v);
  }
}
