import 'dart:io';
import 'dart:ui' as ui;

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';

import '../constants/app_constants.dart';
import '../../features/catalog/domain/entities/catalog_entities.dart';
import '../errors/exceptions.dart';
import '../errors/failures.dart';
import '../network/dio_client.dart';
import 'operations_client.dart';

/// Abstraction so data sources don't depend on a concrete image host.
abstract class ImageUploadService {
  /// Uploads the local file at [filePath] and returns its public HTTPS URL.
  Future<String> uploadImage({required String filePath, required String folder});
}

/// Uploads images to Cloudinary through its REST API using [Dio]
/// (unsigned upload preset — no API secret is ever stored in the app).
class CloudinaryImageUploadService implements ImageUploadService {
  final Dio _dio;

  CloudinaryImageUploadService(this._dio);

  @override
  Future<String> uploadImage({
    required String filePath,
    required String folder,
  }) async {
    if (CloudinaryConfig.cloudName == 'YOUR_CLOUD_NAME') {
      throw const ServerException(
        'لم يتم إعداد Cloudinary بعد — ضع اسم الـ Cloud في CloudinaryConfig',
      );
    }
    try {
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(filePath),
        'upload_preset': CloudinaryConfig.uploadPreset,
        'folder': '${CloudinaryConfig.rootFolder}/$folder',
      });

      final response = await _dio.post<Map<String, dynamic>>(
        '${CloudinaryConfig.baseUrl}/${CloudinaryConfig.cloudName}/image/upload',
        data: form,
      );

      final url = response.data?['secure_url'] as String?;
      if (url == null || url.isEmpty) {
        throw const ServerException('فشل رفع الصورة: لم يتم استلام رابط الصورة');
      }
      return url;
    } on DioException catch (e) {
      throw DioClient.mapError(e);
    }
  }
}

// ── T100 — Signed uploads for the catalog ────────────────────────────────────

/// What an image is for; the server picks the folder from it.
enum UploadPurpose { base, mask, combo, gallery, offer }

/// Size of a picked image, read on the device before uploading.
typedef ImageSize = ({int width, int height});

/// Uploads catalog images with a short-lived signature from the `getUploadSignature`
/// callable (admin only). The app never holds the Cloudinary secret, and it can only
/// upload into the folder and public id the server chose.
class SignedImageUploader {
  final OperationsClient _functions;
  final Dio _dio;
  final Future<ImageSize> Function(String filePath) _readSize;

  SignedImageUploader(this._functions, this._dio, {Future<ImageSize> Function(String filePath)? readSize})
      : _readSize = readSize ?? readImageSize;

  Future<ImageSize> sizeOf(String filePath) => _readSize(filePath);

  /// Returns the uploaded image's public id and its real width/height from Cloudinary.
  Future<Either<Failure, ImageRef>> upload({
    required String filePath,
    required UploadPurpose purpose,
    String? modelId,
  }) async {
    final sig = await _functions.call(
      'getUploadSignature',
      {'purpose': purpose.name, if (modelId != null) 'modelId': modelId},
      (data) => Map<String, dynamic>.from(data as Map),
    );
    return sig.fold(Left.new, (s) async {
      try {
        final form = FormData.fromMap({
          'file': await MultipartFile.fromFile(filePath),
          'api_key': s['apiKey'],
          'timestamp': s['timestamp'],
          'signature': s['signature'],
          'folder': s['folder'],
          'public_id': s['publicId'],
        });
        final res = await _dio.post<Map<String, dynamic>>(
          '${CloudinaryConfig.baseUrl}/${s['cloudName']}/image/upload',
          data: form,
        );
        final d = res.data ?? const {};
        final publicId = d['public_id'] as String?;
        if (publicId == null || publicId.isEmpty) {
          return const Left(ServerFailure('فشل رفع الصورة. حاول تاني.'));
        }
        return Right(ImageRef(
          publicId: publicId,
          width: (d['width'] as num?)?.toInt() ?? 0,
          height: (d['height'] as num?)?.toInt() ?? 0,
        ));
      } on DioException catch (e) {
        return Left(ServerFailure(DioClient.mapError(e).message));
      } catch (_) {
        return const Left(ServerFailure('فشل رفع الصورة. حاول تاني.'));
      }
    });
  }
}

/// Decodes only the header-sized work needed to know the image's pixel size.
Future<ImageSize> readImageSize(String filePath) async {
  final bytes = await File(filePath).readAsBytes();
  final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
  final descriptor = await ui.ImageDescriptor.encoded(buffer);
  final size = (width: descriptor.width, height: descriptor.height);
  descriptor.dispose();
  buffer.dispose();
  return size;
}

/// Cloudinary delivery URL for previews in the app (PNG keeps mask transparency).
String cloudinaryImageUrl(String publicId, {int width = 800}) =>
    'https://res.cloudinary.com/${CloudinaryConfig.cloudName}/image/upload/f_png,c_limit,w_$width/$publicId';
