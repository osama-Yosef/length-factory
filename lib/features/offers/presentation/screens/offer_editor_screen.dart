import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../../catalog/domain/entities/catalog_entities.dart';
import '../../../catalog/presentation/widgets/catalog_image.dart';
import '../../domain/entities/offer_entity.dart';
import '../cubit/offer_editor_cubit.dart';

int _cents(String v) => ((double.tryParse(v.trim()) ?? 0) * 100).round();
String _pounds(int cents) =>
    cents == 0 ? '' : (cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2));

/// T118 — Create or edit a discount or a bundle.
class OfferEditorScreen extends StatelessWidget {
  final OfferEntity? existing;
  final OfferKind kind;
  final List<ModelEntity> models;

  const OfferEditorScreen({super.key, this.existing, this.kind = OfferKind.discount, required this.models});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => OfferEditorCubit(sl(), sl(), sl(), existing: existing, kind: kind),
      child: _EditorView(models: models),
    );
  }
}

class _EditorView extends StatelessWidget {
  final List<ModelEntity> models;
  const _EditorView({required this.models});

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<OfferEditorCubit, OfferEditorState>(
      listenWhen: (a, b) => a.errorStamp != b.errorStamp || (!a.saved && b.saved),
      listener: (context, s) {
        if (s.saved) {
          UiHelpers.showSnack(context, s.isNew ? 'اتعمل "${s.offer.title}"' : 'اتحفظ "${s.offer.title}"');
          Navigator.of(context).maybePop();
        } else if (s.error != null) {
          UiHelpers.showSnack(context, s.error!, isError: true);
        }
      },
      builder: (context, s) {
        final o = s.offer;
        final cubit = context.read<OfferEditorCubit>();
        final busy = s.saving || s.uploading;
        return Scaffold(
          appBar: AppBar(title: Text(s.isNew ? '${o.kind.label} جديد' : 'تعديل ${o.kind.label}')),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 120),
            children: [
              _Section(
                title: 'البيانات',
                icon: Icons.local_offer_outlined,
                children: [
                  TextFormField(
                    initialValue: o.title,
                    maxLength: 80,
                    decoration: const InputDecoration(labelText: 'اسم العرض (بيظهر للعملاء)'),
                    onChanged: cubit.setTitle,
                  ),
                  _ImagePickerRow(image: o.image, uploading: s.uploading),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('مفعّل', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: const Text('لو اتقفل بيختفي من الموقع فورًا حتى لو مدته لسه شغالة'),
                    value: o.isActive,
                    onChanged: cubit.setActive,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _Section(
                title: 'المدة',
                icon: Icons.schedule,
                children: [
                  _DateTimeTile(label: 'يبدأ', value: o.startsAt, onChanged: cubit.setStartsAt),
                  _DateTimeTile(label: 'ينتهي', value: o.endsAt, onChanged: cubit.setEndsAt),
                  Text(
                    'المدة: ${_duration(o.endsAt.difference(o.startsAt))}. العرض بيظهر ويختفي من الموقع لوحده في الوقت ده.',
                    style: const TextStyle(color: AppColors.textSecondary, fontSize: 12.5),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (o.kind == OfferKind.discount)
                _DiscountSection(offer: o, models: models)
              else
                _BundleSection(offer: o, models: models),
              if (s.problems.isNotEmpty) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final p in s.problems)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 2),
                          child: Text('• $p',
                              style: const TextStyle(color: AppColors.warning, fontWeight: FontWeight.w600)),
                        ),
                    ],
                  ),
                ),
              ],
            ],
          ),
          bottomNavigationBar: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
              child: FilledButton.icon(
                onPressed: busy || s.problems.isNotEmpty ? null : cubit.save,
                icon: s.saving
                    ? const SizedBox(
                        width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.check),
                label: const Text('حفظ'),
              ),
            ),
          ),
        );
      },
    );
  }

  static String _duration(Duration d) {
    if (d.isNegative || d == Duration.zero) return '—';
    final days = d.inDays, hours = d.inHours % 24;
    if (days == 0) return '${d.inHours} ساعة';
    return hours == 0 ? '$days يوم' : '$days يوم و$hours ساعة';
  }
}

class _Section extends StatelessWidget {
  final String title;
  final IconData icon;
  final List<Widget> children;
  const _Section({required this.title, required this.icon, required this.children});

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [SectionTitle(title, icon: icon), ...children],
          ),
        ),
      );
}

class _ImagePickerRow extends StatelessWidget {
  final ImageRef image;
  final bool uploading;
  const _ImagePickerRow({required this.image, required this.uploading});

  Future<void> _pick(BuildContext context) async {
    final cubit = context.read<OfferEditorCubit>();
    final file = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 2000,
      imageQuality: 88,
      requestFullMetadata: false,
    );
    if (file != null) await cubit.uploadImage(file.path);
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: SizedBox(
            width: 72,
            height: 72,
            child: uploading
                ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
                : CatalogImage.canLoad(image)
                    ? CatalogImage(image: image, fit: BoxFit.cover)
                    : Container(
                        color: AppColors.primarySoft,
                        child: const Icon(Icons.image_outlined, color: AppColors.primary)),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('صورة العرض (اختياري)', style: TextStyle(fontWeight: FontWeight.w700)),
              Row(children: [
                TextButton(
                    onPressed: uploading ? null : () => _pick(context),
                    child: Text(image.isEmpty ? 'اختار صورة' : 'غيّر')),
                if (!image.isEmpty)
                  TextButton(
                    style: TextButton.styleFrom(foregroundColor: AppColors.error),
                    onPressed: uploading ? null : context.read<OfferEditorCubit>().removeImage,
                    child: const Text('شيل'),
                  ),
              ]),
            ],
          ),
        ),
      ],
    );
  }
}

class _DateTimeTile extends StatelessWidget {
  final String label;
  final DateTime value;
  final ValueChanged<DateTime> onChanged;
  const _DateTimeTile({required this.label, required this.value, required this.onChanged});

  Future<void> _pick(BuildContext context) async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: value,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 3),
    );
    if (date == null || !context.mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(value));
    if (time == null) return;
    onChanged(DateTime(date.year, date.month, date.day, time.hour, time.minute));
  }

  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.event_outlined),
        title: Text(label),
        trailing: Text(FormatUtils.dateTime(value), style: const TextStyle(fontWeight: FontWeight.w700)),
        onTap: () => _pick(context),
      );
}

/// Models the admin can put in an offer: published ones, plus any already in it.
List<ModelEntity> _choices(List<ModelEntity> models, Iterable<String> selected) =>
    models.where((m) => m.status == ModelStatus.published || selected.contains(m.id)).toList();

class _DiscountSection extends StatelessWidget {
  final OfferEntity offer;
  final List<ModelEntity> models;
  const _DiscountSection({required this.offer, required this.models});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<OfferEditorCubit>();
    final percent = offer.discountType == DiscountType.percent;
    return _Section(
      title: 'الخصم',
      icon: Icons.percent_rounded,
      children: [
        SegmentedButton<DiscountType>(
          showSelectedIcon: false,
          segments: [for (final t in DiscountType.values) ButtonSegment(value: t, label: Text(t.label))],
          selected: {offer.discountType},
          onSelectionChanged: (s) => cubit.setDiscountType(s.first),
        ),
        const SizedBox(height: 12),
        TextFormField(
          key: ValueKey(offer.discountType),
          initialValue: percent ? (offer.value == 0 ? '' : '${offer.value}') : _pounds(offer.value),
          keyboardType: TextInputType.numberWithOptions(decimal: !percent),
          decoration: InputDecoration(
            labelText: percent ? 'النسبة (من 1 لـ 90)' : 'الخصم على كل قطعة',
            suffixText: percent ? '%' : 'ج.م',
          ),
          onChanged: (v) => cubit.setValue(percent ? (int.tryParse(v.trim()) ?? 0) : _cents(v)),
        ),
        const SizedBox(height: 12),
        const Text('على الموديلات دي', style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            for (final m in _choices(models, offer.modelIds))
              FilterChip(
                label: Text(m.status == ModelStatus.published ? m.name : '${m.name} (مش منشور)'),
                selected: offer.modelIds.contains(m.id),
                onSelected: (_) => cubit.toggleModel(m.id),
              ),
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'لو على الموديل أكتر من خصم في نفس الوقت، العميل بياخد الأكبر.',
          style: TextStyle(color: AppColors.textSecondary, fontSize: 12.5),
        ),
      ],
    );
  }
}

class _BundleSection extends StatelessWidget {
  final OfferEntity offer;
  final List<ModelEntity> models;
  const _BundleSection({required this.offer, required this.models});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<OfferEditorCubit>();
    final choices = _choices(models, offer.items.map((i) => i.modelId));
    final parts = OfferRules.cheapestPartsCents(offer, {for (final m in models) m.id: m});
    return _Section(
      title: 'محتوى الباكدج',
      icon: Icons.inventory_2_outlined,
      children: [
        for (var i = 0; i < offer.items.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                Expanded(
                  flex: 5,
                  child: DropdownButtonFormField<String>(
                    initialValue: offer.items[i].modelId.isEmpty ? null : offer.items[i].modelId,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: 'موديل ${i + 1}'),
                    items: [for (final m in choices) DropdownMenuItem(value: m.id, child: Text(m.name))],
                    onChanged: (v) => cubit.updateItem(i, offer.items[i].copyWith(modelId: v)),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  onPressed: offer.items[i].quantity > 1
                      ? () => cubit.updateItem(i, offer.items[i].copyWith(quantity: offer.items[i].quantity - 1))
                      : null,
                  icon: const Icon(Icons.remove_circle_outline),
                ),
                Text('${offer.items[i].quantity}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                IconButton(
                  onPressed: offer.items[i].quantity < 99
                      ? () => cubit.updateItem(i, offer.items[i].copyWith(quantity: offer.items[i].quantity + 1))
                      : null,
                  icon: const Icon(Icons.add_circle_outline),
                ),
                IconButton(
                  tooltip: 'شيل',
                  onPressed: offer.items.length > OfferRules.minBundleItems ? () => cubit.removeItem(i) : null,
                  icon: const Icon(Icons.close, color: AppColors.error),
                ),
              ],
            ),
          ),
        if (offer.items.length < OfferRules.maxBundleItems)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child:
                TextButton.icon(onPressed: cubit.addItem, icon: const Icon(Icons.add), label: const Text('ضيف موديل')),
          ),
        const SizedBox(height: 8),
        TextFormField(
          initialValue: _pounds(offer.bundlePriceCents),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(labelText: 'سعر الباكدج كله', suffixText: 'ج.م'),
          onChanged: (v) => cubit.setBundlePrice(_cents(v)),
        ),
        if (parts != null) ...[
          const SizedBox(height: 6),
          Text(
            'القطع دي منفصلة بأرخص تخانة تبدأ من ${FormatUtils.currency(parts / 100)}'
            '${offer.bundlePriceCents > 0 && offer.bundlePriceCents >= parts ? ' — سعر الباكدج مش أرخص منها!' : ''}',
            style: TextStyle(
              fontSize: 12.5,
              color: offer.bundlePriceCents > 0 && offer.bundlePriceCents >= parts
                  ? AppColors.warning
                  : AppColors.textSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('زيادات الألوان المميزة على حساب العميل'),
          subtitle: Text(offer.allowSurcharges
              ? 'لو اختار لون مميز، زيادته بتتضاف على سعر الباكدج'
              : 'سعر الباكدج ثابت مهما كانت الألوان'),
          value: offer.allowSurcharges,
          onChanged: cubit.setAllowSurcharges,
        ),
        const Text(
          'العميل بيختار التخانة ولون الجسم والكماليات لكل موديل في الباكدج.',
          style: TextStyle(color: AppColors.textSecondary, fontSize: 12.5),
        ),
      ],
    );
  }
}
