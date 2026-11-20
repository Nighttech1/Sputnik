import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'memory_service.dart';

/// Сервис вызова AI API (OpenAI, Anthropic, custom)
class AiService {
  final String provider;
  final String apiKey;
  final String model;
  final String? customEndpoint;
  final String systemPrompt;
  final String assistantName;

  AiService({
    required this.provider,
    required this.apiKey,
    required this.model,
    this.customEndpoint,
    this.systemPrompt = 'Ты персональный лайф-коуч и ассистент. Ты помогаешь пользователю достигать целей, поддерживаешь привычки и мотивируешь. Отвечай по-дружески, мотивирующе и конструктивно. Используй данные из контекста для персонализированных советов.',
    this.assistantName = 'Cortana',
  });

  Future<String> sendMessage(String userContext, List<ChatMessage> recentMessages, {bool useWebSearch = false}) async {
    if (useWebSearch) {
      userContext = 'Режим поиска в интернете включён. Пользователь просит найти актуальную информацию в открытых источниках. Используй поиск для ответа.\n\n$userContext';
    }
    switch (provider) {
      case 'openai':
        return _callOpenAI(userContext, recentMessages);
      case 'anthropic':
        return _callAnthropic(userContext, recentMessages);
      case 'google':
        return _callGoogle(userContext, recentMessages);
      case 'deepseek':
        return _callDeepSeek(userContext, recentMessages);
      case 'polza':
        return _callPolza(userContext, recentMessages);
      case 'custom':
        return _callCustom(userContext, recentMessages);
      default:
        throw Exception('Провайдер $provider не поддерживается');
    }
  }

  /// Стриминг ответа (OpenAI-совместимые API). Для потоковой озвучки без задержек.
  Stream<String> sendMessageStream(String userContext, List<ChatMessage> recentMessages, {bool useWebSearch = false}) async* {
    if (useWebSearch) {
      userContext = 'Режим поиска в интернете включён. Пользователь просит найти актуальную информацию в открытых источниках. Используй поиск для ответа.\n\n$userContext';
    }
    switch (provider) {
      case 'openai':
        yield* _callOpenAIStream(userContext, recentMessages, 'https://api.openai.com/v1/chat/completions');
      case 'polza':
        yield* _callOpenAIStream(userContext, recentMessages, 'https://api.polza.ai/api/v1/chat/completions');
      case 'deepseek':
        yield* _callOpenAIStream(userContext, recentMessages, 'https://api.deepseek.com/v1/chat/completions');
      case 'custom':
        final endpoint = customEndpoint?.trim();
        if (endpoint == null || endpoint.isEmpty) {
          throw Exception('Укажите URL API в настройках');
        }
        yield* _callOpenAIStream(userContext, recentMessages, endpoint);
      case 'anthropic':
      case 'google':
      default:
        // Fallback: обычный запрос без стриминга
        final full = await sendMessage(userContext, recentMessages, useWebSearch: useWebSearch);
        yield full;
    }
  }

  Stream<String> _callOpenAIStream(String userContext, List<ChatMessage> recentMessages, String url) async* {
    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final messages = [
      {'role': 'system', 'content': systemContent},
      {'role': 'user', 'content': contextWithChat},
    ];

    final body = jsonEncode({
      'model': model.isEmpty ? 'gpt-4o-mini' : model,
      'messages': messages,
      'temperature': 0.8,
      'max_tokens': 1024,
      'stream': true,
    });

    final client = http.Client();
    try {
      final request = http.Request('POST', Uri.parse(url));
      request.headers['Content-Type'] = 'application/json';
      request.headers['Authorization'] = 'Bearer $apiKey';
      request.body = body;

      final response = await client.send(request);
      if (response.statusCode != 200) {
        final errBody = await response.stream.bytesToString();
        throw Exception('API error ${response.statusCode}: $errBody');
      }

      var buffer = '';
      await for (final chunk in response.stream.transform(utf8.decoder)) {
        buffer += chunk;
        final lines = buffer.split('\n');
        buffer = lines.removeLast();
        for (final line in lines) {
          if (line.startsWith('data: ')) {
            final data = line.substring(6).trim();
            if (data == '[DONE]') continue;
            try {
              final j = jsonDecode(data) as Map<String, dynamic>;
              final choices = j['choices'] as List?;
              if (choices != null && choices.isNotEmpty) {
                final delta = (choices.first as Map)['delta'];
                if (delta != null) {
                  final content = (delta as Map)['content'];
                  if (content != null && content is String && content.isNotEmpty) {
                    yield content;
                  }
                }
              }
            } catch (_) {}
          }
        }
      }
    } finally {
      client.close();
    }
  }

  /// Статический системный промпт — без дат и контекста. Кешируется провайдерами.
  String _buildSystemPrompt() {
    if (systemPrompt.trim().isNotEmpty) {
      return systemPrompt;
    }
    return 'Ты $assistantName - персональный лайф-коуч и ассистент. Используй данные из контекста для персонализированных советов. Отвечай по-дружески, мотивирующе и конструктивно.';
  }

  /// Контекст + диалог — отдельно от system для кеширования.
  String _buildContextWithChat(String userContext, List<ChatMessage> recentMessages) {
    final sb = StringBuffer();
    if (userContext.trim().isNotEmpty) {
      sb.writeln('Контекст о пользователе:\n');
      sb.writeln(userContext);
      sb.writeln('\n---\n');
    }
    sb.writeln('Диалог:');
    for (final m in recentMessages) {
      sb.writeln('${m.role == 'user' ? 'Пользователь' : assistantName}: ${m.text}');
    }
    return sb.toString().trim();
  }

  /// Polza: cache_control для контекста (память, цели) — экономия до 90% на повторных запросах.
  /// Кешируется только контекст, диалог — каждый раз новый.
  List<Map<String, dynamic>> _buildPolzaMessages(
    String systemContent,
    String userContext,
    List<ChatMessage> recentMessages,
  ) {
    const minCharsForCache = 4000;
    final isAnthropic = model.contains('anthropic') || model.contains('claude');
    final contextBlock = userContext.trim().isEmpty
        ? ''
        : 'Контекст о пользователе:\n\n$userContext';
    final dialogBlock = _formatDialog(recentMessages);
    final useCacheControl = isAnthropic && contextBlock.length >= minCharsForCache;

    if (useCacheControl && contextBlock.isNotEmpty) {
      return [
        {'role': 'system', 'content': systemContent},
        {
          'role': 'user',
          'content': [
            {'type': 'text', 'text': contextBlock, 'cache_control': {'type': 'ephemeral'}},
            {'type': 'text', 'text': '\n---\n\n$dialogBlock'},
          ],
        },
      ];
    }
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    return [
      {'role': 'system', 'content': systemContent},
      {'role': 'user', 'content': contextWithChat},
    ];
  }

  String _formatDialog(List<ChatMessage> recentMessages) {
    final sb = StringBuffer()..writeln('Диалог:');
    for (final m in recentMessages) {
      sb.writeln('${m.role == 'user' ? 'Пользователь' : assistantName}: ${m.text}');
    }
    return sb.toString().trim();
  }

  Future<String> _callOpenAI(String userContext, List<ChatMessage> recentMessages) async {
    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final messages = [
      {'role': 'system', 'content': systemContent},
      {'role': 'user', 'content': contextWithChat},
    ];

    final r = await http.post(
      Uri.parse('https://api.openai.com/v1/chat/completions'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $apiKey',
      },
      body: jsonEncode({
        'model': model.isEmpty ? 'gpt-4o-mini' : model,
        'messages': messages,
        'temperature': 0.8,
        'max_tokens': 1024,
      }),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'OpenAI error');
    }
    return (j['choices'] as List).first['message']['content'] as String;
  }

  Future<String> _callAnthropic(String userContext, List<ChatMessage> recentMessages) async {
    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final messages = [
      {'role': 'user', 'content': contextWithChat},
    ];

    final r = await http.post(
      Uri.parse('https://api.anthropic.com/v1/messages'),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: jsonEncode({
        'model': model.isEmpty ? 'claude-3-5-sonnet-20241022' : model,
        'max_tokens': 1024,
        'system': systemContent,
        'messages': messages,
      }),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'Anthropic error');
    }
    return (j['content'] as List).first['text'] as String;
  }

  Future<String> _callGoogle(String userContext, List<ChatMessage> recentMessages) async {
    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final modelName = model.isEmpty ? 'gemini-1.5-flash' : model.trim();
    final normalizedModel = modelName.startsWith('models/') ? modelName : 'models/$modelName';

    final contents = <Map<String, dynamic>>[];
    contents.add({
      'role': 'user',
      'parts': [{'text': '$systemContent\n\n---\n\n$contextWithChat'}],
    });

    final url = 'https://generativelanguage.googleapis.com/v1beta/$normalizedModel:generateContent?key=$apiKey';
    final body = <String, dynamic>{
      'contents': contents,
      'generationConfig': {
        'temperature': 0.8,
        'maxOutputTokens': 1024,
      },
    };
    // Google Search grounding — доступ к актуальной информации (погода, новости и т.д.)
    body['tools'] = [
      {'google_search': <String, dynamic>{}},
    ];
    final r = await http.post(
      Uri.parse(url),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(body),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'Google API error');
    }
    final candidates = j['candidates'] as List?;
    if (candidates == null || candidates.isEmpty) {
      throw Exception('Пустой ответ от Gemini');
    }
    final content = (candidates.first as Map)['content'];
    if (content == null) throw Exception('Пустой ответ от Gemini');
    final parts = (content as Map)['parts'] as List?;
    if (parts == null || parts.isEmpty) return '';
    return (parts.first as Map)['text'] as String? ?? '';
  }

  /// Polza.ai — русский агрегатор (OpenAI-совместимый API).
  /// Кеширование: system — статичный, context — с cache_control при >1k токенов.
  Future<String> _callPolza(String userContext, List<ChatMessage> recentMessages) async {
    final systemContent = _buildSystemPrompt();
    final messages = _buildPolzaMessages(systemContent, userContext, recentMessages);

    const baseUrl = 'https://api.polza.ai/api/v1';
    final r = await http.post(
      Uri.parse('$baseUrl/chat/completions'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $apiKey',
      },
      body: jsonEncode({
        'model': model.isEmpty ? 'gpt-4o-mini' : model,
        'messages': messages,
        'temperature': 0.8,
        'max_tokens': 1024,
      }),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'Polza.ai error');
    }
    final choices = j['choices'] as List?;
    if (choices != null && choices.isNotEmpty) {
      final msg = choices.first;
      return (msg is Map && msg['message'] != null)
          ? (msg['message'] as Map)['content'] as String
          : (msg is Map && msg['content'] != null)
              ? msg['content'] as String
              : '';
    }
    throw Exception('Пустой ответ от Polza.ai');
  }

  Future<String> _callDeepSeek(String userContext, List<ChatMessage> recentMessages) async {
    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final messages = [
      {'role': 'system', 'content': systemContent},
      {'role': 'user', 'content': contextWithChat},
    ];

    final r = await http.post(
      Uri.parse('https://api.deepseek.com/v1/chat/completions'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $apiKey',
      },
      body: jsonEncode({
        'model': model.isEmpty ? 'deepseek-chat' : model,
        'messages': messages,
        'temperature': 0.8,
        'max_tokens': 1024,
      }),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] as Map)['message'] ?? 'DeepSeek error');
    }
    return (j['choices'] as List).first['message']['content'] as String;
  }

  Future<String> _callCustom(String userContext, List<ChatMessage> recentMessages) async {
    final endpoint = customEndpoint?.trim();
    if (endpoint == null || endpoint.isEmpty) {
      throw Exception('Укажите URL API в настройках');
    }

    final systemContent = _buildSystemPrompt();
    final contextWithChat = _buildContextWithChat(userContext, recentMessages);
    final messages = [
      {'role': 'system', 'content': systemContent},
      {'role': 'user', 'content': contextWithChat},
    ];

    final uri = Uri.parse(endpoint);
    final headers = <String, String>{
      'Content-Type': 'application/json',
    };
    if (apiKey.isNotEmpty) {
      headers['Authorization'] = 'Bearer $apiKey';
    }

    final r = await http.post(
      uri,
      headers: headers,
      body: jsonEncode({
        'model': model.isEmpty ? 'default' : model,
        'messages': messages,
        'temperature': 0.8,
        'max_tokens': 1024,
      }),
    );

    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['error'] != null) {
      throw Exception((j['error'] is Map) ? (j['error'] as Map)['message']?.toString() ?? 'API error' : 'API error');
    }
    final choices = j['choices'] as List?;
    if (choices != null && choices.isNotEmpty) {
      final msg = choices.first;
      return (msg is Map && msg['message'] != null)
          ? (msg['message'] as Map)['content'] as String
          : (msg is Map && msg['content'] != null)
              ? msg['content'] as String
              : '';
    }
    if (j['content'] != null) return j['content'] as String;
    if (j['response'] != null) return j['response'] as String;
    throw Exception('Неизвестный формат ответа API');
  }
}
