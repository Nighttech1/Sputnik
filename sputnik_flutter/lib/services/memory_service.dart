import 'dart:convert';

import 'package:http/http.dart' as http;

/// Сервис для работы с Memory API (Cortana)
class MemoryService {
  final String baseUrl;
  final String? apiPassword;

  MemoryService({required this.baseUrl, this.apiPassword});

  Map<String, String> get _headers {
    final h = {'Content-Type': 'application/json'};
    if (apiPassword != null && apiPassword!.isNotEmpty) {
      h['x-api-password'] = apiPassword!;
    }
    return h;
  }

  String _fixUrl(String url) {
    if (url.contains('://') && RegExp(r'^\d+\.\d+\.\d+\.\d+').hasMatch(url.replaceAll(RegExp(r'https?://'), '').split('/').first)) {
      return url.replaceFirst('https://', 'http://');
    }
    return url;
  }

  /// Загрузить всю память
  Future<MemoryResponse> loadMemory() async {
    final url = _fixUrl('$baseUrl/api/memory');
    final r = await http.get(Uri.parse(url), headers: _headers);
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['success'] != true) {
      throw Exception(j['message'] ?? j['error'] ?? 'Ошибка загрузки памяти');
    }
    return MemoryResponse(
      memory: j['memory'] as String? ?? '',
      stats: j['stats'] is Map ? Map<String, dynamic>.from(j['stats'] as Map) : {},
    );
  }

  /// Список сессий
  Future<List<MemorySession>> loadSessions() async {
    final url = _fixUrl('$baseUrl/api/sessions');
    final r = await http.get(Uri.parse(url), headers: _headers);
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['success'] != true) {
      throw Exception(j['message'] ?? j['error'] ?? 'Ошибка загрузки сессий');
    }
    final list = j['sessions'] as List<dynamic>? ?? [];
    return list.map((e) => MemorySession.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Сохранить сессию
  Future<SaveSessionResponse> saveSession({
    required String title,
    required List<ChatMessage> messages,
    required String userContext,
    bool autoSummary = false,
  }) async {
    final url = _fixUrl('$baseUrl/api/sessions');
    final body = jsonEncode({
      'title': title,
      'messages': messages.map((m) => {'role': m.role, 'content': m.text}).toList(),
      'userContext': userContext,
      'autoSummary': autoSummary,
    });
    final r = await http.post(Uri.parse(url), headers: _headers, body: body);
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['success'] != true) {
      throw Exception(j['message'] ?? j['error'] ?? 'Ошибка сохранения');
    }
    return SaveSessionResponse(
      sessionId: j['sessionId'] as String? ?? '',
      filename: j['filename'] as String? ?? '',
    );
  }

  /// Удалить сессию
  Future<void> deleteSession(String sessionId) async {
    final url = _fixUrl('$baseUrl/api/sessions/$sessionId');
    final r = await http.delete(Uri.parse(url), headers: _headers);
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['success'] != true) {
      throw Exception(j['message'] ?? j['error'] ?? 'Ошибка удаления');
    }
  }

  /// Получить содержимое сессии
  Future<String> getSessionContent(String sessionId) async {
    final url = _fixUrl('$baseUrl/api/sessions/$sessionId');
    final r = await http.get(Uri.parse(url), headers: _headers);
    final j = jsonDecode(r.body) as Map<String, dynamic>;
    if (j['success'] != true) {
      throw Exception(j['message'] ?? j['error'] ?? 'Ошибка загрузки');
    }
    return j['content'] as String? ?? '';
  }
}

class MemoryResponse {
  final String memory;
  final Map<String, dynamic> stats;

  MemoryResponse({required this.memory, required this.stats});
}

class MemorySession {
  final String id;
  final String filename;
  final String title;
  final String date;
  final int size;

  MemorySession({required this.id, required this.filename, required this.title, required this.date, this.size = 0});

  factory MemorySession.fromJson(Map<String, dynamic> json) => MemorySession(
        id: json['id'] as String? ?? '',
        filename: json['filename'] as String? ?? '',
        title: json['title'] as String? ?? '',
        date: json['date'] as String? ?? '',
        size: (json['size'] is int) ? json['size'] as int : int.tryParse(json['size']?.toString() ?? '0') ?? 0,
      );
}

class SaveSessionResponse {
  final String sessionId;
  final String filename;

  SaveSessionResponse({required this.sessionId, required this.filename});
}

class ChatMessage {
  final String id;
  final String role;
  final String text;
  final String timestamp;

  ChatMessage({required this.id, required this.role, required this.text, required this.timestamp});

  Map<String, dynamic> toJson() => {'id': id, 'role': role, 'content': text, 'timestamp': timestamp};
}
