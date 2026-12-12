import 'dart:ui' as ui;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../../core/services/image_upload_service.dart';
import '../../../../core/theme/app_colors.dart';
import '../../domain/entities/catalog_entities.dart';
import 'catalog_image.dart';

/// T101 — Live colour preview, the same technique as the website (ModelPreview.tsx):
/// the base photo, then each mask filled with its colour and blended with *multiply*,
/// so the photo's shading shows through the new colour.
class RecolorPreview extends StatefulWidget {
  final ImageRef base;
  final ImageRef bodyMask;
  final ImageRef accessoryMask;
  final Color bodyColor;
  final Color accessoryColor;

  /// A real photo for this exact combination replaces the tinted preview.
  final ImageRef? comboImage;

  const RecolorPreview({
    super.key,
    required this.base,
    required this.bodyMask,
    required this.accessoryMask,
    required this.bodyColor,
    required this.accessoryColor,
    this.comboImage,
  });

  @override
  State<RecolorPreview> createState() => _RecolorPreviewState();
}

class _RecolorPreviewState extends State<RecolorPreview> {
  ui.Image? _base;
  ui.Image? _body;
  ui.Image? _accessory;
  final _streams = <ImageStream, ImageStreamListener>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(RecolorPreview old) {
    super.didUpdateWidget(old);
    if (old.base != widget.base || old.bodyMask != widget.bodyMask || old.accessoryMask != widget.accessoryMask) {
      _load();
    }
  }

  void _load() {
    _dispose();
    _base = _body = _accessory = null;
    _resolve(widget.base, (i) => _base = i);
    _resolve(widget.bodyMask, (i) => _body = i);
    _resolve(widget.accessoryMask, (i) => _accessory = i);
  }

  void _resolve(ImageRef ref, void Function(ui.Image) set) {
    if (!CatalogImage.canLoad(ref)) return;
    final stream =
        CachedNetworkImageProvider(cloudinaryImageUrl(ref.publicId, width: 800)).resolve(ImageConfiguration.empty);
    final listener = ImageStreamListener((info, _) {
      if (mounted) setState(() => set(info.image));
    }, onError: (_, __) {});
    stream.addListener(listener);
    _streams[stream] = listener;
  }

  void _dispose() {
    _streams.forEach((s, l) => s.removeListener(l));
    _streams.clear();
  }

  @override
  void dispose() {
    _dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final combo = widget.comboImage;
    final ratio = widget.base.isEmpty || widget.base.height == 0 ? 4 / 3 : widget.base.width / widget.base.height;
    return AspectRatio(
      aspectRatio: ratio,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: ColoredBox(
          color: AppColors.surfaceMuted,
          child: combo != null && CatalogImage.canLoad(combo)
              ? CatalogImage(image: combo)
              : _base == null
                  ? Center(
                      child: Text(
                        widget.base.isEmpty
                            ? 'ارفع الصورة الأساسية والماسكات عشان تشوف المعاينة'
                            : CatalogImage.canLoad(widget.base)
                                ? 'بيتم تحميل المعاينة…'
                                : 'صور التجربة دي بتظهر في الموقع بس. ارفع صور حقيقية عشان تشوف المعاينة هنا.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: AppColors.textMuted),
                      ),
                    )
                  : TweenAnimationBuilder<Color?>(
                      tween: ColorTween(end: widget.bodyColor),
                      duration: const Duration(milliseconds: 350),
                      builder: (_, body, __) => TweenAnimationBuilder<Color?>(
                        tween: ColorTween(end: widget.accessoryColor),
                        duration: const Duration(milliseconds: 350),
                        builder: (_, acc, __) => CustomPaint(
                          size: Size.infinite,
                          painter: RecolorPainter(
                            base: _base!,
                            bodyMask: _body,
                            accessoryMask: _accessory,
                            bodyColor: body ?? widget.bodyColor,
                            accessoryColor: acc ?? widget.accessoryColor,
                          ),
                        ),
                      ),
                    ),
        ),
      ),
    );
  }
}

class RecolorPainter extends CustomPainter {
  final ui.Image base;
  final ui.Image? bodyMask;
  final ui.Image? accessoryMask;
  final Color bodyColor;
  final Color accessoryColor;

  RecolorPainter({
    required this.base,
    required this.bodyMask,
    required this.accessoryMask,
    required this.bodyColor,
    required this.accessoryColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final dst = Offset.zero & size;
    Rect src(ui.Image i) => Rect.fromLTWH(0, 0, i.width.toDouble(), i.height.toDouble());
    final quality = Paint()..filterQuality = FilterQuality.medium;
    canvas.drawImageRect(base, src(base), dst, quality);
    for (final (mask, color) in [(bodyMask, bodyColor), (accessoryMask, accessoryColor)]) {
      if (mask == null) continue;
      // The mask's opaque pixels take the colour (srcIn keeps the mask's alpha),
      // and the whole layer multiplies onto the photo.
      canvas.saveLayer(dst, Paint()..blendMode = BlendMode.multiply);
      canvas.drawImageRect(
        mask,
        src(mask),
        dst,
        Paint()
          ..filterQuality = FilterQuality.medium
          ..colorFilter = ColorFilter.mode(color, BlendMode.srcIn),
      );
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(RecolorPainter old) =>
      old.base != base ||
      old.bodyMask != bodyMask ||
      old.accessoryMask != accessoryMask ||
      old.bodyColor != bodyColor ||
      old.accessoryColor != accessoryColor;
}
