import 'package:flutter/foundation.dart' show kIsWeb;

import 'memory_file_service.dart';
import 'memory_service.dart';

/// Синхронизация памяти с облачного API на локальный диск (desktop).
class MemorySyncService {
  /// Скачать всю память с облака и сохранить в localPath.
  /// Возвращает количество сохранённых сессий или -1 при ошибке.
  static Future<int> syncCloudToLocal({
    required String apiUrl,
    String? apiPassword,
    required String localPath,
  }) async {
    if (kIsWeb) return 0;
    if (apiUrl.trim().isEmpty || localPath.trim().isEmpty) return 0;
    try {
      final memoryService = MemoryService(baseUrl: apiUrl.trim(), apiPassword: apiPassword);
      final sessions = await memoryService.loadSessions();
      if (sessions.isEmpty) return 0;
      final list = <Map<String, String>>[];
      for (final s in sessions) {
        final content = await memoryService.getSessionContent(s.id);
        if (content.isEmpty) continue;
        final summary = _extractSummary(content);
        list.add({
          'id': s.id,
          'title': s.title,
          'summary': summary,
          'content': content,
        });
      }
      return await MemoryFileService.syncSessionsToPath(basePath: localPath.trim(), sessions: list);
    } catch (e) {
      rethrow;
    }
  }

  static String _extractSummary(String content) {
    final match = RegExp(r'## Резюме\s*\n\n([\s\S]*?)(?=\n## |$)').firstMatch(content);
    return match != null ? match.group(1)?.trim() ?? '' : '';
  }
}
