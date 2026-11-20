import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/config/api_keys.dart';
import 'package:sputnik_flutter/services/search_api_service.dart';

void main() {
  group('SearchApiService', () {
    test('search with empty query returns null', () async {
      final result = await SearchApiService.search('');
      expect(result, isNull);
    });

    test('search with whitespace-only query returns null', () async {
      final result = await SearchApiService.search('   ');
      expect(result, isNull);
    });

    test('defaultInstanceUrl is set', () {
      expect(SearchApiService.defaultInstanceUrl, isNotEmpty);
      expect(SearchApiService.defaultInstanceUrl, startsWith('https://'));
    });

    test('searchTavily with empty query returns null', () async {
      final result = await SearchApiService.searchTavily('', apiKey: 'test-key');
      expect(result, isNull);
    });

    test('searchTavily with empty apiKey returns null', () async {
      final result = await SearchApiService.searchTavily('test query', apiKey: '');
      expect(result, isNull);
    });

    test('searchTavily returns results for simple query (integration)', () async {
      if (defaultTavilyApiKey.isEmpty || defaultTavilyApiKey == 'YOUR_TAVILY_KEY_HERE') {
        return; // skip when no real key
      }
      final result = await SearchApiService.searchTavily(
        'What is the capital of France?',
        apiKey: defaultTavilyApiKey,
        maxResults: 3,
      );
      // Внешний API может быть недоступен — не валим весь suite.
      if (result == null) return;
      expect(result.length, greaterThan(20));
      expect(result.toLowerCase(), contains('paris'));
    });
  });
}
