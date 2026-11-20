import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as p;

/// Конфигурация путей хранения данных (вне основной БД).
/// Файл: getApplicationDocumentsDirectory()/sputnik_config.json
///
/// Локальные пути по умолчанию:
/// - Windows: D:\Applications\Sputnik
/// - Другие: ~/Sputnik (относительно home)
///
/// Облачный сервер: 194.156.119.190 — настраивается через syncBaseUrl.
class DataPathConfig {
  static const String _configFileName = 'sputnik_config.json';
  static const String _keyLocalDataPath = 'localDataPath';

  /// Путь по умолчанию на компьютере (Windows)
  static const String defaultLocalPathWindows = r'D:\Applications\Sputnik';

  /// Путь по умолчанию на компьютере (Linux/macOS)
  static String get defaultLocalPathOther {
    final home = Platform.environment['HOME'] ?? Platform.environment['USERPROFILE'] ?? '';
    return p.join(home, 'Sputnik');
  }

  static String get defaultLocalPath =>
      Platform.isWindows ? defaultLocalPathWindows : defaultLocalPathOther;

  /// Путь по умолчанию, гарантированно доступный для записи на текущей платформе.
  /// На Android/iOS — папка приложения (getApplicationDocumentsDirectory), иначе — defaultLocalPath.
  static Future<String> getDefaultWritablePath() async {
    if (Platform.isAndroid || Platform.isIOS) {
      final dir = await getApplicationDocumentsDirectory();
      return dir.path;
    }
    return defaultLocalPath;
  }

  /// Путь к файлу конфигурации (в папке приложения)
  static Future<File> _configFile() async {
    final dir = await getApplicationDocumentsDirectory();
    return File(p.join(dir.path, _configFileName));
  }

  /// Текущий путь к локальным данным.
  /// На Android/iOS путь из конфига проверяется: если он не в папке приложения (например
  /// остался с десктопа) — подменяется на writable и сохраняется в конфиг (errno 30).
  static Future<String> getLocalDataPath() async {
    final file = await _configFile();
    if (!await file.exists()) return getDefaultWritablePath();
    try {
      final content = await file.readAsString();
      final json = jsonDecode(content) as Map<String, dynamic>?;
      String? path = json?[_keyLocalDataPath] as String?;
      if (path != null && path.isNotEmpty) {
        if (Platform.isAndroid || Platform.isIOS) {
          final appDir = await getApplicationDocumentsDirectory();
          final writable = appDir.path;
          if (!path.startsWith(writable)) {
            path = writable;
            await setLocalDataPath(path);
          }
        }
        return path;
      }
    } catch (_) {}
    return getDefaultWritablePath();
  }

  /// Сохранить путь к локальным данным
  static Future<void> setLocalDataPath(String path) async {
    final file = await _configFile();
    final json = <String, dynamic>{_keyLocalDataPath: path};
    await file.writeAsString(jsonEncode(json));
  }

  /// Инициализировать конфиг с путём по умолчанию (если файла нет)
  static Future<String> ensureConfig() async {
    final file = await _configFile();
    if (!await file.exists()) {
      final path = await getDefaultWritablePath();
      await setLocalDataPath(path);
      return path;
    }
    return await getLocalDataPath();
  }
}
