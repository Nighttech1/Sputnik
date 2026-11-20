import 'dart:convert';

import 'package:http/http.dart' as http;

/// Сервис поиска в интернете: Tavily (платный, стабильный) и SearXNG (бесплатные инстансы).
/// Работает с любым AI-провайдером — результаты передаются в контекст.
class SearchApiService {
  /// URL инстанса SearXNG без слэша в конце (например https://baresearch.org).
  static const defaultInstanceUrl = 'https://baresearch.org';

  /// Tavily API: POST https://api.tavily.com/search
  /// Возвращает текст для контекста AI или null при ошибке.
  static Future<String?> searchTavily(
    String query, {
    required String apiKey,
    int maxResults = 8,
  }) async {
    final q = query.trim();
    if (q.isEmpty || apiKey.trim().isEmpty) return null;

    try {
      final res = await http.post(
        Uri.parse('https://api.tavily.com/search'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'api_key': apiKey.trim(),
          'query': q,
          'search_depth': 'basic',
          'max_results': maxResults.clamp(1, 20),
          'include_answer': false,
        }),
      ).timeout(
        const Duration(seconds: 15),
        onTimeout: () => http.Response('', 408),
      );

      if (res.statusCode != 200) return null;

      final data = jsonDecode(res.body) as Map<String, dynamic>?;
      if (data == null) return null;

      final results = data['results'] as List<dynamic>?;
      if (results == null || results.isEmpty) return null;

      final sb = StringBuffer();
      sb.writeln('Результаты поиска в интернете (Tavily) по запросу «$q»:');
      sb.writeln();
      for (var i = 0; i < results.length && i < maxResults; i++) {
        final item = results[i] as Map<String, dynamic>?;
        if (item == null) continue;
        final title = item['title'] as String? ?? '';
        final url = item['url'] as String? ?? '';
        final content = item['content'] as String? ?? '';
        sb.writeln('${i + 1}. $title');
        sb.writeln('   $url');
        sb.writeln('   $content');
        sb.writeln();
      }
      return sb.toString().trim();
    } catch (_) {
      return null;
    }
  }

  /// SearXNG: бесплатно, без лимитов — публичные инстансы (searx.space).
  /// Выполняет поиск и возвращает текст для добавления в контекст AI.
  /// Возвращает null, если instanceUrl пустой или произошла ошибка.
  static Future<String?> search(
    String query, {
    String? instanceUrl,
    int numResults = 8,
  }) async {
    final base = (instanceUrl?.trim().isNotEmpty == true) ? instanceUrl!.trim() : defaultInstanceUrl;

    final q = query.trim();
    if (q.isEmpty) return null;

    final url = base.endsWith('/') ? '${base}search' : '$base/search';
    final uri = Uri.parse(url).replace(queryParameters: {
      'q': q,
      'format': 'json',
      'pageno': '1',
    });

    try {
      final res = await http.get(uri).timeout(
        const Duration(seconds: 10),
        onTimeout: () => http.Response('', 408),
      );

      if (res.statusCode != 200) {
        return null;
      }

      final data = jsonDecode(res.body) as Map<String, dynamic>?;
      if (data == null) return null;

      final results = data['results'] as List<dynamic>?;
      if (results == null || results.isEmpty) return null;

      final sb = StringBuffer();
      sb.writeln('Результаты поиска в интернете по запросу «$q»:');
      sb.writeln();
      for (var i = 0; i < results.length && i < numResults; i++) {
        final item = results[i] as Map<String, dynamic>?;
        if (item == null) continue;
        final title = item['title'] as String? ?? '';
        final link = item['url'] as String? ?? item['link'] as String? ?? '';
        final content = item['content'] as String? ?? item['snippet'] as String? ?? '';
        sb.writeln('${i + 1}. $title');
        sb.writeln('   $link');
        sb.writeln('   $content');
        sb.writeln();
      }
      return sb.toString().trim();
    } catch (_) {
      return null;
    }
  }
}
