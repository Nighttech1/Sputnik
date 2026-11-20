// ignore_for_file: avoid_print
/// Remove square background from app icon and generate favicon + PWA + Android icons.
///
/// Run from project root:  dart run tool/remove_icon_background.dart
///
/// Requires: web/app_icon_source.png (your icon with square background).
/// Output: web/favicon.png, web/icons/Icon-*.png, android/.../mipmap-*/ic_launcher.png

import 'dart:io';

import 'package:image/image.dart' as img;

const int backgroundTolerance = 40;

void main() async {
  final scriptDir = File(Platform.script.toFilePath()).parent;
  final projectRoot = scriptDir.parent;
  final webDir = Directory(projectRoot.path + '/web');
  final srcFile = File(webDir.path + '/app_icon_source.png');
  final androidRes = Directory(projectRoot.path + '/android/app/src/main/res');

  if (!await srcFile.exists()) {
    print('Missing web/app_icon_source.png');
    print('Put your icon (with square background) there and run again.');
    exit(1);
  }

  final bytes = await srcFile.readAsBytes();
  img.Image? image = img.decodeImage(bytes);
  if (image == null) {
    print('Could not decode app_icon_source.png');
    exit(1);
  }

  if (!image.hasAlpha) image = image.convert(numChannels: 4, alpha: 255);
  final w = image.width;
  final h = image.height;

  // Sample corner colors
  final corners = <img.Pixel>[];
  for (final pt in [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ]) {
    for (var dx = 0; dx < 10 && pt[0]! + dx < w; dx++) {
      for (var dy = 0; dy < 10 && pt[1]! + dy < h; dy++) {
        final x = pt[0]! + (pt[0] == 0 ? dx : -dx);
        final y = pt[1]! + (pt[1] == 0 ? dy : -dy);
        corners.add(image.getPixel(x, y));
      }
    }
  }

  final refR = _median(corners.map((p) => p.r.toInt()).toList());
  final refG = _median(corners.map((p) => p.g.toInt()).toList());
  final refB = _median(corners.map((p) => p.b.toInt()).toList());

  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      final p = image.getPixel(x, y);
      final dr = (p.r.toInt() - refR).abs();
      final dg = (p.g.toInt() - refG).abs();
      final db = (p.b.toInt() - refB).abs();
      if (dr <= backgroundTolerance &&
          dg <= backgroundTolerance &&
          db <= backgroundTolerance) {
        image.setPixel(x, y, p..a = 0);
      }
    }
  }

  // Web
  await _writeResized(image, webDir.path, 'favicon.png', 32);
  final iconsDir = Directory(webDir.path + '/icons');
  if (!await iconsDir.exists()) await iconsDir.create(recursive: true);
  await _writeResized(image, iconsDir.path, 'Icon-192.png', 192);
  await _writeResized(image, iconsDir.path, 'Icon-512.png', 512);

  // Android mipmap
  final androidSizes = [
    (48, 'mipmap-mdpi'),
    (72, 'mipmap-hdpi'),
    (96, 'mipmap-xhdpi'),
    (144, 'mipmap-xxhdpi'),
    (192, 'mipmap-xxxhdpi'),
  ];
  for (final entry in androidSizes) {
    final size = entry.$1;
    final folder = entry.$2;
    final dir = Directory(androidRes.path + '/$folder');
    if (!await dir.exists()) await dir.create(recursive: true);
    await _writeResized(image, dir.path, 'ic_launcher.png', size);
  }

  print('Done. Rebuild and deploy to use the new icon.');
}

int _median(List<int> list) {
  list.sort();
  final n = list.length;
  if (n.isOdd) return list[n ~/ 2];
  return (list[n ~/ 2 - 1] + list[n ~/ 2]) ~/ 2;
}

Future<void> _writeResized(
    img.Image image, String dirPath, String name, int size) async {
  final resized = img.copyResize(image, width: size, height: size);
  final out = File('$dirPath/$name');
  await out.writeAsBytes(img.encodePng(resized));
  print('Written $dirPath/$name');
}
