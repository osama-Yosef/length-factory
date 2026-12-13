import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/catalog_entities.dart';

abstract class CatalogRepository {
  /// Every model, any status, sorted by `sortOrder` (admin only by the rules).
  Stream<List<ModelEntity>> watchModels();

  /// A new document id, so images can be uploaded into the model's folder before saving.
  String newModelId();

  Future<Either<Failure, bool>> isSlugTaken(String slug, {required String exceptId});

  /// Creates or replaces the model (rules require the full shape; no partial writes).
  Future<Either<Failure, Unit>> saveModel(ModelEntity model, {required bool isNew});

  Future<Either<Failure, Unit>> setModelStatus(String id, ModelStatus status);

  /// The factory's colours (`settings/colorLibrary`); empty until the first save.
  Stream<ColorLibrary> watchColorLibrary();

  Future<Either<Failure, ColorLibrary>> getColorLibrary();

  Future<Either<Failure, Unit>> saveColorLibrary(ColorLibrary library);
}
