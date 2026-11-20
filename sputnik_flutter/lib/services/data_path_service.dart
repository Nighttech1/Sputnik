import 'dart:io';

import 'package:path/path.dart' as p;

import 'data_path_config.dart';

/// Сервис для смены пути хранения данных и миграции БД.
/// Использовать в экране настроек при смене расположения папки.
class DataPathService {
  /// Получить текущий путь к данным
  Future<String> getLocalDataPath() => DataPathConfig.getLocalDataPath();

  /// Сменить путь и перенести все базы данных.
  /// [newPath] — новый путь к папке для хранения данных.
  /// Возвращает true при успехе.
  Future<bool> migrateToNewPath(String newPath) async {
    if (newPath.isEmpty) return false;

    final oldPath = await DataPathConfig.getLocalDataPath();
    if (p.normalize(oldPath) == p.normalize(newPath)) return true;

    final newDir = Directory(newPath);
    if (!await newDir.exists()) {
      await newDir.create(recursive: true);
    }

    final oldDir = Directory(oldPath);
    if (!await oldDir.exists()) {
      await DataPathConfig.setLocalDataPath(newPath);
      return true;
    }

    try {
      await for (final entity in oldDir.list(recursive: false)) {
        if (entity is File) {
          final name = p.basename(entity.path);
          final dest = File(p.join(newPath, name));
          if (await entity.exists()) {
            await entity.copy(dest.path);
          }
        }
      }
      await DataPathConfig.setLocalDataPath(newPath);
      return true;
    } catch (_) {
      return false;
    }
  }
}
