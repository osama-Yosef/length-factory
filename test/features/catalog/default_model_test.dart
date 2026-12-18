import 'dart:io';
import 'dart:typed_data';

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:length_factory/core/services/image_upload_service.dart';
import 'package:length_factory/features/catalog/data/services/auto_masker.dart';
import 'package:length_factory/features/catalog/domain/entities/catalog_entities.dart';
import 'package:mocktail/mocktail.dart';

class _Uploader extends Mock implements SignedImageUploader {}

img.Image _read(String name) => img.decodePng(File('assets/default_model/$name.png').readAsBytesSync())!;

void main() {
  group('the stand-in drawing', () {
    final base = _read('base'), body = _read('body'), acc = _read('accessory');

    test('three pictures of the same odd size, so no photo keeps its masks', () {
      for (final i in [body, acc]) {
        expect((i.width, i.height), (base.width, base.height));
      }
      expect(base.width.isOdd && base.height.isOdd, isTrue);
    });

    test('the body and frame masks cover a good part each, and never the same pixel fully', () {
      var b = 0, a = 0, both = 0;
      for (var y = 0; y < base.height; y++) {
        for (var x = 0; x < base.width; x++) {
          final mb = body.getPixel(x, y).a > 200, ma = acc.getPixel(x, y).a > 200;
          if (mb) b++;
          if (ma) a++;
          if (mb && ma) both++;
        }
      }
      final area = base.width * base.height;
      expect(b / area, greaterThan(0.08));
      expect(a / area, greaterThan(0.08));
      expect(both, 0);
    });

    test('what the body mask covers is grey in the base, so every colour shows', () {
      var n = 0, off = 0;
      for (var y = 0; y < base.height; y += 3) {
        for (var x = 0; x < base.width; x += 3) {
          if (body.getPixel(x, y).a < 200) continue;
          final p = base.getPixel(x, y);
          n++;
          if ((p.r - p.g).abs() > 2 || (p.g - p.b).abs() > 2) off++;
        }
      }
      expect(n, greaterThan(1000));
      expect(off, 0);
    });
  });

  test('fillDefault uploads the drawing and its two masks into the model folder', () async {
    final up = _Uploader();
    registerFallbackValue(UploadPurpose.base);
    final purposes = <UploadPurpose>[];
    var n = 0;
    when(() => up.upload(filePath: any(named: 'filePath'), purpose: any(named: 'purpose'), modelId: 'm1'))
        .thenAnswer((inv) async {
      purposes.add(inv.namedArguments[#purpose] as UploadPurpose);
      return Right(ImageRef(publicId: 'p${n++}', width: 1291, height: 811));
    });
    final masker = AutoMasker(Dio(), up, loadAsset: (a) async => Uint8List.fromList(File(a).readAsBytesSync()));
    final r = await masker.fillDefault(const ModelEntity(id: 'm1'));
    final refs = r.getOrElse(() => throw StateError('failed'));
    expect([refs.base.publicId, refs.body.publicId, refs.accessory.publicId], ['p0', 'p1', 'p2']);
    expect(purposes, [UploadPurpose.base, UploadPurpose.mask, UploadPurpose.mask]);
  });
}
