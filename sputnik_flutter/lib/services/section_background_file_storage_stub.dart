import 'dart:typed_data';

/// Заглушка сохранения фона в файл (Web — файлы не сохраняем).
Future<String?> saveSectionBackgroundBytes(String routeKey, Uint8List bytes) async {
  return null;
}

/// На Web пути не используем; вызывающий код отдаёт уже data URL.
Future<String?> pathToDataUrl(String path) async => null;
