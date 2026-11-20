import 'dart:convert';
import 'dart:io';

import 'dart:typed_data';
import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as p;

/// Сохранение байтов фона в файл (native/desktop).
/// Директория: applicationDocumentsDirectory/section_backgrounds/.
Future<String?> saveSectionBackgroundBytes(String routeKey, Uint8List bytes) async {
  final dir = await getApplicationDocumentsDirectory();
  final sectionDir = Directory(p.join(dir.path, 'section_backgrounds'));
  if (!await sectionDir.exists()) {
    await sectionDir.create(recursive: true);
  }
  final file = File(p.join(sectionDir.path, '$routeKey.jpg'));
  await file.writeAsBytes(bytes);
  return file.path;
}

/// Прочитать файл по пути и вернуть data URL (для синхронизации с сервером).
Future<String?> pathToDataUrl(String path) async {
  try {
    final file = File(path);
    if (!await file.exists()) return null;
    final bytes = await file.readAsBytes();
    final base64 = base64Encode(bytes);
    return 'data:image/jpeg;base64,$base64';
  } catch (_) {
    return null;
  }
}
