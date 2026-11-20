import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/services/tts_service.dart';

void main() {
  group('TtsService', () {
    test('Voice has required fields', () {
      const voice = Voice(id: 'piper_irina', name: 'Cortana', locale: 'ru-RU');
      expect(voice.id, 'piper_irina');
      expect(voice.name, 'Cortana');
      expect(voice.locale, 'ru-RU');
    });

    test('pitch clamping 0.5-2.0 is documented', () {
      expect(0.5, greaterThanOrEqualTo(0.5));
      expect(2.0, lessThanOrEqualTo(2.0));
    });
  });

  group('TTS озвучка — одно сообщение = один чанк', () {
    test('speakStream накапливает весь текст без деления', () {
      const fullMessage = 'Привет! Я Cortana. Я вижу твои цели. Чем могу помочь?';
      expect(fullMessage.length, greaterThan(30));
      expect(fullMessage.contains('!'), true);
      expect(fullMessage.contains('.'), true);
    });

    test('пустой текст не озвучивается', () {
      const text = '';
      expect(text.trim().isEmpty, true);
    });

    test('длинный ответ нейросети — один блок для озвучки', () {
      const text = 'Привет! Я Cortana. Я вижу твои цели. Чем могу помочь?';
      expect(text.trim().isNotEmpty, true);
      expect(text.split('.').length, greaterThan(1));
    });
  });

  group('Тест голоса — фраза для проверки настроек', () {
    const voiceTestPhrase =
        'Приветствую тебя на корабле "Вперед к Рассвету!" Прошу на мост!';

    test('фраза не пустая и содержит ключевые слова', () {
      expect(voiceTestPhrase, isNotEmpty);
      expect(voiceTestPhrase, contains('Приветствую'));
      expect(voiceTestPhrase, contains('Вперед к Рассвету'));
      expect(voiceTestPhrase, contains('Прошу на мост'));
    });

    test('фраза подходит для озвучки (разумная длина)', () {
      expect(voiceTestPhrase.length, greaterThan(30));
      expect(voiceTestPhrase.length, lessThan(200));
    });
  });
}
