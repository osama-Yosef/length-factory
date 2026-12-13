import '../../domain/entities/catalog_entities.dart';

/// `settings/colorLibrary` ⇄ [ColorLibrary]. The library keeps no on/off state: every
/// colour in it is offered to new models.
class ColorLibraryMapper {
  static ColorLibrary fromMap(Map<String, dynamic>? d) => d == null
      ? ColorLibrary.empty
      : ColorLibrary(bodyColors: _colors(d['bodyColors']), accessoryColors: _colors(d['accessoryColors']));

  static List<ColorOption> _colors(Object? v) => [
        for (final c in (v is List ? v : const []))
          if (c is Map && c['id'] is String && (c['id'] as String).isNotEmpty)
            ColorOption(
              id: c['id'] as String,
              name: c['name'] as String? ?? '',
              hex: c['hex'] as String? ?? '#000000',
              surchargeCents: (c['surchargeCents'] as num?)?.toInt() ?? 0,
            ),
      ];

  static Map<String, dynamic> toMap(ColorLibrary l) => {
        'bodyColors': l.bodyColors.map(_toMap).toList(),
        'accessoryColors': l.accessoryColors.map(_toMap).toList(),
      };

  static Map<String, dynamic> _toMap(ColorOption c) => {
        'id': c.id,
        'name': c.name.trim(),
        'hex': c.hex.toUpperCase(),
        'surchargeCents': c.surchargeCents,
      };
}
