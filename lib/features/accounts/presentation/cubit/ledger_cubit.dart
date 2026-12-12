import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/errors/failures.dart';
import '../../domain/entities/ledger_entry_entity.dart';
import '../../domain/usecases/accounts_usecases.dart';

class LedgerState extends Equatable {
  final LoadStatus status;
  final List<LedgerEntryEntity> entries;
  final String? error;

  const LedgerState({this.status = LoadStatus.loading, this.entries = const [], this.error});

  int sumOf(String type) => entries.where((e) => e.type == type).fold(0, (s, e) => s + e.amountCents);

  @override
  List<Object?> get props => [status, entries, error];
}

/// T108 — A customer's full account history (live).
class LedgerCubit extends Cubit<LedgerState> with SafeEmit<LedgerState> {
  final WatchLedgerUseCase _watch;
  StreamSubscription<List<LedgerEntryEntity>>? _sub;
  String? _customerId;

  LedgerCubit(this._watch) : super(const LedgerState());

  void watch(String customerId) {
    _customerId = customerId;
    _sub?.cancel();
    safeEmit(const LedgerState());
    _sub = _watch(customerId).listen(
      (list) => safeEmit(LedgerState(status: LoadStatus.loaded, entries: list)),
      onError: (Object e) => safeEmit(LedgerState(
        status: LoadStatus.error,
        error: e is Failure ? e.message : 'تعذر تحميل سجل الحساب',
      )),
    );
  }

  void retry() {
    if (_customerId != null) watch(_customerId!);
  }

  @override
  Future<void> close() async {
    await _sub?.cancel();
    return super.close();
  }
}
