import 'package:equatable/equatable.dart';

/// T099 — Catalog entities (data-model.md → models/{modelId}). Prices are integer cents.

/// A Cloudinary image: public id plus its real size (masks must match the base image).
class ImageRef extends Equatable {
  final String publicId;
  final int width;
  final int height;

  const ImageRef({required this.publicId, required this.width, required this.height});

  /// Placeholder for a draft that has no image yet (the rules require the keys).
  static const empty = ImageRef(publicId: '', width: 0, height: 0);

  bool get isEmpty => publicId.isEmpty;
  bool sameSizeAs(ImageRef o) => width == o.width && height == o.height;

  @override
  List<Object?> get props => [publicId, width, height];
}

class ThicknessOption extends Equatable {
  final String id;
  final String label;
  final double valueMm;
  final int priceCents;
  final bool isActive;

  const ThicknessOption({
    required this.id,
    required this.label,
    required this.valueMm,
    required this.priceCents,
    this.isActive = true,
  });

  ThicknessOption copyWith({String? label, double? valueMm, int? priceCents, bool? isActive}) => ThicknessOption(
        id: id,
        label: label ?? this.label,
        valueMm: valueMm ?? this.valueMm,
        priceCents: priceCents ?? this.priceCents,
        isActive: isActive ?? this.isActive,
      );

  @override
  List<Object?> get props => [id, label, valueMm, priceCents, isActive];
}

class ColorOption extends Equatable {
  final String id;
  final String name;

  /// `#RRGGBB`
  final String hex;

  /// 0 = normal colour, > 0 = premium colour surcharge per piece.
  final int surchargeCents;
  final bool isActive;

  const ColorOption({
    required this.id,
    required this.name,
    required this.hex,
    this.surchargeCents = 0,
    this.isActive = true,
  });

  ColorOption copyWith({String? name, String? hex, int? surchargeCents, bool? isActive}) => ColorOption(
        id: id,
        name: name ?? this.name,
        hex: hex ?? this.hex,
        surchargeCents: surchargeCents ?? this.surchargeCents,
        isActive: isActive ?? this.isActive,
      );

  @override
  List<Object?> get props => [id, name, hex, surchargeCents, isActive];
}

enum ModelStatus {
  draft('draft', 'مسودة'),
  published('published', 'منشور'),
  hidden('hidden', 'مخفي');

  final String wire;
  final String label;
  const ModelStatus(this.wire, this.label);

  static ModelStatus fromWire(Object? v) =>
      ModelStatus.values.firstWhere((s) => s.wire == v, orElse: () => ModelStatus.draft);
}

class ModelEntity extends Equatable {
  final String id;
  final String name;
  final String type;
  final String description;
  final String slug;
  final ModelStatus status;
  final ImageRef baseImage;
  final ImageRef bodyMask;
  final ImageRef accessoryMask;
  final List<ImageRef> gallery;
  final List<ThicknessOption> thicknesses;
  final List<ColorOption> bodyColors;
  final List<ColorOption> accessoryColors;

  /// key: `{bodyColorId}__{accessoryColorId}`
  final Map<String, ImageRef> comboImages;
  final int sortOrder;
  final DateTime? updatedAt;

  const ModelEntity({
    required this.id,
    this.name = '',
    this.type = '',
    this.description = '',
    this.slug = '',
    this.status = ModelStatus.draft,
    this.baseImage = ImageRef.empty,
    this.bodyMask = ImageRef.empty,
    this.accessoryMask = ImageRef.empty,
    this.gallery = const [],
    this.thicknesses = const [],
    this.bodyColors = const [],
    this.accessoryColors = const [],
    this.comboImages = const {},
    this.sortOrder = 0,
    this.updatedAt,
  });

  static String comboKey(String bodyColorId, String accessoryColorId) => '${bodyColorId}__$accessoryColorId';

  /// Cheapest active thickness (what the website shows as "from").
  int? get fromPriceCents {
    final prices = thicknesses.where((t) => t.isActive).map((t) => t.priceCents);
    return prices.isEmpty ? null : prices.reduce((a, b) => a < b ? a : b);
  }

  ModelEntity copyWith({
    String? name,
    String? type,
    String? description,
    String? slug,
    ModelStatus? status,
    ImageRef? baseImage,
    ImageRef? bodyMask,
    ImageRef? accessoryMask,
    List<ImageRef>? gallery,
    List<ThicknessOption>? thicknesses,
    List<ColorOption>? bodyColors,
    List<ColorOption>? accessoryColors,
    Map<String, ImageRef>? comboImages,
    int? sortOrder,
  }) =>
      ModelEntity(
        id: id,
        name: name ?? this.name,
        type: type ?? this.type,
        description: description ?? this.description,
        slug: slug ?? this.slug,
        status: status ?? this.status,
        baseImage: baseImage ?? this.baseImage,
        bodyMask: bodyMask ?? this.bodyMask,
        accessoryMask: accessoryMask ?? this.accessoryMask,
        gallery: gallery ?? this.gallery,
        thicknesses: thicknesses ?? this.thicknesses,
        bodyColors: bodyColors ?? this.bodyColors,
        accessoryColors: accessoryColors ?? this.accessoryColors,
        comboImages: comboImages ?? this.comboImages,
        sortOrder: sortOrder ?? this.sortOrder,
        updatedAt: updatedAt,
      );

  @override
  List<Object?> get props => [
        id,
        name,
        type,
        description,
        slug,
        status,
        baseImage,
        bodyMask,
        accessoryMask,
        gallery,
        thicknesses,
        bodyColors,
        accessoryColors,
        comboImages,
        sortOrder,
      ];
}

/// The factory's colours (`settings/colorLibrary`, admin only). A new model starts with all
/// of them switched on; each model can then switch a colour off or change its surcharge.
class ColorLibrary extends Equatable {
  final List<ColorOption> bodyColors;
  final List<ColorOption> accessoryColors;

  const ColorLibrary({this.bodyColors = const [], this.accessoryColors = const []});

  static const empty = ColorLibrary();

  bool get isEmpty => bodyColors.isEmpty && accessoryColors.isEmpty;

  ColorLibrary copyWith({List<ColorOption>? bodyColors, List<ColorOption>? accessoryColors}) => ColorLibrary(
        bodyColors: bodyColors ?? this.bodyColors,
        accessoryColors: accessoryColors ?? this.accessoryColors,
      );

  /// [current] plus every library colour it does not have yet (same id, or same name and
  /// hex), switched on. Colours already on the model keep their own state and surcharge.
  static List<ColorOption> merge(List<ColorOption> current, List<ColorOption> library) {
    String sig(ColorOption c) => '${c.name.trim().toLowerCase()}|${c.hex.toUpperCase()}';
    final ids = {for (final c in current) c.id};
    final sigs = {for (final c in current) sig(c)};
    return [
      ...current,
      for (final c in library)
        if (!ids.contains(c.id) && !sigs.contains(sig(c))) c.copyWith(isActive: true),
    ];
  }

  @override
  List<Object?> get props => [bodyColors, accessoryColors];
}
