import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/utils/tts_sentence_splitter.dart';

void main() {
  group('TtsSentenceSplitter', () {
    test('empty returns empty list', () {
      expect(TtsSentenceSplitter.splitIntoPhrases(''), isEmpty);
      expect(TtsSentenceSplitter.splitIntoPhrases('   '), isEmpty);
    });

    test('single short sentence returns one phrase', () {
      expect(TtsSentenceSplitter.splitIntoPhrases('Привет.'), ['Привет.']);
    });

    test('splits by sentence boundaries when phrases long enough', () {
      const text = 'Первое предложение здесь достаточной длины. Второе предложение тоже длинное. Третье предложение завершает список.';
      final r = TtsSentenceSplitter.splitIntoPhrases(text);
      expect(r.length, 3);
      expect(r[0], contains('Первое предложение'));
      expect(r[1], contains('Второе предложение'));
      expect(r[2], contains('Третье предложение'));
    });

    test('merges short phrases into one', () {
      final r = TtsSentenceSplitter.splitIntoPhrases('Коротко. Ещё. Длинное предложение с достаточным количеством слов для одной фразы.');
      expect(r.length, 1);
      expect(r[0], contains('Коротко'));
      expect(r[0], contains('Длинное предложение'));
    });

    test('splits long text only at sentence boundaries', () {
      const part = 'Очень длинное предложение, которое не помещается в один чанк, и его нужно разбить на части для синтеза. ';
      final long = part * 3;
      final r = TtsSentenceSplitter.splitIntoPhrases(long);
      expect(r.length, greaterThanOrEqualTo(2));
      for (final p in r) {
        expect(p.length, lessThanOrEqualTo(130));
        expect(p.endsWith('.') || p.endsWith('!') || p.endsWith('?'), isTrue, reason: 'каждый чанк должен заканчиваться границей предложения');
      }
    });

    test('never splits in the middle of a sentence', () {
      // Длинная строка без точек в первых 250 символах — остаётся одним чанком
      const noDot = 'аааааааааа бббббббббб вввввввввв гггггггггг дддддддддд ееееееееее жжжжжжжжж зззззззззз ииииииииии ккккккккккк ллллллллл мммм нннн оооо пппп рррр сссс тттт уууу фффф хххх цццц чччч шшшш щщщщ ээээ юююю яяяя ';
      final long = noDot * 3;
      final r = TtsSentenceSplitter.splitIntoPhrases(long);
      expect(r.length, 1);
      expect(r.single.length, greaterThan(250));
    });
  });
}
