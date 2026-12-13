import 'dart:math';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/entities/model_rules.dart';
import '../../domain/repositories/catalog_repository.dart';
import 'model_editor_cubit.dart' show ColorKind;

class ColorLibraryState extends Equatable {
  final ColorLibrary library;
  final bool loading;
  final bool saving;

  /// Something to fix before saving (empty = fine).
  final List<String> errors;

  /// True when there are edits not saved yet.
  final bool dirty;
  final String? message;
  final bool messageIsError;
  final int messageStamp;

  const ColorLibraryState({
    this.library = ColorLibrary.empty,
    this.loading = true,
    this.saving = false,
    this.errors = const [],
    this.dirty = false,
    this.message,
    this.messageIsError = false,
    this.messageStamp = 0,
  });

  List<ColorOption> colors(ColorKind k) => k == ColorKind.body ? library.bodyColors : library.accessoryColors;

  ColorLibraryState copyWith({
    ColorLibrary? library,
    bool? loading,
    bool? saving,
    List<String>? errors,
    bool? dirty,
    String? message,
    bool messageIsError = false,
  }) =>
      ColorLibraryState(
        library: library ?? this.library,
        loading: loading ?? this.loading,
        saving: saving ?? this.saving,
        errors: errors ?? this.errors,
        dirty: dirty ?? this.dirty,
        message: message,
        messageIsError: messageIsError,
        messageStamp: message != null ? messageStamp + 1 : messageStamp,
      );

  @override
  List<Object?> get props => [library, loading, saving, errors, dirty, message, messageIsError, messageStamp];
}

/// The factory's colours (`settings/colorLibrary`): a name, a hex code and the usual
/// surcharge. New models start with all of them; each model can switch one off or change
/// its surcharge. Changing the library does not change models already saved.
class ColorLibraryCubit extends Cubit<ColorLibraryState> with SafeEmit<ColorLibraryState> {
  final CatalogRepository _repo;
  final Random _random;

  ColorLibraryCubit(this._repo, {Random? random})
      : _random = random ?? Random.secure(),
        super(const ColorLibraryState());

  Future<void> load() async {
    final res = await _repo.getColorLibrary();
    res.fold(
      (_) => safeEmit(
          state.copyWith(loading: false, message: 'ماقدرتش أجيب ألوان المصنع. جرّب تاني.', messageIsError: true)),
      (lib) => safeEmit(state.copyWith(loading: false, library: lib, dirty: false)),
    );
  }

  String _newId(ColorKind k) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return (k == ColorKind.body ? 'b' : 'a') + List.generate(6, (_) => chars[_random.nextInt(chars.length)]).join();
  }

  void _setColors(ColorKind k, List<ColorOption> list) => safeEmit(state.copyWith(
        library: k == ColorKind.body
            ? state.library.copyWith(bodyColors: list)
            : state.library.copyWith(accessoryColors: list),
        dirty: true,
        errors: const [],
      ));

  void addColor(ColorKind k) =>
      _setColors(k, [...state.colors(k), ColorOption(id: _newId(k), name: '', hex: '#808080')]);

  void updateColor(ColorKind k, ColorOption c) =>
      _setColors(k, [for (final o in state.colors(k)) o.id == c.id ? c : o]);

  /// Removing a colour here only stops offering it to new models; saved models keep it.
  void removeColor(ColorKind k, String id) => _setColors(k, state.colors(k).where((o) => o.id != id).toList());

  static List<String> validate(ColorLibrary l) {
    final e = <String>[];
    for (final (label, list) in [('الجسم', l.bodyColors), ('الكماليات', l.accessoryColors)]) {
      final names = <String>{};
      for (final c in list) {
        final name = c.name.trim();
        if (name.isEmpty || name.length > 40) e.add('كل لون في ألوان $label لازم يكون ليه اسم (لحد 40 حرف).');
        if (!ModelRules.hexPattern.hasMatch(c.hex)) e.add('كود اللون "$name" لازم يكون زي #1C1C1E.');
        if (c.surchargeCents < 0) e.add('زيادة اللون "$name" مينفعش تكون بالسالب.');
        if (name.isNotEmpty && !names.add(name.toLowerCase())) e.add('اللون "$name" متكرر في ألوان $label.');
      }
      if (list.length > 40) e.add('ألوان $label لحد 40 لون.');
    }
    return e.toSet().toList();
  }

  Future<void> save() async {
    final errors = validate(state.library);
    if (errors.isNotEmpty) return safeEmit(state.copyWith(errors: errors));
    safeEmit(state.copyWith(saving: true, errors: const []));
    final res = await _repo.saveColorLibrary(state.library);
    res.fold(
      (_) => safeEmit(state.copyWith(saving: false, message: 'الحفظ فشل. جرّب تاني.', messageIsError: true)),
      (_) => safeEmit(state.copyWith(saving: false, dirty: false, message: 'اتحفظت ألوان المصنع.')),
    );
  }
}
