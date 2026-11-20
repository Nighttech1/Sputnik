import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:rrule/rrule.dart';

/// Событие из календаря (iCal) для контекста Cortana.
class CalendarEvent {
  final DateTime start;
  final DateTime end;
  final String summary;

  const CalendarEvent({
    required this.start,
    required this.end,
    required this.summary,
  });
}

/// Загрузка и разбор публичного iCal-фида Google Calendar.
class CalendarFeedService {
  /// Извлечь первый calendar ID (email) из URL встраивания Google Calendar (параметр src в base64).
  static String? calendarIdFromEmbedUrl(String embedUrl) {
    if (embedUrl.trim().isEmpty) return null;
    try {
      final srcMatches = RegExp(r'[?&]src=([^&]+)', caseSensitive: false).allMatches(embedUrl);
      for (final m in srcMatches) {
        final raw = m.group(1) ?? '';
        final decodedParam = Uri.decodeComponent(raw).trim();
        if (decodedParam.isEmpty) continue;
        if (decodedParam.contains('@')) return decodedParam;
        try {
          String normalized = raw.replaceAll(RegExp(r'\s'), '');
          while (normalized.length % 4 != 0) normalized += '=';
          final bytes = base64.decode(normalized);
          final decoded = utf8.decode(bytes);
          if (decoded.contains('@')) return decoded;
        } catch (_) {}
      }
    } catch (_) {}
    return null;
  }

  /// Публичный URL iCal для Google Calendar (календарь должен быть доступен для всех).
  static String publicIcalUrl(String calendarId) {
    final encoded = Uri.encodeComponent(calendarId);
    return 'https://calendar.google.com/calendar/ical/$encoded/public/basic.ics';
  }

  /// Нормализация секретного iCal URL: Google требует суффикс /basic.ics; если пользователь вставил ссылку без него — дописываем.
  static String _normalizeSecretIcalUrl(String secretIcalUrl) {
    final s = secretIcalUrl.trim();
    if (s.isEmpty) return s;
    final pathOnly = s.split('?').first.trim().replaceAll(RegExp(r'/$'), '');
    if (pathOnly.contains('calendar.google.com/calendar/ical/') && !pathOnly.endsWith('.ics')) {
      return '$pathOnly/basic.ics';
    }
    return s;
  }

  /// Загрузить ближайшие события на [days] дней вперёд. При ошибке возвращает пустой список.
  /// На web из браузера запрос к Google блокируется CORS; задай [proxyBaseUrl] (наш API), чтобы грузить через прокси.
  static Future<List<CalendarEvent>> getUpcomingEvents(
    String calendarId, {
    int days = 14,
    String? proxyBaseUrl,
    String? secretIcalUrl,
  }) async {
    final String url;
    final String? normalizedSecret = secretIcalUrl != null && secretIcalUrl.trim().isNotEmpty
        ? _normalizeSecretIcalUrl(secretIcalUrl.trim())
        : null;
    final bool useSecretPath = normalizedSecret != null && normalizedSecret.isNotEmpty && proxyBaseUrl != null && proxyBaseUrl.isNotEmpty;
    if (useSecretPath) {
      final base = proxyBaseUrl.endsWith('/') ? proxyBaseUrl : '$proxyBaseUrl/';
      url = '${base}api/calendar-ical?url=${Uri.encodeComponent(normalizedSecret)}';
    } else if (calendarId.trim().isEmpty) {
      return [];
    } else {
      final id = calendarId.trim();
      if (proxyBaseUrl != null && proxyBaseUrl.isNotEmpty) {
        final base = proxyBaseUrl.endsWith('/') ? proxyBaseUrl : '$proxyBaseUrl/';
        url = '${base}api/calendar-ical?calendarId=${Uri.encodeComponent(id)}';
      } else {
        url = publicIcalUrl(id);
      }
    }
    try {
      final r = await http.get(Uri.parse(url)).timeout(
        const Duration(seconds: 10),
        onTimeout: () => throw Exception('Timeout'),
      );
      final events = r.statusCode == 200 ? _parseIcal(r.body, days: days) : <CalendarEvent>[];
      if (r.statusCode != 200) return [];
      return events;
    } catch (e) {
      return [];
    }
  }

  /// Парсинг iCal (VEVENT: DTSTART, DTEND, SUMMARY). Поддержка форматов с Z и VALUE=DATE.
  static List<CalendarEvent> _parseIcal(String ics, {int days = 14}) {
    final now = DateTime.now();
    final endLimit = now.add(Duration(days: days));
    final events = <CalendarEvent>[];

    final blocks = ics.split(RegExp(r'BEGIN:VEVENT', caseSensitive: false));
    final nowUtc = now.toUtc();
    final endLimitUtc = endLimit.toUtc();

    for (var i = 1; i < blocks.length; i++) {
      final block = blocks[i].split(RegExp(r'END:VEVENT', caseSensitive: false)).first;
      final lines = _unfoldLines(block);
      String? dtStartStr;
      String? dtEndStr;
      String summary = '';
      String? rruleLine;

      for (final line in lines) {
        if (line.startsWith('DTSTART')) {
          dtStartStr = _valueAfterColon(line);
        } else if (line.startsWith('DTEND')) {
          dtEndStr = _valueAfterColon(line);
        } else if (line.startsWith('SUMMARY')) {
          summary = _valueAfterColon(line).replaceAll(r'\n', '\n').trim();
        } else if (line.startsWith('RRULE')) {
          rruleLine = line.trim();
        }
      }

      if (dtStartStr == null || dtStartStr.isEmpty) {
        continue;
      }
      final start = _parseIcalDate(dtStartStr);
      if (start == null) {
        continue;
      }

      if (rruleLine != null && rruleLine.isNotEmpty) {
        try {
          final baseStartUtc = start.isUtc ? start : DateTime.utc(start.year, start.month, start.day, start.hour, start.minute, start.second);
          Duration duration = const Duration(hours: 1);
          if (dtEndStr != null && dtEndStr.isNotEmpty) {
            final endDt = _parseIcalDate(dtEndStr);
            if (endDt != null) duration = endDt.difference(start);
          }
          final rrule = RecurrenceRule.fromString(rruleLine);
          final instances = rrule.getInstances(
            start: baseStartUtc,
            after: nowUtc,
            includeAfter: true,
            before: endLimitUtc,
            includeBefore: true,
          );
          const maxInstancesPerRule = 500;
          var count = 0;
          for (final instanceUtc in instances) {
            if (count++ >= maxInstancesPerRule) break;
            final instanceLocal = instanceUtc.toLocal();
            events.add(CalendarEvent(
              start: instanceLocal,
              end: instanceLocal.add(duration),
              summary: summary.isEmpty ? 'Без названия' : summary,
            ));
          }
        } catch (_) {
          // Ignore malformed RRULE block.
        }
        continue;
      }

      if (start.isBefore(now)) {
        continue;
      }
      if (start.isAfter(endLimit)) {
        continue;
      }

      DateTime end;
      if (dtEndStr != null && dtEndStr.isNotEmpty) {
        final e = _parseIcalDate(dtEndStr);
        end = e ?? start.add(const Duration(hours: 1));
      } else {
        end = start.add(const Duration(hours: 1));
      }

      events.add(CalendarEvent(start: start, end: end, summary: summary.isEmpty ? 'Без названия' : summary));
    }

    events.sort((a, b) => a.start.compareTo(b.start));
    return events;
  }

  static List<String> _unfoldLines(String block) {
    final result = <String>[];
    var current = '';
    for (final line in block.split(RegExp(r'\r?\n'))) {
      if (line.startsWith(' ') || line.startsWith('\t')) {
        current = '$current${line.trim()}';
      } else {
        if (current.isNotEmpty) result.add(current);
        current = line;
      }
    }
    if (current.isNotEmpty) result.add(current);
    return result;
  }

  /// iCal: KEY;params:value — значение после последнего двоеточия.
  static String _valueAfterColon(String line) {
    final idx = line.lastIndexOf(':');
    return idx >= 0 ? line.substring(idx + 1).trim() : '';
  }

  /// DTSTART/DTEND: 20250121T100000Z (UTC) или 20250121T100000 (local) или 20250121 (VALUE=DATE).
  /// Значения с Z парсим как UTC и переводим в локальное время для сравнения с now/endLimit.
  static DateTime? _parseIcalDate(String value) {
    if (value.isEmpty) return null;
    final trimmed = value.trim();
    final cleaned = trimmed.replaceAll(RegExp(r'[^\d]'), '');
    if (cleaned.length < 8) return null;
    final y = int.tryParse(cleaned.substring(0, 4));
    final m = int.tryParse(cleaned.substring(4, 6));
    final d = int.tryParse(cleaned.substring(6, 8));
    if (y == null || m == null || d == null) return null;
    final isUtc = trimmed.toUpperCase().endsWith('Z');
    if (cleaned.length >= 12) {
      final h = int.tryParse(cleaned.substring(8, 10)) ?? 0;
      final min = int.tryParse(cleaned.substring(10, 12)) ?? 0;
      final sec = cleaned.length >= 14 ? (int.tryParse(cleaned.substring(12, 14)) ?? 0) : 0;
      if (isUtc) {
        return DateTime.utc(y, m, d, h, min, sec).toLocal();
      }
      return DateTime(y, m, d, h, min, sec);
    }
    if (isUtc) {
      return DateTime.utc(y, m, d).toLocal();
    }
    return DateTime(y, m, d);
  }
}
