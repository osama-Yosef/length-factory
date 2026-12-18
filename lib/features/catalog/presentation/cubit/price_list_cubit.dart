import 'dart:math';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/entities/price_list.dart';
import '../../domain/repositories/catalog_repository.dart';
import '../../domain/usecases/catalog_usecases.dart';

class PriceListState extends Equatable {
  final bool busy;
  final String? message;
  final bool messageIsError;
  final int messageStamp;

  const PriceListState({this.busy = false, this.message, this.messageIsError = false, this.messageStamp = 0});

  @override
  List<Object?> get props => [busy, message, messageIsError, messageStamp];
}

/// Brings the catalog in line with the factory price list ([PriceList]): adds the missing
/// models as drafts (the admin adds photos and publishes them), and updates the prices of a
/// model that differs. Never publishes, hides or deletes anything.
class PriceListCubit extends Cubit<PriceListState> with SafeEmit<PriceListState> {
  final CatalogRepository _repo;
  final SaveModelUseCase _save;
  final Random _random;

  PriceListCubit(this._repo, this._save, {Random? random})
      : _random = random ?? Random.secure(),
        super(const PriceListState());

  String _newId() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return 't${List.generate(6, (_) => chars[_random.nextInt(chars.length)]).join()}';
  }

  void _done(String message, {bool error = false}) =>
      safeEmit(PriceListState(message: message, messageIsError: error, messageStamp: state.messageStamp + 1));

  /// Every price-list model the catalog does not have yet, saved as a draft.
  Future<void> addMissing(List<ModelEntity> catalog) async {
    if (state.busy) return;
    final missing = [
      for (final p in PriceList.models)
        if (PriceList.find(p, catalog) == null) p
    ];
    if (missing.isEmpty) return _done('كل موديلات القايمة موجودة بالفعل.');
    safeEmit(const PriceListState(busy: true).copyStamp(state));
    final lib = await _repo.getColorLibrary();
    final colors = lib.fold((_) => null, (l) => l);
    if (colors == null) return _done('ماقدرتش أجيب ألوان المصنع. جرّب تاني.', error: true);
    if (colors.bodyColors.isEmpty || colors.accessoryColors.isEmpty) {
      return _done('ضيف ألوان المصنع (جسم وكماليات) الأول، وبعدين ارجع هنا.', error: true);
    }
    var sort = catalog.isEmpty ? 0 : catalog.map((m) => m.sortOrder).reduce(max) + 1;
    var added = 0;
    for (final p in missing) {
      final draft = PriceList.draft(p, id: _repo.newModelId(), sortOrder: sort++, colors: colors, newId: _newId);
      final r = await _save(draft, isNew: true);
      final failure = r.fold((f) => f, (_) => null);
      if (failure != null) {
        return _done('اتضاف $added بس. "${p.name}": ${failure.message}', error: true);
      }
      added++;
    }
    _done('اتضاف $added موديل كمسودة. راجعهم وارفع صورهم وبعدين انشرهم.');
  }

  /// The list's prices for [m]. Thickness ids are kept in order (carts on the site keep
  /// working); thicknesses the list does not have are switched off, not deleted.
  Future<void> updatePrices(PriceListModel p, ModelEntity m) async {
    if (state.busy) return;
    safeEmit(const PriceListState(busy: true).copyStamp(state));
    final old = m.thicknesses;
    final next = <ThicknessOption>[
      for (var i = 0; i < p.prices.length; i++)
        ThicknessOption(
          id: i < old.length ? old[i].id : _newId(),
          label: p.prices[i].label,
          valueMm: p.prices[i].mm,
          priceCents: p.prices[i].pounds * 100,
        ),
      for (var i = p.prices.length; i < old.length; i++) old[i].copyWith(isActive: false),
    ];
    final r = await _save(m.copyWith(thicknesses: next), isNew: false);
    r.fold(
      (f) => _done(f.message, error: true),
      (_) => _done('اتحدّثت أسعار "${m.name}".'),
    );
  }
}

extension on PriceListState {
  PriceListState copyStamp(PriceListState from) =>
      PriceListState(busy: busy, message: message, messageIsError: messageIsError, messageStamp: from.messageStamp);
}
