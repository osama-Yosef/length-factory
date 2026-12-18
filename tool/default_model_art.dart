// Makes the stand-in picture for models published without a photo from the factory's
// studio picture (a cut-out on a transparent background, painted parts in one colour):
//   dart run tool/default_model_art.dart [studio.webp|png]   (default: tool/default_model_source.webp)
// Writes assets/default_model/{base,body,accessory}.png:
// - body: the painted parts (board, shelves, arm, door), found like AutoMask finds paint;
// - accessory: the light frame around them;
// - base: the picture with the paint turned light grey (shading kept) and the rest as it
//   is, on a transparent background, so the website's multiply tint shows every colour.
// Dark details (cut-outs, dial, feet) and other colours (buttons, brass) are never tinted.
// The picture is cropped to the machine with a margin and its size made odd, so a real
// photo uploaded later never keeps these masks by mistake.
import 'dart:io';
import 'dart:math';

import 'package:image/image.dart' as img;
import 'package:length_factory/features/catalog/domain/services/auto_mask.dart';

void main(List<String> args) {
  final bytes = File(args.isEmpty ? 'tool/default_model_source.webp' : args.first).readAsBytesSync();
  final src = img.decodeImage(bytes)!.convert(numChannels: 4);

  // Crop to what is opaque, with a margin, and make both sides odd.
  var x0 = src.width, y0 = src.height, x1 = 0, y1 = 0;
  for (var y = 0; y < src.height; y++) {
    for (var x = 0; x < src.width; x++) {
      if (src.getPixel(x, y).a > 128) {
        x0 = min(x0, x);
        y0 = min(y0, y);
        x1 = max(x1, x);
        y1 = max(y1, y);
      }
    }
  }
  const margin = 24;
  x0 = max(0, x0 - margin);
  y0 = max(0, y0 - margin);
  var w = min(src.width, x1 + margin + 1) - x0, h = min(src.height, y1 + margin + 1) - y0;
  if (w.isEven) w--;
  if (h.isEven) h--;
  final pic = img.copyCrop(src, x: x0, y: y0, width: w, height: h);

  // Slots and holes on the inner panel between the shelves look like dirt once tinted:
  // paint them over with the panel around them.
  for (final r in _cleanAreas) {
    _eraseMarks(pic, r);
  }

  final paint = AutoMask.paintPixels(pic);
  final base = img.Image(width: w, height: h, numChannels: 4);
  final body = img.Image(width: w, height: h, numChannels: 4);
  final acc = img.Image(width: w, height: h, numChannels: 4);
  var nb = 0, na = 0;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      final p = pic.getPixel(x, y);
      final a = p.a.toInt();
      final r = p.r / 255, g = p.g / 255, b = p.b / 255;
      final v = max(r, max(g, b)), s = v == 0 ? 0.0 : (v - min(r, min(g, b))) / v;
      if (paint[y * w + x] == 1) {
        final grey = (255 * (0.25 + v)).clamp(0, 255).round();
        base.setPixelRgba(x, y, grey, grey, grey, a);
        body.setPixelRgba(x, y, 255, 255, 255, a);
        nb++;
      } else {
        base.setPixelRgba(x, y, p.r, p.g, p.b, a);
        if (a > 0 && s < 0.25 && v > 0.4) {
          acc.setPixelRgba(x, y, 255, 255, 255, a);
          na++;
        }
      }
    }
  }
  final dir = Directory('assets/default_model')..createSync(recursive: true);
  File('${dir.path}/base.png').writeAsBytesSync(img.encodePng(base));
  File('${dir.path}/body.png').writeAsBytesSync(img.encodePng(body));
  File('${dir.path}/accessory.png').writeAsBytesSync(img.encodePng(acc));
  final area = w * h;
  stdout.writeln('wrote ${dir.path} ($w×$h): body ${(100 * nb / area).toStringAsFixed(1)}%, '
      'frame ${(100 * na / area).toStringAsFixed(1)}%');
}

/// Areas (in the cropped picture) whose small dark marks are painted over.
const _cleanAreas = [
  (x0: 560, y0: 460, x1: 720, y1: 650),
  (x0: 570, y0: 730, x1: 740, y1: 860),
];

/// Every small dark patch inside [r] takes the average colour of the light pixels around it.
void _eraseMarks(img.Image pic, ({int x0, int y0, int x1, int y1}) r) {
  bool dark(int x, int y) {
    final p = pic.getPixel(x, y);
    return p.a > 200 && max(p.r, max(p.g, p.b)) < 150;
  }

  final seen = <int>{};
  for (var y = r.y0; y < r.y1; y++) {
    for (var x = r.x0; x < r.x1; x++) {
      if (seen.contains(y * pic.width + x) || !dark(x, y)) continue;
      final patch = <(int, int)>[];
      final queue = [(x, y)];
      seen.add(y * pic.width + x);
      var inside = true;
      while (queue.isNotEmpty) {
        final (cx, cy) = queue.removeLast();
        patch.add((cx, cy));
        for (final (nx, ny) in [(cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)]) {
          if (nx < r.x0 || ny < r.y0 || nx >= r.x1 || ny >= r.y1) {
            inside = false;
            continue;
          }
          final k = ny * pic.width + nx;
          if (seen.contains(k) || !dark(nx, ny)) continue;
          seen.add(k);
          queue.add((nx, ny));
        }
      }
      if (!inside || patch.length > 3000) continue;
      final grow = {for (final q in patch) q};
      // Also take the soft rim (anti-aliased edge) of the mark.
      for (final (px, py) in patch) {
        for (var dy = -3; dy <= 3; dy++) {
          for (var dx = -3; dx <= 3; dx++) {
            grow.add((px + dx, py + dy));
          }
        }
      }
      // Each row of the mark: a straight blend between the panel just left and just right
      // of it, which keeps the panel's shading.
      final rows = <int, List<int>>{};
      for (final (px, py) in grow) {
        (rows[py] ??= []).add(px);
      }
      for (final MapEntry(key: py, value: row) in rows.entries) {
        final lx = row.reduce(min) - 1, rx = row.reduce(max) + 1;
        final l = pic.getPixel(lx, py), rr = pic.getPixel(rx, py);
        final lr = l.r.toDouble(), lg = l.g.toDouble(), lb = l.b.toDouble();
        final rr2 = rr.r.toDouble(), rg = rr.g.toDouble(), rb = rr.b.toDouble();
        for (var px = lx + 1; px < rx; px++) {
          final t = (px - lx) / (rx - lx);
          pic.setPixelRgba(px, py, (lr + (rr2 - lr) * t).round(), (lg + (rg - lg) * t).round(),
              (lb + (rb - lb) * t).round(), pic.getPixel(px, py).a);
        }
      }
    }
  }
}
