import 'package:dartz/dartz.dart';

import '../../../../core/errors/error_mapper.dart';
import '../../../../core/errors/failures.dart';
import '../../domain/entities/offer_entity.dart';
import '../../domain/repositories/offers_repository.dart';
import '../datasources/offers_remote_data_source.dart';

class OffersRepositoryImpl implements OffersRepository {
  final OffersRemoteDataSource _remote;
  OffersRepositoryImpl(this._remote);

  @override
  Stream<List<OfferEntity>> watchOffers() => guardStream(_remote.watchOffers());

  @override
  String newOfferId() => _remote.newOfferId();

  @override
  Future<Either<Failure, Unit>> saveOffer(OfferEntity offer, {required bool isNew}) => guard(() async {
        await _remote.save(offer, isNew: isNew);
        return unit;
      });

  @override
  Future<Either<Failure, Unit>> setOfferActive(String id, bool active) => guard(() async {
        await _remote.setActive(id, active);
        return unit;
      });

  @override
  Future<Either<Failure, Unit>> deleteOffer(String id) => guard(() async {
        await _remote.delete(id);
        return unit;
      });
}
