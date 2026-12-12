import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/usecase/usecase.dart';
import '../../data/production_stats_source.dart';
import '../../domain/entities/dashboard_stats.dart';
import '../../domain/entities/production_stats.dart';
import '../../domain/usecases/watch_dashboard_stats.dart';

export '../../../../core/cubit/load_status.dart';

class DashboardState extends Equatable {
  final LoadStatus status;
  final DashboardStats? stats;
  final ProductionStats production;
  final String? error;

  const DashboardState({
    this.status = LoadStatus.loading,
    this.stats,
    this.production = const ProductionStats(),
    this.error,
  });

  @override
  List<Object?> get props => [status, stats, production, error];
}

class DashboardCubit extends Cubit<DashboardState> with SafeEmit {
  final WatchDashboardStatsUseCase _watchStats;
  final ProductionStatsSource? _production;
  StreamSubscription<DashboardStats>? _sub;
  StreamSubscription<ProductionStats>? _prodSub;

  DashboardCubit(this._watchStats, [this._production]) : super(const DashboardState());

  void watch() {
    _sub?.cancel();
    _prodSub?.cancel();
    safeEmit(DashboardState(stats: state.stats, production: state.production));
    _sub = _watchStats(const NoParams()).listen(
      (stats) => safeEmit(DashboardState(status: LoadStatus.loaded, stats: stats, production: state.production)),
      onError: (Object e) => safeEmit(DashboardState(
          status: LoadStatus.error, stats: state.stats, production: state.production, error: e.toString())),
    );
    // The counter is a nice-to-have: an error here leaves the rest of the dashboard alone.
    _prodSub = _production?.watch().listen(
          (p) => safeEmit(DashboardState(status: state.status, stats: state.stats, production: p, error: state.error)),
          onError: (Object _) {},
        );
  }

  @override
  Future<void> close() async {
    await _sub?.cancel();
    await _prodSub?.cancel();
    return super.close();
  }
}
