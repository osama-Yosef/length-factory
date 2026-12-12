import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../catalog/data/models/model_mapper.dart';
import '../../domain/entities/offer_entity.dart';

class OfferMapper {
  OfferMapper._();

  static DateTime _date(Object? v) => v is Timestamp
      ? v.toDate()
      : v is num
          ? DateTime.fromMillisecondsSinceEpoch(v.toInt())
          : DateTime.fromMillisecondsSinceEpoch(0);

  static int _int(Object? v) => (v as num?)?.toInt() ?? 0;

  static OfferEntity fromDoc(String id, Map<String, dynamic> d) {
    final kind = d['kind'] == 'bundle' ? OfferKind.bundle : OfferKind.discount;
    return OfferEntity(
      id: id,
      kind: kind,
      title: d['title'] as String? ?? '',
      image: ModelMapper.image(d['image']),
      startsAt: _date(d['startsAt']),
      endsAt: _date(d['endsAt']),
      isActive: d['isActive'] == true,
      modelIds: [for (final m in d['modelIds'] as List? ?? const []) m.toString()],
      discountType: d['discountType'] == 'amount' ? DiscountType.amount : DiscountType.percent,
      value: _int(d['value']),
      items: [
        for (final i in d['items'] as List? ?? const [])
          if (i is Map) BundleItem(modelId: i['modelId']?.toString() ?? '', quantity: _int(i['quantity'])),
      ],
      bundlePriceCents: _int(d['bundlePriceCents']),
      allowSurcharges: d['allowSurcharges'] != false,
      invalidReason: d['invalidReason'] as String?,
    );
  }

  static const allFields = [
    'image',
    'modelIds',
    'discountType',
    'value',
    'items',
    'bundlePriceCents',
    'allowSurcharges',
  ];

  /// Exactly the fields of `OfferDocSchema` for the offer's kind (strict on the server).
  static Map<String, dynamic> toMap(OfferEntity o) => {
        'kind': o.kind.name,
        'title': o.title.trim(),
        if (!o.image.isEmpty) 'image': ModelMapper.imageToMap(o.image),
        'startsAt': Timestamp.fromDate(o.startsAt),
        'endsAt': Timestamp.fromDate(o.endsAt),
        'isActive': o.isActive,
        if (o.kind == OfferKind.discount) ...{
          'modelIds': o.modelIds,
          'discountType': o.discountType.name,
          'value': o.value,
        } else ...{
          'items': [
            for (final i in o.items) {'modelId': i.modelId, 'quantity': i.quantity}
          ],
          'bundlePriceCents': o.bundlePriceCents,
          'allowSurcharges': o.allowSurcharges,
        },
      };
}
