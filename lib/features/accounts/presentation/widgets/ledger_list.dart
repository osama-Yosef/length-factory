import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/widgets/state_views.dart';
import '../../domain/entities/ledger_entry_entity.dart';
import '../cubit/ledger_cubit.dart';

/// T108 — The customer's account history: every order charge, payment, adjustment
/// and reversal with the balance after it, who made it and why. Requires [LedgerCubit].
class LedgerList extends StatelessWidget {
  const LedgerList({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<LedgerCubit, LedgerState>(
      builder: (context, state) {
        switch (state.status) {
          case LoadStatus.loading:
            return const LoadingView();
          case LoadStatus.error:
            return ErrorView(
                message: state.error ?? 'تعذر تحميل سجل الحساب', onRetry: context.read<LedgerCubit>().retry);
          case LoadStatus.loaded:
            if (state.entries.isEmpty) {
              return const EmptyView(icon: Icons.receipt_outlined, title: 'لسه مفيش حركات على الحساب');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(12),
              itemCount: state.entries.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) => LedgerTile(entry: state.entries[i]),
            );
        }
      },
    );
  }
}

class LedgerTile extends StatelessWidget {
  final LedgerEntryEntity entry;
  const LedgerTile({super.key, required this.entry});

  static IconData _icon(String type) => switch (type) {
        'order_charge' => Icons.receipt_long_outlined,
        'payment' => Icons.payments_outlined,
        'adjustment' => Icons.tune,
        'order_reversal' => Icons.undo,
        _ => Icons.circle_outlined,
      };

  @override
  Widget build(BuildContext context) {
    final up = entry.amountCents > 0;
    final color = up ? AppColors.error : AppColors.success;
    final detail = entry.reason ?? entry.note;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CircleAvatar(
              radius: 18,
              backgroundColor: color.withValues(alpha: 0.12),
              child: Icon(_icon(entry.type), color: color, size: 18),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(entry.label, style: const TextStyle(fontWeight: FontWeight.w900)),
                  if (detail != null && detail.isNotEmpty)
                    Text(detail, style: const TextStyle(color: AppColors.textPrimary, fontSize: 13)),
                  Text(
                    [
                      FormatUtils.dateTime(entry.date),
                      if (entry.actorName.isNotEmpty) 'بواسطة ${entry.actorName}',
                    ].join(' · '),
                    style: const TextStyle(color: AppColors.textMuted, fontSize: 12),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                // <bdi>-style isolation: keep the sign attached to the number in RTL.
                Text(
                  '${up ? '+' : '−'}${FormatUtils.currency(entry.amountCents.abs() / 100)}',
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontWeight: FontWeight.w900, color: color),
                ),
                Text(
                  'الرصيد ${FormatUtils.currency(entry.balanceAfterCents / 100)}',
                  style: const TextStyle(color: AppColors.textSecondary, fontSize: 12),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
