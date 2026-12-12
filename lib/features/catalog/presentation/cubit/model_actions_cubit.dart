import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/cubit/submission_state.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/usecases/catalog_usecases.dart';

/// Publish / hide / back to draft from the list (publishing checks the rules first).
class ModelActionsCubit extends Cubit<SubmissionState> with SafeEmit<SubmissionState> {
  final SetModelStatusUseCase _setStatus;
  ModelActionsCubit(this._setStatus) : super(const SubmissionInitial());

  Future<void> setStatus(ModelEntity model, ModelStatus status) async {
    safeEmit(const SubmissionLoading());
    final r = await _setStatus(model, status);
    r.fold(
      (f) => safeEmit(SubmissionFailure(f.message)),
      (_) => safeEmit(SubmissionSuccess(switch (status) {
        ModelStatus.published => 'اتنشر "${model.name}" على الموقع',
        ModelStatus.hidden => 'اتخفى "${model.name}" من الموقع',
        ModelStatus.draft => 'رجع "${model.name}" مسودة',
      })),
    );
  }
}
