import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../../../core/widgets/state_views.dart';
import '../../domain/entities/catalog_entities.dart';
import '../cubit/color_library_cubit.dart';
import '../cubit/model_editor_cubit.dart' show ColorKind;
import '../widgets/hex_color_field.dart';

/// The factory's colours. Every new model starts with all of them switched on; in each
/// model you switch off what it does not come in, or change the surcharge.
class ColorLibraryScreen extends StatelessWidget {
  const ColorLibraryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => ColorLibraryCubit(sl())..load(),
      child: const _LibraryView(),
    );
  }
}

class _LibraryView extends StatelessWidget {
  const _LibraryView();

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<ColorLibraryCubit, ColorLibraryState>(
      listenWhen: (a, b) => a.messageStamp != b.messageStamp,
      listener: (context, s) => UiHelpers.showSnack(context, s.message!, isError: s.messageIsError),
      builder: (context, s) {
        final cubit = context.read<ColorLibraryCubit>();
        return PopScope(
          canPop: !s.dirty && !s.saving,
          onPopInvokedWithResult: (didPop, _) async {
            if (didPop) return;
            final leave = await UiHelpers.confirm(
              context,
              title: 'فيه تعديلات مش محفوظة',
              message: 'لو خرجت دلوقتي التعديلات هتضيع.',
              confirmLabel: 'اخرج من غير حفظ',
              destructive: true,
            );
            if (leave && context.mounted) Navigator.of(context).pop();
          },
          child: Scaffold(
            appBar: AppBar(title: const Text('ألوان المصنع')),
            floatingActionButton: s.loading
                ? null
                : FloatingActionButton.extended(
                    onPressed: s.saving || !s.dirty ? null : cubit.save,
                    icon: s.saving
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.save_outlined),
                    label: const Text('حفظ'),
                  ),
            body: s.loading
                ? const LoadingView()
                : ListView(
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 120),
                    children: [
                      const _HelpCard(),
                      if (s.errors.isNotEmpty) _ErrorsCard(errors: s.errors),
                      for (final k in ColorKind.values) ...[
                        SectionTitle(
                          k == ColorKind.body
                              ? 'ألوان الجسم (${s.colors(k).length})'
                              : 'ألوان الكماليات (${s.colors(k).length})',
                          icon: Icons.palette_outlined,
                          trailing: TextButton.icon(
                            onPressed: () => cubit.addColor(k),
                            icon: const Icon(Icons.add),
                            label: const Text('لون'),
                          ),
                        ),
                        if (s.colors(k).isEmpty)
                          const Padding(
                            padding: EdgeInsets.only(bottom: 16),
                            child: Text('لسه مافيش ألوان هنا.', style: TextStyle(color: AppColors.textMuted)),
                          ),
                        for (final c in s.colors(k))
                          _LibraryColorRow(key: ValueKey('${k.name}-${c.id}'), kind: k, c: c),
                        const SizedBox(height: 8),
                      ],
                    ],
                  ),
          ),
        );
      },
    );
  }
}

class _HelpCard extends StatelessWidget {
  const _HelpCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.infoSoft,
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Text(
        '• أي موديل جديد بياخد الألوان دي كلها شغّالة.\n'
        '• جوه كل موديل تقدر تقفل اللون اللي مش متاح فيه، أو تغيّر الزيادة بتاعته.\n'
        '• التعديل هنا مابيغيّرش الموديلات المحفوظة. عشان تضيف لون جديد لموديل قديم، افتحه ودوس "ضيف ألوان المصنع الناقصة".',
        style: TextStyle(fontSize: 13, height: 1.6),
      ),
    );
  }
}

class _ErrorsCard extends StatelessWidget {
  final List<String> errors;
  const _ErrorsCard({required this.errors});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.errorSoft,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [for (final e in errors) Text('• $e', style: const TextStyle(color: AppColors.error))],
      ),
    );
  }
}

class _LibraryColorRow extends StatelessWidget {
  final ColorKind kind;
  final ColorOption c;
  const _LibraryColorRow({super.key, required this.kind, required this.c});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<ColorLibraryCubit>();
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(10, 10, 4, 10),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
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
          ),
          IconButton(
            tooltip: 'امسح من ألوان المصنع',
            onPressed: () => cubit.removeColor(kind, c.id),
            icon: const Icon(Icons.delete_outline, color: AppColors.error),
          ),
        ],
      ),
    );
  }
}

String _pounds(int cents) =>
    cents == 0 ? '' : (cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2));

int _cents(String v) => ((double.tryParse(v.trim().replaceAll(',', '.')) ?? 0) * 100).round();
