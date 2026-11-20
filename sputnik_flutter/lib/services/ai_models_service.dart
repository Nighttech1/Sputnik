import 'dart:convert';

import 'package:http/http.dart' as http;

/// Загрузка списка моделей по API ключу
class AiModelsService {
  /// OpenAI / Polza.ai (OpenAI-совместимый): GET /v1/models
  static Future<List<String>> fetchOpenAIModels(String apiKey, {String? baseUrl}) async {
    final url = baseUrl ?? 'https://api.openai.com/v1';
    final r = await http.get(
      Uri.parse('$url/models'),
      headers: {'Authorization': 'Bearer $apiKey'},
    );
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'Ошибка загрузки моделей');
    }
    final data = j['data'] as List? ?? [];
    final ids = data.map((e) => (e as Map)['id']?.toString()).whereType<String>();
    final isPolza = baseUrl != null && baseUrl.contains('polza.ai');
    final filtered = isPolza
        ? ids.toList()
        : ids.where((id) => id.startsWith('gpt-') || id.startsWith('o1-')).toList();
    filtered.sort();
    return filtered;
  }

  /// Google: GET /v1beta/models
  static Future<List<String>> fetchGoogleModels(String apiKey) async {
    final r = await http.get(
      Uri.parse('https://generativelanguage.googleapis.com/v1beta/models?key=$apiKey'),
    );
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'Ошибка загрузки моделей');
    }
    final models = j['models'] as List? ?? [];
    return models
        .map((e) {
          final name = (e as Map)['name']?.toString();
          if (name == null) return null;
          return name.startsWith('models/') ? name.substring(7) : name;
        })
        .whereType<String>()
        .where((id) => id.contains('gemini'))
        .toList()
      ..sort();
  }

  /// DeepSeek — статический список (OpenAI-совместимый API)
  static const List<String> deepseekModels = [
    'deepseek-chat',
    'deepseek-reasoner',
  ];

  /// Anthropic — статический список (нет публичного API списка моделей)
  static const List<String> anthropicModels = [
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229',
    'claude-3-sonnet-20240229',
    'claude-3-haiku-20240307',
  ];

  /// Polza.ai — полный список chat-моделей агрегатора (id из каталога polza.ai/models)
  static const List<String> polzaModels = [
    'openai/gpt-4o',
    'openai/gpt-4o-mini',
    'openai/gpt-4o-nano',
    'openai/gpt-4.1',
    'openai/gpt-4.1-mini',
    'openai/gpt-4-turbo',
    'openai/gpt-4',
    'openai/gpt-3.5-turbo',
    'openai/o1',
    'openai/o1-mini',
    'anthropic/claude-3-5-sonnet',
    'anthropic/claude-3-5-haiku',
    'anthropic/claude-opus-4',
    'anthropic/claude-sonnet-4',
    'anthropic/claude-3-opus',
    'anthropic/claude-3-sonnet',
    'anthropic/claude-3-haiku',
    'google/gemini-2.5-pro-preview',
    'google/gemini-2.5-flash-preview',
    'google/gemini-2.0-flash',
    'google/gemini-1.5-pro',
    'google/gemini-1.5-flash',
    'google/gemini-1.0-pro',
    'meta-llama/llama-3.3-70b',
    'meta-llama/llama-3.2-90b',
    'meta-llama/llama-3.2-11b',
    'meta-llama/llama-3.2-3b',
    'meta-llama/llama-4-maverick',
    'meta-llama/llama-4-scout',
    'deepseek/deepseek-chat',
    'deepseek/deepseek-r1',
    'deepseek/deepseek-reasoner',
    'deepseek-chat',
    'deepseek-r1',
    'qwen/qwen-2.5-72b',
    'qwen/qwen-2.5-32b',
    'qwen/qwen-2.5-7b',
    'mistralai/mistral-large',
    'mistralai/mistral-small',
    'mistralai/mixtral-8x22b',
    'cohere/command-r-plus',
    'cohere/command-r',
    'x-ai/grok-3',
    'x-ai/grok-2',
    'perplexity/sonar',
    'perplexity/sonar-pro',
    'yandex/yandexgpt',
    'yandex/yandexgpt-lite',
  ];
}
