import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/catalog_entities.dart';
import '../entities/model_rules.dart';
import '../repositories/catalog_repository.dart';

class WatchModelsUseCase {
  final CatalogRepository _repo;
  WatchModelsUseCase(this._repo);
  Stream<List<ModelEntity>> call() => _repo.watchModels();
}

/// Validates (publish rules when the model is published), checks the slug is free, saves.
class SaveModelUseCase {
  final CatalogRepository _repo;
  SaveModelUseCase(this._repo);

  Future<Either<Failure, Unit>> call(ModelEntity model, {required bool isNew}) async {
    final errors =
        model.status == ModelStatus.published ? ModelRules.publishErrors(model) : ModelRules.saveErrors(model);
    if (errors.isNotEmpty) return Left(ValidationFailure(errors.first));
    final taken = await _repo.isSlugTaken(model.slug, exceptId: model.id);
    if (taken.isLeft()) return taken.map((_) => unit);
    if (taken.getOrElse(() => false)) {
      return const Left(ValidationFailure('الرابط ده مستخدم لموديل تاني. اختار رابط مختلف.'));
    }
    return _repo.saveModel(model, isNew: isNew);
  }
}

/// Publishing a model checks the publish rules first; hiding or drafting never does.
class SetModelStatusUseCase {
  final CatalogRepository _repo;
  SetModelStatusUseCase(this._repo);

  Future<Either<Failure, Unit>> call(ModelEntity model, ModelStatus status) async {
    if (status == ModelStatus.published) {
      final errors = ModelRules.publishErrors(model);
      if (errors.isNotEmpty) return Left(ValidationFailure(errors.first));
    }
    return _repo.setModelStatus(model.id, status);
  }
}
