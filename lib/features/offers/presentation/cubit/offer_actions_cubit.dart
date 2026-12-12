import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/cubit/submission_state.dart';
import '../../domain/entities/offer_entity.dart';
import '../../domain/usecases/offer_usecases.dart';

class OfferActionsCubit extends Cubit<SubmissionState> with SafeEmit<SubmissionState> {
  final SetOfferActiveUseCase _setActive;
  final DeleteOfferUseCase _delete;
  OfferActionsCubit(this._setActive, this._delete) : super(const SubmissionInitial());

  Future<void> setActive(OfferEntity o, bool active) async {
    safeEmit(const SubmissionLoading());
    final r = await _setActive(o, active);
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess(active ? 'اتفعّل "${o.title}"' : 'اتوقف "${o.title}" واختفى من الموقع')),
    );
  }

  Future<void> delete(OfferEntity o) async {
    safeEmit(const SubmissionLoading());
    final r = await _delete(o.id);
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess('اتمسح "${o.title}"')),
    );
  }
}
