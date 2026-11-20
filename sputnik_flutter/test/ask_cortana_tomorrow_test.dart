// Запросы к Кортане по календарю; вывод ответа в консоль.
// E2E проверка: публичный iCal (праздники) → прокси → Кортана отвечает с событиями.

import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/config/api_keys.dart';
import 'package:sputnik_flutter/services/ai_service.dart';
import 'package:sputnik_flutter/services/calendar_feed_service.dart';
import 'package:sputnik_flutter/services/memory_service.dart';
import 'package:sputnik_flutter/services/sync_service.dart';

const String _calendarId = 'alexkarahanyan1@gmail.com';

/// Публичный iCal с событиями (праздники США) — для проверки цепочки прокси → Кортана.
const String _publicHolidaysIcalUrl =
    'https://calendar.google.com/calendar/ical/en.us%23holiday%40group.v.calendar.google.com/public/basic.ics';

String _formatEventTime(DateTime start, DateTime end) {
  final sameDay = start.year == end.year && start.month == end.month && start.day == end.day;
  final dateStr = '${start.day.toString().padLeft(2, '0')}.${start.month.toString().padLeft(2, '0')}.${start.year}';
  if (start.hour == 0 && start.minute == 0 && sameDay && end.hour == 0 && end.minute == 0) {
    return dateStr;
  }
  final startTime = '${start.hour.toString().padLeft(2, '0')}:${start.minute.toString().padLeft(2, '0')}';
  if (sameDay && end.hour == 0 && end.minute == 0) {
    return '$dateStr $startTime';
  }
  final endTime = '${end.hour.toString().padLeft(2, '0')}:${end.minute.toString().padLeft(2, '0')}';
  return '$dateStr $startTime–$endTime';
}

void main() {
  test('Ask Cortana: какие события завтра (output printed)', () async {
    final apiKey = defaultApiKey.trim();
    if (apiKey.isEmpty || apiKey.contains('YOUR_KEY') || apiKey.length < 20) {
      throw Exception('Нужен API ключ в api_keys_secret.dart');
    }

    final events = await CalendarFeedService.getUpcomingEvents(
      _calendarId,
      days: 3,
      proxyBaseUrl: SyncService.defaultSyncBaseUrl,
    );

    final now = DateTime.now();
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    final tomorrowEnd = tomorrow.add(const Duration(days: 1));
    final tomorrowEvents = events.where((e) {
      return !e.start.isBefore(tomorrow) && e.start.isBefore(tomorrowEnd);
    }).toList();

    final sb = StringBuffer();
    sb.writeln('\n#### CALENDAR — События на завтра:');
    if (tomorrowEvents.isEmpty) {
      sb.writeln('- Нет событий на завтра.');
    } else {
      for (final e in tomorrowEvents) {
        sb.writeln('- ${_formatEventTime(e.start, e.end)} — ${e.summary}');
      }
    }

    final aiService = AiService(
      provider: 'polza',
      apiKey: apiKey,
      model: 'gpt-4o-mini',
      systemPrompt: 'Ты Cortana. Отвечай кратко по-русски, используя только данные из контекста.',
      assistantName: 'Cortana',
    );

    final messages = [
      ChatMessage(
        id: '1',
        role: 'user',
        text: 'Какие у меня события завтра?',
        timestamp: DateTime.now().toIso8601String(),
      ),
    ];

    final response = await aiService.sendMessage(sb.toString(), messages);

    expect(response, isNotEmpty);
    // Вывод для пользователя в консоль
    print('\n========== ОТВЕТ КОРТАНЫ (события завтра) ==========');
    print(response);
    print('====================================================\n');
  }, timeout: Timeout(Duration(seconds: 45)));

  test('Ask Cortana: какие у меня мероприятия сегодня', () async {
    final apiKey = defaultApiKey.trim();
    if (apiKey.isEmpty || apiKey.contains('YOUR_KEY') || apiKey.length < 20) {
      throw Exception('Нужен API ключ в api_keys_secret.dart');
    }
    final events = await CalendarFeedService.getUpcomingEvents(
      _calendarId,
      days: 360,
      proxyBaseUrl: SyncService.defaultSyncBaseUrl,
    );
    print('\n--- Событий за 360 дней: ${events.length} ---');
    final sb = StringBuffer();
    sb.writeln('\n#### CALENDAR — Ближайшие события из Google Calendar (год вперёд):');
    if (events.isEmpty) {
      sb.writeln('- Нет событий или календарь недоступен.');
    } else {
      for (final e in events.take(30)) {
        sb.writeln('- ${_formatEventTime(e.start, e.end)} — ${e.summary}');
      }
      if (events.length > 30) sb.writeln('- ... и ещё ${events.length - 30}');
    }
    final aiService = AiService(
      provider: 'polza',
      apiKey: apiKey,
      model: 'gpt-4o-mini',
      systemPrompt: 'Ты Cortana. Отвечай кратко по-русски, используя только данные из контекста о календаре.',
      assistantName: 'Cortana',
    );
    final messages = [
      ChatMessage(
        id: '1',
        role: 'user',
        text: 'Какие у меня мероприятия сегодня?',
        timestamp: DateTime.now().toIso8601String(),
      ),
    ];
    final response = await aiService.sendMessage(sb.toString(), messages);
    expect(response, isNotEmpty);
    print('\n========== ОТВЕТ КОРТАНЫ (мероприятия сегодня) ==========');
    print(response);
    print('=========================================================\n');
  }, timeout: Timeout(Duration(seconds: 45)));

  test('Ask Cortana: во сколько завтра домашняя тренировка по бачате', () async {
    final apiKey = defaultApiKey.trim();
    if (apiKey.isEmpty || apiKey.contains('YOUR_KEY') || apiKey.length < 20) {
      throw Exception('Нужен API ключ в api_keys_secret.dart');
    }

    final events = await CalendarFeedService.getUpcomingEvents(
      _calendarId,
      days: 14,
      proxyBaseUrl: SyncService.defaultSyncBaseUrl,
    );

    print('\n[DEBUG] Загружено событий из календаря: ${events.length}');
    for (var i = 0; i < events.length && i < 10; i++) {
      final e = events[i];
      print('[DEBUG]   ${_formatEventTime(e.start, e.end)} — ${e.summary}');
    }
    if (events.length > 10) print('[DEBUG]   ... и ещё ${events.length - 10}');

    final sb = StringBuffer();
    sb.writeln('\n#### CALENDAR — Ближайшие события из Google Calendar:');
    if (events.isEmpty) {
      sb.writeln('- Нет событий на ближайшие 2 недели.');
    } else {
      for (final e in events) {
        sb.writeln('- ${_formatEventTime(e.start, e.end)} — ${e.summary}');
      }
    }

    final aiService = AiService(
      provider: 'polza',
      apiKey: apiKey,
      model: 'gpt-4o-mini',
      systemPrompt: 'Ты Cortana. Отвечай кратко по-русски, используя только данные из контекста о календаре.',
      assistantName: 'Cortana',
    );

    final messages = [
      ChatMessage(
        id: '1',
        role: 'user',
        text: 'Во сколько у меня завтра домашняя тренировка по бачате?',
        timestamp: DateTime.now().toIso8601String(),
      ),
    ];

    final response = await aiService.sendMessage(sb.toString(), messages);

    expect(response, isNotEmpty);
    print('\n========== ОТВЕТ КОРТАНЫ (тренировка по бачате завтра) ==========');
    print(response);
    print('===============================================================\n');
  }, timeout: Timeout(Duration(seconds: 45)));

  test('E2E: Cortana видит события из контекста календаря (сегодня и завтра)', () async {
    final apiKey = defaultApiKey.trim();
    if (apiKey.isEmpty || apiKey.contains('YOUR_KEY') || apiKey.length < 20) {
      throw Exception('Нужен API ключ в api_keys_secret.dart');
    }
    final now = DateTime.now();
    final todayStr = '${now.day.toString().padLeft(2, '0')}.${now.month.toString().padLeft(2, '0')}.${now.year}';
    final tomorrow = now.add(const Duration(days: 1));
    final tomorrowStr = '${tomorrow.day.toString().padLeft(2, '0')}.${tomorrow.month.toString().padLeft(2, '0')}.${tomorrow.year}';
    final sb = StringBuffer();
    sb.writeln('\n#### CALENDAR — Ближайшие события из Google Calendar (год вперёд):');
    sb.writeln('- $todayStr 07:30 — Bachalsa');
    sb.writeln('- $todayStr 20:00 — Bachalsa');
    sb.writeln('- $todayStr 23:30 — English sp');
    sb.writeln('- $tomorrowStr 06:45 — Синтез');
    sb.writeln('- $tomorrowStr 07:30 — Домашняя тренировка по бачате');
    sb.writeln('- $tomorrowStr 20:00 — Bachalsa');
    final aiService = AiService(
      provider: 'polza',
      apiKey: apiKey,
      model: 'gpt-4o-mini',
      systemPrompt: 'Ты Cortana. Отвечай кратко по-русски, используя только данные из контекста о календаре.',
      assistantName: 'Cortana',
    );
    final messages = [
      ChatMessage(
        id: '1',
        role: 'user',
        text: 'Какие у меня мероприятия сегодня? А на завтра? Перечисли их.',
        timestamp: DateTime.now().toIso8601String(),
      ),
    ];
    final response = await aiService.sendMessage(sb.toString(), messages);
    expect(response, isNotEmpty);
    final lower = response.toLowerCase();
    expect(
      (lower.contains('нет событий') || lower.contains('не вижу') || lower.contains('нет мероприятий')),
      isFalse,
      reason: 'Кортана должна назвать события из контекста',
    );
    print('\n========== ОТВЕТ КОРТАНЫ (события сегодня и завтра) ==========');
    print(response);
    print('===============================================================\n');
  }, timeout: Timeout(Duration(seconds: 50)));
}
