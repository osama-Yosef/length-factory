import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/usecase/usecase.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../../domain/usecases/accounts_usecases.dart';

export '../../../../core/cubit/load_status.dart';

/// T107 — Customer list filters (combined with AND).
enum CustomerFilter {
  withDebt('عليهم مستحقات'),
  unverified('غير موثّقين'),
  suspended('موقوفين');

  final String label;
  const CustomerFilter(this.label);

  bool matches(UserEntity u) => switch (this) {
        CustomerFilter.withDebt => u.balance > 0,
        CustomerFilter.unverified => !u.verified,
        CustomerFilter.suspended => !u.isActive,
      };
}

class UsersState extends Equatable {
  final LoadStatus status;
  final List<UserEntity> users;
  final String query;

  /// Customers only.
  final Set<CustomerFilter> filters;
  final String? error;

  const UsersState({
    this.status = LoadStatus.loading,
    this.users = const [],
    this.query = '',
    this.filters = const {},
    this.error,
  });

  List<UserEntity> get visible {
    Iterable<UserEntity> list = users;
    for (final f in filters) {
      list = list.where(f.matches);
    }
    final q = query.trim().toLowerCase();
    if (q.isNotEmpty) {
      list = list
          .where((u) => u.name.toLowerCase().contains(q) || u.phone.contains(q) || u.email.toLowerCase().contains(q));
    }
    return list.toList();
  }

  /// Total debt: the sum of positive balances only (credits don't cancel debts).
  double get totalBalance => users.fold(0, (s, u) => s + (u.balance > 0 ? u.balance : 0));

  int countWhere(CustomerFilter f) => users.where(f.matches).length;

  UserEntity? byId(String uid) {
    for (final u in users) {
      if (u.uid == uid) return u;
    }
    return null;
  }

  UsersState copyWith({
    LoadStatus? status,
    List<UserEntity>? users,
    String? query,
    Set<CustomerFilter>? filters,
    String? error,
  }) {
    return UsersState(
      status: status ?? this.status,
      users: users ?? this.users,
      query: query ?? this.query,
      filters: filters ?? this.filters,
      error: error,
    );
  }

  @override
  List<Object?> get props => [status, users, query, filters, error];
}

/// Real-time customers list or staff list.
class UsersCubit extends Cubit<UsersState> with SafeEmit {
  final WatchCustomersUseCase _watchCustomers;
  final WatchStaffUseCase _watchStaff;
  StreamSubscription<List<UserEntity>>? _sub;
  bool _staff = false;

  UsersCubit(this._watchCustomers, this._watchStaff) : super(const UsersState());

  void watchCustomers() => _listen(_watchCustomers(const NoParams()), staff: false);

  void watchStaff() => _listen(_watchStaff(const NoParams()), staff: true);

  void _listen(Stream<List<UserEntity>> stream, {required bool staff}) {
    _staff = staff;
    _sub?.cancel();
    safeEmit(state.copyWith(status: LoadStatus.loading));
    _sub = stream.listen(
      (list) => safeEmit(state.copyWith(status: LoadStatus.loaded, users: list)),
      onError: (Object e) => safeEmit(state.copyWith(status: LoadStatus.error, error: e.toString())),
    );
  }

  void retry() => _staff ? watchStaff() : watchCustomers();

  void search(String q) => safeEmit(state.copyWith(query: q));

  void toggleFilter(CustomerFilter f, bool on) =>
      safeEmit(state.copyWith(filters: on ? {...state.filters, f} : ({...state.filters}..remove(f))));

  @override
  Future<void> close() async {
    await _sub?.cancel();
    return super.close();
  }
}
