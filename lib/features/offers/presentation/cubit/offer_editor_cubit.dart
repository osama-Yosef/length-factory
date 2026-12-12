import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/safe_emit.dart';
import '../../../../core/services/image_upload_service.dart';
import '../../domain/entities/offer_entity.dart';
import '../../domain/repositories/offers_repository.dart';
import '../../domain/usecases/offer_usecases.dart';

class OfferEditorState extends Equatable {
  final OfferEntity offer;
  final bool isNew;
  final bool saving;
  final bool uploading;
  final bool saved;
  final String? error;
  final int errorStamp;

  const OfferEditorState({
    required this.offer,
    required this.isNew,
    this.saving = false,
    this.uploading = false,
    this.saved = false,
    this.error,
    this.errorStamp = 0,
  });

  List<String> get problems => OfferRules.errors(offer);

  OfferEditorState copyWith({OfferEntity? offer, bool? saving, bool? uploading, bool? saved, String? error}) =>
      OfferEditorState(
        offer: offer ?? this.offer,
        isNew: isNew,
        saving: saving ?? this.saving,
        uploading: uploading ?? this.uploading,
        saved: saved ?? this.saved,
        error: error,
        errorStamp: error != null ? errorStamp + 1 : errorStamp,
      );

  @override
  List<Object?> get props => [offer, isNew, saving, uploading, saved, error, errorStamp];
}

/// T118 — Creates or edits one offer. Kind is chosen once (new offers only).
class OfferEditorCubit extends Cubit<OfferEditorState> with SafeEmit<OfferEditorState> {
  final SaveOfferUseCase _save;
  final SignedImageUploader? _uploader;

  OfferEditorCubit(OffersRepository repo, this._save, this._uploader,
      {OfferEntity? existing, OfferKind kind = OfferKind.discount, DateTime? now})
      : super(existing != null
            ? OfferEditorState(offer: existing, isNew: false)
            : OfferEditorState(
                isNew: true,
                offer: _fresh(repo.newOfferId(), kind, now ?? DateTime.now()),
              ));

  /// Starts now (to the minute), runs a week.
  static OfferEntity _fresh(String id, OfferKind kind, DateTime now) {
    final start = DateTime(now.year, now.month, now.day, now.hour, now.minute);
    return OfferEntity(
      id: id,
      kind: kind,
      startsAt: start,
      endsAt: start.add(const Duration(days: 7)),
      discountType: DiscountType.percent,
      value: kind == OfferKind.discount ? 10 : 0,
      items: kind == OfferKind.bundle ? const [BundleItem(modelId: ''), BundleItem(modelId: '')] : const [],
    );
  }

  OfferEntity get _o => state.offer;
  void _set(OfferEntity o) => safeEmit(state.copyWith(offer: o));

  void setTitle(String v) => _set(_o.copyWith(title: v));
  void setActive(bool v) => _set(_o.copyWith(isActive: v));
  void setStartsAt(DateTime v) => _set(_o.copyWith(startsAt: v));
  void setEndsAt(DateTime v) => _set(_o.copyWith(endsAt: v));

  // discount
  void setDiscountType(DiscountType t) => _set(_o.copyWith(discountType: t, value: 0));
  void setValue(int v) => _set(_o.copyWith(value: v));
  void toggleModel(String id) => _set(_o.copyWith(
        modelIds: _o.modelIds.contains(id) ? (_o.modelIds.toList()..remove(id)) : [..._o.modelIds, id],
      ));

  // bundle
  void addItem() {
    if (_o.items.length >= OfferRules.maxBundleItems) return;
    _set(_o.copyWith(items: [..._o.items, const BundleItem(modelId: '')]));
  }

  void updateItem(int index, BundleItem item) =>
      _set(_o.copyWith(items: [for (var i = 0; i < _o.items.length; i++) i == index ? item : _o.items[i]]));

  void removeItem(int index) => _set(_o.copyWith(items: [..._o.items]..removeAt(index)));
  void setBundlePrice(int cents) => _set(_o.copyWith(bundlePriceCents: cents));
  void setAllowSurcharges(bool v) => _set(_o.copyWith(allowSurcharges: v));

  // image
  Future<void> uploadImage(String filePath) async {
    final up = _uploader;
    if (up == null) return;
    safeEmit(state.copyWith(uploading: true));
    final r = await up.upload(filePath: filePath, purpose: UploadPurpose.offer);
    r.fold(
      (f) => safeEmit(state.copyWith(uploading: false, error: f.message)),
      (img) => safeEmit(state.copyWith(uploading: false, offer: _o.copyWith(image: img))),
    );
  }

  void removeImage() => _set(OfferEntity(
        id: _o.id,
        kind: _o.kind,
        title: _o.title,
        startsAt: _o.startsAt,
        endsAt: _o.endsAt,
        isActive: _o.isActive,
        modelIds: _o.modelIds,
        discountType: _o.discountType,
        value: _o.value,
        items: _o.items,
        bundlePriceCents: _o.bundlePriceCents,
        allowSurcharges: _o.allowSurcharges,
      ));

  Future<void> save() async {
    safeEmit(state.copyWith(saving: true));
    final r = await _save(_o, isNew: state.isNew);
    r.fold(
      (f) => safeEmit(state.copyWith(saving: false, error: f.message)),
      (_) => safeEmit(state.copyWith(saving: false, saved: true)),
    );
  }
}
