import 'dart:io';

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;

import '../../../../core/constants/app_constants.dart';
import '../../../../core/errors/failures.dart';
import '../../../../core/services/image_upload_service.dart';
import '../../domain/entities/catalog_entities.dart';
import '../../domain/services/auto_mask.dart';

/// Fills in the masks a model is missing, from its base photo (see [AutoMask]): downloads
/// the original from Cloudinary, finds the paint off the UI thread and uploads the results
/// like hand-made images. When it makes the body mask it also uploads the base photo with
/// the paint turned light grey, which the website needs to show every colour. Masks the
/// admin uploaded are kept as they are.
class AutoMasker {
  final Dio _dio;
  final SignedImageUploader _uploader;
  final Future<Uint8List> Function(String asset) _loadAsset;

  AutoMasker(this._dio, this._uploader, {Future<Uint8List> Function(String asset)? loadAsset})
      : _loadAsset = loadAsset ?? ((a) async => (await rootBundle.load(a)).buffer.asUint8List());

  /// The stand-in picture (drawn by tool/default_model_art.dart): a steam ironing table
  /// whose board and painted panels take the body colour and whose frame takes the
  /// accessory colour. Uploaded for a model published without a photo; the admin can
  /// replace it with a real photo at any time.
  Future<Either<Failure, ({ImageRef base, ImageRef body, ImageRef accessory})>> fillDefault(ModelEntity m) async {
    final dir = await Directory.systemTemp.createTemp('lf-default-');
    try {
      final refs = <ImageRef>[];
      for (final (name, purpose) in [
        ('base', UploadPurpose.base),
        ('body', UploadPurpose.mask),
        ('accessory', UploadPurpose.mask),
      ]) {
        final bytes = await _loadAsset('assets/default_model/$name.png');
        final r = await _upload(dir, '$name.png', bytes, purpose, m.id);
        final failure = r.fold((f) => f, (img) {
          refs.add(img);
          return null;
        });
        if (failure != null) return Left(failure);
      }
      return Right((base: refs[0], body: refs[1], accessory: refs[2]));
    } finally {
      await dir.delete(recursive: true);
    }
  }

  Future<Either<Failure, ({ImageRef base, ImageRef body, ImageRef accessory})>> fill(ModelEntity m) async {
    if (m.baseImage.isEmpty) return const Left(ValidationFailure('ارفع الصورة الأساسية الأول.'));
    var base = m.baseImage, body = m.bodyMask, accessory = m.accessoryMask;
    if (!body.isEmpty && !accessory.isEmpty) return Right((base: base, body: body, accessory: accessory));
    final dir = await Directory.systemTemp.createTemp('lf-masks-');
    try {
      if (body.isEmpty) {
        final photo = await _download(base.publicId);
        final acc = accessory.isEmpty ? null : await _download(accessory.publicId);
        final made = await compute(_paint, (base: photo, accessory: acc));
        final b = await _upload(dir, 'base.jpg', made.base, UploadPurpose.base, m.id);
        final mk = await _upload(dir, 'body.png', made.bodyMask, UploadPurpose.mask, m.id);
        final failure = b.fold((f) => f, (img) {
              base = img;
              return null;
            }) ??
            mk.fold((f) => f, (img) {
              body = img;
              return null;
            });
        if (failure != null) return Left(failure);
      }
      if (accessory.isEmpty) {
        final png = await compute(_emptyMask, (width: base.width, height: base.height));
        final r = await _upload(dir, 'accessory.png', png, UploadPurpose.mask, m.id);
        final failure = r.fold((f) => f, (img) {
          accessory = img;
          return null;
        });
        if (failure != null) return Left(failure);
      }
      if (!body.sameSizeAs(base) || !accessory.sameSizeAs(base)) {
        return const Left(ServerFailure('الماسك اللي اتعمل تلقائي مقاسه مش زي الصورة. جرّب تاني.'));
      }
      return Right((base: base, body: body, accessory: accessory));
    } on NoPaintFound {
      return const Left(ValidationFailure(
          'مالقيتش في الصورة لون دهان واضح (زي الأزرق) ألوّنه. ارفع ماسك الجسم يدوي، أو صوّر المكنة وهي مدهونة بلون واضح.'));
    } on DioException {
      return const Left(ServerFailure('ماقدرتش أنزّل الصورة الأساسية عشان أعمل الماسك. اتأكد من النت وجرّب تاني.'));
    } on FormatException {
      return const Left(ValidationFailure('ماقدرتش أقرا الصورة الأساسية عشان أعمل الماسك. ارفع الماسكات يدوي.'));
    } finally {
      await dir.delete(recursive: true);
    }
  }

  /// The original file as uploaded (no transformation), so its size is the stored one.
  Future<Uint8List> _download(String publicId) async {
    final res = await _dio.get<List<int>>(
      'https://res.cloudinary.com/${CloudinaryConfig.cloudName}/image/upload/$publicId',
      options: Options(responseType: ResponseType.bytes, headers: {'Accept': 'image/*'}),
    );
    return Uint8List.fromList(res.data ?? const []);
  }

  Future<Either<Failure, ImageRef>> _upload(
      Directory dir, String name, Uint8List bytes, UploadPurpose purpose, String modelId) async {
    final file = File('${dir.path}${Platform.pathSeparator}$name');
    await file.writeAsBytes(bytes);
    return _uploader.upload(filePath: file.path, purpose: purpose, modelId: modelId);
  }
}

PaintMasks _paint(({Uint8List base, Uint8List? accessory}) a) => AutoMask.fromPhoto(a.base, accessoryMask: a.accessory);

Uint8List _emptyMask(({int width, int height}) s) => AutoMask.emptyMaskPng(s.width, s.height);
