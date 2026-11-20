import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/habit.dart';
import '../../services/sync_service.dart';
import '../../repositories/dream_repository.dart';
import '../../repositories/habit_repository.dart';
import '../../repositories/milestone_repository.dart';
import '../../repositories/settings_repository.dart';
import '../../repositories/sphere_repository.dart';
import '../../services/ai_service.dart';
import '../../services/calendar_feed_service.dart';
import '../../services/search_api_service.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../../config/api_keys.dart';
import '../../services/memory_file_service.dart';
import '../../services/memory_service.dart';
import '../../services/tts_service.dart';
import '../../services/web_lifecycle.dart';
import '../../widgets/ai_core/ai_settings_sheet.dart';
import '../../widgets/section_background_buttons.dart';

abstract class _ChatTimelineItem {
  const _ChatTimelineItem();
}

class _ChatDateSeparatorItem extends _ChatTimelineItem {
  final DateTime day;
  const _ChatDateSeparatorItem(this.day);
}

class _ChatMessageItem extends _ChatTimelineItem {
  final ChatMessage message;
  const _ChatMessageItem(this.message);
}

/// AI Core — чат с AI, память, контекст
class AiCoreScreen extends StatefulWidget {
  const AiCoreScreen({super.key});

  @override
  State<AiCoreScreen> createState() => _AiCoreScreenState();
}

class _AiCoreScreenState extends State<AiCoreScreen> {
  final TextEditingController _inputController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  List<ChatMessage> _allMessages = [];
  List<ChatMessage> _messages = [];
  String _searchQuery = '';
  bool _searchVisible = false;
  final TextEditingController _searchController = TextEditingController();
  String _chatPeriodFilter = 'all';
  bool _loading = false;
  String? _loadedMemory;
  bool _memoryLoaded = false;
  bool _voiceMode = false;
  bool _searchInInternet = false;
  Timer? _idleSaveTimer;
  final SpeechToText _speech = SpeechToText();
  bool _isListening = false;
  bool _allowOneVoiceSend = false;
  String _lastUserQuery = '';

  late final Future<void> Function() _flushCallback;

  @override
  void initState() {
    super.initState();
    _flushCallback = () async {
      if (!mounted) return;
      await _saveChatHistory();
      await _flushSessionToServerAndLocal();
    };
    registerWebLifecycleFlush(_flushCallback);
    _searchController.addListener(() {
      if (mounted) setState(() => _searchQuery = _searchController.text);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      final usePiperOnWeb =
          await context.read<SettingsRepository>().get<bool>('usePiperOnWeb') ??
              true;
      await context.read<TtsService>().init(usePiperOnWeb: usePiperOnWeb);
      context.read<TtsService>().warmupPiper();
      _loadChatHistory().then((_) async {
        if (!mounted) return;
        // Память не грузим при открытии — только имя; память подгрузится при первом запросе пользователя
        if (mounted) {
          final vm =
              await context.read<SettingsRepository>().get<bool>('voiceMode');
          setState(() => _voiceMode = vm ?? false);
        }
      });
    });
  }

  @override
  void dispose() {
    unregisterWebLifecycleFlush(_flushCallback);
    _idleSaveTimer?.cancel();
    _inputController.dispose();
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  static ChatMessage get _welcomeMessage => ChatMessage(
        id: DateTime.now().millisecondsSinceEpoch.toString(),
        role: 'assistant',
        text:
            'Привет! Я Cortana, твой персональный лайф-коуч. Я вижу твои цели, привычки, мечты и события из календаря. Чем могу помочь?',
        timestamp: DateTime.now().toIso8601String(),
      );

  Future<void> _loadChatHistory() async {
    final map = await context.read<SettingsRepository>().getAll();
    final raw = map['cortana_chat_history'];
    final decoded = _parseChatHistory(raw);
    final period = await context
            .read<SettingsRepository>()
            .get<String>('chatPeriodFilter') ??
        'all';
    if (mounted) {
      setState(() {
        _chatPeriodFilter = period;
        _allMessages = decoded.isNotEmpty ? decoded : [_welcomeMessage];
        _messages = _applyPeriodFilter(_allMessages, period);
      });
    }
  }

  void _addMessageToHistory(ChatMessage m) {
    _allMessages.add(m);
    _messages = _applyPeriodFilter(_allMessages, _chatPeriodFilter);
    _saveChatHistory();
  }

  void _updateMessageInHistory(String id, String newText) {
    final idx = _allMessages.indexWhere((m) => m.id == id);
    if (idx >= 0) {
      final old = _allMessages[idx];
      _allMessages[idx] = ChatMessage(
          id: old.id, role: old.role, text: newText, timestamp: old.timestamp);
      _messages = _applyPeriodFilter(_allMessages, _chatPeriodFilter);
    }
  }

  List<ChatMessage> _applyPeriodFilter(List<ChatMessage> list, String period) {
    if (period == 'all' || list.isEmpty) return List.from(list);
    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);
    return list.where((m) {
      final t = DateTime.tryParse(m.timestamp);
      if (t == null) return true;
      switch (period) {
        case 'day':
          return t.isAfter(todayStart) || t.isAtSameMomentAs(todayStart);
        case 'week':
          return t.isAfter(now.subtract(const Duration(days: 7)));
        case 'month':
          return t.isAfter(now.subtract(const Duration(days: 30)));
        default:
          return true;
      }
    }).toList();
  }

  List<ChatMessage> get _displayedMessages {
    if (_searchQuery.trim().isEmpty) return _messages;
    final q = _searchQuery.trim().toLowerCase();
    return _messages.where((m) => m.text.toLowerCase().contains(q)).toList();
  }

  List<_ChatTimelineItem> get _timelineItems {
    final items = <_ChatTimelineItem>[];
    DateTime? currentDay;
    for (final message in _displayedMessages) {
      final parsed = DateTime.tryParse(message.timestamp)?.toLocal();
      if (parsed != null) {
        final day = DateTime(parsed.year, parsed.month, parsed.day);
        if (currentDay == null || !day.isAtSameMomentAs(currentDay)) {
          items.add(_ChatDateSeparatorItem(day));
          currentDay = day;
        }
      }
      items.add(_ChatMessageItem(message));
    }
    return items;
  }

  String _formatDayLabel(DateTime day) {
    const months = <String>[
      'января',
      'февраля',
      'марта',
      'апреля',
      'мая',
      'июня',
      'июля',
      'августа',
      'сентября',
      'октября',
      'ноября',
      'декабря',
    ];
    return '${day.day} ${months[day.month - 1]} ${day.year}';
  }

  String? _formatMessageTime(String rawTimestamp) {
    final parsed = DateTime.tryParse(rawTimestamp)?.toLocal();
    if (parsed == null) return null;
    final hh = parsed.hour.toString().padLeft(2, '0');
    final mm = parsed.minute.toString().padLeft(2, '0');
    return '$hh:$mm';
  }

  List<ChatMessage> _parseChatHistory(dynamic raw) {
    if (raw == null) return [];
    try {
      List<dynamic> list;
      if (raw is List) {
        list = raw;
      } else if (raw is String) {
        final decoded = jsonDecode(raw);
        list = decoded is List ? decoded : [];
      } else {
        return [];
      }
      return list.map((e) {
        final m = e is Map ? Map<String, dynamic>.from(e) : <String, dynamic>{};
        return ChatMessage(
          id: m['id']?.toString() ?? '',
          role: m['role']?.toString() ?? 'user',
          text: m['text']?.toString() ?? m['content']?.toString() ?? '',
          timestamp: m['timestamp']?.toString() ?? '',
        );
      }).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _saveChatHistory() async {
    final list = _allMessages
        .map((m) => {
              'id': m.id,
              'role': m.role,
              'text': m.text,
              'timestamp': m.timestamp
            })
        .toList();
    await context.read<SettingsRepository>().set('cortana_chat_history', list);
  }

  /// Контекст для AI — все разделы приложения. Память из папок подгружается только по запросу [ПАМЯТЬ:папка].
  Future<String> _prepareContext() async {
    final sb = StringBuffer();

    final userName =
        await context.read<SettingsRepository>().get<String>('userName');
    if (userName != null && userName.trim().isNotEmpty) {
      sb.writeln('### Имя пользователя: $userName\n');
    }

    final localPath = await context
            .read<SettingsRepository>()
            .get<String>('memoryLocalPath') ??
        '';
    final folderNames = await MemoryFileService.listFolders(localPath);
    sb.writeln(
        '### Папки памяти (подгружаются по запросу, чтобы не тратить токены):');
    sb.writeln(
        'Доступные папки: ${folderNames.join(", ")}. Алик — личное о пользователе; цели, привычки, мечты, разное — по темам.');
    sb.writeln(
        'Если нужна информация из памяти, напиши ровно одну строку: [ПАМЯТЬ:имя_папки] (например [ПАМЯТЬ:Алик]) — тогда к следующему сообщению подгрузят эту папку.\n');

    if (_memoryLoaded && _loadedMemory != null && _loadedMemory!.isNotEmpty) {
      sb.writeln('### Содержимое подгруженной папки памяти:');
      sb.writeln(_loadedMemory);
      sb.writeln('\n---\n');
    }

    await _appendServerMemoryContext(sb);

    sb.writeln('### Данные из всех разделов приложения:\n');

    final spheres = await context.read<SphereRepository>().getAll();
    final now = DateTime.now();
    final monthKey = '${now.year}-${now.month.toString().padLeft(2, '0')}';

    if (spheres.isNotEmpty) {
      sb.writeln('#### OBJECTIVES — Жизненные сферы и цели:');
      for (final s in spheres) {
        sb.writeln('\n**${s.name}** (сфера):');
        final monthData = s.months[monthKey];
        final goals = monthData?.goals ?? [];
        if (goals.isNotEmpty) {
          for (final g in goals) {
            sb.writeln('  - [Месяц] ${g.text} (${g.progress}%)');
          }
        } else {
          sb.writeln('  - Целей на месяц нет');
        }
        final y = now.year.toString();
        final yearly = s.yearlyGoalsArray[y];
        if (yearly != null && yearly.isNotEmpty) {
          for (final g in yearly) {
            if (g.text.isNotEmpty)
              sb.writeln('  - [Год] ${g.text} (${g.progress}%)');
          }
        }
      }
    } else {
      sb.writeln('#### OBJECTIVES — Сферы не добавлены');
    }

    final habits = await context.read<HabitRepository>().getAll();
    sb.writeln('\n#### BIOMETRICS — Привычки:');
    if (habits.isNotEmpty) {
      for (final h in habits) {
        final streak = _getStreak(h);
        final rate = _getMonthlyRate(h);
        sb.writeln('- ${h.name}: серия $streak дней, выполнение $rate%');
      }
    } else {
      sb.writeln('- Привычек нет');
    }

    final dreams = await context.read<DreamRepository>().getAll();
    sb.writeln('\n#### DREAMS — Мечты:');
    if (dreams.isNotEmpty) {
      for (final d in dreams) {
        sb.writeln('- ${d.title}: ${d.description}');
      }
    } else {
      sb.writeln('- Мечтаний нет');
    }

    final milestones = await context.read<MilestoneRepository>().getAll();
    sb.writeln('\n#### THIS IS THE WAY — Вехи по возрасту:');
    if (milestones.isNotEmpty) {
      for (final e in milestones.entries) {
        final m = e.value;
        if (m.title.isNotEmpty || m.text.isNotEmpty) {
          sb.writeln('- Возраст ${e.key}: ${m.title} — ${m.text}');
        }
      }
    } else {
      sb.writeln('- Вех нет');
    }

    var calendarId =
        await context.read<SettingsRepository>().get<String>('calendarId') ??
            '';
    final embedSrc = await context
            .read<SettingsRepository>()
            .get<String>('calendarEmbedSrc') ??
        '';
    if (calendarId.trim().isEmpty) {
      calendarId = CalendarFeedService.calendarIdFromEmbedUrl(embedSrc) ?? '';
    }
    final calendarSecretIcalUrl = await context
            .read<SettingsRepository>()
            .get<String>('calendarSecretIcalUrl') ??
        '';
    final useCalendar = calendarId.trim().isNotEmpty ||
        (calendarSecretIcalUrl.trim().isNotEmpty && kIsWeb);
    sb.writeln(
        '\n#### CALENDAR — Ближайшие события из Google Calendar (год вперёд):');
    if (useCalendar) {
      final proxyUrl = kIsWeb ? SyncService.defaultSyncBaseUrl : null;
      final events = await CalendarFeedService.getUpcomingEvents(
        calendarId.trim(),
        days: 360,
        proxyBaseUrl: proxyUrl,
        secretIcalUrl: calendarSecretIcalUrl.trim().isNotEmpty
            ? calendarSecretIcalUrl.trim()
            : null,
      );
      if (events.isNotEmpty) {
        for (final e in events) {
          final startStr = _formatCalendarEventTime(e.start, e.end);
          sb.writeln('- $startStr — ${e.summary}');
        }
      } else {
        sb.writeln(
            '- Нет событий на год вперёд или календарь недоступен. В разделе Temporal добавь «Секретный адрес iCal» из настроек Google (Интеграция календаря).');
      }
    } else {
      sb.writeln(
          '- Календарь не подключён (добавь ID или секретный iCal в разделе Temporal).');
    }

    final contextResult = sb.toString();
    return contextResult.trim().isEmpty
        ? 'Пользователь только начинает использовать систему.'
        : contextResult.trim();
  }

  Future<void> _appendServerMemoryContext(StringBuffer sb) async {
    if (!kIsWeb) return;
    var url = (await context
            .read<SettingsRepository>()
            .get<String>('memoryApiUrl')) ??
        defaultMemoryApiUrl;
    url = _normalizeMemoryApiUrl(url);
    var password = await context
        .read<SettingsRepository>()
        .get<String>('memoryApiPassword');
    if (password == null || password.isEmpty)
      password = defaultMemoryApiPassword;
    if (url.trim().isEmpty) return;
    try {
      final service = MemoryService(
          baseUrl: url.trim(), apiPassword: password.isEmpty ? null : password);
      final sessions = await service.loadSessions();
      if (sessions.isEmpty) return;
      sb.writeln('\n#### CORTANA MEMORY (SERVER) — Последние сессии:');
      final latest = sessions.take(6).toList();
      final facts = <String, String>{};
      String? lastCalendarSessionId;
      String? lastCalendarSessionDate;
      String? lastCalendarUserLine;
      DateTime? firstBrotherAskAt;
      String? firstBrotherAskLine;
      DateTime? lastBrotherAskAt;
      String? lastBrotherAskLine;
      DateTime? firstCalendarAskAt;
      String? firstCalendarAskLine;
      DateTime? lastCalendarAskAt;
      String? lastCalendarAskLine;
      for (final s in latest) {
        sb.writeln('- ${s.date}: ${s.title}');
        final content = await service.getSessionContent(s.id);
        final clipped = content.length > 1200
            ? '${content.substring(0, 1200)}...'
            : content;
        sb.writeln(clipped);
        for (final m in _siblingNamePattern.allMatches(content)) {
          final relationRaw = (m.group(1) ?? '').toLowerCase();
          final nameRaw = (m.group(2) ?? '').trim();
          if (nameRaw.isEmpty) continue;
          final relation =
              relationRaw.startsWith('сест') ? 'sister' : 'brother';
          facts[relation] = nameRaw;
        }
      }
      final shouldDeepScan = _isDeepMemoryQuery(_lastUserQuery);
      if (shouldDeepScan) {
        final asksLastCalendarQuestion =
            _lastUserQuery.toLowerCase().contains('когда') &&
                _lastUserQuery.toLowerCase().contains('спраш');
        for (final s in sessions) {
          final content = await service.getSessionContent(s.id);
          final sessionAt = _parseSessionDate(s);
          final userSections =
              RegExp(r'### Пользователь\s+([\s\S]*?)(?=\n###|$)')
                  .allMatches(content)
                  .map((m) => (m.group(1) ?? '').trim().replaceAll('\n', ' '))
                  .where((v) => v.isNotEmpty)
                  .toList();
          for (final line in userSections) {
            final l = line.toLowerCase();
            final isMetaQuestion = l.contains('когда') && l.contains('спраш');
            final isBrotherNameQuestion = l.contains('брат') &&
                (l.contains('как зовут') || l.contains('имя')) &&
                !isMetaQuestion;
            final isCalendarEventsQuestion =
                _isCalendarEventsQuestionLine(l) && !isMetaQuestion;
            if (sessionAt != null && isBrotherNameQuestion) {
              if (firstBrotherAskAt == null ||
                  sessionAt.isBefore(firstBrotherAskAt)) {
                firstBrotherAskAt = sessionAt;
                firstBrotherAskLine = line;
              }
              if (lastBrotherAskAt == null ||
                  sessionAt.isAfter(lastBrotherAskAt)) {
                lastBrotherAskAt = sessionAt;
                lastBrotherAskLine = line;
              }
            }
            if (sessionAt != null && isCalendarEventsQuestion) {
              if (firstCalendarAskAt == null ||
                  sessionAt.isBefore(firstCalendarAskAt)) {
                firstCalendarAskAt = sessionAt;
                firstCalendarAskLine = line;
              }
              if (lastCalendarAskAt == null ||
                  sessionAt.isAfter(lastCalendarAskAt)) {
                lastCalendarAskAt = sessionAt;
                lastCalendarAskLine = line;
              }
            }
          }
          final calendarUserLineRaw = userSections.firstWhere(
            (line) {
              final l = line.toLowerCase();
              return _isCalendarEventsQuestionLine(l);
            },
            orElse: () => '',
          );
          final calendarUserLine = calendarUserLineRaw.toLowerCase();
          final isMetaCalendarQuestion = calendarUserLine.contains('когда') &&
              calendarUserLine.contains('спраш');
          if (calendarUserLineRaw.isNotEmpty &&
              lastCalendarSessionId == null &&
              (!asksLastCalendarQuestion || !isMetaCalendarQuestion)) {
            final assistantSections =
                RegExp(r'### Cortana\s+([\s\S]*?)(?=\n###|$)')
                    .allMatches(content)
                    .map((m) => (m.group(1) ?? '').trim().replaceAll('\n', ' '))
                    .where((v) => v.isNotEmpty)
                    .toList();
            final assistantLine =
                assistantSections.isNotEmpty ? assistantSections.first : '';
            lastCalendarSessionId = s.id;
            lastCalendarSessionDate = s.date;
            if (assistantLine.isNotEmpty) {
              lastCalendarUserLine =
                  '${calendarUserLineRaw.trim()} || Ответ: ${assistantLine.trim()}';
            } else {
              lastCalendarUserLine = calendarUserLineRaw.trim();
            }
          }
          for (final m in _siblingNamePattern.allMatches(content)) {
            final relationRaw = (m.group(1) ?? '').toLowerCase();
            final nameRaw = (m.group(2) ?? '').trim();
            if (nameRaw.isEmpty) continue;
            final relation =
                relationRaw.startsWith('сест') ? 'sister' : 'brother';
            facts[relation] = nameRaw;
          }
          for (final m in _siblingNameShortPattern.allMatches(content)) {
            final relationRaw = (m.group(1) ?? '').toLowerCase();
            final nameRaw = (m.group(2) ?? '').trim();
            if (nameRaw.isEmpty) continue;
            final relation =
                relationRaw.startsWith('сест') ? 'sister' : 'brother';
            facts[relation] = nameRaw;
          }
        }
      }
      if (facts.isNotEmpty) {
        sb.writeln('\n#### CORTANA MEMORY FACTS (SERVER):');
        if (facts.containsKey('sister'))
          sb.writeln('- Сестра пользователя: ${facts['sister']}');
        if (facts.containsKey('brother'))
          sb.writeln('- Брат пользователя: ${facts['brother']}');
      }
      if (lastCalendarSessionId != null) {
        sb.writeln('\n#### CORTANA MEMORY FACTS (CALENDAR):');
        sb.writeln(
            '- Последний найденный вопрос про календарь: $lastCalendarSessionDate');
        if (lastCalendarUserLine != null && lastCalendarUserLine.isNotEmpty) {
          final clippedUserLine = lastCalendarUserLine.length > 200
              ? '${lastCalendarUserLine.substring(0, 200)}...'
              : lastCalendarUserLine;
          sb.writeln('- Формулировка пользователя: $clippedUserLine');
        }
      }
      if (firstBrotherAskAt != null ||
          lastBrotherAskAt != null ||
          firstCalendarAskAt != null ||
          lastCalendarAskAt != null) {
        sb.writeln('\n#### CORTANA MEMORY FACTS (TIMELINE):');
        if (firstBrotherAskAt != null) {
          final line = (firstBrotherAskLine ?? '').trim();
          final clipped =
              line.length > 180 ? '${line.substring(0, 180)}...' : line;
          sb.writeln(
              '- Первый найденный вопрос про имя брата: $firstBrotherAskAt${clipped.isNotEmpty ? ' | $clipped' : ''}');
        }
        if (lastBrotherAskAt != null) {
          final line = (lastBrotherAskLine ?? '').trim();
          final clipped =
              line.length > 180 ? '${line.substring(0, 180)}...' : line;
          sb.writeln(
              '- Последний найденный вопрос про имя брата: $lastBrotherAskAt${clipped.isNotEmpty ? ' | $clipped' : ''}');
        }
        if (firstCalendarAskAt != null) {
          final line = (firstCalendarAskLine ?? '').trim();
          final clipped =
              line.length > 180 ? '${line.substring(0, 180)}...' : line;
          sb.writeln(
              '- Первый найденный вопрос про события календаря: $firstCalendarAskAt${clipped.isNotEmpty ? ' | $clipped' : ''}');
        }
        if (lastCalendarAskAt != null) {
          final line = (lastCalendarAskLine ?? '').trim();
          final clipped =
              line.length > 180 ? '${line.substring(0, 180)}...' : line;
          sb.writeln(
              '- Последний найденный вопрос про события календаря: $lastCalendarAskAt${clipped.isNotEmpty ? ' | $clipped' : ''}');
        }
      }
    } catch (e) {
      // Сервер памяти может быть временно недоступен; основной контекст продолжаем собирать.
    }
  }

  static String _formatCalendarEventTime(DateTime start, DateTime end) {
    final sameDay = start.year == end.year &&
        start.month == end.month &&
        start.day == end.day;
    final dateStr =
        '${start.day.toString().padLeft(2, '0')}.${start.month.toString().padLeft(2, '0')}.${start.year}';
    if (start.hour == 0 &&
        start.minute == 0 &&
        sameDay &&
        end.hour == 0 &&
        end.minute == 0) {
      return dateStr;
    }
    final startTime =
        '${start.hour.toString().padLeft(2, '0')}:${start.minute.toString().padLeft(2, '0')}';
    if (sameDay && end.hour == 0 && end.minute == 0) {
      return '$dateStr $startTime';
    }
    final endTime =
        '${end.hour.toString().padLeft(2, '0')}:${end.minute.toString().padLeft(2, '0')}';
    return '$dateStr $startTime–$endTime';
  }

  int _getStreak(Habit h) {
    int streak = 0;
    var check = DateTime.now();
    for (var i = 0; i < 365; i++) {
      final key =
          '${check.year}-${check.month.toString().padLeft(2, '0')}-${check.day.toString().padLeft(2, '0')}';
      if (h.completedDays[key] == true) {
        streak++;
        check = check.subtract(const Duration(days: 1));
      } else {
        break;
      }
    }
    return streak;
  }

  int _getMonthlyRate(Habit h) {
    final now = DateTime.now();
    final lastDay = DateTime(now.year, now.month + 1, 0).day;
    int completed = 0;
    for (int i = 1; i <= lastDay; i++) {
      final key =
          '${now.year}-${now.month.toString().padLeft(2, '0')}-${i.toString().padLeft(2, '0')}';
      if (h.completedDays[key] == true) completed++;
    }
    return lastDay > 0 ? (completed * 100 / lastDay).round() : 0;
  }

  static final _memoryRequestPattern = RegExp(r'\[ПАМЯТЬ:([^\]]+)\]');
  static final RegExp _siblingNamePattern = RegExp(
    r'(?:мою|моя|моего|мой|твою|твоя|твоего|твой)\s+(сест(?:ру|ра|ры|ре|рой)|брат(?:а|у|ом|е)?)\s+зовут\s+([A-Za-zА-Яа-яЁё\-]+)',
    caseSensitive: false,
  );
  static final RegExp _siblingNameShortPattern = RegExp(
    r'\b(сестра|сестру|брат|брата)\b[^.\n]{0,40}\b([A-Za-zА-Яа-яЁё\-]+)\b',
    caseSensitive: false,
  );

  bool _isDeepMemoryQuery(String query) {
    final q = query.toLowerCase();
    if (q.isEmpty) return false;
    return q.contains('памят') ||
        q.contains('как зовут') ||
        q.contains('кто') ||
        q.contains('когда') ||
        q.contains('последний раз') ||
        q.contains('помни') ||
        q.contains('календар') ||
        q.contains('событи') ||
        q.contains('мероприят') ||
        q.contains('брат') ||
        q.contains('сестр');
  }

  bool _isCalendarEventsQuestionLine(String l) {
    final hasCalendarToken = l.contains('календар');
    if (!hasCalendarToken) return false;
    final hasEventIntent = l.contains('событ') ||
        l.contains('мероприят') ||
        l.contains('встреч') ||
        l.contains('дел') ||
        l.contains('план') ||
        l.contains('что у меня') ||
        l.contains('что в');
    return hasEventIntent;
  }

  DateTime? _parseSessionDate(MemorySession s) {
    final parsed = DateTime.tryParse(s.date);
    if (parsed != null) return parsed;
    final msMatch = RegExp(r'(\d{13})').firstMatch(s.id);
    if (msMatch == null) return null;
    final ms = int.tryParse(msMatch.group(1)!);
    if (ms == null) return null;
    return DateTime.fromMillisecondsSinceEpoch(ms);
  }

  String _normalizeMemoryApiUrl(String url) {
    var normalized = url.trim();
    if (normalized.isEmpty) return normalized;
    if (kIsWeb) {
      normalized = normalized
          .replaceFirst(
              'http://sputnik.nighttech.ru:83', 'https://sputnik.nighttech.ru')
          .replaceFirst(
              'http://sputnik.nighttech.ru', 'https://sputnik.nighttech.ru');
    }
    if (normalized.endsWith('/'))
      normalized = normalized.substring(0, normalized.length - 1);
    return normalized;
  }

  /// Загрузить содержимое папки памяти с локального пути (по запросу Кортаны).
  Future<void> _loadMemoryFolder(String folderName) async {
    final localPath = await context
            .read<SettingsRepository>()
            .get<String>('memoryLocalPath') ??
        '';
    if (localPath.trim().isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: Text('Укажите локальный путь памяти в настройках')),
        );
      }
      return;
    }
    try {
      final content = await MemoryFileService.getFolderContent(
          localPath.trim(), folderName.trim());
      if (mounted) {
        setState(() {
          _loadedMemory =
              content.isEmpty ? 'Папка «$folderName» пуста.' : content;
          _memoryLoaded = true;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Подгружена папка памяти: $folderName')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка загрузки папки $folderName: $e')),
        );
      }
    }
  }

  /// Если в тексте ответа есть [ПАМЯТЬ:папка], подгрузить папку и убрать эту строку из текста.
  String? _tryParseMemoryRequest(String text) {
    final match = _memoryRequestPattern.firstMatch(text);
    return match != null ? match.group(1)?.trim() : null;
  }

  String _stripMemoryRequestFromMessage(String text) {
    return text
        .replaceAll(_memoryRequestPattern, '')
        .replaceAll(RegExp(r'\n\s*\n\s*\n'), '\n\n')
        .trim();
  }

  Future<void> _saveSession() async {
    var url = (await context
            .read<SettingsRepository>()
            .get<String>('memoryApiUrl')) ??
        defaultMemoryApiUrl;
    url = _normalizeMemoryApiUrl(url);
    var password = await context
        .read<SettingsRepository>()
        .get<String>('memoryApiPassword');
    if (password == null || password.isEmpty)
      password = defaultMemoryApiPassword;
    if (url.trim().isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Укажите URL Memory API в настройках')),
        );
      }
      return;
    }
    if (_messages.length <= 1) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Чат пуст, нечего сохранять')),
        );
      }
      return;
    }
    try {
      final contextStr = await _buildLightweightMemoryContext();
      ChatMessage? firstUser;
      for (final m in _messages) {
        if (m.role == 'user') {
          firstUser = m;
          break;
        }
      }
      final title = firstUser != null
          ? (firstUser.text.length > 60
              ? '${firstUser.text.substring(0, 60)}...'
              : firstUser.text)
          : 'Диалог с Cortana';

      final service = MemoryService(
          baseUrl: url, apiPassword: password.isEmpty ? null : password);
      await service.saveSession(
        title: title,
        messages: _messages,
        userContext: contextStr,
      );
      await _saveSessionToPaths();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Сессия сохранена')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка: $e')),
        );
      }
    }
  }

  Future<void> _sendMessage({bool fromVoiceStop = false}) async {
    debugPrint('[Voice] _sendMessage called: fromVoiceStop=$fromVoiceStop _allowOneVoiceSend=$_allowOneVoiceSend _isListening=$_isListening');
    if (_voiceMode && _isListening && !fromVoiceStop) return;
    if (fromVoiceStop && !_allowOneVoiceSend) return;
    final text = _inputController.text.trim();
    if (text.isEmpty || _loading) return;
    if (fromVoiceStop) _allowOneVoiceSend = false;

    _inputController.clear();
    if (mounted) setState(() {});
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _inputController.text.isNotEmpty) {
        _inputController.clear();
        setState(() {});
      }
    });
    _lastUserQuery = text;

    final userMsg = ChatMessage(
      id: DateTime.now().millisecondsSinceEpoch.toString(),
      role: 'user',
      text: text,
      timestamp: DateTime.now().toIso8601String(),
    );
    _addMessageToHistory(userMsg);
    unawaited(_flushSessionToServerAndLocal());
    setState(() => _loading = true);
    _scrollToBottom();
    _scheduleIdleSave();

    var apiKey =
        await context.read<SettingsRepository>().get<String>('apiKeyText');
    apiKey ??= defaultApiKey;
    final keyTrimmed = apiKey.trim();
    final isPlaceholderOrInvalid = keyTrimmed.isEmpty ||
        keyTrimmed.contains('YOUR_KEY') ||
        keyTrimmed.length < 20;
    if (isPlaceholderOrInvalid) {
      _addMessageToHistory(ChatMessage(
        id: '${DateTime.now().millisecondsSinceEpoch}1',
        role: 'assistant',
        text:
            'Чтобы я могла отвечать, нужен API ключ. Открой настройки (иконка шестерёнки здесь в чате) → введи ключ из polza.ai/dashboard/api-keys и сохрани. Провайдер по умолчанию — Polza.ai.',
        timestamp: DateTime.now().toIso8601String(),
      ));
      setState(() => _loading = false);
      _scrollToBottom();
      return;
    }
    apiKey = keyTrimmed;

    try {
      var contextStr = await _prepareContext();
      if (_searchInInternet) {
        final settings = context.read<SettingsRepository>();
        final tavilyKey =
            (await settings.get<String>('tavilyApiKey'))?.trim() ??
                defaultTavilyApiKey.trim();
        String? searchResults;
        if (tavilyKey.isNotEmpty) {
          searchResults =
              await SearchApiService.searchTavily(text, apiKey: tavilyKey);
        }
        if (searchResults == null || searchResults.isEmpty) {
          final instanceUrl = await settings.get<String>('searchInstanceUrl');
          searchResults =
              await SearchApiService.search(text, instanceUrl: instanceUrl);
        }
        if (searchResults != null && searchResults.isNotEmpty) {
          contextStr = '$searchResults\n\n---\n\n$contextStr';
        } else {
          contextStr =
              'Пользователь включил поиск в интернете. Результаты не получены (Tavily или SearXNG). Проверь API ключ Tavily или URL инстанса в настройках.\n\n$contextStr';
        }
      }
      final provider =
          await context.read<SettingsRepository>().get<String>('aiProvider') ??
              'polza';
      final model =
          await context.read<SettingsRepository>().get<String>('aiModel') ?? '';
      final customEndpoint = await context
          .read<SettingsRepository>()
          .get<String>('customApiEndpoint');
      final systemPrompt = await context
              .read<SettingsRepository>()
              .get<String>('systemPrompt') ??
          '';
      final name =
          await context.read<SettingsRepository>().get<String>('cortanaName') ??
              'Cortana';

      final aiService = AiService(
        provider: provider,
        apiKey: apiKey,
        model: model,
        customEndpoint: customEndpoint,
        systemPrompt: systemPrompt,
        assistantName: name,
      );

      final recent = _messages.reversed.take(10).toList().reversed.toList();
      final autoSpeak = await context
          .read<SettingsRepository>()
          .get<bool>('autoSpeakResponse');
      final useStreaming = (autoSpeak == true || _voiceMode) &&
          (provider == 'polza' ||
              provider == 'openai' ||
              provider == 'deepseek' ||
              provider == 'custom');

      if (useStreaming) {
        await _sendMessageStreaming(
          aiService,
          contextStr,
          recent,
          useWebSearch: _searchInInternet,
          speakResponse: autoSpeak == true,
        );
      } else {
        final response = await aiService.sendMessage(contextStr, recent,
            useWebSearch: _searchInInternet);
        if (mounted) {
          final memoryFolder = _tryParseMemoryRequest(response);
          if (memoryFolder != null) await _loadMemoryFolder(memoryFolder);
          final displayText = _stripMemoryRequestFromMessage(response);
          _addMessageToHistory(ChatMessage(
            id: '${DateTime.now().millisecondsSinceEpoch}2',
            role: 'assistant',
            text: displayText,
            timestamp: DateTime.now().toIso8601String(),
          ));
          setState(() => _loading = false);
          _scrollToBottom();
          if (autoSpeak == true && displayText.isNotEmpty)
            _speakResponse(displayText);
          _scheduleIdleSave();
          unawaited(_flushSessionToServerAndLocal());
        }
      }
    } catch (e) {
      if (mounted) {
        final errStr = e.toString();
        final isServerError = errStr.contains('503') || errStr.contains('500');
        final hint = isServerError
            ? 'Сервис мог вернуть 503/500. Проверь ключ на polza.ai/dashboard/api-keys или попробуй позже.'
            : 'Проверь API ключ и настройки (шестерёнка → ключ из polza.ai).';
        _addMessageToHistory(ChatMessage(
          id: '${DateTime.now().millisecondsSinceEpoch}3',
          role: 'assistant',
          text: 'Ошибка: $e. $hint',
          timestamp: DateTime.now().toIso8601String(),
        ));
        setState(() => _loading = false);
        _scrollToBottom();
      }
    }
  }

  void _scheduleIdleSave() {
    _idleSaveTimer?.cancel();
    _idleSaveTimer = Timer(const Duration(minutes: 5), () async {
      if (!mounted) return;
      await _flushSessionToServerAndLocal();
    });
  }

  /// Сохраняет сессию на сервер (Memory API) и дублирует в папку на ноутбуке (если указана).
  /// Вызывается при 5 мин без активности, при закрытии вкладки/приложения (lifecycle).
  Future<void> _flushSessionToServerAndLocal() async {
    if (!mounted || _messages.length <= 1) return;
    final settings = context.read<SettingsRepository>();
    var url = await settings.get<String>('memoryApiUrl');
    url ??= defaultMemoryApiUrl;
    url = _normalizeMemoryApiUrl(url);
    var password = await settings.get<String>('memoryApiPassword');
    if (password == null || password.isEmpty)
      password = defaultMemoryApiPassword;
    if (url.isNotEmpty) {
      try {
        final contextStr = await _buildLightweightMemoryContext();
        ChatMessage? firstUser;
        for (final m in _messages) {
          if (m.role == 'user') {
            firstUser = m;
            break;
          }
        }
        final title = firstUser != null
            ? (firstUser.text.length > 60
                ? '${firstUser.text.substring(0, 60)}...'
                : firstUser.text)
            : 'Диалог с Cortana';
        final service = MemoryService(
            baseUrl: url, apiPassword: password.isEmpty ? null : password);
        await service.saveSession(
          title: title,
          messages: _messages,
          userContext: contextStr,
        );
      } catch (_) {}
    }
    if (!mounted) return;
    await _saveSessionToPaths();
  }

  Future<void> _saveSessionToPaths() async {
    if (!mounted) return;
    final settings = context.read<SettingsRepository>();
    final localPath = await settings.get<String>('memoryLocalPath');
    if (localPath == null || localPath.isEmpty) return;
    try {
      final contextStr = await _buildLightweightMemoryContext();
      ChatMessage? firstUser;
      for (final m in _messages) {
        if (m.role == 'user') {
          firstUser = m;
          break;
        }
      }
      final title = firstUser != null
          ? (firstUser.text.length > 60
              ? '${firstUser.text.substring(0, 60)}...'
              : firstUser.text)
          : 'Диалог с Cortana';
      final timestamp = DateTime.now()
          .toIso8601String()
          .replaceAll(':', '-')
          .split('.')
          .first;
      final summary = _buildSessionSummary();
      final content = _buildSessionContent(title, contextStr, summary);
      final memoryFolder = await settings.get<String>('memoryFolder') ?? 'Алик';
      await MemoryFileService.saveToPath(
          basePath: localPath,
          timestamp: timestamp,
          title: title,
          summary: summary,
          content: content,
          folder: memoryFolder);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Память сохранена в папку на ноутбуке')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка сохранения памяти: $e')),
        );
      }
    }
  }

  String _buildSessionSummary() {
    final sb = StringBuffer();
    for (final m in _messages) {
      if (m.role == 'user')
        sb.writeln(
            '- П: ${m.text.length > 80 ? '${m.text.substring(0, 80)}...' : m.text}');
      if (m.role == 'assistant')
        sb.writeln(
            '- К: ${m.text.length > 80 ? '${m.text.substring(0, 80)}...' : m.text}');
    }
    return sb.toString().trim();
  }

  Future<String> _buildLightweightMemoryContext() async {
    final settings = context.read<SettingsRepository>();
    final userName = await settings.get<String>('userName') ?? '';
    final buffer = StringBuffer();
    if (userName.trim().isNotEmpty) {
      buffer.writeln('Пользователь: ${userName.trim()}');
    }
    buffer.writeln('Источник: автоматическое сохранение чата Cortana');
    buffer.writeln('Время: ${DateTime.now().toIso8601String()}');
    return buffer.toString().trim();
  }

  String _buildSessionContent(String title, String contextStr, String summary) {
    final sb = StringBuffer();
    sb.writeln('# $title');
    sb.writeln('\n**Резюме:**\n$summary');
    sb.writeln('\n**Контекст:**\n$contextStr');
    sb.writeln('\n## Диалог\n');
    for (final m in _messages) {
      sb.writeln('### ${m.role == 'user' ? 'Пользователь' : 'Cortana'}');
      sb.writeln(m.text);
      sb.writeln();
    }
    return sb.toString();
  }

  Future<void> _toggleListening() async {
    if (_loading) return;
    if (_isListening) {
      debugPrint('[Voice] Stop pressed: stopping and sending');
      await _speech.stop();
      final textToSend = _inputController.text.trim();
      setState(() => _isListening = false);
      if (textToSend.isNotEmpty) {
        _allowOneVoiceSend = true;
        _sendMessage(fromVoiceStop: true);
      }
      return;
    }
    final available = await _speech.initialize();
    if (!available) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Распознавание речи недоступно')),
        );
      }
      return;
    }
    _inputController.clear();
    setState(() => _isListening = true);
    while (mounted && _isListening) {
      await _speech.listen(
        onResult: (result) {
          if (result.recognizedWords.isNotEmpty && mounted && _isListening) {
            _inputController.text = result.recognizedWords;
            _inputController.selection = TextSelection.collapsed(
              offset: _inputController.text.length,
            );
            setState(() {});
          }
        },
        localeId: 'ru_RU',
        listenFor: const Duration(seconds: 300),
        pauseFor: const Duration(seconds: 300),
      );
    }
  }

  Future<void> _sendMessageStreaming(
      AiService aiService, String contextStr, List<ChatMessage> recent,
      {bool useWebSearch = false, bool speakResponse = false}) async {
    final msgId = '${DateTime.now().millisecondsSinceEpoch}2';
    final assistantMsg = ChatMessage(
      id: msgId,
      role: 'assistant',
      text: '',
      timestamp: DateTime.now().toIso8601String(),
    );
    if (mounted) {
      _addMessageToHistory(assistantMsg);
      setState(() => _loading = false);
      _scrollToBottom();
    }

    final chunksController = StreamController<String>.broadcast();
    var accumulated = '';

    if (speakResponse) {
      final tts = context.read<TtsService>();
      final voiceId =
          await context.read<SettingsRepository>().get<String>('ttsVoiceId') ??
              'piper_irina';
      await tts.setVoice(voiceId);
      unawaited(tts.speakStream(chunksController.stream).whenComplete(() {
        if (mounted) _scrollToBottom();
      }));
    }

    try {
      await for (final chunk in aiService.sendMessageStream(contextStr, recent,
          useWebSearch: useWebSearch)) {
        accumulated += chunk;
        chunksController.add(chunk);
        if (mounted) {
          _updateMessageInHistory(msgId, accumulated);
          setState(() {});
          _scrollToBottom();
        }
      }
    } catch (e) {
      if (mounted) {
        final errStr = e.toString();
        final hint = (errStr.contains('503') || errStr.contains('500'))
            ? ' Проверь ключ на polza.ai/dashboard/api-keys или попробуй позже.'
            : ' Проверь API ключ в настройках (шестерёнка).';
        _updateMessageInHistory(
            msgId, accumulated.isNotEmpty ? accumulated : 'Ошибка: $e.$hint');
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка: $e.$hint')),
        );
      }
    } finally {
      await chunksController.close();
    }

    if (mounted) {
      final memoryFolder = _tryParseMemoryRequest(accumulated);
      if (memoryFolder != null) await _loadMemoryFolder(memoryFolder);
      final displayText = _stripMemoryRequestFromMessage(accumulated);
      _updateMessageInHistory(msgId, displayText);
      _saveChatHistory();
      _scheduleIdleSave();
      unawaited(_flushSessionToServerAndLocal());
    }
  }

  Future<void> _speakResponse(String text) async {
    try {
      final tts = context.read<TtsService>();
      final voiceId =
          await context.read<SettingsRepository>().get<String>('ttsVoiceId') ??
              'piper_irina';
      await tts.setVoice(voiceId);
      await tts.speak(text);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Не удалось озвучить: $e')),
        );
      }
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _clearChat() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Очистить чат?'),
        content: const Text(
            'Текущий диалог будет очищен. Сохранённая память не удалится.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Отмена')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Очистить')),
        ],
      ),
    );
    if (ok == true && mounted) {
      setState(() {
        final clearMsg = ChatMessage(
          id: DateTime.now().millisecondsSinceEpoch.toString(),
          role: 'assistant',
          text: 'Чат очищен. Чем могу помочь?',
          timestamp: DateTime.now().toIso8601String(),
        );
        _allMessages = [clearMsg];
        _messages = _applyPeriodFilter(_allMessages, _chatPeriodFilter);
      });
      _saveChatHistory();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final secondary = theme.colorScheme.secondary;
    final timelineItems = _timelineItems;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'CORTANA',
                      style: theme.textTheme.headlineMedium?.copyWith(
                        color: primary,
                        letterSpacing: 2,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      'CORTANA_ACTIVE',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: primary.withValues(alpha: 0.5),
                        letterSpacing: 4,
                        fontSize: 10,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SectionBackgroundButtons(routeKey: 'ai_core'),
                    IconButton(
                      onPressed: () async {
                        final newVal = !_voiceMode;
                        setState(() => _voiceMode = newVal);
                        await context
                            .read<SettingsRepository>()
                            .set('voiceMode', newVal);
                        if (newVal) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                                content: Text(
                                    'Голосовой режим: нажми микрофон — говори — нажми Стоп, сообщение отправится в чат.')),
                          );
                        }
                      },
                      icon: Icon(_voiceMode ? Icons.mic : Icons.mic_none),
                      tooltip: _voiceMode
                          ? 'Голосовой режим вкл'
                          : 'Голосовой режим выкл',
                      style: IconButton.styleFrom(
                        foregroundColor: _voiceMode ? primary : Colors.grey,
                      ),
                    ),
                    IconButton(
                      onPressed: () async {
                        setState(() => _searchInInternet = !_searchInInternet);
                        if (_searchInInternet) {
                          final provider = await context
                                  .read<SettingsRepository>()
                                  .get<String>('aiProvider') ??
                              'polza';
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                provider == 'google'
                                    ? 'Браузинг вкл: Cortana — Google Search + база данных'
                                    : 'Браузинг вкл: Cortana — SearXNG + база данных',
                              ),
                            ),
                          );
                        }
                      },
                      icon: Icon(
                          _searchInInternet ? Icons.public : Icons.public_off),
                      tooltip:
                          _searchInInternet ? 'Браузинг вкл' : 'Браузинг выкл',
                      style: IconButton.styleFrom(
                        foregroundColor:
                            _searchInInternet ? primary : Colors.grey,
                      ),
                    ),
                    IconButton(
                      onPressed: _allMessages.length > 1 ? _saveSession : null,
                      icon: const Icon(Icons.save),
                      tooltip: 'Сохранить сессию',
                      style: IconButton.styleFrom(foregroundColor: secondary),
                    ),
                    IconButton(
                      onPressed: () {
                        setState(() {
                          _searchVisible = !_searchVisible;
                          if (!_searchVisible) {
                            _searchController.clear();
                            _searchQuery = '';
                          }
                        });
                      },
                      icon: Icon(
                          _searchVisible ? Icons.search_off : Icons.search),
                      tooltip: _searchVisible
                          ? 'Закрыть поиск'
                          : 'Поиск по сообщениям',
                      style: IconButton.styleFrom(
                          foregroundColor:
                              _searchVisible ? primary : Colors.grey),
                    ),
                    IconButton(
                      onPressed: _clearChat,
                      icon: const Icon(Icons.delete_outline),
                      tooltip: 'Очистить чат',
                      style: IconButton.styleFrom(foregroundColor: Colors.grey),
                    ),
                    IconButton(
                      onPressed: () => showModalBottomSheet(
                        context: context,
                        isScrollControlled: true,
                        backgroundColor: Colors.transparent,
                        builder: (ctx) => AiSettingsSheet(
                          onSaved: () async {
                            final period = await context
                                    .read<SettingsRepository>()
                                    .get<String>('chatPeriodFilter') ??
                                'all';
                            if (mounted)
                              setState(() {
                                _chatPeriodFilter = period;
                                _messages =
                                    _applyPeriodFilter(_allMessages, period);
                              });
                          },
                        ),
                      ),
                      icon: const Icon(Icons.settings),
                      tooltip: 'Настройки',
                      style: IconButton.styleFrom(foregroundColor: primary),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 16),
            decoration: BoxDecoration(
              border: Border.all(color: primary.withValues(alpha: 0.3)),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              children: [
                if (_searchVisible)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _searchController,
                            decoration: InputDecoration(
                              hintText: 'Поиск по сообщениям...',
                              border: OutlineInputBorder(
                                  borderSide: BorderSide(
                                      color: primary.withValues(alpha: 0.3))),
                              isDense: true,
                              contentPadding: const EdgeInsets.symmetric(
                                  horizontal: 12, vertical: 8),
                            ),
                            style: const TextStyle(
                                color: Colors.white, fontSize: 14),
                            onChanged: (_) => setState(() {}),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => setState(() {
                            _searchVisible = false;
                            _searchController.clear();
                            _searchQuery = '';
                          }),
                          style: IconButton.styleFrom(foregroundColor: primary),
                        ),
                      ],
                    ),
                  ),
                Expanded(
                  child: ListView.builder(
                    controller: _scrollController,
                    padding: const EdgeInsets.all(16),
                    itemCount: timelineItems.length + (_loading ? 1 : 0),
                    itemBuilder: (context, i) {
                      if (i == timelineItems.length) {
                        return const Padding(
                          padding: EdgeInsets.symmetric(vertical: 16),
                          child: Row(
                            children: [
                              SizedBox(
                                  width: 24,
                                  height: 24,
                                  child: CircularProgressIndicator(
                                      strokeWidth: 2)),
                              SizedBox(width: 12),
                              Text('Думаю...'),
                            ],
                          ),
                        );
                      }
                      final item = timelineItems[i];
                      if (item is _ChatDateSeparatorItem) {
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.06),
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(
                                  color: Colors.white.withValues(alpha: 0.12),
                                ),
                              ),
                              child: Text(
                                _formatDayLabel(item.day),
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: Colors.white70,
                                  fontSize: 11,
                                ),
                              ),
                            ),
                          ),
                        );
                      }
                      final msg = (item as _ChatMessageItem).message;
                      final isUser = msg.role == 'user';
                      final messageTime = _formatMessageTime(msg.timestamp);
                      final screenW = MediaQuery.sizeOf(context).width;
                      final maxBubbleW =
                          (screenW - 32 - 32).clamp(0.0, double.infinity) *
                              0.85;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Row(
                          mainAxisAlignment: isUser
                              ? MainAxisAlignment.end
                              : MainAxisAlignment.start,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Flexible(
                              child: Container(
                                constraints:
                                    BoxConstraints(maxWidth: maxBubbleW),
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: isUser
                                      ? secondary.withValues(alpha: 0.2)
                                      : primary.withValues(alpha: 0.15),
                                  border: Border.all(
                                    color: isUser
                                        ? secondary.withValues(alpha: 0.5)
                                        : primary.withValues(alpha: 0.5),
                                  ),
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      isUser ? 'YOU' : 'CORTANA',
                                      style:
                                          theme.textTheme.labelSmall?.copyWith(
                                        color: isUser ? secondary : primary,
                                        fontSize: 9,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      msg.text,
                                      style:
                                          theme.textTheme.bodyMedium?.copyWith(
                                        color: Colors.white,
                                      ),
                                      overflow: TextOverflow.ellipsis,
                                      maxLines: 100,
                                    ),
                                    if (messageTime != null) ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        messageTime,
                                        style:
                                            theme.textTheme.bodySmall?.copyWith(
                                          color: Colors.white54,
                                          fontSize: 10,
                                        ),
                                      ),
                                    ],
                                    if (!isUser)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 8),
                                        child: IconButton(
                                          onPressed: () =>
                                              _speakResponse(msg.text),
                                          icon: const Icon(Icons.volume_up,
                                              size: 18),
                                          tooltip: 'Озвучить',
                                          style: IconButton.styleFrom(
                                            padding: const EdgeInsets.all(4),
                                            minimumSize: const Size(28, 28),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _inputController,
                          decoration: InputDecoration(
                            hintText: _voiceMode
                                ? 'Или введи текст...'
                                : 'Спроси меня о целях, привычках, мечтах...',
                            border: OutlineInputBorder(
                              borderSide: BorderSide(
                                  color: primary.withValues(alpha: 0.3)),
                            ),
                          ),
                          style: const TextStyle(color: Colors.white),
                          minLines: 2,
                          maxLines: 12,
                          onSubmitted: (_) {
                            if (!_isListening) _sendMessage();
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (_voiceMode)
                              IconButton(
                                onPressed: _toggleListening,
                                icon:
                                    Icon(_isListening ? Icons.stop : Icons.mic),
                                tooltip:
                                    _isListening ? 'Стоп' : 'Голосовой ввод',
                                style: IconButton.styleFrom(
                                  foregroundColor:
                                      _isListening ? Colors.red : primary,
                                ),
                              ),
                            IconButton(
                              onPressed: () async {
                                setState(() =>
                                    _searchInInternet = !_searchInInternet);
                                if (_searchInInternet) {
                                  final provider = await context
                                          .read<SettingsRepository>()
                                          .get<String>('aiProvider') ??
                                      'polza';
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        provider == 'google'
                                            ? 'Браузинг вкл: Cortana использует Google Search + базу данных'
                                            : 'Браузинг вкл: Cortana использует SearXNG + базу данных. Укажите инстанс в настройках.',
                                      ),
                                    ),
                                  );
                                }
                              },
                              icon: Icon(_searchInInternet
                                  ? Icons.public
                                  : Icons.public_off),
                              tooltip: _searchInInternet
                                  ? 'Браузинг вкл (интернет)'
                                  : 'Браузинг выкл',
                              style: IconButton.styleFrom(
                                foregroundColor:
                                    _searchInInternet ? primary : Colors.grey,
                              ),
                            ),
                            FilledButton(
                              onPressed: (_loading || _isListening)
                                  ? null
                                  : () => _sendMessage(),
                              style: FilledButton.styleFrom(
                                backgroundColor: primary,
                                foregroundColor: Colors.black,
                              ),
                              child: const Text('SEND'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
      ],
    );
  }
}
