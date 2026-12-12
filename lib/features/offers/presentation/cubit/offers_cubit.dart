import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../domain/entities/offer_entity.dart';
import '../../domain/usecases/offer_usecases.dart';

export '../../../../core/cubit/load_status.dart';

class OffersState extends Equatable {
  final LoadStatus status;
  final List<OfferEntity> offers;
  final OfferPhase? filter; // null = all
  final String? error;

  const OffersState({this.status = LoadStatus.loading, this.offers = const [], this.filter, this.error});

  /// Running first, then scheduled, then switched off, then ended.
  List<OfferEntity> visibleAt(DateTime now) {
    final list = offers.where((o) => filter == null || o.phaseAt(now) == filter).toList()
      ..sort((a, b) {
        final p = a.phaseAt(now).index2.compareTo(b.phaseAt(now).index2);
        return p != 0 ? p : a.endsAt.compareTo(b.endsAt);
      });
    return list;
  }

  int countAt(DateTime now, OfferPhase? phase) =>
      phase == null ? offers.length : offers.where((o) => o.phaseAt(now) == phase).length;

  OffersState copyWith(
          {LoadStatus? status, List<OfferEntity>? offers, OfferPhase? Function()? filter, String? error}) =>
      OffersState(
        status: status ?? this.status,
        offers: offers ?? this.offers,
        filter: filter != null ? filter() : this.filter,
        error: error,
      );

  @override
  List<Object?> get props => [status, offers, filter, error];
}

extension on OfferPhase {
  int get index2 => switch (this) {
        OfferPhase.running => 0,
        OfferPhase.scheduled => 1,
        OfferPhase.off => 2,
        OfferPhase.ended => 3,
      };
}

class OffersCubit extends Cubit<OffersState> with SafeEmit<OffersState> {
  final WatchOffersUseCase _watch;
  StreamSubscription<List<OfferEntity>>? _sub;

  OffersCubit(this._watch) : super(const OffersState());

  void watch() {
    _sub?.cancel();
    safeEmit(state.copyWith(status: LoadStatus.loading));
    _sub = _watch().listen(
      (list) => safeEmit(state.copyWith(status: LoadStatus.loaded, offers: list)),
      onError: (Object e) => safeEmit(state.copyWith(status: LoadStatus.error, error: e.toString())),
    );
  }

  void setFilter(OfferPhase? p) => safeEmit(state.copyWith(filter: () => p));

  @override
  Future<void> close() async {
    await _sub?.cancel();
    return super.close();
  }
}
