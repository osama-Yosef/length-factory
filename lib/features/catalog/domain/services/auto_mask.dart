import 'dart:collection';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// The base photo has no clearly painted part to recolour.
class NoPaintFound implements Exception {
  const NoPaintFound();
}

/// What [AutoMask.fromPhoto] makes: a base photo whose painted parts are turned light grey
/// (shading kept), and the body mask covering exactly those parts.
typedef PaintMasks = ({Uint8List base, Uint8List bodyMask});

/// Masks made from the base photo when the admin uploaded none.
///
/// Factory photos are taken in the workshop, so the machine cannot be cut out of its
/// background. What can be found is its paint: the most common strong colour in the middle
/// of the photo (the blue of the current machines). Those pixels become the body mask, and
/// in the base photo they are turned light grey keeping their shading, so the website's
/// tint (multiply) gives any colour, white and black included. Everything else (the
/// speckled frame, the motor, the room) stays as photographed.
class AutoMask {
  AutoMask._();

  /// A pixel is "paint" when it is this saturated and this bright …
  static const minSaturation = 0.3, minValue = 0.15;

  /// … and its hue is within this many degrees of the paint's.
  static const hueWindow = 25.0;

  /// The paint must cover at least this share of the photo to be trusted.
  static const minCoverage = 0.02;

  static PaintMasks fromPhoto(Uint8List base, {Uint8List? accessoryMask}) {
    final photo = img.decodeImage(base);
    if (photo == null) throw const FormatException('unreadable image');
    final acc = accessoryMask == null ? null : img.decodeImage(accessoryMask);
    if (acc != null && (acc.width != photo.width || acc.height != photo.height)) {
      throw const FormatException('accessory mask size differs from the base image');
    }
    final w = photo.width, h = photo.height;
    final paint = paintPixels(photo);
    if (acc != null) {
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          if (acc.getPixel(x, y).a > 0) paint[y * w + x] = 0;
        }
      }
    }
    final count = paint.fold<int>(0, (a, b) => a + b);
    if (count < w * h * minCoverage) throw const NoPaintFound();

    final mask = img.Image(width: w, height: h, numChannels: 4);
    final neutral = img.Image.from(photo);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (paint[y * w + x] == 1) {
          mask.setPixelRgba(x, y, 255, 255, 255, 255);
          final p = photo.getPixel(x, y);
          final v = math.max(p.r, math.max(p.g, p.b)) / 255;
          final g = (255 * (0.25 + v).clamp(0.0, 1.0)).round();
          neutral.setPixelRgb(x, y, g, g, g);
        } else {
          mask.setPixelRgba(x, y, 255, 255, 255, 0);
        }
      }
    }
    return (base: img.encodeJpg(neutral, quality: 92), bodyMask: img.encodePng(mask));
  }

  /// A fully transparent PNG mask of the given size (nothing gets that colour).
  static Uint8List emptyMaskPng(int width, int height) =>
      img.encodePng(img.Image(width: width, height: height, numChannels: 4));

  /// 1 for paint pixels, 0 otherwise, row by row. Specks (patches smaller than 0.2% of the
  /// photo, like a blue-ish reflection on the wall) are dropped.
  static Uint8List paintPixels(img.Image photo) {
    final w = photo.width, h = photo.height;
    final hue = _paintHue(photo);
    final out = Uint8List(w * h);
    if (hue == null) return out;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        final p = photo.getPixel(x, y);
        final (ph, s, v) = _hsv(p.r, p.g, p.b);
        if (s >= minSaturation && v >= minValue && _hueDistance(ph, hue) <= hueWindow) out[y * w + x] = 1;
      }
    }
    _dropSpecks(out, w, h, math.max(50, (w * h * 0.002).round()));
    return out;
  }

  /// The strongest saturated hue in the middle 60% of the photo, or null if there is none.
  static double? _paintHue(img.Image photo) {
    final w = photo.width, h = photo.height;
    final bins = List<double>.filled(36, 0);
    for (var y = h ~/ 5; y < h * 4 ~/ 5; y++) {
      for (var x = w ~/ 5; x < w * 4 ~/ 5; x++) {
        final p = photo.getPixel(x, y);
        final (ph, s, v) = _hsv(p.r, p.g, p.b);
        if (s >= minSaturation + 0.05 && v >= minValue + 0.05) bins[(ph ~/ 10) % 36] += s;
      }
    }
    var best = 0;
    for (var i = 1; i < 36; i++) {
      if (bins[i] > bins[best]) best = i;
    }
    if (bins[best] == 0) return null;
    // Refine to the weighted centre of the best bin and its neighbours.
    var sx = 0.0, sy = 0.0;
    for (final i in [best - 1, best, best + 1]) {
      final k = (i + 36) % 36;
      final a = (k * 10 + 5) * math.pi / 180;
      sx += bins[k] * math.cos(a);
      sy += bins[k] * math.sin(a);
    }
    final deg = math.atan2(sy, sx) * 180 / math.pi;
    return deg < 0 ? deg + 360 : deg;
  }

  static void _dropSpecks(Uint8List m, int w, int h, int minSize) {
    final seen = Uint8List(w * h);
    final queue = Queue<int>();
    final patch = <int>[];
    for (var start = 0; start < w * h; start++) {
      if (m[start] == 0 || seen[start] == 1) continue;
      patch.clear();
      seen[start] = 1;
      queue.add(start);
      while (queue.isNotEmpty) {
        final i = queue.removeFirst();
        patch.add(i);
        final x = i % w, y = i ~/ w;
        for (final n in [if (x > 0) i - 1, if (x < w - 1) i + 1, if (y > 0) i - w, if (y < h - 1) i + w]) {
          if (m[n] == 1 && seen[n] == 0) {
            seen[n] = 1;
            queue.add(n);
          }
        }
      }
      if (patch.length < minSize) {
        for (final i in patch) {
          m[i] = 0;
        }
      }
    }
  }

  static double _hueDistance(double a, double b) {
    final d = (a - b).abs();
    return d > 180 ? 360 - d : d;
  }

  /// Hue in degrees, saturation and value in 0–1.
  static (double, double, double) _hsv(num r, num g, num b) {
    final rf = r / 255, gf = g / 255, bf = b / 255;
    final mx = math.max(rf, math.max(gf, bf)), mn = math.min(rf, math.min(gf, bf));
    final d = mx - mn;
    var hue = 0.0;
    if (d > 0) {
      if (mx == rf) {
        hue = 60 * (((gf - bf) / d) % 6);
      } else if (mx == gf) {
        hue = 60 * ((bf - rf) / d + 2);
      } else {
        hue = 60 * ((rf - gf) / d + 4);
      }
    }
    return (hue < 0 ? hue + 360 : hue, mx == 0 ? 0.0 : d / mx, mx);
  }
}
