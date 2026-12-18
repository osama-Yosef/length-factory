import 'catalog_entities.dart';

/// T102 — The editor's rules, pure so they are unit-tested and shared by the cubit.
class ModelRules {
  ModelRules._();

  static const maxGallery = 8;
  static final slugPattern = RegExp(r'^[a-z0-9]+(?:-[a-z0-9]+)*$');
  static final hexPattern = RegExp(r'^#[0-9A-Fa-f]{6}$');

  /// Problems that block saving (in Arabic, shown as a list in the editor).
  static List<String> saveErrors(ModelEntity m) {
    final e = <String>[];
    final name = m.name.trim();
    if (name.length < 2 || name.length > 80) e.add('اسم الموديل من 2 لـ 80 حرف.');
    if (m.type.trim().isEmpty || m.type.trim().length > 40) e.add('اكتب نوع الموديل (لحد 40 حرف).');
    if (m.description.length > 2000) e.add('الوصف لحد 2000 حرف.');
    if (m.slug.length < 2 || m.slug.length > 80 || !slugPattern.hasMatch(m.slug)) {
      e.add('الرابط (slug) بحروف إنجليزي صغيرة وأرقام وشرطة بس، زي tolo-saqet.');
    }
    if (m.thicknesses.isEmpty) e.add('ضيف تخانة واحدة على الأقل.');
    if (m.bodyColors.isEmpty) e.add('ضيف لون جسم واحد على الأقل.');
    if (m.accessoryColors.isEmpty) e.add('ضيف لون كماليات واحد على الأقل.');
    for (final t in m.thicknesses) {
      if (t.label.trim().isEmpty) e.add('كل تخانة لازم يكون ليها اسم (زي "1.5 مم").');
      if (t.priceCents <= 0) e.add('سعر التخانة "${t.label}" لازم يكون أكبر من صفر.');
      if (t.valueMm <= 0) e.add('سُمك التخانة "${t.label}" بالمللي لازم يكون أكبر من صفر.');
    }
    for (final c in [...m.bodyColors, ...m.accessoryColors]) {
      if (c.name.trim().isEmpty) e.add('كل لون لازم يكون ليه اسم.');
      if (!hexPattern.hasMatch(c.hex)) e.add('كود اللون "${c.name}" لازم يكون زي #1C1C1E.');
      if (c.surchargeCents < 0) e.add('زيادة اللون "${c.name}" مينفعش تكون بالسالب.');
    }
    if (!_uniqueIds(m.thicknesses.map((t) => t.id)) ||
        !_uniqueIds(m.bodyColors.map((c) => c.id)) ||
        !_uniqueIds(m.accessoryColors.map((c) => c.id))) {
      e.add('فيه اختيارين بنفس الكود. امسح واحد منهم.');
    }
    if (m.gallery.length > maxGallery) e.add('صور المعرض لحد $maxGallery صور.');
    e.addAll(_sizeErrors(m));
    return e.toSet().toList();
  }

  /// Extra problems that block publishing (the website needs the images and something to sell).
  static List<String> publishErrors(ModelEntity m) {
    final e = <String>[...saveErrors(m)];
    if (m.baseImage.isEmpty) {
      e.add('ارفع الصورة الأساسية قبل النشر، أو افتح الموديل واحفظه وهو منشور وهياخد الشكل الجاهز.');
    }
    if (m.bodyMask.isEmpty) e.add('ارفع ماسك الجسم قبل النشر.');
    if (m.accessoryMask.isEmpty) e.add('ارفع ماسك الكماليات قبل النشر.');
    if (!m.thicknesses.any((t) => t.isActive) ||
        !m.bodyColors.any((c) => c.isActive) ||
        !m.accessoryColors.any((c) => c.isActive)) {
      e.add('لازم يكون فيه تخانة ولون جسم ولون كماليات شغالين على الأقل.');
    }
    return e.toSet().toList();
  }

  static List<String> _sizeErrors(ModelEntity m) {
    if (m.baseImage.isEmpty) return const [];
    return [
      if (!m.bodyMask.isEmpty && !m.bodyMask.sameSizeAs(m.baseImage))
        'ماسك الجسم مقاسه ${m.bodyMask.width}×${m.bodyMask.height} والصورة الأساسية ${m.baseImage.width}×${m.baseImage.height}. لازم يبقوا نفس المقاس.',
      if (!m.accessoryMask.isEmpty && !m.accessoryMask.sameSizeAs(m.baseImage))
        'ماسك الكماليات مقاسه ${m.accessoryMask.width}×${m.accessoryMask.height} والصورة الأساسية ${m.baseImage.width}×${m.baseImage.height}. لازم يبقوا نفس المقاس.',
    ];
  }

  /// Options already saved may be in old orders and carts: they can be switched off,
  /// never removed. Options added in this editing session can be removed freely.
  static bool canRemoveOption(String id, Iterable<String> savedIds) => !savedIds.contains(id);

  static bool _uniqueIds(Iterable<String> ids) {
    final list = ids.toList();
    return list.toSet().length == list.length;
  }
}
