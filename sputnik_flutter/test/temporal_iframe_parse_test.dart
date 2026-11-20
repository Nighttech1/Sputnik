import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/screens/temporal/temporal_screen.dart';

void main() {
  group('TemporalScreen.parseIframeHtml', () {
    test('extracts src, width, height from full iframe HTML', () {
      const html = '<iframe src="https://calendar.google.com/calendar/embed?height=600&wkst=1" '
          'style="border:solid 1px #777" width="801" height="600" frameborder="0" scrolling="no"></iframe>';
      final r = TemporalScreen.parseIframeHtml(html);
      expect(r['src'], contains('calendar.google.com'));
      expect(r['width'], 801.0);
      expect(r['height'], 600.0);
    });

    test('extracts src with single-quoted attributes', () {
      const html = '<iframe src=\'https://example.com/embed\' width=\'800\' height=\'600\'></iframe>';
      final r = TemporalScreen.parseIframeHtml(html);
      expect(r['src'], 'https://example.com/embed');
      expect(r['width'], 800.0);
      expect(r['height'], 600.0);
    });

    test('returns empty src and zero dimensions for non-iframe text', () {
      final r = TemporalScreen.parseIframeHtml('just some text');
      expect(r['src'], '');
      expect(r['width'], 0.0);
      expect(r['height'], 0.0);
    });

    test('extracts only src when width/height missing', () {
      const html = '<iframe src="https://cal.com/embed"></iframe>';
      final r = TemporalScreen.parseIframeHtml(html);
      expect(r['src'], 'https://cal.com/embed');
      expect(r['width'], 0.0);
      expect(r['height'], 0.0);
    });
  });
}
