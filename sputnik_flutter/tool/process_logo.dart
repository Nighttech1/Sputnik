import 'dart:collection';
import 'dart:io';

import 'package:image/image.dart' as img;

bool _isBackground(int r, int g, int b, List<int> cornerA, List<int> cornerB) {
  final isNeutral = (r - g).abs() < 12 && (g - b).abs() < 12;
  final brightNeutral = isNeutral && r >= 150;

  int dist(List<int> c) =>
      (r - c[0]).abs() + (g - c[1]).abs() + (b - c[2]).abs();

  final closeToCorner = dist(cornerA) <= 55 || dist(cornerB) <= 55;
  return brightNeutral || closeToCorner;
}

void _floodClearEdgeBackground(img.Image image) {
  final w = image.width;
  final h = image.height;

  final cA = image.getPixel(0, 0);
  final cB = image.getPixel(w - 1, 0);
  final cornerA = [cA.r.toInt(), cA.g.toInt(), cA.b.toInt()];
  final cornerB = [cB.r.toInt(), cB.g.toInt(), cB.b.toInt()];

  final visited = List<bool>.filled(w * h, false);
  final queue = Queue<(int x, int y)>();

  void enqueueIfBackground(int x, int y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    final idx = y * w + x;
    if (visited[idx]) return;
    final pixel = image.getPixel(x, y);
    final r = pixel.r.toInt();
    final g = pixel.g.toInt();
    final b = pixel.b.toInt();
    final a = pixel.a.toInt();
    if (a == 0) return;
    if (_isBackground(r, g, b, cornerA, cornerB)) {
      visited[idx] = true;
      queue.add((x, y));
    }
  }

  for (var x = 0; x < w; x++) {
    enqueueIfBackground(x, 0);
    enqueueIfBackground(x, h - 1);
  }
  for (var y = 0; y < h; y++) {
    enqueueIfBackground(0, y);
    enqueueIfBackground(w - 1, y);
  }

  while (queue.isNotEmpty) {
    final (x, y) = queue.removeFirst();
    final p = image.getPixel(x, y);
    image.setPixelRgba(x, y, p.r.toInt(), p.g.toInt(), p.b.toInt(), 0);
    enqueueIfBackground(x + 1, y);
    enqueueIfBackground(x - 1, y);
    enqueueIfBackground(x, y + 1);
    enqueueIfBackground(x, y - 1);
  }
}

void _saveResizedPng(img.Image source, String outPath, int size) {
  final out = img.copyResize(source,
      width: size, height: size, interpolation: img.Interpolation.cubic);
  File(outPath).writeAsBytesSync(img.encodePng(out, level: 6));
}

void main(List<String> args) {
  if (args.isEmpty) {
    stderr.writeln('Usage: dart run tool/process_logo.dart <source-png-path>');
    exit(1);
  }

  final sourcePath = args.first;
  final sourceFile = File(sourcePath);
  if (!sourceFile.existsSync()) {
    stderr.writeln('Source image not found: $sourcePath');
    exit(1);
  }

  final bytes = sourceFile.readAsBytesSync();
  final decoded = img.decodeImage(bytes);
  if (decoded == null) {
    stderr.writeln('Unable to decode source image: $sourcePath');
    exit(1);
  }

  final rgba = decoded.convert(numChannels: 4);
  _floodClearEdgeBackground(rgba);

  final webDir = Directory('web');
  final iconsDir = Directory('web/icons');
  if (!iconsDir.existsSync()) {
    iconsDir.createSync(recursive: true);
  }

  File('${webDir.path}/app_icon_source.png')
      .writeAsBytesSync(img.encodePng(rgba, level: 6));
  _saveResizedPng(rgba, '${webDir.path}/favicon.png', 32);
  _saveResizedPng(rgba, '${iconsDir.path}/Icon-192.png', 192);
  _saveResizedPng(rgba, '${iconsDir.path}/Icon-512.png', 512);

  stdout.writeln('Icons updated successfully.');
}
