import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../repositories/settings_repository.dart';
import '../../services/sync_service.dart';
import '../../widgets/calendar_iframe.dart';
import '../../widgets/section_background_buttons.dart';

/// Календарь по умолчанию (подключён при первом запуске, если свой не задан).
const String defaultCalendarId = 'alexkarahanyan1@gmail.com';
const String defaultFullCalendarUrl =
    'https://calendar.google.com/calendar/embed?src=alexkarahanyan1%40gmail.com&ctz=Europe%2FMoscow';

/// Iframe календаря по умолчанию (встраивание по HTML-коду).
const String defaultCalendarEmbedSrc =
    'https://calendar.google.com/calendar/embed?height=600&wkst=1&ctz=Europe%2FMoscow&showPrint=0'
    '&src=YWxleGthcmFoYW55YW4xQGdtYWlsLmNvbQ'
    '&src=cnUucnVzc2lhbiNob2xpZGF5QGdyb3VwLnYuY2FsZW5kYXIuZ29vZ2xlLmNvbQ'
    '&color=%23e4c441&color=%230b8043';
const double defaultCalendarWidth = 801;
const double defaultCalendarHeight = 600;

/// Temporal — Google Calendar (iframe на десктопе, ссылка на мобильном)
class TemporalScreen extends StatefulWidget {
  const TemporalScreen({super.key});

  @override
  State<TemporalScreen> createState() => _TemporalScreenState();

  /// Парсит HTML iframe и возвращает src, width, height (0 если не найдено).
  static Map<String, dynamic> parseIframeHtml(String html) {
    String src = '';
    double width = 0;
    double height = 0;
    final srcRe = RegExp(r'src\s*=\s*["\x27]([^"\x27]+)["\x27]', caseSensitive: false);
    final srcMatch = srcRe.firstMatch(html);
    if (srcMatch != null) src = srcMatch.group(1) ?? '';
    final widthRe = RegExp(r'width\s*=\s*["\x27]?(\d+)["\x27]?', caseSensitive: false);
    final widthMatch = widthRe.firstMatch(html);
    if (widthMatch != null) width = double.tryParse(widthMatch.group(1) ?? '') ?? 0;
    final heightRe = RegExp(r'height\s*=\s*["\x27]?(\d+)["\x27]?', caseSensitive: false);
    final heightMatch = heightRe.firstMatch(html);
    if (heightMatch != null) height = double.tryParse(heightMatch.group(1) ?? '') ?? 0;
    return <String, dynamic>{'src': src, 'width': width, 'height': height};
  }
}

class _TemporalScreenState extends State<TemporalScreen> {
  String _calendarId = '';
  String _fullCalendarUrl = '';
  String _calendarEmbedSrc = '';
  String _calendarSecretIcalUrl = '';
  double _calendarWidth = 0;
  double _calendarHeight = 0;
  String _timezone = 'UTC';
  bool _loading = true;
  final _controller = TextEditingController();
  final _fullUrlController = TextEditingController();
  final _iframeHtmlController = TextEditingController();
  final _secretIcalController = TextEditingController();
  final _widthController = TextEditingController();
  final _heightController = TextEditingController();
  StreamSubscription<SyncStatus>? _syncSub;
  bool _syncSubscribed = false;
  /// true — открыта вкладка «Настройки» (по шестерёнке), false — только календарь
  bool _showSettings = false;

  static const _defaultCalendarUrl = 'https://calendar.google.com/calendar/u/0/r';
  static const _calendarSettingsUrl = 'https://calendar.google.com/calendar/u/0/r/settings';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _loadSettings();
    if (!_syncSubscribed) {
      _syncSubscribed = true;
      _syncSub = context.read<SyncService>().pullStatusStream.listen((s) {
        if (s == SyncStatus.success && mounted) _loadSettings();
      });
    }
  }

  @override
  void dispose() {
    _syncSub?.cancel();
    _controller.dispose();
    _fullUrlController.dispose();
    _iframeHtmlController.dispose();
    _secretIcalController.dispose();
    _widthController.dispose();
    _heightController.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    final repo = context.read<SettingsRepository>();
    final settings = await repo.getAll();
    var id = settings['calendarId']?.toString() ?? '';
    var fullUrl = settings['fullCalendarUrl']?.toString() ?? '';
    var embedSrc = settings['calendarEmbedSrc']?.toString() ?? '';
    var secretIcal = settings['calendarSecretIcalUrl']?.toString() ?? '';
    var w = (settings['calendarWidth'] is num) ? (settings['calendarWidth'] as num).toDouble() : 0.0;
    var h = (settings['calendarHeight'] is num) ? (settings['calendarHeight'] as num).toDouble() : 0.0;
    if (id.isEmpty && fullUrl.isEmpty) {
      id = defaultCalendarId;
      fullUrl = defaultFullCalendarUrl;
      await repo.set('calendarId', id);
      await repo.set('fullCalendarUrl', fullUrl);
    }
    if (embedSrc.isEmpty) {
      embedSrc = defaultCalendarEmbedSrc;
      w = w > 0 ? w : defaultCalendarWidth;
      h = h > 0 ? h : defaultCalendarHeight;
      await repo.set('calendarEmbedSrc', embedSrc);
      await repo.set('calendarWidth', w);
      await repo.set('calendarHeight', h);
    } else {
      if (w <= 0) w = defaultCalendarWidth;
      if (h <= 0) h = defaultCalendarHeight;
    }
    String tz = 'UTC';
    try {
      final tzInfo = await FlutterTimezone.getLocalTimezone();
      tz = tzInfo.identifier;
    } catch (_) {}
    if (mounted) {
      setState(() {
        _calendarId = id;
        _fullCalendarUrl = fullUrl;
        _calendarEmbedSrc = embedSrc;
        _calendarSecretIcalUrl = secretIcal;
        _calendarWidth = w;
        _calendarHeight = h;
        _timezone = tz;
        _controller.text = id;
        _fullUrlController.text = fullUrl;
        _secretIcalController.text = secretIcal;
        _widthController.text = w.toInt().toString();
        _heightController.text = h.toInt().toString();
        _loading = false;
      });
    }
  }

  Future<void> _saveCalendarId() async {
    final id = _controller.text.trim();
    final fullUrl = _fullUrlController.text.trim();
    final repo = context.read<SettingsRepository>();
    await repo.set('calendarId', id);
    if (fullUrl.isNotEmpty) await repo.set('fullCalendarUrl', fullUrl);
    if (mounted) setState(() {
      _calendarId = id;
      _fullCalendarUrl = fullUrl;
    });
  }

  Future<void> _saveFullCalendarUrl() async {
    final url = _fullUrlController.text.trim();
    await context.read<SettingsRepository>().set('fullCalendarUrl', url);
    if (mounted) setState(() => _fullCalendarUrl = url);
  }

  Future<void> _clearCalendarId() async {
    await context.read<SettingsRepository>().remove('calendarId');
    _controller.clear();
    if (mounted) setState(() => _calendarId = '');
  }

  String get _embedUrl {
    final id = Uri.encodeComponent(_calendarId);
    final ctz = Uri.encodeComponent(_timezone);
    return 'https://calendar.google.com/calendar/embed?src=$id&ctz=$ctz&mode=MONTH'
        '&showTitle=0&showNav=1&showDate=1&showPrint=0&showTabs=1'
        '&showCalendars=0&showTz=0&bgcolor=%23000000&color=%2322d3ee';
  }

  String get _calendarLinkUrl {
    if (_fullCalendarUrl.isNotEmpty) return _fullCalendarUrl;
    if (_calendarId.isEmpty) return _defaultCalendarUrl;
    final id = Uri.encodeComponent(_calendarId);
    return 'https://calendar.google.com/calendar/u/0/r?cid=$id';
  }

  String get _effectiveEmbedUrl =>
      _calendarEmbedSrc.isNotEmpty ? _calendarEmbedSrc : _embedUrl;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final isMobile = MediaQuery.of(context).size.width < 600;

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return SingleChildScrollView(
      padding: EdgeInsets.symmetric(
        horizontal: isMobile ? 12 : 24,
        vertical: 24,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'CHRONOLOGICAL INTERFACE',
                      style: theme.textTheme.headlineMedium?.copyWith(
                        color: primary,
                        letterSpacing: 2,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'CHRONOLOGICAL_INTERFACE_ACTIVE',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: primary.withValues(alpha: 0.5),
                        letterSpacing: 4,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
              ),
              const SectionBackgroundButtons(routeKey: 'temporal'),
              IconButton(
                icon: Icon(_showSettings ? Icons.calendar_month : Icons.settings),
                tooltip: _showSettings ? 'К календарю' : 'Настройки календаря',
                onPressed: () => setState(() => _showSettings = !_showSettings),
              ),
            ],
          ),
          const SizedBox(height: 24),

          // Контент: либо календарь, либо вкладка настроек (по шестерёнке)
          if (_showSettings) ...[
            _buildCalendarSettingsCompact(theme, primary),
          ] else ...[
            if (_calendarId.isNotEmpty || _calendarEmbedSrc.isNotEmpty) ...[
              if (isMobile) _buildMobileLink(theme, primary),
              if (!isMobile && kIsWeb) _buildDesktopCalendar(theme, primary),
              if (!isMobile && !kIsWeb)
                _buildMobileLink(theme, primary), // не-web платформа — ссылка
              const SizedBox(height: 24),
            ],
          ],
        ],
      ),
    );
  }

  /// Один блок: ID календаря, URL «Полный календарь», секретный iCal. Все поля в одной вкладке по шестерёнке.
  Widget _buildCalendarSettingsCompact(ThemeData theme, Color primary) {
    final inputBorder = OutlineInputBorder(
      borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
    );
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        border: Border.all(color: primary.withValues(alpha: 0.2)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Настройки календаря',
            style: theme.textTheme.titleMedium?.copyWith(color: primary),
          ),
          const SizedBox(height: 4),
          Text(
            'ID календаря — из Google Calendar → Настройки → Интеграция календаря. Секретный iCal нужен, чтобы Кортана видела твои события.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            'ID календаря',
            style: theme.textTheme.labelLarge?.copyWith(color: primary),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _controller,
                  decoration: InputDecoration(
                    hintText: 'your.email@gmail.com',
                    border: inputBorder,
                  ),
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: () => _saveCalendarId(),
                style: FilledButton.styleFrom(
                  backgroundColor: primary,
                  foregroundColor: Colors.black,
                ),
                child: const Text('Сохранить'),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            'URL для «Полный календарь»',
            style: theme.textTheme.labelLarge?.copyWith(color: primary),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _fullUrlController,
                  decoration: InputDecoration(
                    hintText: 'https://calendar.google.com/calendar/u/0/r',
                    border: inputBorder,
                  ),
                  maxLines: 1,
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: () async {
                  await _saveFullCalendarUrl();
                  if (mounted) {
                    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
                      const SnackBar(content: Text('URL сохранён.')),
                    );
                  }
                },
                style: FilledButton.styleFrom(
                  backgroundColor: primary,
                  foregroundColor: Colors.black,
                ),
                child: const Text('Сохранить'),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            'Секретный адрес iCal (для Кортаны)',
            style: theme.textTheme.labelLarge?.copyWith(color: primary),
          ),
          const SizedBox(height: 4),
          TextField(
            controller: _secretIcalController,
            decoration: InputDecoration(
              hintText: 'https://calendar.google.com/calendar/ical/.../basic.ics',
              border: inputBorder,
            ),
            maxLines: 1,
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              FilledButton(
                onPressed: () async {
                  final messenger = ScaffoldMessenger.maybeOf(context);
                  final v = _secretIcalController.text.trim();
                  final repo = context.read<SettingsRepository>();
                  messenger?.clearSnackBars();
                  try {
                    await repo.set('calendarSecretIcalUrl', v);
                    if (mounted) {
                      setState(() => _calendarSecretIcalUrl = v);
                      messenger?.showSnackBar(
                        SnackBar(
                          content: Text(v.isEmpty
                              ? 'Секретный iCal очищен.'
                              : 'Секретный iCal сохранён.'),
                          duration: const Duration(seconds: 2),
                        ),
                      );
                    }
                  } catch (e, _) {
                    if (mounted) {
                      messenger?.showSnackBar(
                        SnackBar(
                          content: Text('Ошибка: $e'),
                          backgroundColor: Colors.red.shade700,
                        ),
                      );
                    }
                  }
                },
                style: FilledButton.styleFrom(
                  backgroundColor: primary,
                  foregroundColor: Colors.black,
                ),
                child: const Text('Сохранить секретный iCal'),
              ),
              if (_calendarSecretIcalUrl.isNotEmpty) ...[
                const SizedBox(width: 8),
                Icon(Icons.check_circle, color: primary, size: 20),
              ],
            ],
          ),
          const SizedBox(height: 12),
          TextButton.icon(
            onPressed: () async {
              final uri = Uri.parse(_calendarSettingsUrl);
              if (await canLaunchUrl(uri)) {
                await launchUrl(uri, mode: LaunchMode.externalApplication);
              }
            },
            icon: const Icon(Icons.open_in_new, size: 16),
            label: const Text('Открыть настройки Google Calendar'),
          ),
        ],
      ),
    );
  }

  Widget _buildMobileLink(ThemeData theme, Color primary) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 48),
        child: Column(
          children: [
            Icon(Icons.calendar_month, size: 64, color: primary.withValues(alpha: 0.6)),
            const SizedBox(height: 24),
            Text(
              'Google Calendar',
              style: theme.textTheme.titleLarge?.copyWith(color: primary),
            ),
            const SizedBox(height: 8),
            Text(
              'Открой календарь в браузере',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
              ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: () async {
                final uri = Uri.parse(_calendarLinkUrl);
                if (await canLaunchUrl(uri)) {
                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                }
              },
              icon: const Icon(Icons.open_in_new),
              label: const Text('Открыть Google Calendar'),
              style: FilledButton.styleFrom(
                backgroundColor: primary,
                foregroundColor: Colors.black,
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDesktopCalendar(ThemeData theme, Color primary) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          width: _calendarWidth > 0 ? _calendarWidth : null,
          height: _calendarHeight > 0 ? _calendarHeight : MediaQuery.of(context).size.height * 0.7,
          decoration: BoxDecoration(
            border: Border.all(color: primary.withValues(alpha: 0.3)),
            borderRadius: BorderRadius.circular(8),
          ),
          clipBehavior: Clip.antiAlias,
          child: buildCalendarIframe(_effectiveEmbedUrl),
        ),
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            IconButton(
              onPressed: () => setState(() => _showSettings = true),
              icon: const Icon(Icons.settings),
              tooltip: 'Настройки календаря',
            ),
            OutlinedButton(
              onPressed: () => _clearCalendarId(),
              child: const Text('Сменить календарь'),
            ),
            const SizedBox(width: 12),
            FilledButton.icon(
              onPressed: () async {
                final uri = Uri.parse(_calendarLinkUrl);
                if (await canLaunchUrl(uri)) {
                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                }
              },
              icon: const Icon(Icons.open_in_new, size: 18),
              label: const Text('Полный календарь'),
              style: FilledButton.styleFrom(
                backgroundColor: primary,
                foregroundColor: Colors.black,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
