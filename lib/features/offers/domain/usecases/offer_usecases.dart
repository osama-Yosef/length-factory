import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/offer_entity.dart';
import '../repositories/offers_repository.dart';

class WatchOffersUseCase {
  final OffersRepository _repo;
  WatchOffersUseCase(this._repo);
  Stream<List<OfferEntity>> call() => _repo.watchOffers();
}

class SaveOfferUseCase {
  final OffersRepository _repo;
  SaveOfferUseCase(this._repo);

  Future<Either<Failure, Unit>> call(OfferEntity offer, {required bool isNew}) async {
    final errors = OfferRules.errors(offer);
    if (errors.isNotEmpty) return Left(ValidationFailure(errors.first));
    return _repo.saveOffer(offer, isNew: isNew);
  }
}

/// Turning an offer on re-checks it (a broken offer would be switched off by the server).
class SetOfferActiveUseCase {
  final OffersRepository _repo;
  SetOfferActiveUseCase(this._repo);

  Future<Either<Failure, Unit>> call(OfferEntity offer, bool active) async {
    if (active) {
      final errors = OfferRules.errors(offer);
      if (errors.isNotEmpty) return Left(ValidationFailure(errors.first));
    }
    return _repo.setOfferActive(offer.id, active);
  }
}

/// Orders keep their own copy of the offer, so deleting it never changes old orders.
class DeleteOfferUseCase {
  final OffersRepository _repo;
  DeleteOfferUseCase(this._repo);
  Future<Either<Failure, Unit>> call(String id) => _repo.deleteOffer(id);
}
