import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/offer_entity.dart';

abstract class OffersRepository {
  Stream<List<OfferEntity>> watchOffers();
  String newOfferId();
  Future<Either<Failure, Unit>> saveOffer(OfferEntity offer, {required bool isNew});
  Future<Either<Failure, Unit>> setOfferActive(String id, bool active);
  Future<Either<Failure, Unit>> deleteOffer(String id);
}
