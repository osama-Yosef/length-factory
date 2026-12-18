import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/entities/model_rules.dart';
import '../cubit/model_editor_cubit.dart';
import '../widgets/catalog_image.dart';
import '../widgets/hex_color_field.dart';
import '../widgets/recolor_preview.dart';

/// T101 — Add or edit a model: basics, thicknesses, colours, images, combination
/// photos, and a live preview that recolours the photo like the website does.
class ModelEditorScreen extends StatelessWidget {
  final ModelEntity? existing;
  final int nextSortOrder;

  const ModelEditorScreen({super.key, this.existing, this.nextSortOrder = 0});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => ModelEditorCubit(sl(), sl(), sl(), existing: existing, nextSortOrder: nextSortOrder, masker: sl())
        ..startWithFactoryColors(),
      child: const _EditorView(),
    );
  }
}

class _EditorView extends StatelessWidget {
  const _EditorView();

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<ModelEditorCubit, ModelEditorState>(
      listenWhen: (a, b) => a.messageStamp != b.messageStamp || (!a.saved && b.saved),
      listener: (context, s) {
        if (s.message != null) UiHelpers.showSnack(context, s.message!, isError: s.messageIsError);
        if (s.saved) Navigator.of(context).pop();
      },
      builder: (context, s) {
        final cubit = context.read<ModelEditorCubit>();
        return PopScope(
          canPop: s.dirtyFree,
          child: Scaffold(
            appBar: AppBar(title: Text(s.isNew ? 'موديل جديد' : (s.model.name.isEmpty ? 'تعديل موديل' : s.model.name))),
            body: ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 120),
              children: [
                if (s.errors.isNotEmpty) _ErrorsCard(errors: s.errors),
                const _PreviewSection(),
                _Section(title: 'البيانات الأساسية', child: _BasicsForm(model: s.model)),
                _Section(
                  title: 'التخانات',
                  subtitle: 'السعر هنا هو سعر القطعة بالتخانة دي (قبل زيادة الألوان المميزة).',
                  action: TextButton.icon(
                      onPressed: cubit.addThickness, icon: const Icon(Icons.add), label: const Text('تخانة')),
                  child:
                      Column(children: [for (final t in s.model.thicknesses) _ThicknessRow(key: ValueKey(t.id), t: t)]),
                ),
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'الموديل بياخد ألوان المصنع كلها. اقفل اللي مش متاح فيه، أو غيّر الزيادة.',
                          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                        ),
                      ),
                      TextButton.icon(
                        onPressed: cubit.addFactoryColors,
                        icon: const Icon(Icons.palette_outlined, size: 18),
                        label: const Text('ضيف ألوان المصنع الناقصة'),
                      ),
                    ],
                  ),
                ),
                for (final k in ColorKind.values)
                  _Section(
                    title: k == ColorKind.body ? 'ألوان الجسم' : 'ألوان الكماليات',
                    subtitle: 'الزيادة 0 يعني لون عادي. أكبر من 0 يعني لون مميز وبيتزود على سعر القطعة.',
                    action: TextButton.icon(
                        onPressed: () => cubit.addColor(k), icon: const Icon(Icons.add), label: const Text('لون')),
                    child: Column(children: [
                      for (final c in cubit.colors(k)) _ColorRow(key: ValueKey('${k.name}-${c.id}'), kind: k, c: c),
                    ]),
                  ),
                const _Section(title: 'الصور والماسكات', child: _ImagesSection()),
                if (s.model.bodyColors.isNotEmpty && s.model.accessoryColors.isNotEmpty)
                  const _Section(
                    title: 'صور حقيقية للتركيبات (اختياري)',
                    subtitle: 'لو فيه صورة حقيقية لتركيبة معينة، الموقع بيعرضها بدل التلوين.',
                    child: _CombosGrid(),
                  ),
              ],
            ),
            bottomNavigationBar: _BottomBar(state: s),
          ),
        );
      },
    );
  }
}

// ── Layout helpers ──────────────────────────────────────────────────────────

class _Section extends StatelessWidget {
  final String title;
  final String? subtitle;
  final Widget? action;
  final Widget child;
  const _Section({required this.title, required this.child, this.subtitle, this.action});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))),
                if (action != null) action!,
              ],
            ),
            if (subtitle != null)
              Padding(
                padding: const EdgeInsets.only(top: 2, bottom: 6),
                child: Text(subtitle!, style: const TextStyle(color: AppColors.textMuted, fontSize: 12.5)),
              ),
            const SizedBox(height: 8),
            child,
          ],
        ),
      ),
    );
  }
}

class _ErrorsCard extends StatelessWidget {
  final List<String> errors;
  const _ErrorsCard({required this.errors});

  @override
  Widget build(BuildContext context) {
    return Card(
      color: AppColors.errorSoft,
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('محتاج تظبط الحاجات دي:', style: TextStyle(fontWeight: FontWeight.w900, color: AppColors.error)),
            const SizedBox(height: 6),
            for (final e in errors)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text('• $e', style: const TextStyle(color: AppColors.textPrimary)),
              ),
          ],
        ),
      ),
    );
  }
}

// ── Preview ─────────────────────────────────────────────────────────────────

class _PreviewSection extends StatefulWidget {
  const _PreviewSection();
  @override
  State<_PreviewSection> createState() => _PreviewSectionState();
}

class _PreviewSectionState extends State<_PreviewSection> {
  String? _bodyId;
  String? _accId;

  @override
  Widget build(BuildContext context) {
    final m = context.select<ModelEditorCubit, ModelEntity>((c) => c.state.model);
    final body = m.bodyColors.where((c) => c.id == _bodyId).firstOrNull ?? m.bodyColors.firstOrNull;
    final acc = m.accessoryColors.where((c) => c.id == _accId).firstOrNull ?? m.accessoryColors.firstOrNull;
    return _Section(
      title: 'المعاينة',
      subtitle: 'زي ما العميل هيشوفها في الموقع. اضغط على لون عشان تجرّبه.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          RecolorPreview(
            base: m.baseImage,
            bodyMask: m.bodyMask,
            accessoryMask: m.accessoryMask,
            bodyColor: colorFromHex(body?.hex ?? '#808080'),
            accessoryColor: colorFromHex(acc?.hex ?? '#808080'),
            comboImage: body != null && acc != null ? m.comboImages[ModelEntity.comboKey(body.id, acc.id)] : null,
          ),
          const SizedBox(height: 10),
          _SwatchRow(
              label: 'الجسم', colors: m.bodyColors, selected: body?.id, onTap: (id) => setState(() => _bodyId = id)),
          const SizedBox(height: 6),
          _SwatchRow(
              label: 'الكماليات',
              colors: m.accessoryColors,
              selected: acc?.id,
              onTap: (id) => setState(() => _accId = id)),
        ],
      ),
    );
  }
}

class _SwatchRow extends StatelessWidget {
  final String label;
  final List<ColorOption> colors;
  final String? selected;
  final ValueChanged<String> onTap;
  const _SwatchRow({required this.label, required this.colors, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(width: 70, child: Text(label, style: const TextStyle(color: AppColors.textSecondary))),
        Expanded(
          child: Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final c in colors)
                Tooltip(
                  message: c.name,
                  child: InkWell(
                    onTap: () => onTap(c.id),
                    customBorder: const CircleBorder(),
                    child: Container(
                      width: 28,
                      height: 28,
                      decoration: BoxDecoration(
                        color: colorFromHex(c.hex),
                        shape: BoxShape.circle,
                        border: Border.all(
                            color: c.id == selected ? AppColors.primary : Colors.black26,
                            width: c.id == selected ? 3 : 1),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

// ── Basics ──────────────────────────────────────────────────────────────────

class _BasicsForm extends StatelessWidget {
  final ModelEntity model;
  const _BasicsForm({required this.model});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ModelEditorCubit>();
    return Column(
      children: [
        TextFormField(
          initialValue: model.name,
          maxLength: 80,
          decoration: const InputDecoration(labelText: 'اسم الموديل *', hintText: 'طوله ساقط'),
          onChanged: cubit.setName,
        ),
        TextFormField(
          initialValue: model.type,
          maxLength: 40,
          decoration: const InputDecoration(labelText: 'النوع *', hintText: 'مكواة بخار'),
          onChanged: cubit.setType,
        ),
        TextFormField(
          initialValue: model.slug,
          maxLength: 80,
          textDirection: TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'الرابط في الموقع (slug) *',
            hintText: 'tolo-saqet',
            helperText: 'حروف إنجليزي صغيرة وأرقام وشرطة. بيظهر في /models/...',
          ),
          onChanged: cubit.setSlug,
        ),
        const SizedBox(height: 8),
        TextFormField(
          initialValue: model.description,
          maxLength: 2000,
          minLines: 3,
          maxLines: 6,
          decoration: const InputDecoration(labelText: 'الوصف', alignLabelWithHint: true),
          onChanged: cubit.setDescription,
        ),
      ],
    );
  }
}

// ── Options ─────────────────────────────────────────────────────────────────

int _cents(String v) => ((double.tryParse(v.trim()) ?? 0) * 100).round();
String _pounds(int cents) =>
    cents == 0 ? '' : (cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2));

class _ThicknessRow extends StatelessWidget {
  final ThicknessOption t;
  const _ThicknessRow({super.key, required this.t});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ModelEditorCubit>();
    return _OptionCard(
      active: t.isActive,
      onActive: (v) => cubit.updateThickness(t.copyWith(isActive: v)),
      onRemove: () => cubit.removeThickness(t.id),
      child: Row(
        children: [
          Expanded(
            flex: 3,
            child: TextFormField(
              initialValue: t.label,
              decoration: const InputDecoration(labelText: 'الاسم', hintText: '1.5 مم'),
              onChanged: (v) => cubit.updateThickness(t.copyWith(label: v)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: TextFormField(
              initialValue: t.valueMm == 0 ? '' : '${t.valueMm}',
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'مم'),
              onChanged: (v) => cubit.updateThickness(t.copyWith(valueMm: double.tryParse(v.trim()) ?? 0)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 3,
            child: TextFormField(
              initialValue: _pounds(t.priceCents),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'السعر', suffixText: 'ج.م'),
              onChanged: (v) => cubit.updateThickness(t.copyWith(priceCents: _cents(v))),
            ),
          ),
        ],
      ),
    );
  }
}

class _ColorRow extends StatelessWidget {
  final ColorKind kind;
  final ColorOption c;
  const _ColorRow({super.key, required this.kind, required this.c});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ModelEditorCubit>();
    return _OptionCard(
      active: c.isActive,
      onActive: (v) => cubit.updateColor(kind, c.copyWith(isActive: v)),
      onRemove: () => cubit.removeColor(kind, c.id),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                flex: 3,
                child: TextFormField(
                  initialValue: c.name,
                  decoration: const InputDecoration(labelText: 'اسم اللون', hintText: 'أسود مطفي'),
                  onChanged: (v) => cubit.updateColor(kind, c.copyWith(name: v)),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                flex: 2,
                child: TextFormField(
                  initialValue: _pounds(c.surchargeCents),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'زيادة', suffixText: 'ج.م', hintText: '0'),
                  onChanged: (v) => cubit.updateColor(kind, c.copyWith(surchargeCents: _cents(v))),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          HexColorField(value: c.hex, onChanged: (v) => cubit.updateColor(kind, c.copyWith(hex: v))),
        ],
      ),
    );
  }
}

class _OptionCard extends StatelessWidget {
  final bool active;
  final ValueChanged<bool> onActive;
  final VoidCallback onRemove;
  final Widget child;
  const _OptionCard({required this.active, required this.onActive, required this.onRemove, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(10, 6, 10, 10),
      decoration: BoxDecoration(
        color: active ? AppColors.surface : AppColors.surfaceMuted,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Switch(value: active, onChanged: onActive),
              Text(active ? 'شغّال' : 'مقفول (مش ظاهر في الموقع)',
                  style: TextStyle(fontSize: 12.5, color: active ? AppColors.success : AppColors.textMuted)),
              const Spacer(),
              IconButton(
                tooltip: 'امسح',
                onPressed: onRemove,
                icon: const Icon(Icons.delete_outline, color: AppColors.error),
              ),
            ],
          ),
          child,
        ],
      ),
    );
  }
}

// ── Images ──────────────────────────────────────────────────────────────────

Future<void> _pick(BuildContext context, ImageSlot slot) async {
  final cubit = context.read<ModelEditorCubit>();
  // Masks need transparency and exact pixels: no recompression for them.
  final keepOriginal = slot is MaskSlot;
  final file = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    maxWidth: keepOriginal ? null : 2400,
    imageQuality: keepOriginal ? null : 90,
    requestFullMetadata: false,
  );
  if (file != null) await cubit.uploadImage(slot, file.path);
}

class _ImagesSection extends StatelessWidget {
  const _ImagesSection();

  @override
  Widget build(BuildContext context) {
    final s = context.watch<ModelEditorCubit>().state;
    final m = s.model;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const _MaskGuide(),
        const SizedBox(height: 10),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
                child: _ImageSlotTile(label: 'الصورة الأساسية *', image: m.baseImage, slot: const BaseImageSlot())),
            const SizedBox(width: 8),
            Expanded(
                child: _ImageSlotTile(
                    label: 'ماسك الجسم (اختياري)', image: m.bodyMask, slot: const MaskSlot(ColorKind.body))),
            const SizedBox(width: 8),
            Expanded(
                child: _ImageSlotTile(
                    label: 'ماسك الكماليات (اختياري)',
                    image: m.accessoryMask,
                    slot: const MaskSlot(ColorKind.accessory))),
          ],
        ),
        const SizedBox(height: 14),
        Text('صور المعرض (${m.gallery.length}/${ModelRules.maxGallery})',
            style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (var i = 0; i < m.gallery.length; i++)
              _Thumb(image: m.gallery[i], onRemove: () => context.read<ModelEditorCubit>().removeGalleryImage(i)),
            if (m.gallery.length < ModelRules.maxGallery)
              _AddTile(
                  busy: s.uploading.contains(const GallerySlot().key),
                  onTap: () => _pick(context, const GallerySlot())),
          ],
        ),
      ],
    );
  }
}

class _MaskGuide extends StatelessWidget {
  const _MaskGuide();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: AppColors.infoSoft, borderRadius: BorderRadius.circular(12)),
      child: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('إزاي تجهّز الماسكات', style: TextStyle(fontWeight: FontWeight.w900, color: AppColors.info)),
          SizedBox(height: 4),
          Text('• لو هترفع ماسكات بنفسك: صوّر الموديل بلون فاتح محايد (رمادي فاتح) على خلفية سادة.\n'
              '• مش لازم ترفع ماسكات: لو مارفعتهاش، التطبيق وانت بتحفظ يدوّر على الأجزاء المدهونة '
              'بلون واضح (زي الأزرق) ويخليها تاخد لون الجسم، والباقي يفضل زي ما هو. '
              'ارفع ماسك الكماليات لما تحب الكماليات تتلوّن لوحدها.\n'
              '• مفيش صورة خالص؟ لو حفظت الموديل وهو منشور، التطبيق يحط له شكل مكنة جاهز بيتلوّن '
              'بلون الجسم والكماليات، ولما ترفع صورة حقيقية تاخد مكانه.\n'
              '• كل ماسك PNG بنفس مقاس الصورة الأساسية بالظبط (نفس العرض والطول بالبكسل).\n'
              '• في الماسك: الجزء اللي هيتلوّن أبيض أو أي لون، وباقي الصورة شفاف.\n'
              '• ماسك للجسم وماسك للكماليات، ومينفعش يغطوا نفس الجزء.'),
        ],
      ),
    );
  }
}

class _ImageSlotTile extends StatelessWidget {
  final String label;
  final ImageRef image;
  final ImageSlot slot;
  const _ImageSlotTile({required this.label, required this.image, required this.slot});

  @override
  Widget build(BuildContext context) {
    final busy = context.select<ModelEditorCubit, bool>((c) => c.state.uploading.contains(slot.key));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(label, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        AspectRatio(
          aspectRatio: 1,
          child: InkWell(
            onTap: busy ? null : () => _pick(context, slot),
            borderRadius: BorderRadius.circular(10),
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: image.isEmpty ? AppColors.borderStrong : AppColors.success),
              ),
              clipBehavior: Clip.antiAlias,
              child: busy
                  ? const Center(child: CircularProgressIndicator())
                  : image.isEmpty
                      ? const Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [Icon(Icons.upload_outlined), Text('ارفع', style: TextStyle(fontSize: 12))],
                        )
                      : CatalogImage(image: image),
            ),
          ),
        ),
        if (!image.isEmpty)
          Text('${image.width}×${image.height}',
              textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
      ],
    );
  }
}

class _Thumb extends StatelessWidget {
  final ImageRef image;
  final VoidCallback onRemove;
  const _Thumb({required this.image, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: CatalogImage(image: image, width: 84, height: 84, fit: BoxFit.cover)),
        PositionedDirectional(
          top: 0,
          end: 0,
          child: IconButton.filledTonal(
            tooltip: 'امسح الصورة',
            iconSize: 16,
            visualDensity: VisualDensity.compact,
            onPressed: onRemove,
            icon: const Icon(Icons.close),
          ),
        ),
      ],
    );
  }
}

class _AddTile extends StatelessWidget {
  final bool busy;
  final VoidCallback onTap;
  const _AddTile({required this.busy, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: busy ? null : onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        width: 84,
        height: 84,
        decoration:
            BoxDecoration(borderRadius: BorderRadius.circular(10), border: Border.all(color: AppColors.borderStrong)),
        child: busy ? const Center(child: CircularProgressIndicator()) : const Icon(Icons.add_photo_alternate_outlined),
      ),
    );
  }
}

class _CombosGrid extends StatelessWidget {
  const _CombosGrid();

  @override
  Widget build(BuildContext context) {
    final s = context.watch<ModelEditorCubit>().state;
    final m = s.model;
    Widget dot(ColorOption c) => Container(
          width: 16,
          height: 16,
          decoration: BoxDecoration(
              color: colorFromHex(c.hex), shape: BoxShape.circle, border: Border.all(color: Colors.black26)),
        );
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Table(
        defaultColumnWidth: const FixedColumnWidth(76),
        defaultVerticalAlignment: TableCellVerticalAlignment.middle,
        children: [
          TableRow(children: [
            const SizedBox(height: 40, child: Center(child: Text('جسم ╲ كماليات', style: TextStyle(fontSize: 10)))),
            for (final a in m.accessoryColors)
              Padding(
                padding: const EdgeInsets.all(4),
                child: Column(children: [
                  dot(a),
                  Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11))
                ]),
              ),
          ]),
          for (final b in m.bodyColors)
            TableRow(children: [
              Padding(
                padding: const EdgeInsets.all(4),
                child: Column(children: [
                  dot(b),
                  Text(b.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11))
                ]),
              ),
              for (final a in m.accessoryColors)
                _ComboCell(
                    comboKey: ModelEntity.comboKey(b.id, a.id),
                    image: m.comboImages[ModelEntity.comboKey(b.id, a.id)],
                    busy: s.uploading.contains(ComboSlot(ModelEntity.comboKey(b.id, a.id)).key)),
            ]),
        ],
      ),
    );
  }
}

class _ComboCell extends StatelessWidget {
  final String comboKey;
  final ImageRef? image;
  final bool busy;
  const _ComboCell({required this.comboKey, required this.image, required this.busy});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ModelEditorCubit>();
    return Padding(
      padding: const EdgeInsets.all(4),
      child: AspectRatio(
        aspectRatio: 1,
        child: InkWell(
          onTap: busy ? null : () => _pick(context, ComboSlot(comboKey)),
          onLongPress: image == null ? null : () => cubit.removeComboImage(comboKey),
          borderRadius: BorderRadius.circular(8),
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: image == null ? AppColors.border : AppColors.success),
            ),
            clipBehavior: Clip.antiAlias,
            child: busy
                ? const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))
                : image == null
                    ? const Icon(Icons.add, size: 18, color: AppColors.textMuted)
                    : Tooltip(message: 'ضغطة طويلة للمسح', child: CatalogImage(image: image!, fit: BoxFit.cover)),
          ),
        ),
      ),
    );
  }
}

// ── Bottom bar ──────────────────────────────────────────────────────────────

class _BottomBar extends StatelessWidget {
  final ModelEditorState state;
  const _BottomBar({required this.state});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ModelEditorCubit>();
    return SafeArea(
      child: Container(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        decoration: const BoxDecoration(
          color: AppColors.surface,
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: Row(
          children: [
            Expanded(
              child: SegmentedButton<ModelStatus>(
                showSelectedIcon: false,
                segments: [for (final s in ModelStatus.values) ButtonSegment(value: s, label: Text(s.label))],
                selected: {state.model.status},
                onSelectionChanged: (v) => cubit.setStatus(v.first),
              ),
            ),
            const SizedBox(width: 10),
            FilledButton.icon(
              onPressed: state.saving || state.uploading.isNotEmpty ? null : cubit.save,
              icon: state.saving
                  ? const SizedBox(
                      width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.save_outlined),
              label: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );
  }
}
