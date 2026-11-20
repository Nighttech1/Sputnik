// Интеграционный тест: Кортана с API ключом и контекстом календаря отвечает на вопрос о событии.
// Запуск: flutter test test/cortana_calendar_integration_test.dart
// Требует сеть и валидный defaultApiKey в api_keys_secret.dart.

import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/config/api_keys.dart';
import 'package:sputnik_flutter/services/ai_service.dart';
import 'package:sputnik_flutter/services/memory_service.dart';

void main() {
  group('Cortana calendar integration', () {
    test('Cortana answers about calendar event when context contains event', () async {
      final apiKey = defaultApiKey.trim();
      if (apiKey.isEmpty ||
          apiKey.contains('YOUR_KEY') ||
          apiKey.length < 20) {
        throw Exception(
          'Для теста нужен валидный API ключ в api_keys_secret.dart (polza.ai)',
        );
      }

      // Контекст как от _prepareContext: календарь с событием "Танцевальная вечеринка" сегодня
      final now = DateTime.now();
      final dateStr =
          '${now.day.toString().padLeft(2, '0')}.${now.month.toString().padLeft(2, '0')}.${now.year}';
      final calendarContext = '''
#### CALENDAR — Ближайшие события из Google Calendar:
- $dateStr 19:00 — Танцевальная вечеринка
''';

      final aiService = AiService(
        provider: 'polza',
        apiKey: apiKey,
        model: 'gpt-4o-mini',
        systemPrompt:
            'Ты Cortana. Используй данные из контекста. Отвечай кратко по-русски.',
        assistantName: 'Cortana',
      );

      final messages = [
        ChatMessage(
          id: '1',
          role: 'user',
          text: 'Когда у меня сегодня танцевальная вечеринка?',
          timestamp: DateTime.now().toIso8601String(),
        ),
      ];

      final response = await aiService.sendMessage(calendarContext, messages);

      expect(response, isNotEmpty);
      expect(
        response.toLowerCase(),
        isNot(contains('ошибка')),
        reason: 'Ответ не должен быть сообщением об ошибке',
      );
      expect(
        response.toLowerCase(),
        anyOf(
          contains('19'),
          contains('вечеринк'),
          contains('танцевальн'),
          contains('сегодня'),
        ),
        reason: 'Кортана должна ответить про событие из календаря (время или название)',
      );
    }, timeout: Timeout(Duration(seconds: 30)));

    test('Cortana answers about today and tomorrow events when context has them', () async {
      final apiKey = defaultApiKey.trim();
      if (apiKey.isEmpty ||
          apiKey.contains('YOUR_KEY') ||
          apiKey.length < 20) {
        throw Exception(
          'Для теста нужен валидный API ключ в api_keys_secret.dart (polza.ai)',
        );
      }

      final now = DateTime.now();
      final tomorrow = now.add(const Duration(days: 1));
      final todayStr =
          '${now.day.toString().padLeft(2, '0')}.${now.month.toString().padLeft(2, '0')}.${now.year}';
      final tomorrowStr =
          '${tomorrow.day.toString().padLeft(2, '0')}.${tomorrow.month.toString().padLeft(2, '0')}.${tomorrow.year}';
      final calendarContext = '''
#### CALENDAR — Ближайшие события из Google Calendar (год вперёд):
- $todayStr 10:00–11:00 — Встреча сегодня
- $tomorrowStr 14:00 — Дело завтра
''';

      final aiService = AiService(
        provider: 'polza',
        apiKey: apiKey,
        model: 'gpt-4o-mini',
        systemPrompt:
            'Ты Cortana. Используй данные из контекста. Отвечай кратко по-русски.',
        assistantName: 'Cortana',
      );

      final messages = [
        ChatMessage(
          id: '1',
          role: 'user',
          text: 'Какие события у меня сегодня и завтра?',
          timestamp: DateTime.now().toIso8601String(),
        ),
      ];

      final response = await aiService.sendMessage(calendarContext, messages);

      expect(response, isNotEmpty);
      expect(
        response.toLowerCase(),
        isNot(contains('ошибка')),
        reason: 'Ответ не должен быть сообщением об ошибке',
      );
      expect(
        response.toLowerCase(),
        isNot(anyOf(
          contains('не вижу'),
          contains('не вижу событий'),
          contains('события не найдены'),
          contains('нет доступа'),
          contains('нет событий'),
        )),
        reason: 'Кортана не должна отвечать, что не видит календарь или события не найдены',
      );
      expect(
        response.toLowerCase(),
        anyOf(
          contains('встреча'),
          contains('сегодня'),
          contains('завтра'),
          contains('дело'),
          contains('10'),
          contains('14'),
        ),
        reason: 'Кортана должна описать события из контекста (сегодня/завтра)',
      );
    }, timeout: Timeout(Duration(seconds: 30)));
  });
}
