import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as path;

/// Реализация для desktop (Windows, Linux, macOS).
/// Поддержка папок: basePath/Алик/, basePath/цели/ — в каждой index.json и sessions/*.md
class MemoryFileService {
  /// Имена папок по умолчанию (если на диске пусто)
  static const List<String> defaultFolderNames = ['Алик', 'цели', 'привычки', 'мечты', 'разное'];

  static Future<void> saveToPath({
    required String basePath,
    required String timestamp,
    required String title,
    required String summary,
    required String content,
    String? folder,
  }) async {
    try {
    final useFolder = folder != null && folder.trim().isNotEmpty;
    final root = useFolder ? Directory(path.join(basePath, folder.trim())) : Directory(basePath);
    final sessionsDir = useFolder
        ? Directory(path.join(root.path, 'sessions'))
        : Directory(path.join(basePath, 'sessions'));
    if (useFolder && !await root.exists()) await root.create(recursive: true);
    if (!await sessionsDir.exists()) await sessionsDir.create(recursive: true);

    final sessionFile = File(path.join(sessionsDir.path, '$timestamp.md'));
    await sessionFile.writeAsString(content, encoding: utf8);

    final indexFile = File(path.join(root.path, 'index.json'));
    await _appendToIndex(indexFile, timestamp, title, summary);
    } catch (e) {
      rethrow;
    }
  }

  static Future<void> _appendToIndex(File indexFile, String timestamp, String title, String summary) async {
    final entries = <Map<String, String>>[];
    if (await indexFile.exists()) {
      final content = await indexFile.readAsString();
      if (content.trim().isNotEmpty) {
        try {
          final decoded = jsonDecode(content) as dynamic;
          if (decoded is List) {
            for (final e in decoded) {
              if (e is Map) entries.add(Map<String, String>.from(e));
            }
          }
        } catch (_) {}
      }
    }
    entries.add({
      'timestamp': timestamp,
      'title': title,
      'summary': summary,
      'file': 'sessions/$timestamp.md',
    });
    await indexFile.writeAsString(JsonEncoder.withIndent('  ').convert(entries), encoding: utf8);
  }

  /// Список папок памяти (подпапки basePath с index.json или папки с sessions).
  static Future<List<String>> listFolders(String basePath) async {
    if (basePath.trim().isEmpty) return List.from(defaultFolderNames);
    try {
      final dir = Directory(basePath);
      if (!await dir.exists()) return List.from(defaultFolderNames);
      final names = <String>[];
      await for (final e in dir.list()) {
        if (e is Directory) {
          final name = path.basename(e.path);
          if (name == 'sessions' || name.startsWith('.')) continue;
          final idx = File(path.join(e.path, 'index.json'));
          if (await idx.exists()) names.add(name);
        }
      }
      if (names.isEmpty) return List.from(defaultFolderNames);
      names.sort();
      return names;
    } catch (_) {
      return List.from(defaultFolderNames);
    }
  }

  /// Содержимое одной папки памяти (все сессии из index, склеенные).
  static Future<String> getFolderContent(String basePath, String folderName) async {
    if (basePath.trim().isEmpty || folderName.trim().isEmpty) return '';
    try {
      final folderDir = Directory(path.join(basePath, folderName.trim()));
      if (!await folderDir.exists()) return 'Папка «$folderName» пока пуста или не создана.';
      final indexFile = File(path.join(folderDir.path, 'index.json'));
      if (!await indexFile.exists()) return 'В папке «$folderName» нет записей.';
      final content = await indexFile.readAsString();
      if (content.trim().isEmpty) return '';
      final decoded = jsonDecode(content);
      if (decoded is! List) return '';
      final sb = StringBuffer();
      for (final e in decoded) {
        if (e is! Map) continue;
        final fileRel = e['file']?.toString() ?? '';
        if (fileRel.isEmpty) continue;
        final sessionFile = File(path.join(folderDir.path, fileRel));
        if (await sessionFile.exists()) {
          sb.writeln(await sessionFile.readAsString());
          sb.writeln('\n---\n');
        }
      }
      return sb.toString().trim();
    } catch (_) {
      return '';
    }
  }

  /// Синхронизация сессий из облака: записать все сессии и перезаписать index.json.
  static Future<int> syncSessionsToPath({
    required String basePath,
    required List<Map<String, String>> sessions,
  }) async {
    if (sessions.isEmpty) return 0;
    final sessionsDir = Directory(path.join(basePath, 'sessions'));
    if (await sessionsDir.exists()) {
      await for (final f in sessionsDir.list()) {
        if (f is File) await f.delete();
      }
    } else {
      await sessionsDir.create(recursive: true);
    }
    final entries = <Map<String, String>>[];
    for (final s in sessions) {
      final id = s['id'] ?? '';
      final title = s['title'] ?? 'Без названия';
      final summary = s['summary'] ?? '';
      final content = s['content'] ?? '';
      if (id.isEmpty || content.isEmpty) continue;
      final sessionFile = File(path.join(sessionsDir.path, '$id.md'));
      await sessionFile.writeAsString(content, encoding: utf8);
      entries.add({
        'timestamp': id,
        'title': title,
        'summary': summary,
        'file': 'sessions/$id.md',
      });
    }
    final indexFile = File(path.join(basePath, 'index.json'));
    await indexFile.writeAsString(JsonEncoder.withIndent('  ').convert(entries), encoding: utf8);
    return entries.length;
  }
}
