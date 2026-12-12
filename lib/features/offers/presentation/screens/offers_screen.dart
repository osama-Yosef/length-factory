import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/submission_state.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/state_views.dart';
import '../../../../core/widgets/status_badge.dart';
import '../../../catalog/domain/entities/catalog_entities.dart';
import '../../../catalog/presentation/cubit/admin_models_cubit.dart';
import '../../../catalog/presentation/widgets/catalog_image.dart';
import '../../domain/entities/offer_entity.dart';
import '../cubit/offer_actions_cubit.dart';
import '../cubit/offers_cubit.dart';
import 'offer_editor_screen.dart';

/// T118 — The offers tab: discounts and bundles, what is live now, and on/off.
/// Needs [OffersCubit], [OfferActionsCubit] and [AdminModelsCubit] above it.
class OffersScreen extends StatelessWidget {
  const OffersScreen({super.key});

  static const _filters = <OfferPhase?, String>{
    null: 'الكل',
    OfferPhase.running: 'شغّال',
    OfferPhase.scheduled: 'لسه مابدأش',
    OfferPhase.off: 'موقوف',
    OfferPhase.ended: 'خلص',
  };

  static (Color, Color) phaseColors(OfferPhase p) => switch (p) {
        OfferPhase.running => (AppColors.success, AppColors.successSoft),
        OfferPhase.scheduled => (AppColors.info, AppColors.infoSoft),
        OfferPhase.off => (AppColors.warning, AppColors.warningSoft),
        OfferPhase.ended => (AppColors.textSecondary, const Color(0xFFF1F5F9)),
      };

  void _open(BuildContext context, {OfferEntity? existing, OfferKind? kind}) {
    final models = context.read<AdminModelsCubit>().state.models;
    UiHelpers.push(context, OfferEditorScreen(existing: existing, kind: kind ?? OfferKind.discount, models: models));
  }

  Future<void> _new(BuildContext context) async {
    final kind = await showModalBottomSheet<OfferKind>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('عرض جديد', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            const SizedBox(height: 8),
            ListTile(
              leading: const Icon(Icons.percent_rounded, color: AppColors.primary),
              title: const Text('خصم', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('نسبة أو مبلغ لكل قطعة على موديلات معيّنة'),
              onTap: () => Navigator.of(ctx).pop(OfferKind.discount),
            ),
            ListTile(
              leading: const Icon(Icons.inventory_2_outlined, color: AppColors.primary),
              title: const Text('باكدج', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('كذا موديل مع بعض بسعر واحد، والعميل بيختار الألوان'),
              onTap: () => Navigator.of(ctx).pop(OfferKind.bundle),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (kind != null && context.mounted) _open(context, kind: kind);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('العروض')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _new(context),
        icon: const Icon(Icons.add),
        label: const Text('عرض جديد'),
      ),
      body: BlocBuilder<OffersCubit, OffersState>(
        builder: (context, state) {
          final now = DateTime.now();
          final cubit = context.read<OffersCubit>();
          return Column(
            children: [
              SizedBox(
                height: 54,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                  children: [
                    for (final e in _filters.entries) ...[
                      ChoiceChip(
                        label: Text('${e.value} (${state.countAt(now, e.key)})'),
                        selected: state.filter == e.key,
                        onSelected: (_) => cubit.setFilter(e.key),
                      ),
                      const SizedBox(width: 8),
                    ],
                  ],
                ),
              ),
              Expanded(child: _body(context, state, now)),
            ],
          );
        },
      ),
    );
  }

  Widget _body(BuildContext context, OffersState state, DateTime now) {
    switch (state.status) {
      case LoadStatus.loading:
        return const LoadingView();
      case LoadStatus.error:
        return ErrorView(message: state.error ?? 'تعذر تحميل العروض', onRetry: context.read<OffersCubit>().watch);
      case LoadStatus.loaded:
        final list = state.visibleAt(now);
        if (list.isEmpty) {
          return const EmptyView(
            icon: Icons.local_offer_outlined,
            title: 'مفيش عروض',
            subtitle: 'اعمل خصم أو باكدج، وهيظهر على الموقع في الوقت اللي تحدده',
          );
        }
        final models = {for (final m in context.watch<AdminModelsCubit>().state.models) m.id: m};
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 96),
          itemCount: list.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) => _OfferCard(
            offer: list[i],
            now: now,
            models: models,
            onEdit: () => _open(context, existing: list[i]),
          ),
        );
    }
  }
}

class _OfferCard extends StatelessWidget {
  final OfferEntity offer;
  final DateTime now;
  final Map<String, ModelEntity> models;
  final VoidCallback onEdit;

  const _OfferCard({required this.offer, required this.now, required this.models, required this.onEdit});

  String _name(String id) => models[id]?.name ?? 'موديل محذوف';

  String get _summary {
    final o = offer;
    if (o.kind == OfferKind.discount) {
      final v = o.discountType == DiscountType.percent ? '${o.value}%' : FormatUtils.currency(o.value / 100);
      return 'خصم $v للقطعة على: ${o.modelIds.map(_name).join('، ')}';
    }
    final parts = o.items.map((i) => '${_name(i.modelId)} ×${i.quantity}').join(' + ');
    return '$parts بـ ${FormatUtils.currency(o.bundlePriceCents / 100)}'
        '${o.allowSurcharges ? ' + زيادات الألوان المميزة' : ''}';
  }

  static String remaining(Duration d) {
    if (d.inDays >= 1) return '${d.inDays} يوم';
    if (d.inHours >= 1) return '${d.inHours} ساعة';
    return '${d.inMinutes < 1 ? 1 : d.inMinutes} دقيقة';
  }

  Future<void> _delete(BuildContext context) async {
    final cubit = context.read<OfferActionsCubit>();
    final ok = await UiHelpers.confirm(
      context,
      title: 'مسح العرض',
      message: 'هيتمسح "${offer.title}" نهائيًا. الطلبات القديمة اللي عليها العرض مش هتتأثر. متأكد؟',
      confirmLabel: 'مسح',
      destructive: true,
      icon: Icons.delete_outline,
    );
    if (ok) await cubit.delete(offer);
  }

  @override
  Widget build(BuildContext context) {
    final phase = offer.phaseAt(now);
    final (fg, bg) = OffersScreen.phaseColors(phase);
    final loading = context.select<OfferActionsCubit, bool>((c) => c.state is SubmissionLoading);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onEdit,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: SizedBox(
                      width: 56,
                      height: 56,
                      child: CatalogImage.canLoad(offer.image)
                          ? CatalogImage(image: offer.image, fit: BoxFit.cover)
                          : Container(
                              color: AppColors.primarySoft,
                              child: Icon(
                                offer.kind == OfferKind.bundle ? Icons.inventory_2_outlined : Icons.percent_rounded,
                                color: AppColors.primary,
                              ),
                            ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(offer.title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                        const SizedBox(height: 4),
                        Wrap(spacing: 6, runSpacing: 4, children: [
                          AppBadge(
                              label: offer.kind.label,
                              foreground: AppColors.primary,
                              background: AppColors.primarySoft),
                          AppBadge(label: phase.label, foreground: fg, background: bg),
                        ]),
                      ],
                    ),
                  ),
                  Switch(
                    value: offer.isActive,
                    onChanged: loading ? null : (v) => context.read<OfferActionsCubit>().setActive(offer, v),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(_summary, style: const TextStyle(height: 1.5)),
              const SizedBox(height: 6),
              Text(
                '${FormatUtils.dateTime(offer.startsAt)}  ←  ${FormatUtils.dateTime(offer.endsAt)}',
                style: const TextStyle(fontSize: 12.5, color: AppColors.textSecondary),
              ),
              if (phase == OfferPhase.running)
                Text('فاضل ${remaining(offer.endsAt.difference(now))}',
                    style: const TextStyle(fontSize: 12.5, color: AppColors.success, fontWeight: FontWeight.w800)),
              if (phase == OfferPhase.scheduled)
                Text('يبدأ بعد ${remaining(offer.startsAt.difference(now))}',
                    style: const TextStyle(fontSize: 12.5, color: AppColors.info, fontWeight: FontWeight.w800)),
              if (offer.invalidReason != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(color: AppColors.errorSoft, borderRadius: BorderRadius.circular(8)),
                  child: Text('السيرفر وقف العرض لأن فيه مشكلة: ${offer.invalidReason}. افتحه وصلّحه.',
                      style: const TextStyle(color: AppColors.error, fontSize: 12.5)),
                ),
              ],
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton.icon(
                  style: TextButton.styleFrom(foregroundColor: AppColors.error),
                  onPressed: loading ? null : () => _delete(context),
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: const Text('مسح'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
