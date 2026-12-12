import 'package:dartz/dartz.dart';

import '../../../../core/errors/error_mapper.dart';
import '../../../../core/errors/failures.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/repositories/catalog_repository.dart';
import '../datasources/catalog_remote_data_source.dart';

class CatalogRepositoryImpl implements CatalogRepository {
  final CatalogRemoteDataSource _remote;
  CatalogRepositoryImpl(this._remote);

  @override
  Stream<List<ModelEntity>> watchModels() => guardStream(_remote.watchModels());

  @override
  String newModelId() => _remote.newModelId();

  @override
  Future<Either<Failure, bool>> isSlugTaken(String slug, {required String exceptId}) =>
      guard(() => _remote.isSlugTaken(slug, exceptId));

  @override
  Future<Either<Failure, Unit>> saveModel(ModelEntity model, {required bool isNew}) => guard(() async {
        await _remote.save(model, isNew: isNew);
        return unit;
      });

  @override
  Future<Either<Failure, Unit>> setModelStatus(String id, ModelStatus status) => guard(() async {
        await _remote.setStatus(id, status);
        return unit;
      });
}
