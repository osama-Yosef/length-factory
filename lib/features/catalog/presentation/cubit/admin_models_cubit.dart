import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/errors/failures.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/usecases/catalog_usecases.dart';

class AdminModelsState extends Equatable {
  final LoadStatus status;
  final List<ModelEntity> models;

  /// null = all statuses
  final ModelStatus? filter;
  final String query;
  final String? error;

  const AdminModelsState({
    this.status = LoadStatus.loading,
    this.models = const [],
    this.filter,
    this.query = '',
    this.error,
  });

  int countOf(ModelStatus? s) => s == null ? models.length : models.where((m) => m.status == s).length;

  List<ModelEntity> get visible {
    final q = query.trim().toLowerCase();
    return models
        .where((m) => filter == null || m.status == filter)
        .where((m) =>
            q.isEmpty || m.name.toLowerCase().contains(q) || m.type.toLowerCase().contains(q) || m.slug.contains(q))
        .toList();
  }

  AdminModelsState copyWith({
    LoadStatus? status,
    List<ModelEntity>? models,
    ModelStatus? Function()? filter,
    String? query,
    String? error,
  }) =>
      AdminModelsState(
        status: status ?? this.status,
        models: models ?? this.models,
        filter: filter != null ? filter() : this.filter,
        query: query ?? this.query,
        error: error,
      );

  @override
  List<Object?> get props => [status, models, filter, query, error];
}

/// T101 — The admin's model list: live, filtered by status, searchable.
class AdminModelsCubit extends Cubit<AdminModelsState> with SafeEmit<AdminModelsState> {
  final WatchModelsUseCase _watch;
  StreamSubscription<List<ModelEntity>>? _sub;

  AdminModelsCubit(this._watch) : super(const AdminModelsState());

  void watch() {
    _sub?.cancel();
    safeEmit(state.copyWith(status: LoadStatus.loading));
    _sub = _watch().listen(
      (models) => safeEmit(state.copyWith(status: LoadStatus.loaded, models: models)),
      onError: (Object e) => safeEmit(state.copyWith(
        status: LoadStatus.error,
        error: e is Failure ? e.message : 'تعذر تحميل الموديلات',
      )),
    );
  }

  void setFilter(ModelStatus? s) => safeEmit(state.copyWith(filter: () => s));
  void search(String q) => safeEmit(state.copyWith(query: q));

  @override
  Future<void> close() {
    _sub?.cancel();
    return super.close();
  }
}
