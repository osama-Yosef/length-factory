import 'package:flutter/material.dart';

import '../../domain/entities/model_rules.dart';

Color colorFromHex(String hex, {Color fallback = const Color(0xFF808080)}) {
  if (!ModelRules.hexPattern.hasMatch(hex)) return fallback;
  return Color(int.parse('FF${hex.substring(1)}', radix: 16));
}

/// A hex code field with a live swatch and a palette of common finishes.
class HexColorField extends StatefulWidget {
  final String value;
  final ValueChanged<String> onChanged;

  const HexColorField({super.key, required this.value, required this.onChanged});

  static const palette = [
    '#1C1C1E',
    '#111111',
    '#FFFFFF',
    '#C0C4CA',
    '#8E9196',
    '#B91C1C',
    '#EA580C',
    '#C9A227',
    '#B87333',
    '#15803D',
    '#0F766E',
    '#1D4ED8',
    '#1E3A8A',
    '#6D28D9',
    '#BE185D',
    '#78350F',
  ];

  @override
  State<HexColorField> createState() => _HexColorFieldState();
}

class _HexColorFieldState extends State<HexColorField> {
  late final _ctrl = TextEditingController(text: widget.value);

  @override
  void didUpdateWidget(HexColorField old) {
    super.didUpdateWidget(old);
    if (widget.value != _ctrl.text) _ctrl.text = widget.value;
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _set(String v) {
    _ctrl.text = v;
    widget.onChanged(v);
  }

  @override
  Widget build(BuildContext context) {
    final valid = ModelRules.hexPattern.hasMatch(widget.value);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: _ctrl,
          textDirection: TextDirection.ltr,
          maxLength: 7,
          decoration: InputDecoration(
            labelText: 'كود اللون',
            hintText: '#1C1C1E',
            counterText: '',
            errorText: valid ? null : 'زي #1C1C1E',
            prefixIcon: Padding(
              padding: const EdgeInsets.all(10),
              child: Container(
                width: 24,
                height: 24,
                decoration: BoxDecoration(
                  color: colorFromHex(widget.value),
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.black26),
                ),
              ),
            ),
          ),
          onChanged: (v) => widget.onChanged(v.trim().toUpperCase()),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final hex in HexColorField.palette)
              Semantics(
                button: true,
                label: 'اختار اللون $hex',
                child: InkWell(
                  onTap: () => _set(hex),
                  customBorder: const CircleBorder(),
                  child: Container(
                    width: 30,
                    height: 30,
                    decoration: BoxDecoration(
                      color: colorFromHex(hex),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color:
                            widget.value.toUpperCase() == hex ? Theme.of(context).colorScheme.primary : Colors.black26,
                        width: widget.value.toUpperCase() == hex ? 3 : 1,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
