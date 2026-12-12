import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../domain/entities/production_order_entity.dart';

/// T084 — One order in the factory queue: customer, lines (model, thickness, both
/// colors, quantity, notes) and the three steps in order. No prices, ever.
class ProductionOrderCard extends StatelessWidget {
  final ProductionOrderEntity order;
  final int queueNumber;
  final bool busy;
  final bool offline;
  final ValueChanged<ProductionStep> onStep;
  final VoidCallback onNote;
  final VoidCallback onPrint;

  const ProductionOrderCard({
    super.key,
    required this.order,
    required this.queueNumber,
    required this.busy,
    required this.offline,
    required this.onStep,
    required this.onNote,
    required this.onPrint,
  });

  @override
  Widget build(BuildContext context) {
    final next = order.nextStep;
    return Card(
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side:
            BorderSide(color: queueNumber == 1 ? AppColors.primary : AppColors.border, width: queueNumber == 1 ? 2 : 1),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(order: order, queueNumber: queueNumber, onNote: onNote, onPrint: onPrint),
            const Divider(height: 20),
            for (final line in order.lines) _LineRow(line: line),
            if (order.hasCustomerNote)
              _Note(icon: Icons.chat_bubble_outline, color: AppColors.info, text: 'العميل: ${order.customerNote}'),
            if (order.hasWorkerNote)
              _Note(icon: Icons.engineering_outlined, color: AppColors.warning, text: 'المصنع: ${order.workerNote}'),
            const SizedBox(height: 12),
            Row(
              children: [
                for (final s in ProductionStep.values) ...[
                  if (s != ProductionStep.cut) const SizedBox(width: 8),
                  Expanded(
                    child: _StepButton(
                      step: s,
                      record: order.steps[s],
                      isNext: s == next,
                      busy: busy && s == next,
                      enabled: s == next && !busy && !offline,
                      onPressed: () => onStep(s),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  final ProductionOrderEntity order;
  final int queueNumber;
  final VoidCallback onNote;
  final VoidCallback onPrint;
  const _Header({required this.order, required this.queueNumber, required this.onNote, required this.onPrint});

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        CircleAvatar(
          radius: 20,
          backgroundColor: queueNumber == 1 ? AppColors.primary : AppColors.primarySoft,
          child: Text(
            '$queueNumber',
            style: TextStyle(fontWeight: FontWeight.w900, color: queueNumber == 1 ? Colors.white : AppColors.primary),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(order.customerName, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w900)),
              Text(
                'طلب ${order.orderNumber} · ${FormatUtils.dateTime(order.queuedAt)} · ${order.totalPieces} قطعة',
                style: const TextStyle(color: AppColors.textSecondary, fontSize: 13),
              ),
            ],
          ),
        ),
        IconButton(tooltip: 'ملاحظة', onPressed: onNote, icon: const Icon(Icons.edit_note_rounded)),
        IconButton(tooltip: 'طباعة أمر التشغيل', onPressed: onPrint, icon: const Icon(Icons.print_outlined)),
      ],
    );
  }
}

class _LineRow extends StatelessWidget {
  final ProductionLine line;
  const _LineRow({required this.line});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            constraints: const BoxConstraints(minWidth: 52),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(color: AppColors.secondarySoft, borderRadius: BorderRadius.circular(10)),
            child: Text(
              '× ${line.quantity}',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: AppColors.secondaryDark),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${line.modelName} · ${line.thicknessLabel}',
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 12,
                  runSpacing: 4,
                  children: [
                    _ColorChip(label: 'جسم', swatch: line.bodyColor),
                    _ColorChip(label: 'كماليات', swatch: line.accessoryColor),
                  ],
                ),
                if (line.note != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text('ملاحظة: ${line.note}',
                        style: const TextStyle(color: AppColors.info, fontWeight: FontWeight.w600)),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ColorChip extends StatelessWidget {
  final String label;
  final ProductionSwatch swatch;
  const _ColorChip({required this.label, required this.swatch});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 20,
          height: 20,
          decoration: BoxDecoration(
            color: _hex(swatch.hex),
            shape: BoxShape.circle,
            border: Border.all(color: AppColors.border, width: 1.5),
          ),
        ),
        const SizedBox(width: 6),
        Flexible(
          child: Text('$label: ${swatch.name}', style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
        ),
      ],
    );
  }
}

class _Note extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String text;
  const _Note({required this.icon, required this.color, required this.text});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 18, color: color),
            const SizedBox(width: 6),
            Expanded(child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w600))),
          ],
        ),
      );
}

/// Done = checked with time + worker; next = highlighted; later = disabled.
class _StepButton extends StatelessWidget {
  final ProductionStep step;
  final StepRecord? record;
  final bool isNext;
  final bool busy;
  final bool enabled;
  final VoidCallback onPressed;

  const _StepButton({
    required this.step,
    required this.record,
    required this.isNext,
    required this.busy,
    required this.enabled,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final done = record != null;
    final Color bg = done ? AppColors.successSoft : (isNext ? AppColors.primary : AppColors.background);
    final Color fg = done ? AppColors.success : (isNext ? Colors.white : AppColors.textSecondary);

    return Semantics(
      button: true,
      enabled: enabled,
      label: done ? '${step.doneLabel}، ${record!.byName}' : step.doneLabel,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        constraints: const BoxConstraints(minHeight: 72),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: done ? AppColors.success : (isNext ? AppColors.primary : AppColors.border)),
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: enabled ? onPressed : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (busy)
                    const SizedBox(
                        width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                  else
                    Icon(
                        done
                            ? Icons.check_circle_rounded
                            : (isNext ? Icons.touch_app_rounded : Icons.lock_outline_rounded),
                        color: fg,
                        size: 22),
                  const SizedBox(height: 4),
                  Text(step.doneLabel,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: fg, fontWeight: FontWeight.w900, fontSize: 14.5)),
                  if (done)
                    Text(
                      '${_time(record!.at)} · ${record!.byName}',
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: AppColors.success, fontSize: 11.5),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  static String _time(DateTime d) {
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    return '$h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'ص' : 'م'}';
  }
}

Color _hex(String hex) {
  final v = int.tryParse(hex.replaceFirst('#', ''), radix: 16);
  return v == null ? AppColors.border : Color(0xFF000000 | v);
}
