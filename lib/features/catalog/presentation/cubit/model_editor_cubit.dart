import 'dart:math';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/services/image_upload_service.dart';
import '../../data/services/auto_masker.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/entities/model_rules.dart';
import '../../domain/repositories/catalog_repository.dart';
import '../../domain/usecases/catalog_usecases.dart';

enum ColorKind { body, accessory }

/// Where an uploaded image goes.
sealed class ImageSlot extends Equatable {
  const ImageSlot();
  String get key;
  @override
  List<Object?> get props => [key];
}

class BaseImageSlot extends ImageSlot {
  const BaseImageSlot();
  @override
  String get key => 'base';
}

class MaskSlot extends ImageSlot {
  final ColorKind kind;
  const MaskSlot(this.kind);
  @override
  String get key => 'mask-${kind.name}';
}

class GallerySlot extends ImageSlot {
  const GallerySlot();
  @override
  String get key => 'gallery';
}

class ComboSlot extends ImageSlot {
  final String comboKey;
  const ComboSlot(this.comboKey);
  @override
  String get key => 'combo-$comboKey';
}

class ModelEditorState extends Equatable {
  final ModelEntity model;
  final bool isNew;

  /// Option ids already saved in Firestore: these can be switched off, never removed.
  final Set<String> savedOptionIds;
  final bool saving;
  final Set<String> uploading;

  /// Shown after a save attempt (empty = nothing to fix).
  final List<String> errors;

  /// One-shot messages (snack bars).
  final String? message;
  final bool messageIsError;
  final int messageStamp;

  /// Becomes true after a successful save; the screen pops.
  final bool saved;

  const ModelEditorState({
    required this.model,
    required this.isNew,
    this.savedOptionIds = const {},
    this.saving = false,
    this.uploading = const {},
    this.errors = const [],
    this.message,
    this.messageIsError = false,
    this.messageStamp = 0,
    this.saved = false,
  });

  bool get dirtyFree => !saving && uploading.isEmpty;

  ModelEditorState copyWith({
    ModelEntity? model,
    bool? isNew,
    Set<String>? savedOptionIds,
    bool? saving,
    Set<String>? uploading,
    List<String>? errors,
    String? message,
    bool messageIsError = false,
    bool? saved,
  }) =>
      ModelEditorState(
        model: model ?? this.model,
        isNew: isNew ?? this.isNew,
        savedOptionIds: savedOptionIds ?? this.savedOptionIds,
        saving: saving ?? this.saving,
        uploading: uploading ?? this.uploading,
        errors: errors ?? this.errors,
        message: message,
        messageIsError: messageIsError,
        messageStamp: message != null ? messageStamp + 1 : messageStamp,
        saved: saved ?? this.saved,
      );

  @override
  List<Object?> get props =>
      [model, isNew, savedOptionIds, saving, uploading, errors, message, messageIsError, messageStamp, saved];
}

/// T102 — The model editor. Keeps the draft in memory and enforces the rules:
/// at least one of each option, unique option ids, saved options are switched off
/// instead of removed, masks the same size as the base image, and publishing only
/// with all three images.
class ModelEditorCubit extends Cubit<ModelEditorState> with SafeEmit<ModelEditorState> {
  final CatalogRepository _repo;
  final SaveModelUseCase _save;
  final SignedImageUploader _uploader;
  final AutoMasker? _masker;
  final Random _random;

  ModelEditorCubit(CatalogRepository repo, this._save, this._uploader,
      {ModelEntity? existing, int nextSortOrder = 0, Random? random, AutoMasker? masker})
      : _repo = repo,
        _masker = masker,
        _random = random ?? Random.secure(),
        super(existing != null
            ? ModelEditorState(
                model: existing,
                isNew: false,
                savedOptionIds: {
                  ...existing.thicknesses.map((t) => 't:${t.id}'),
                  ...existing.bodyColors.map((c) => 'b:${c.id}'),
                  ...existing.accessoryColors.map((c) => 'a:${c.id}'),
                },
              )
            : ModelEditorState(
                model: ModelEntity(id: repo.newModelId(), sortOrder: nextSortOrder),
                isNew: true,
              ));

  ModelEntity get _m => state.model;

  String _newId(String prefix) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return prefix + List.generate(6, (_) => chars[_random.nextInt(chars.length)]).join();
  }

  void _set(ModelEntity m) => safeEmit(state.copyWith(model: m));

  // ── Basics ──────────────────────────────────────────────────────────────
  void setName(String v) => _set(_m.copyWith(name: v));
  void setType(String v) => _set(_m.copyWith(type: v));
  void setDescription(String v) => _set(_m.copyWith(description: v));
  void setSlug(String v) => _set(_m.copyWith(slug: v.trim().toLowerCase()));
  void setStatus(ModelStatus s) => _set(_m.copyWith(status: s));

  // ── Thicknesses ─────────────────────────────────────────────────────────
  void addThickness() => _set(_m.copyWith(thicknesses: [
        ..._m.thicknesses,
        ThicknessOption(id: _newId('t'), label: '', valueMm: 0, priceCents: 0),
      ]));

  void updateThickness(ThicknessOption t) =>
      _set(_m.copyWith(thicknesses: [for (final o in _m.thicknesses) o.id == t.id ? t : o]));

  /// Removes an option added in this session; a saved one is switched off instead.
  void removeThickness(String id) {
    if (!ModelRules.canRemoveOption('t:$id', state.savedOptionIds)) {
      final t = _m.thicknesses.firstWhere((o) => o.id == id);
      updateThickness(t.copyWith(isActive: false));
      _info('التخانة دي محفوظة ويمكن تكون في طلبات قديمة، فاتقفلت بدل ما تتمسح.');
      return;
    }
    _set(_m.copyWith(thicknesses: _m.thicknesses.where((o) => o.id != id).toList()));
  }

  // ── Colours ─────────────────────────────────────────────────────────────
  List<ColorOption> colors(ColorKind k) => k == ColorKind.body ? _m.bodyColors : _m.accessoryColors;

  void _setColors(ColorKind k, List<ColorOption> list) =>
      _set(k == ColorKind.body ? _m.copyWith(bodyColors: list) : _m.copyWith(accessoryColors: list));

  void addColor(ColorKind k) =>
      _setColors(k, [...colors(k), ColorOption(id: _newId(k == ColorKind.body ? 'b' : 'a'), name: '', hex: '#808080')]);

  void updateColor(ColorKind k, ColorOption c) => _setColors(k, [for (final o in colors(k)) o.id == c.id ? c : o]);

  /// A new model starts with every factory colour switched on (called once by the screen).
  Future<void> startWithFactoryColors() async {
    if (!state.isNew || _m.bodyColors.isNotEmpty || _m.accessoryColors.isNotEmpty) return;
    final res = await _repo.getColorLibrary();
    res.fold((_) => _error('ماقدرتش أجيب ألوان المصنع. ضيف الألوان يدوي أو جرّب تاني.'), (lib) {
      // The admin may have added colours while the library was loading: keep them.
      _set(_m.copyWith(
        bodyColors: ColorLibrary.merge(_m.bodyColors, lib.bodyColors),
        accessoryColors: ColorLibrary.merge(_m.accessoryColors, lib.accessoryColors),
      ));
    });
  }

  /// Adds the factory colours this model does not have yet (switched on).
  Future<void> addFactoryColors() async {
    final res = await _repo.getColorLibrary();
    res.fold((_) => _error('ماقدرتش أجيب ألوان المصنع. جرّب تاني.'), (lib) {
      if (lib.isEmpty) return _info('لسه مافيش ألوان مصنع. ضيفها من شاشة "ألوان المصنع".');
      final body = ColorLibrary.merge(_m.bodyColors, lib.bodyColors);
      final acc = ColorLibrary.merge(_m.accessoryColors, lib.accessoryColors);
      final added = body.length - _m.bodyColors.length + acc.length - _m.accessoryColors.length;
      _set(_m.copyWith(bodyColors: body, accessoryColors: acc));
      _info(added == 0 ? 'كل ألوان المصنع موجودة في الموديل ده.' : 'اتضاف $added لون من ألوان المصنع.');
    });
  }

  void removeColor(ColorKind k, String id) {
    final prefix = k == ColorKind.body ? 'b' : 'a';
    if (!ModelRules.canRemoveOption('$prefix:$id', state.savedOptionIds)) {
      updateColor(k, colors(k).firstWhere((o) => o.id == id).copyWith(isActive: false));
      _info('اللون ده محفوظ ويمكن يكون في طلبات قديمة، فاتقفل بدل ما يتمسح.');
      return;
    }
    // Combo photos of a removed colour go with it.
    final combos = Map.of(_m.comboImages)
      ..removeWhere((key, _) => k == ColorKind.body ? key.startsWith('${id}__') : key.endsWith('__$id'));
    final list = colors(k).where((o) => o.id != id).toList();
    _set((k == ColorKind.body ? _m.copyWith(bodyColors: list) : _m.copyWith(accessoryColors: list))
        .copyWith(comboImages: combos));
  }

  // ── Images ──────────────────────────────────────────────────────────────
  Future<void> uploadImage(ImageSlot slot, String filePath) async {
    if (slot is GallerySlot && _m.gallery.length >= ModelRules.maxGallery) {
      return _error('المعرض فيه ${ModelRules.maxGallery} صور، وده الحد الأقصى.');
    }
    // Masks must match the base image exactly, or the colours land in the wrong place.
    if (slot is MaskSlot && !_m.baseImage.isEmpty) {
      final size = await _uploader.sizeOf(filePath);
      if (size.width != _m.baseImage.width || size.height != _m.baseImage.height) {
        return _error('الماسك مقاسه ${size.width}×${size.height} والصورة الأساسية '
            '${_m.baseImage.width}×${_m.baseImage.height}. لازم يبقوا نفس المقاس بالظبط.');
      }
    }
    safeEmit(state.copyWith(uploading: {...state.uploading, slot.key}));
    final r = await _uploader.upload(
      filePath: filePath,
      purpose: switch (slot) {
        BaseImageSlot() => UploadPurpose.base,
        MaskSlot() => UploadPurpose.mask,
        GallerySlot() => UploadPurpose.gallery,
        ComboSlot() => UploadPurpose.combo,
      },
      modelId: _m.id,
    );
    final uploading = {...state.uploading}..remove(slot.key);
    r.fold(
      (f) => safeEmit(state.copyWith(uploading: uploading, message: f.message, messageIsError: true)),
      (img) {
        final m = switch (slot) {
          BaseImageSlot() => _m.copyWith(baseImage: img),
          MaskSlot(kind: ColorKind.body) => _m.copyWith(bodyMask: img),
          MaskSlot(kind: ColorKind.accessory) => _m.copyWith(accessoryMask: img),
          GallerySlot() => _m.copyWith(gallery: [..._m.gallery, img]),
          ComboSlot(:final comboKey) => _m.copyWith(comboImages: {..._m.comboImages, comboKey: img}),
        };
        // Masks of another size belong to the old picture (or the stand-in drawing): drop
        // them, and saving makes new ones from this photo unless the admin uploads some.
        final masksOff = slot is BaseImageSlot &&
            ((!m.bodyMask.isEmpty && !m.bodyMask.sameSizeAs(img)) ||
                (!m.accessoryMask.isEmpty && !m.accessoryMask.sameSizeAs(img)));
        safeEmit(state.copyWith(
          model: masksOff ? m.copyWith(bodyMask: ImageRef.empty, accessoryMask: ImageRef.empty) : m,
          uploading: uploading,
          message: masksOff
              ? 'اترفعت الصورة. الماسكات القديمة اتشالت لأنها مقاسها مختلف: وانت بتحفظ هعمل ماسك من الصورة، أو ارفع ماسكات بنفس المقاس.'
              : 'اترفعت الصورة',
          messageIsError: masksOff,
        ));
      },
    );
  }

  void removeGalleryImage(int index) => _set(_m.copyWith(gallery: [..._m.gallery]..removeAt(index)));

  void removeComboImage(String key) => _set(_m.copyWith(comboImages: Map.of(_m.comboImages)..remove(key)));

  // ── Save ────────────────────────────────────────────────────────────────
  Future<void> save() async {
    if (state.saving) return;
    await _defaultColors();
    if (!await _defaultMasks()) return;
    final errors = _m.status == ModelStatus.published ? ModelRules.publishErrors(_m) : ModelRules.saveErrors(_m);
    if (errors.isNotEmpty) {
      safeEmit(state.copyWith(errors: errors, message: 'فيه ${errors.length} حاجة محتاجة تتظبط', messageIsError: true));
      return;
    }
    safeEmit(state.copyWith(saving: true, errors: const []));
    final r = await _save(_m, isNew: state.isNew);
    r.fold(
      (f) => safeEmit(state.copyWith(saving: false, errors: [f.message], message: f.message, messageIsError: true)),
      (_) => safeEmit(state.copyWith(saving: false, saved: true, message: 'اتحفظ الموديل')),
    );
  }

  /// No colours yet: the factory colours, all switched on (the admin can turn some off).
  Future<void> _defaultColors() async {
    if (_m.bodyColors.isNotEmpty && _m.accessoryColors.isNotEmpty) return;
    final res = await _repo.getColorLibrary();
    res.fold((_) {}, (lib) {
      _set(_m.copyWith(
        bodyColors: _m.bodyColors.isEmpty ? lib.bodyColors : _m.bodyColors,
        accessoryColors: _m.accessoryColors.isEmpty ? lib.accessoryColors : _m.accessoryColors,
      ));
    });
  }

  /// A base photo without masks: make them from the photo, so its painted parts take the
  /// body colour. Published with no photo at all: the stand-in drawing, coloured the same
  /// way. Returns false (and shows why) when that failed.
  Future<bool> _defaultMasks() async {
    final masker = _masker;
    if (masker == null) return true;
    final noPhoto = _m.baseImage.isEmpty;
    if (noPhoto && _m.status != ModelStatus.published) return true;
    if (!noPhoto && !_m.bodyMask.isEmpty && !_m.accessoryMask.isEmpty) return true;
    safeEmit(state.copyWith(
        saving: true, message: noPhoto ? 'بحط الشكل الجاهز لحد ما ترفع صورة…' : 'بعمل الماسك من الصورة الأساسية…'));
    final r = noPhoto ? await masker.fillDefault(_m) : await masker.fill(_m);
    return r.fold(
      (f) {
        safeEmit(state.copyWith(saving: false, errors: [f.message], message: f.message, messageIsError: true));
        return false;
      },
      (masks) {
        safeEmit(state.copyWith(
            saving: false,
            model: _m.copyWith(baseImage: masks.base, bodyMask: masks.body, accessoryMask: masks.accessory)));
        return true;
      },
    );
  }

  void _info(String m) => safeEmit(state.copyWith(message: m));
  void _error(String m) => safeEmit(state.copyWith(message: m, messageIsError: true));
}
