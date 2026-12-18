import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:length_factory/features/catalog/domain/services/auto_mask.dart';

/// A 60×40 workshop photo: grey wall with noise, a dark speckled frame (x 10–49, y 25–34),
/// a blue painted top (x 10–49, y 12–19) with a darker blue shaded edge (y 20–21), a few
/// blue-ish specks on the wall, and a green broom (x 2–6, y 30–37).
Uint8List _photo() {
  final p = img.Image(width: 60, height: 40);
  for (var y = 0; y < 40; y++) {
    for (var x = 0; x < 60; x++) {
      final n = (x * 7 + y * 3) % 9 - 4;
      p.setPixelRgb(x, y, 110 + n, 112 + n, 115 + n);
    }
  }
  for (var y = 25; y < 35; y++) {
    for (var x = 10; x < 50; x++) {
      final dark = (x + y) % 3 == 0;
      p.setPixelRgb(x, y, dark ? 20 : 70, dark ? 20 : 70, dark ? 22 : 72);
    }
  }
  for (var y = 12; y < 20; y++) {
    for (var x = 10; x < 50; x++) {
      p.setPixelRgb(x, y, 30, 120, 210);
    }
  }
  for (var x = 10; x < 50; x++) {
    p.setPixelRgb(x, 20, 20, 70, 130);
    p.setPixelRgb(x, 21, 20, 70, 130);
  }
  p.setPixelRgb(55, 3, 40, 110, 200); // a speck on the wall
  for (var y = 30; y < 38; y++) {
    for (var x = 2; x < 7; x++) {
      p.setPixelRgb(x, y, 60, 180, 70);
    }
  }
  return img.encodePng(p);
}

int _alpha(img.Image m, int x, int y) => m.getPixel(x, y).a.toInt();

void main() {
  test('the painted part becomes the body mask; frame, wall, specks and broom do not', () {
    final r = AutoMask.fromPhoto(_photo());
    final mask = img.decodePng(r.bodyMask)!;
    expect((mask.width, mask.height), (60, 40));
    expect(_alpha(mask, 20, 15), 255, reason: 'blue top');
    expect(_alpha(mask, 20, 21), 255, reason: 'shaded blue edge is the same paint');
    expect(_alpha(mask, 20, 30), 0, reason: 'speckled frame');
    expect(_alpha(mask, 0, 0), 0, reason: 'wall');
    expect(_alpha(mask, 55, 3), 0, reason: 'a lone blue speck is dropped');
    expect(_alpha(mask, 4, 33), 0, reason: 'broom has another colour');
  });

  test('in the new base the paint turns light grey keeping its shading; the rest is unchanged', () {
    final base = img.decodeJpg(AutoMask.fromPhoto(_photo()).base)!;
    final top = base.getPixel(20, 15), edge = base.getPixel(20, 21), wall = base.getPixel(30, 5);
    expect((top.r - top.b).abs(), lessThan(12), reason: 'grey, not blue');
    expect(top.r, greaterThan(200));
    expect(edge.r, lessThan(top.r), reason: 'the shaded edge stays darker');
    expect((wall.r - 110).abs(), lessThan(14), reason: 'wall untouched');
  });

  test('an uploaded accessory mask is left out of the body mask', () {
    final acc = img.Image(width: 60, height: 40, numChannels: 4);
    for (var y = 12; y < 20; y++) {
      for (var x = 10; x < 20; x++) {
        acc.setPixelRgba(x, y, 255, 255, 255, 255);
      }
    }
    final mask = img.decodePng(AutoMask.fromPhoto(_photo(), accessoryMask: img.encodePng(acc)).bodyMask)!;
    expect(_alpha(mask, 15, 15), 0);
    expect(_alpha(mask, 30, 15), 255);
  });

  test('a photo with no clear paint is refused', () {
    final grey = img.Image(width: 60, height: 40);
    for (var y = 0; y < 40; y++) {
      for (var x = 0; x < 60; x++) {
        grey.setPixelRgb(x, y, 120, 120, 122);
      }
    }
    expect(() => AutoMask.fromPhoto(img.encodePng(grey)), throwsA(isA<NoPaintFound>()));
  });

  test('an accessory mask of another size is refused', () {
    final acc = img.encodePng(img.Image(width: 10, height: 10, numChannels: 4));
    expect(() => AutoMask.fromPhoto(_photo(), accessoryMask: acc), throwsFormatException);
  });

  test('the empty mask is fully transparent and the right size', () {
    final m = img.decodePng(AutoMask.emptyMaskPng(40, 30))!;
    expect((m.width, m.height), (40, 30));
    expect(_alpha(m, 0, 0) + _alpha(m, 20, 15) + _alpha(m, 39, 29), 0);
  });
}
