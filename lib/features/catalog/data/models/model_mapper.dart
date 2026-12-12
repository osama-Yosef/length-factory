import 'package:cloud_firestore/cloud_firestore.dart';

import '../../domain/entities/catalog_entities.dart';

/// Firestore ⇄ entity for `models/{id}`. Keeps the exact shape the website and the
/// rules expect (site/src/lib/catalog.ts, firestore.rules).
class ModelMapper {
  ModelMapper._();

  static ImageRef image(Object? v) {
    if (v is! Map) return ImageRef.empty;
    return ImageRef(
      publicId: v['publicId'] as String? ?? '',
      width: (v['width'] as num?)?.toInt() ?? 0,
      height: (v['height'] as num?)?.toInt() ?? 0,
    );
  }

  static Map<String, dynamic> imageToMap(ImageRef i) => {'publicId': i.publicId, 'width': i.width, 'height': i.height};

  static List<Map> _list(Object? v) => v is List ? v.whereType<Map>().toList() : const [];

  static ModelEntity fromDoc(String id, Map<String, dynamic> d) => ModelEntity(
        id: id,
        name: d['name'] as String? ?? '',
        type: d['type'] as String? ?? '',
        description: d['description'] as String? ?? '',
        slug: d['slug'] as String? ?? '',
        status: ModelStatus.fromWire(d['status']),
        baseImage: image(d['baseImage']),
        bodyMask: image(d['bodyMask']),
        accessoryMask: image(d['accessoryMask']),
        gallery: (d['gallery'] is List ? d['gallery'] as List : const []).map(image).toList(),
        thicknesses: _list(d['thicknesses'])
            .map((t) => ThicknessOption(
                  id: t['id'] as String? ?? '',
                  label: t['label'] as String? ?? '',
                  valueMm: (t['valueMm'] as num?)?.toDouble() ?? 0,
                  priceCents: (t['priceCents'] as num?)?.toInt() ?? 0,
                  isActive: t['isActive'] as bool? ?? true,
                ))
            .toList(),
        bodyColors: _list(d['bodyColors']).map(_color).toList(),
        accessoryColors: _list(d['accessoryColors']).map(_color).toList(),
        comboImages: {
          for (final e in ((d['comboImages'] as Map?) ?? const {}).entries) e.key as String: image(e.value),
        },
        sortOrder: (d['sortOrder'] as num?)?.toInt() ?? 0,
        updatedAt: (d['updatedAt'] as Timestamp?)?.toDate(),
      );

  static ColorOption _color(Map c) => ColorOption(
        id: c['id'] as String? ?? '',
        name: c['name'] as String? ?? '',
        hex: c['hex'] as String? ?? '#000000',
        surchargeCents: (c['surchargeCents'] as num?)?.toInt() ?? 0,
        isActive: c['isActive'] as bool? ?? true,
      );

  static Map<String, dynamic> toMap(ModelEntity m) => {
        'name': m.name.trim(),
        'nameLower': m.name.trim().toLowerCase(),
        'type': m.type.trim(),
        'description': m.description.trim(),
        'slug': m.slug,
        'status': m.status.wire,
        'baseImage': imageToMap(m.baseImage),
        'bodyMask': imageToMap(m.bodyMask),
        'accessoryMask': imageToMap(m.accessoryMask),
        'gallery': m.gallery.map(imageToMap).toList(),
        'thicknesses': m.thicknesses
            .map((t) => {
                  'id': t.id,
                  'label': t.label.trim(),
                  'valueMm': t.valueMm,
                  'priceCents': t.priceCents,
                  'isActive': t.isActive,
                })
            .toList(),
        'bodyColors': m.bodyColors.map(_colorToMap).toList(),
        'accessoryColors': m.accessoryColors.map(_colorToMap).toList(),
        'comboImages': {for (final e in m.comboImages.entries) e.key: imageToMap(e.value)},
        'sortOrder': m.sortOrder,
      };

  static Map<String, dynamic> _colorToMap(ColorOption c) => {
        'id': c.id,
        'name': c.name.trim(),
        'hex': c.hex.toUpperCase(),
        'surchargeCents': c.surchargeCents,
        'isActive': c.isActive,
      };
}
