import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/status_badge.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/entities/price_list.dart';
import '../cubit/admin_models_cubit.dart';
import '../cubit/price_list_cubit.dart';

/// The factory price list next to the catalog: which models are missing or priced
/// differently, with buttons to add the missing ones as drafts or update prices.
/// Needs [AdminModelsCubit] above it.
class PriceListScreen extends StatelessWidget {
  const PriceListScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => PriceListCubit(sl(), sl()),
      child: BlocListener<PriceListCubit, PriceListState>(
        listenWhen: (a, b) => a.messageStamp != b.messageStamp && b.message != null,
        listener: (context, s) => UiHelpers.showSnack(context, s.message!, isError: s.messageIsError),
        child: const _Body(),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body();

  @override
  Widget build(BuildContext context) {
    final catalog = context.watch<AdminModelsCubit>().state.models;
    final busy = context.watch<PriceListCubit>().state.busy;
    final missing = PriceList.models.where((p) => PriceList.find(p, catalog) == null).length;
    return Scaffold(
      appBar: AppBar(title: const Text('قايمة الأسعار ${PriceList.date}')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
        children: [
          const Text(
            'دي أسعار الموديلات من قايمة المصنع (الجامبو 1.25 مم مش متضاف). '
            'الموديلات الناقصة بتتضاف كمسودة بكل ألوان المصنع: افتح كل واحد، ارفع صورته، راجع الأسعار، وبعدين انشره.',
            style: TextStyle(color: AppColors.textSecondary, height: 1.6),
          ),
          const SizedBox(height: 12),
          for (final p in PriceList.models) _Row(p: p, model: PriceList.find(p, catalog), busy: busy),
        ],
      ),
      floatingActionButton: missing == 0
          ? null
          : FloatingActionButton.extended(
              onPressed: busy
                  ? null
                  : () async {
                      final ok = await UiHelpers.confirm(
                        context,
                        title: 'إضافة الموديلات الناقصة',
                        message: 'هضيف $missing موديل كمسودة (مش هيظهروا في الموقع لحد ما تنشرهم). أكمل؟',
                        confirmLabel: 'ضيفهم',
                        icon: Icons.playlist_add,
                      );
                      if (ok && context.mounted) await context.read<PriceListCubit>().addMissing(catalog);
                    },
              icon: busy
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.playlist_add),
              label: Text('ضيف الناقص كمسودات ($missing)'),
            ),
    );
  }
}

class _Row extends StatelessWidget {
  final PriceListModel p;
  final ModelEntity? model;
  final bool busy;

  const _Row({required this.p, required this.model, required this.busy});

  @override
  Widget build(BuildContext context) {
    final match = PriceList.compare(p, model);
    final (label, color, icon) = switch (match) {
      PriceListMatch.missing => ('مش موجود', AppColors.warning, Icons.add_circle_outline),
      PriceListMatch.samePrices => ('موجود والأسعار زي القايمة', AppColors.success, Icons.check_circle_outline),
      PriceListMatch.differentPrices => ('موجود بأسعار مختلفة', AppColors.error, Icons.error_outline),
    };
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(p.name, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                ),
                AppBadge(label: label, foreground: color, background: color.withValues(alpha: 0.12), icon: icon),
              ],
            ),
            if (model != null && model!.status != ModelStatus.published)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(model!.status == ModelStatus.draft ? 'مسودة: لسه مش منشور' : 'مخفي',
                    style: const TextStyle(color: AppColors.textSecondary)),
              ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final x in p.prices) Chip(label: Text('${x.label}: ${x.pounds} ج')),
              ],
            ),
            if (match == PriceListMatch.differentPrices) ...[
              const SizedBox(height: 6),
              Text(
                'في التطبيق دلوقتي: ${[
                  for (final t in model!.thicknesses)
                    if (t.isActive) '${t.label} ${t.priceCents ~/ 100} ج'
                ].join('، ')}',
                style: const TextStyle(color: AppColors.textSecondary),
              ),
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton.icon(
                  onPressed: busy
                      ? null
                      : () async {
                          final ok = await UiHelpers.confirm(
                            context,
                            title: 'تحديث أسعار ${p.name}',
                            message: 'التخانات والأسعار هتبقى زي القايمة بالظبط. أكمل؟',
                            confirmLabel: 'حدّث',
                          );
                          if (ok && context.mounted) await context.read<PriceListCubit>().updatePrices(p, model!);
                        },
                  icon: const Icon(Icons.sync, size: 18),
                  label: const Text('حدّث للأسعار دي'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
