// Draws the stand-in picture of a steam ironing table used for models published without
// a photo: a light grey base (so the website's multiply tint shows every colour) and two
// masks, the painted body and the frame (accessories). Run from the project root:
//   dart run tool/default_model_art.dart
// The size is deliberately odd (no real photo has it), so a photo uploaded later never
// keeps these masks by mistake.
import 'dart:io';
import 'dart:math';

import 'package:image/image.dart' as img;

const w = 1291, h = 811, s = 2; // drawn at 2× and scaled down for smooth edges

enum Part { none, body, accessory }

typedef Shade = double Function(double x, double y);

class Shape {
  final List<Point<double>> pts;
  final Shade shade;
  final Part part;
  final double edge; // darker outline width (in 1× px)
  Shape(List<List<num>> p, this.shade, this.part, {this.edge = 2.2})
      : pts = [for (final q in p) Point(q[0].toDouble(), q[1].toDouble())];
}

Shade flat(double v) => (_, __) => v;
Shade vertical(double top, double bottom, double y0, double y1) =>
    (_, y) => top + (bottom - top) * ((y - y0) / (y1 - y0)).clamp(0, 1);
Shade horizontal(double left, double right, double x0, double x1) =>
    (x, _) => left + (right - left) * ((x - x0) / (x1 - x0)).clamp(0, 1);

List<List<num>> ellipse(double cx, double cy, double rx, double ry, [int n = 48]) => [
      for (var i = 0; i < n; i++) [cx + rx * cos(2 * pi * i / n), cy + ry * sin(2 * pi * i / n)]
    ];

/// A smooth curve through control points (Catmull-Rom), for the side panel's swoosh.
List<List<num>> curve(List<List<num>> c, [int steps = 12]) {
  final out = <List<num>>[];
  for (var i = 0; i < c.length - 1; i++) {
    final p0 = c[max(i - 1, 0)], p1 = c[i], p2 = c[i + 1], p3 = c[min(i + 2, c.length - 1)];
    for (var k = 0; k < steps; k++) {
      final t = k / steps, t2 = t * t, t3 = t2 * t;
      double f(int j) =>
          0.5 *
          (2 * p1[j] +
              (-p0[j] + p2[j]) * t +
              (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
              (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.add([f(0), f(1)]);
    }
  }
  out.add(c.last);
  return out;
}

bool inside(List<Point<double>> p, double x, double y) {
  var c = false;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i].y > y) != (p[j].y > y) && x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c;
  }
  return c;
}

double edgeDist(List<Point<double>> p, double x, double y) {
  var d = double.infinity;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
    final ax = p[j].x, ay = p[j].y, bx = p[i].x, by = p[i].y;
    final dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    final t = l == 0 ? 0.0 : (((x - ax) * dx + (y - ay) * dy) / l).clamp(0.0, 1.0);
    final ex = ax + t * dx - x, ey = ay + t * dy - y;
    d = min(d, ex * ex + ey * ey);
  }
  return sqrt(d);
}

List<Shape> machine() {
  const legTop = 560.0, floor = 730.0;
  return [
    // Floor shadow.
    Shape(ellipse(660, floor + 8, 560, 26), flat(-1), Part.none, edge: 0),
    // Base plate (frame).
    Shape([
      [540, 700],
      [1130, 690],
      [1150, 722],
      [520, 734]
    ], vertical(205, 170, 690, 734), Part.accessory),
    // Cabinet: side face then front face (frame).
    Shape([
      [1040, 250],
      [1120, 228],
      [1120, 698],
      [1040, 702]
    ], horizontal(196, 176, 1040, 1120), Part.accessory),
    Shape([
      [600, 262],
      [1040, 250],
      [1040, 702],
      [600, 702]
    ], vertical(236, 206, 250, 702), Part.accessory),
    // Thin metal highlights along the frame, so a black frame still shows its outline on a dark page.
    Shape([
      [600, 260],
      [1040, 248],
      [1040, 252],
      [600, 264]
    ], flat(150), Part.none, edge: 0),
    Shape([
      [1040, 248],
      [1120, 226],
      [1120, 230],
      [1040, 252]
    ], flat(150), Part.none, edge: 0),
    Shape([
      [1117, 228],
      [1121, 228],
      [1121, 698],
      [1117, 698]
    ], flat(140), Part.none, edge: 0),
    Shape([
      [540, 698],
      [1130, 688],
      [1131, 692],
      [540, 702]
    ], flat(150), Part.none, edge: 0),
    Shape([
      [520, 732],
      [1150, 720],
      [1151, 724],
      [520, 736]
    ], flat(120), Part.none, edge: 0),
    // Swoosh panel on the cabinet front (painted).
    Shape(
        curve([
              [600, 270],
              [700, 300],
              [760, 400],
              [742, 520],
              [700, 640],
              [680, 700]
            ]) +
            [
              [600, 700]
            ],
        vertical(242, 214, 270, 700),
        Part.body),
    // Control panel (painted) with its face inset.
    Shape([
      [860, 300],
      [1020, 296],
      [1020, 430],
      [860, 434]
    ], vertical(238, 214, 296, 434), Part.body),
    // Lower arm under the board (painted), with its edge.
    Shape([
      [260, 470],
      [600, 452],
      [600, 500],
      [272, 520]
    ], horizontal(244, 228, 260, 600), Part.body),
    Shape([
      [272, 520],
      [600, 500],
      [600, 520],
      [280, 540]
    ], flat(176), Part.body),
    // Leg of the lower arm (frame).
    Shape([
      [420, 528],
      [448, 526],
      [452, legTop + 140],
      [424, legTop + 142]
    ], horizontal(214, 182, 420, 452), Part.accessory),
    // Ironing board: thickness edge, then top (painted), pointed at the left.
    Shape([
      [62, 262],
      [140, 296],
      [1000, 250],
      [1000, 272],
      [140, 320],
      [70, 286]
    ], flat(172), Part.body),
    Shape([
      [62, 262],
      [130, 222],
      [930, 182],
      [1000, 200],
      [1000, 250],
      [140, 296]
    ], horizontal(248, 230, 62, 1000), Part.body),
    // Iron rest on the right of the board (plain metal, never tinted).
    Shape([
      [1010, 196],
      [1110, 190],
      [1116, 232],
      [1012, 240]
    ], vertical(120, 92, 190, 240), Part.none),
    // Buttons and a gauge on the control panel (not tinted).
    for (var i = 0; i < 4; i++) Shape(ellipse(894.0 + i * 34, 350, 11, 11, 20), flat(150), Part.none, edge: 1.5),
    Shape(ellipse(978, 396, 18, 18, 28), flat(246), Part.none, edge: 3),
    // Hinge dots on the swoosh panel.
    for (final y in [430.0, 470.0, 510.0]) Shape(ellipse(690, y, 7, 7, 16), flat(196), Part.none, edge: 1),
  ];
}

void main() {
  const W = w * s, H = h * s;
  final base = img.Image(width: W, height: H, numChannels: 4);
  final body = img.Image(width: W, height: H, numChannels: 4);
  final acc = img.Image(width: W, height: H, numChannels: 4);
  for (final sh in machine()) {
    final xs = sh.pts.map((p) => p.x), ys = sh.pts.map((p) => p.y);
    final x0 = (xs.reduce(min) * s).floor(), x1 = (xs.reduce(max) * s).ceil();
    final y0 = (ys.reduce(min) * s).floor(), y1 = (ys.reduce(max) * s).ceil();
    for (var py = max(y0, 0); py < min(y1, H); py++) {
      for (var px = max(x0, 0); px < min(x1, W); px++) {
        final x = (px + 0.5) / s, y = (py + 0.5) / s;
        if (!inside(sh.pts, x, y)) continue;
        final v = sh.shade(x, y);
        if (v < 0) {
          // Shadow: translucent dark, fading to the rim.
          final a = (1 - _rim(sh.pts, x, y)) * 70;
          final cur = base.getPixel(px, py);
          if (cur.a == 0) base.setPixelRgba(px, py, 0, 0, 0, a.round());
          continue;
        }
        final g = sh.edge > 0 && edgeDist(sh.pts, x, y) < sh.edge ? v * 0.62 : v;
        base.setPixelRgba(px, py, g.round(), g.round(), (g + 2).clamp(0, 255).round(), 255);
        body.setPixelRgba(px, py, 255, 255, 255, sh.part == Part.body ? 255 : 0);
        acc.setPixelRgba(px, py, 255, 255, 255, sh.part == Part.accessory ? 255 : 0);
      }
    }
  }
  img.Image small(img.Image i) => img.copyResize(i, width: w, height: h, interpolation: img.Interpolation.average);
  final dir = Directory('assets/default_model')..createSync(recursive: true);
  final b = small(base), m1 = small(body), m2 = small(acc);
  // Masks are hard-edged in the middle and soft only where the downscale averaged them.
  File('${dir.path}/base.png').writeAsBytesSync(img.encodePng(b));
  File('${dir.path}/body.png').writeAsBytesSync(img.encodePng(m1));
  File('${dir.path}/accessory.png').writeAsBytesSync(img.encodePng(m2));
  stdout.writeln('wrote ${dir.path} ($w×$h)');
}

double _rim(List<Point<double>> p, double x, double y) {
  final xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  final cx = (xs.reduce(max) + xs.reduce(min)) / 2, cy = (ys.reduce(max) + ys.reduce(min)) / 2;
  final rx = (xs.reduce(max) - xs.reduce(min)) / 2, ry = (ys.reduce(max) - ys.reduce(min)) / 2;
  return sqrt(pow((x - cx) / rx, 2) + pow((y - cy) / ry, 2)).clamp(0, 1).toDouble();
}
