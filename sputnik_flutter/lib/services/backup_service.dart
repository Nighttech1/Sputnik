import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

import '../database/app_database.dart';
import '../repositories/settings_repository.dart';
import '../utils/download_stub.dart' if (dart.library.html) '../utils/download_web.dart' as download_impl;

/// Версия формата бэкапа для миграций
const int _backupVersion = 1;

/// Сервис экспорта/импорта всех данных приложения
class BackupService {
  final AppDatabase _db;

  BackupService(this._db, SettingsRepository _);

  /// Создать JSON-дамп всех данных
  Future<Map<String, dynamic>> createBackup() async {
    final dump = await _db.getFullDump();
    return {
      'version': _backupVersion,
      'createdAt': DateTime.now().toIso8601String(),
      'app': 'Sputnik Life OS',
      'data': dump,
    };
  }

  /// Экспорт в файл (открывает диалог сохранения)
  Future<bool> exportToFile() async {
    try {
      final backup = await createBackup();
      final json = const JsonEncoder.withIndent('  ').convert(backup);
      final bytes = utf8.encode(json);

      final path = await FilePicker.platform.saveFile(
        dialogTitle: 'Сохранить резервную копию',
        fileName: 'sputnik_backup_${DateTime.now().toIso8601String().replaceAll(':', '-').split('.').first}.json',
        type: FileType.custom,
        allowedExtensions: ['json'],
        bytes: bytes,
      );
      return path != null;
    } catch (e) {
      rethrow;
    }
  }

  /// Создать ZIP-архив: data.json (полный дамп) + notes.md (все заметки в markdown).
  /// Для сохранения перед обновлением; при потере данных можно прислать архив для восстановления.
  Future<List<int>> createMarkdownArchiveBytes() async {
    final backup = await createBackup();
    final data = backup['data'] as Map<String, dynamic>? ?? {};
    final jsonBytes = utf8.encode(const JsonEncoder.withIndent('  ').convert(backup));
    final mdContent = _dataToMarkdown(data);
    final mdBytes = utf8.encode(mdContent);

    final archive = Archive();
    archive.addFile(ArchiveFile('data.json', jsonBytes.length, jsonBytes));
    archive.addFile(ArchiveFile('notes.md', mdBytes.length, mdBytes));

    final encoded = ZipEncoder().encode(archive);
    return encoded ?? <int>[];
  }

  static String _dataToMarkdown(Map<String, dynamic> data) {
    final sb = StringBuffer();
    sb.writeln('# Sputnik Life OS — экспорт заметок');
    sb.writeln('');
    final spheres = data['spheres'];
    if (spheres is List && spheres.isNotEmpty) {
      sb.writeln('## Цели (Objectives)');
      for (final s in spheres) {
        if (s is! Map) continue;
        sb.writeln('### ${s['name'] ?? ''}');
        final months = s['months'] is Map ? (s['months'] as Map).cast<String, dynamic>() : <String, dynamic>{};
        for (final e in months.entries) {
          final goals = (e.value is Map ? (e.value as Map)['goals'] : null) as List?;
          if (goals != null && goals.isNotEmpty) {
            for (final g in goals) {
              if (g is Map) sb.writeln('- ${g['text'] ?? ''} (${g['progress'] ?? 0}%)');
            }
          }
        }
        final yearly = s['yearlyGoalsArray'] is Map ? (s['yearlyGoalsArray'] as Map).cast<String, dynamic>() : <String, dynamic>{};
        for (final e in yearly.entries) {
          final list = e.value is List ? e.value as List : <dynamic>[];
          for (final g in list) {
            if (g is Map) sb.writeln('- [Год] ${g['text'] ?? ''} (${g['progress'] ?? 0}%)');
          }
        }
        sb.writeln('');
      }
    }
    final habits = data['habits'];
    if (habits is List && habits.isNotEmpty) {
      sb.writeln('## Привычки (Biometrics)');
      for (final h in habits) {
        if (h is Map) sb.writeln('- **${h['name'] ?? ''}**: ${h['journal'] ?? ''}');
      }
      sb.writeln('');
    }
    final dreams = data['dreams'];
    if (dreams is List && dreams.isNotEmpty) {
      sb.writeln('## Мечты (Dreams)');
      for (final d in dreams) {
        if (d is Map) sb.writeln('- **${d['title'] ?? ''}**: ${d['description'] ?? ''}');
      }
      sb.writeln('');
    }
    final milestones = data['milestones'];
    if (milestones is Map && milestones.isNotEmpty) {
      sb.writeln('## Вехи (Path)');
      for (final e in milestones.entries) {
        final m = e.value;
        if (m is Map) sb.writeln('- Возраст ${e.key}: ${m['title'] ?? ''} — ${m['text'] ?? ''}');
      }
    }
    return sb.toString();
  }

  /// Скачать архив (ZIP) с JSON и markdown-заметками. Кнопка «В архив» рядом с push.
  /// На web — скачивание через Blob и программный клик (FilePicker.saveFile в браузере не инициирует загрузку).
  Future<bool> exportMarkdownArchiveToFile() async {
    try {
      final bytes = await createMarkdownArchiveBytes();
      final fileName = 'sputnik_archive_${DateTime.now().toIso8601String().replaceAll(':', '-').split('.').first}.zip';
      if (kIsWeb) {
        download_impl.downloadFileWeb(fileName, Uint8List.fromList(bytes));
        return true;
      }
      final path = await FilePicker.platform.saveFile(
        dialogTitle: 'Сохранить архив заметок',
        fileName: fileName,
        type: FileType.custom,
        allowedExtensions: ['zip'],
        bytes: Uint8List.fromList(bytes),
      );
      return path != null;
    } catch (e) {
      rethrow;
    }
  }

  /// Импорт из файла (открывает диалог выбора)
  Future<RestoreResult> importFromFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['json'],
        withData: true,
      );
      if (result == null || result.files.isEmpty) {
        return RestoreResult.cancelled();
      }
      final file = result.files.first;
      final bytes = file.bytes;
      if (bytes == null) {
        return RestoreResult.error('Не удалось прочитать файл');
      }
      final json = utf8.decode(bytes);
      return await restoreFromJson(json);
    } catch (e) {
      return RestoreResult.error(e.toString());
    }
  }

  /// Восстановить данные из JSON-строки
  Future<RestoreResult> restoreFromJson(String jsonString) async {
    try {
      final map = jsonDecode(jsonString) as Map<String, dynamic>;
      final data = map['data'] as Map<String, dynamic>?;
      if (data == null) {
        return RestoreResult.error('Неверный формат файла: нет блока data');
      }

      await _db.saveFullDump({
        'spheres': data['spheres'],
        'habits': data['habits'],
        'dreams': data['dreams'],
        'milestones': data['milestones'],
        'settings': data['settings'],
      });

      return RestoreResult.success();
    } catch (e) {
      return RestoreResult.error(e.toString());
    }
  }
}

class RestoreResult {
  final bool success;
  final bool cancelled;
  final String? error;

  RestoreResult._({required this.success, required this.cancelled, this.error});

  factory RestoreResult.success() => RestoreResult._(success: true, cancelled: false);
  factory RestoreResult.cancelled() => RestoreResult._(success: false, cancelled: true);
  factory RestoreResult.error(String msg) => RestoreResult._(success: false, cancelled: false, error: msg);
}
