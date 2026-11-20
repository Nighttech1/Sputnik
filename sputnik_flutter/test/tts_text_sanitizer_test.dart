import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/utils/tts_text_sanitizer.dart';

void main() {
  group('TtsTextSanitizer', () {
    test('empty or whitespace returns empty string', () {
      expect(TtsTextSanitizer.sanitizeForTts(''), '');
      expect(TtsTextSanitizer.sanitizeForTts('   '), '');
    });

    test('removes markdown bold and italic', () {
      expect(TtsTextSanitizer.sanitizeForTts('**жирный** текст'), 'жирный текст');
      expect(TtsTextSanitizer.sanitizeForTts('*курсив* и ещё'), 'курсив и ещё');
      expect(TtsTextSanitizer.sanitizeForTts('_подчёркнуто_'), 'подчёркнуто');
      expect(TtsTextSanitizer.sanitizeForTts('`код`'), 'код');
    });

    test('replaces link with text only', () {
      expect(
        TtsTextSanitizer.sanitizeForTts('Смотри [здесь](https://example.com)'),
        'Смотри здесь',
      );
    });

    test('removes symbols that should not be read aloud', () {
      expect(TtsTextSanitizer.sanitizeForTts('Скобки (как тут) и [вот]'), 'Скобки как тут и вот');
      expect(TtsTextSanitizer.sanitizeForTts('Решётка # и звёздочка *'), 'Решётка и звёздочка');
      expect(TtsTextSanitizer.sanitizeForTts('Слэш / и обратный \\'), 'Слэш и обратный');
    });

    test('replaces URL with word "ссылка"', () {
      expect(
        TtsTextSanitizer.sanitizeForTts('Сайт https://example.com/path'),
        'Сайт ссылка',
      );
      expect(
        TtsTextSanitizer.sanitizeForTts('HTTP://test.ru'),
        'ссылка',
      );
    });

    test('collapses multiple spaces and newlines', () {
      expect(TtsTextSanitizer.sanitizeForTts('Много   пробелов   и\n\nпереносов'), 'Много пробелов и переносов');
    });

    test('removes heading markers at line start', () {
      expect(TtsTextSanitizer.sanitizeForTts('## Заголовок'), 'Заголовок');
      expect(TtsTextSanitizer.sanitizeForTts('### Подзаголовок'), 'Подзаголовок');
    });

    test('removes list markers at line start', () {
      expect(TtsTextSanitizer.sanitizeForTts('- Пункт один'), 'Пункт один');
      expect(TtsTextSanitizer.sanitizeForTts('* Пункт два'), 'Пункт два');
    });

    test('realistic AI response with markdown', () {
      const input = 'Привет! Вот **важные** моменты:\n- Первое (очень)\n- Второе [здесь](https://x.com)\n\nПодробнее: https://site.ru';
      final out = TtsTextSanitizer.sanitizeForTts(input);
      expect(out, isNot(contains('**')));
      expect(out, isNot(contains('(')));
      expect(out, isNot(contains('https://')));
      expect(out, contains('важные'));
      expect(out, contains('здесь'));
      expect(out, contains('ссылка'));
    });
  });
}
