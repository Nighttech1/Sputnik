import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path/path.dart' as p;

import '../../services/data_path_config.dart';

/// Создание подключения к БД на нативных платформах (iOS, Android, Desktop).
/// Путь по умолчанию: D:\Applications\Sputnik (Windows) или ~/Sputnik (другие).
/// Путь настраивается через DataPathConfig / экран настроек.
DatabaseConnection createConnection() {
  return DatabaseConnection.delayed(
    Future(() async {
      final dataPath = await DataPathConfig.ensureConfig();
      final dir = Directory(dataPath);
      if (!await dir.exists()) {
        await dir.create(recursive: true);
      }
      final file = File(p.join(dataPath, 'sputnik.db'));
      return DatabaseConnection(NativeDatabase(file));
    }),
  );
}
