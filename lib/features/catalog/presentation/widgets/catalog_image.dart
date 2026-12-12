import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../../core/services/image_upload_service.dart';
import '../../../../core/theme/app_colors.dart';
import '../../domain/entities/catalog_entities.dart';

/// A Cloudinary image by public id. Emulator seed images (`local/…`) live on the
/// website only, so the app shows a placeholder for them.
class CatalogImage extends StatelessWidget {
  final ImageRef image;
  final double? width;
  final double? height;
  final BoxFit fit;

  const CatalogImage({super.key, required this.image, this.width, this.height, this.fit = BoxFit.contain});

  static bool canLoad(ImageRef i) => !i.isEmpty && !i.publicId.startsWith('local/');

  @override
  Widget build(BuildContext context) {
    final placeholder = Container(
      width: width,
      height: height,
      color: AppColors.surfaceMuted,
      alignment: Alignment.center,
      child:
          Icon(image.isEmpty ? Icons.image_not_supported_outlined : Icons.image_outlined, color: AppColors.textMuted),
    );
    if (!canLoad(image)) return placeholder;
    return CachedNetworkImage(
      imageUrl: cloudinaryImageUrl(image.publicId, width: 600),
      width: width,
      height: height,
      fit: fit,
      placeholder: (_, __) => placeholder,
      errorWidget: (_, __, ___) => placeholder,
    );
  }
}
