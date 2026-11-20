import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../config/api_keys.dart';
import '../../repositories/settings_repository.dart';
import '../../services/ai_models_service.dart';
import '../../services/memory_sync_service.dart';
import '../../services/tts_service.dart';

/// Bottom sheet с настройками AI Core
class AiSettingsSheet extends StatefulWidget {
  final VoidCallback? onSaved;

  const AiSettingsSheet({super.key, this.onSaved});

  @override
  State<AiSettingsSheet> createState() => _AiSettingsSheetState();
}

class _AiSettingsSheetState extends State<AiSettingsSheet> {
  late TextEditingController _cortanaName;
  late TextEditingController _apiKey;
  late TextEditingController _aiModel;
  late TextEditingController _customEndpoint;
  late TextEditingController _systemPrompt;
  late TextEditingController _memoryApiUrl;
  late TextEditingController _memoryApiPassword;
  late TextEditingController _memoryLocalPath;
  late TextEditingController _memoryFolder;
  late TextEditingController _searchInstanceUrl;
  late TextEditingController _tavilyApiKey;

  String _aiProvider = 'polza';
  String _chatPeriodFilter = 'all';
  bool _autoSpeakResponse = false;
  bool _usePiperOnWeb = false;
  bool _loading = true;
  List<String> _availableModels = [];
  bool _loadingModels = false;
  Timer? _debounceTimer;
  List<Voice> _voices = [];
  String _selectedVoiceId = '';
  double _ttsPitch = TtsService.defaultPitch;
  double _ttsRate = TtsService.defaultRate;
  double _ttsIntonation = 0.5;
  bool _syncing = false;
  bool _testingVoice = false;

  String _normalizeMemoryApiUrl(String url) {
    var normalized = url.trim();
    if (normalized.isEmpty) return normalized;
    if (kIsWeb) {
      normalized = normalized
          .replaceFirst('http://sputnik.nighttech.ru:83', 'https://sputnik.nighttech.ru')
          .replaceFirst('http://sputnik.nighttech.ru', 'https://sputnik.nighttech.ru');
    }
    if (normalized.endsWith('/')) normalized = normalized.substring(0, normalized.length - 1);
    return normalized;
  }

  static const String _voiceTestPhrase =
      'Приветствую тебя на корабле «Вперед к Рассвету!» Прошу на мост!';

  @override
  void initState() {
    super.initState();
    _cortanaName = TextEditingController();
    _apiKey = TextEditingController();
    _aiModel = TextEditingController();
    _customEndpoint = TextEditingController();
    _systemPrompt = TextEditingController();
    _memoryApiUrl = TextEditingController();
    _memoryApiPassword = TextEditingController();
    _memoryLocalPath = TextEditingController();
    _memoryFolder = TextEditingController();
    _searchInstanceUrl = TextEditingController();
    _tavilyApiKey = TextEditingController();
    _loadSettings();
  }

  @override
  void dispose() {
    _debounceTimer?.cancel();
    _cortanaName.dispose();
    _apiKey.dispose();
    _aiModel.dispose();
    _customEndpoint.dispose();
    _systemPrompt.dispose();
    _memoryApiUrl.dispose();
    _memoryApiPassword.dispose();
    _memoryLocalPath.dispose();
    _memoryFolder.dispose();
    _searchInstanceUrl.dispose();
    _tavilyApiKey.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    final settings = context.read<SettingsRepository>();
    _cortanaName.text = await settings.get<String>('cortanaName') ?? 'Cortana';
    _aiProvider = await settings.get<String>('aiProvider') ?? 'polza';
    _chatPeriodFilter = await settings.get<String>('chatPeriodFilter') ?? 'all';
    _apiKey.text = await settings.get<String>('apiKeyText') ?? defaultApiKey;
    _aiModel.text = await settings.get<String>('aiModel') ?? '';
    _customEndpoint.text = await settings.get<String>('customApiEndpoint') ?? '';
    _systemPrompt.text = await settings.get<String>('systemPrompt') ??
        'Ты персональный лайф-коуч и ассистент. Ты помогаешь пользователю достигать целей, поддерживаешь привычки и мотивируешь. Отвечай по-дружески, мотивирующе и конструктивно. Используй данные из контекста для персонализированных советов.';
    final storedMemoryApiUrl = await settings.get<String>('memoryApiUrl') ?? defaultMemoryApiUrl;
    _memoryApiUrl.text = _normalizeMemoryApiUrl(storedMemoryApiUrl);
    _memoryApiPassword.text = await settings.get<String>('memoryApiPassword') ?? '';
    _memoryLocalPath.text = await settings.get<String>('memoryLocalPath') ?? '';
    _memoryFolder.text = await settings.get<String>('memoryFolder') ?? 'Алик';
    _searchInstanceUrl.text = await settings.get<String>('searchInstanceUrl') ?? '';
    _tavilyApiKey.text = await settings.get<String>('tavilyApiKey') ?? defaultTavilyApiKey;
    _autoSpeakResponse = await settings.get<bool>('autoSpeakResponse') ?? true;
    _usePiperOnWeb = await settings.get<bool>('usePiperOnWeb') ?? true;
    _selectedVoiceId = await settings.get<String>('ttsVoiceId') ?? 'piper_irina';
    final pitchRaw = await settings.get<num>('ttsPitch');
    _ttsPitch = (pitchRaw?.toDouble() ?? TtsService.defaultPitch).clamp(0.5, 2.0);
    final rateRaw = await settings.get<num>('ttsRate');
    _ttsRate = (rateRaw?.toDouble() ?? TtsService.defaultRate).clamp(0.5, 2.0);

    if (mounted) {
      setState(() => _loading = false);
      _fetchModelsIfPossible();
      _loadVoices();
    }
  }

  Future<void> _testVoice() async {
    if (_testingVoice) return;
    setState(() => _testingVoice = true);
    try {
      final tts = context.read<TtsService>();
      await tts.setVoice(_selectedVoiceId);
      await tts.setPitch(_ttsPitch);
      await tts.setRate(_ttsRate);
      await tts.speak(_voiceTestPhrase);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка теста: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _testingVoice = false);
    }
  }

  Future<void> _loadVoices() async {
    try {
      final voices = await context.read<TtsService>().getVoices();
      if (mounted) setState(() => _voices = voices);
    } catch (_) {}
  }

  Future<void> _syncCloudToLocal() async {
    final apiUrl = _memoryApiUrl.text.trim();
    final localPath = _memoryLocalPath.text.trim();
    if (apiUrl.isEmpty || localPath.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Укажите Memory API URL и локальный путь')),
        );
      }
      return;
    }
    if (!mounted) return;
    setState(() => _syncing = true);
    try {
      final count = await MemorySyncService.syncCloudToLocal(
        apiUrl: apiUrl,
        apiPassword: _memoryApiPassword.text.trim().isEmpty ? null : _memoryApiPassword.text,
        localPath: localPath,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(count > 0 ? 'Синхронизировано $count сессий с облака' : 'Нет сессий для синхронизации')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  bool get _canFetchModels =>
      _apiKey.text.trim().length > 20 &&
      (_aiProvider == 'openai' || _aiProvider == 'google' || _aiProvider == 'polza');

  Future<void> _fetchModelsIfPossible() async {
    if (!_canFetchModels) {
      if (mounted) setState(() => _availableModels = []);
      return;
    }
    _debounceTimer?.cancel();
    _debounceTimer = Timer(const Duration(milliseconds: 500), () async {
      if (!mounted) return;
      setState(() => _loadingModels = true);
      try {
        List<String> models;
        if (_aiProvider == 'openai' || _aiProvider == 'polza') {
          models = await AiModelsService.fetchOpenAIModels(_apiKey.text.trim(), baseUrl: _aiProvider == 'polza' ? 'https://api.polza.ai/api/v1' : null);
        } else if (_aiProvider == 'google') {
          models = await AiModelsService.fetchGoogleModels(_apiKey.text.trim());
        } else {
          models = [];
        }
        if (mounted) {
          setState(() {
            _availableModels = models;
            _loadingModels = false;
          });
        }
      } catch (e) {
        if (mounted) {
          setState(() {
            _availableModels = [];
            _loadingModels = false;
          });
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Не удалось загрузить модели: $e')),
          );
        }
      }
    });
  }

  Future<void> _loadModels() async {
    if (!_canFetchModels) return;
    setState(() => _loadingModels = true);
    try {
      List<String> models;
      if (_aiProvider == 'openai' || _aiProvider == 'polza') {
        models = await AiModelsService.fetchOpenAIModels(_apiKey.text.trim(), baseUrl: _aiProvider == 'polza' ? 'https://api.polza.ai/api/v1' : null);
      } else if (_aiProvider == 'google') {
        models = await AiModelsService.fetchGoogleModels(_apiKey.text.trim());
      } else {
        models = [];
      }
      if (mounted) {
        setState(() {
          _availableModels = models;
          _loadingModels = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Загружено моделей: ${models.length}')),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _loadingModels = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Ошибка: $e')),
        );
      }
    }
  }

  Future<void> _save() async {
    final settings = context.read<SettingsRepository>();
    await settings.set('cortanaName', _cortanaName.text.trim().isEmpty ? 'Cortana' : _cortanaName.text.trim());
    await settings.set('aiProvider', _aiProvider);
    await settings.set('chatPeriodFilter', _chatPeriodFilter);
    await settings.set('apiKeyText', _apiKey.text);
    await settings.set('aiModel', _aiModel.text.trim());
    await settings.set('customApiEndpoint', _customEndpoint.text.trim());
    await settings.set('systemPrompt', _systemPrompt.text.trim());
    await settings.set('memoryApiUrl', _normalizeMemoryApiUrl(_memoryApiUrl.text.trim()));
    await settings.set('memoryApiPassword', _memoryApiPassword.text);
    await settings.set('memoryLocalPath', _memoryLocalPath.text.trim());
    await settings.set('memoryFolder', _memoryFolder.text.trim().isEmpty ? 'Алик' : _memoryFolder.text.trim());
    await settings.set('searchInstanceUrl', _searchInstanceUrl.text.trim());
    await settings.set('tavilyApiKey', _tavilyApiKey.text.trim());
    await settings.set('autoSpeakResponse', _autoSpeakResponse);
    await settings.set('usePiperOnWeb', _usePiperOnWeb);
    await settings.set('ttsVoiceId', _selectedVoiceId);
    await settings.set('ttsPitch', _ttsPitch);
    await settings.set('ttsRate', _ttsRate);
    await settings.set('ttsIntonation', _ttsIntonation);
    await context.read<TtsService>().setPitch(_ttsPitch);
    await context.read<TtsService>().setRate(_ttsRate);
    if (kIsWeb) {
      await context.read<TtsService>().init(usePiperOnWeb: _usePiperOnWeb);
    }
    if (_selectedVoiceId.isNotEmpty) {
      await context.read<TtsService>().setVoice(_selectedVoiceId);
    }

    if (mounted) {
      Navigator.pop(context);
      widget.onSaved?.call();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Настройки сохранены')),
      );
    }
  }

  Future<void> _saveChatPeriodFilterOnly(String period) async {
    final settings = context.read<SettingsRepository>();
    await settings.set('chatPeriodFilter', period);
    widget.onSaved?.call();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;

    if (_loading) {
      return Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: theme.scaffoldBackgroundColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
        ),
        child: const Center(child: CircularProgressIndicator()),
      );
    }

    final screenWidth = MediaQuery.of(context).size.width;
    final isNarrow = screenWidth < 400;
    final horizontalPadding = isNarrow ? 12.0 : 24.0;

    return Container(
      constraints: BoxConstraints(maxWidth: screenWidth),
      padding: EdgeInsets.only(
        left: horizontalPadding,
        right: horizontalPadding,
        top: 24,
        bottom: MediaQuery.of(context).padding.bottom + 24,
      ),
      decoration: BoxDecoration(
        color: theme.scaffoldBackgroundColor,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
      ),
      child: SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: screenWidth - horizontalPadding * 2),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      'Настройки Cortana',
                      style: theme.textTheme.titleLarge?.copyWith(color: primary),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  IconButton(
                    onPressed: () {
                      Navigator.pop(context);
                    },
                    icon: const Icon(Icons.close),
                  ),
              ],
            ),
            const SizedBox(height: 16),

            _label('Имя ассистента'),
            TextField(
              controller: _cortanaName,
              decoration: const InputDecoration(hintText: 'Cortana'),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 12),
            _label('Показывать сообщения чата'),
            DropdownButtonFormField<String>(
              value: _chatPeriodFilter,
              dropdownColor: const Color(0xFF1a1a1a),
              decoration: InputDecoration(
                border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
              ),
              items: const [
                DropdownMenuItem(value: 'day', child: Text('За день (сегодня)')),
                DropdownMenuItem(value: 'week', child: Text('За неделю')),
                DropdownMenuItem(value: 'month', child: Text('За месяц')),
                DropdownMenuItem(value: 'all', child: Text('Все')),
              ],
              onChanged: (v) {
                final selected = v ?? 'all';
                setState(() => _chatPeriodFilter = selected);
                unawaited(_saveChatPeriodFilterOnly(selected));
              },
            ),
            const SizedBox(height: 12),

            _label('AI Провайдер'),
            DropdownButtonFormField<String>(
              value: _aiProvider,
              dropdownColor: const Color(0xFF1a1a1a),
              decoration: InputDecoration(
                border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
              ),
              items: const [
                DropdownMenuItem(value: 'polza', child: Text('Polza.ai (агрегатор)')),
                DropdownMenuItem(value: 'openai', child: Text('OpenAI (GPT)')),
                DropdownMenuItem(value: 'anthropic', child: Text('Anthropic (Claude)')),
                DropdownMenuItem(value: 'google', child: Text('Google (Gemini)')),
                DropdownMenuItem(value: 'deepseek', child: Text('DeepSeek')),
                DropdownMenuItem(value: 'custom', child: Text('Custom API')),
              ],
              onChanged: (v) {
                setState(() {
                  _aiProvider = v ?? 'polza';
                  _availableModels = [];
                });
                _fetchModelsIfPossible();
              },
            ),
            if (_aiProvider == 'google')
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  'Google Search включён — доступ к актуальной информации (погода, новости)',
                  style: TextStyle(fontSize: 11, color: Colors.grey[500]),
                ),
              ),
            const SizedBox(height: 12),

            _label('API Key (AI провайдер)'),
            TextField(
              controller: _apiKey,
              obscureText: true,
              decoration: InputDecoration(
                hintText: switch (_aiProvider) {
                'polza' => 'Ключ из polza.ai/dashboard/api-keys',
                'anthropic' => 'sk-ant-...',
                'deepseek' => 'sk-...',
                _ => 'sk-...',
              },
              ),
              style: const TextStyle(color: Colors.white70),
              onChanged: (_) => _fetchModelsIfPossible(),
            ),
            const SizedBox(height: 12),

            _label('Tavily API Key (веб-поиск)'),
            TextField(
              controller: _tavilyApiKey,
              obscureText: true,
              decoration: const InputDecoration(
                hintText: 'Ключ от tavily.com — приоритет над SearXNG',
              ),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 8),
            _label('URL инстанса SearXNG (если Tavily не задан)'),
            TextField(
              controller: _searchInstanceUrl,
              decoration: const InputDecoration(
                hintText: 'https://baresearch.org — пусто = по умолчанию',
              ),
              style: const TextStyle(color: Colors.white70),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                'Бесплатно. Список инстансов: searx.space',
                style: TextStyle(fontSize: 11, color: Colors.grey[500]),
              ),
            ),
            const SizedBox(height: 12),

            _label('Модель (опционально)'),
            _buildModelSelector(primary),
            if (_aiProvider == 'custom') ...[
              const SizedBox(height: 12),
              _label('Custom API Endpoint'),
              TextField(
                controller: _customEndpoint,
                decoration: const InputDecoration(
                  hintText: 'https://your-api.com/v1/chat/completions',
                ),
                style: const TextStyle(color: Colors.white70),
              ),
            ],
            const SizedBox(height: 12),

            _label('System Prompt'),
            TextField(
              controller: _systemPrompt,
              maxLines: 4,
              decoration: const InputDecoration(
                hintText: 'Базовые инструкции для AI...',
                alignLabelWithHint: true,
              ),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 16),

            Text(
              'Голос',
              style: theme.textTheme.titleSmall?.copyWith(color: primary),
            ),
            const SizedBox(height: 8),
            _label('Голос для озвучивания ответов'),
            DropdownButtonFormField<String>(
              value: _selectedVoiceId.isNotEmpty && _voices.any((v) => v.id == _selectedVoiceId)
                  ? _selectedVoiceId
                  : '',
              dropdownColor: const Color(0xFF1a1a1a),
              decoration: InputDecoration(
                hintText: 'Системный по умолчанию',
                border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
              ),
              items: [
                const DropdownMenuItem(value: 'piper_irina', child: Text('Cortana (Piper) — твой голос')),
                const DropdownMenuItem(value: '', child: Text('Системный по умолчанию')),
                ..._voices.where((v) => v.id != 'piper_irina').map((v) => DropdownMenuItem(value: v.id, child: Text('${v.name} (${v.locale})'))),
              ],
              onChanged: (v) => setState(() => _selectedVoiceId = v ?? ''),
            ),
            _label('Высота тона (0.5 — ниже, 2.0 — выше)'),
            Slider(
              value: _ttsPitch,
              min: 0.5,
              max: 2.0,
              divisions: 15,
              label: _ttsPitch.toStringAsFixed(1),
              activeColor: primary,
              onChanged: (v) => setState(() => _ttsPitch = v),
            ),
            _label('Скорость речи (0.5 — медленнее, 2.0 — быстрее)'),
            Slider(
              value: _ttsRate,
              min: 0.5,
              max: 2.0,
              divisions: 15,
              label: _ttsRate.toStringAsFixed(1),
              activeColor: primary,
              onChanged: (v) => setState(() => _ttsRate = v),
            ),
            _label('Интонация / выразительность (0 — нейтрально, 1 — выразительно)'),
            Slider(
              value: _ttsIntonation,
              min: 0.0,
              max: 1.0,
              divisions: 10,
              label: _ttsIntonation.toStringAsFixed(1),
              activeColor: primary,
              onChanged: (v) => setState(() => _ttsIntonation = v),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(
                'Применяются к Piper и системному TTS. По умолчанию высота ${TtsService.defaultPitch} и скорость ${TtsService.defaultRate} — более женственное звучание.',
                style: TextStyle(fontSize: 10, color: Colors.grey[500]),
              ),
            ),
            OutlinedButton.icon(
              onPressed: _testingVoice
                  ? null
                  : () => _testVoice(),
              icon: _testingVoice
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.volume_up),
              label: Text(_testingVoice ? 'Озвучиваю...' : 'Тест голоса'),
              style: OutlinedButton.styleFrom(foregroundColor: primary),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                'Приветствую тебя на корабле "Вперед к Рассвету!" Прошу на мост!',
                style: TextStyle(fontSize: 10, color: Colors.grey[600]),
              ),
            ),
            SwitchListTile(
              title: const Text('Озвучивать ответы AI автоматически'),
              value: _autoSpeakResponse,
              onChanged: (v) => setState(() => _autoSpeakResponse = v),
              activeThumbColor: primary,
            ),
            if (kIsWeb) ...[
              SwitchListTile(
                title: const Text('Piper (голос Cortana) на Web'),
                subtitle: const Text('Может вызывать задержки и подвисания'),
                value: _usePiperOnWeb,
                onChanged: (v) => setState(() => _usePiperOnWeb = v),
                activeThumbColor: primary,
              ),
            ],
            const SizedBox(height: 16),

            Text(
              'Память',
              style: theme.textTheme.titleSmall?.copyWith(color: primary),
            ),
            const SizedBox(height: 8),
            _label('Memory API URL'),
            TextField(
              controller: _memoryApiUrl,
              decoration: const InputDecoration(
                hintText: 'https://cortana-api.example.com',
              ),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 8),
            _label('Пароль (если нужен)'),
            TextField(
              controller: _memoryApiPassword,
              obscureText: true,
              decoration: const InputDecoration(hintText: 'x-api-password'),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 12),
            _label('Путь к папке памяти (локально)'),
            TextField(
              controller: _memoryLocalPath,
              decoration: const InputDecoration(
                hintText: 'C:\\Users\\...\\memory или /home/.../memory',
              ),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 8),
            _label('Папка для сохранения сессий (например Алик, цели, разное)'),
            TextField(
              controller: _memoryFolder,
              decoration: const InputDecoration(hintText: 'Алик'),
              style: const TextStyle(color: Colors.white70),
            ),
            const SizedBox(height: 4),
            Text(
              'Память по папкам: Кортана подгружает папку только по запросу [ПАМЯТЬ:имя]. Сохранение — в выбранную папку через 10 мин без активности.',
              style: TextStyle(fontSize: 10, color: Colors.grey[500]),
            ),
            if (!kIsWeb) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _syncing
                    ? null
                    : () => _syncCloudToLocal(),
                icon: _syncing
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.cloud_download),
                label: Text(_syncing ? 'Синхронизация...' : 'Скачать память с облака на диск'),
                style: OutlinedButton.styleFrom(foregroundColor: primary),
              ),
            ],
            const SizedBox(height: 24),

            FilledButton(
              onPressed: _save,
              style: FilledButton.styleFrom(
                backgroundColor: primary,
                foregroundColor: Colors.black,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              child: const Text('Сохранить'),
            ),
          ],
        ),
        ),
      ),
    );
  }

  Widget _buildModelSelector(Color primary) {
    if (_aiProvider == 'anthropic') {
      final current = _aiModel.text.trim();
      final value = AiModelsService.anthropicModels.contains(current) ? current : '';
      return DropdownButtonFormField<String>(
        value: value,
        dropdownColor: const Color(0xFF1a1a1a),
        decoration: InputDecoration(
          hintText: 'По умолчанию: claude-3-5-sonnet',
          border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
        ),
        items: [
          const DropdownMenuItem(value: '', child: Text('По умолчанию')),
          ...AiModelsService.anthropicModels.map((m) => DropdownMenuItem(value: m, child: Text(m))),
        ],
        onChanged: (v) => setState(() => _aiModel.text = v ?? ''),
      );
    }
    if (_aiProvider == 'deepseek') {
      final current = _aiModel.text.trim();
      final value = AiModelsService.deepseekModels.contains(current) ? current : '';
      return DropdownButtonFormField<String>(
        value: value,
        dropdownColor: const Color(0xFF1a1a1a),
        decoration: InputDecoration(
          hintText: 'По умолчанию: deepseek-chat',
          border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
        ),
        items: [
          const DropdownMenuItem(value: '', child: Text('По умолчанию')),
          ...AiModelsService.deepseekModels.map((m) => DropdownMenuItem(value: m, child: Text(m))),
        ],
        onChanged: (v) => setState(() => _aiModel.text = v ?? ''),
      );
    }
    if (_aiProvider == 'polza') {
      final list = _availableModels.isNotEmpty ? _availableModels : AiModelsService.polzaModels;
      final current = _aiModel.text.trim();
      final value = list.contains(current) ? current : '';
      return DropdownButtonFormField<String>(
        value: value,
        dropdownColor: const Color(0xFF1a1a1a),
        decoration: InputDecoration(
          hintText: 'По умолчанию: gpt-4o-mini',
          helperText: _availableModels.isEmpty ? 'Или нажми ⟳ после ввода ключа — загрузятся все модели' : null,
          border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
        ),
        items: [
          const DropdownMenuItem(value: '', child: Text('По умолчанию (gpt-4o-mini)')),
          ...list.map((m) => DropdownMenuItem(value: m, child: Text(m))),
        ],
        onChanged: (v) => setState(() => _aiModel.text = v ?? ''),
      );
    }
    if (_availableModels.isNotEmpty) {
      final current = _aiModel.text.trim();
      final value = _availableModels.contains(current) ? current : '';
      return DropdownButtonFormField<String>(
        value: value,
        dropdownColor: const Color(0xFF1a1a1a),
        decoration: InputDecoration(
          border: OutlineInputBorder(borderSide: BorderSide(color: primary.withValues(alpha: 0.3))),
        ),
        items: [
          const DropdownMenuItem(value: '', child: Text('По умолчанию')),
          ..._availableModels.map((m) => DropdownMenuItem(value: m, child: Text(m))),
        ],
        onChanged: (v) => setState(() => _aiModel.text = v ?? ''),
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: TextField(
            controller: _aiModel,
            decoration: InputDecoration(
              hintText: 'Пусто = модель по умолчанию',
              helperText: switch (_aiProvider) {
                'openai' || 'google' || 'polza' => 'Введи API ключ — модели загрузятся автоматически',
                'deepseek' => 'По умолчанию: deepseek-chat',
                _ => 'По умолчанию: gpt-4o-mini',
              },
            ),
            style: const TextStyle(color: Colors.white70),
          ),
        ),
        if (_canFetchModels)
          Padding(
            padding: const EdgeInsets.only(left: 8),
            child: IconButton(
              onPressed: _loadingModels ? null : _loadModels,
              icon: _loadingModels
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.refresh),
              tooltip: 'Загрузить список моделей',
            ),
          ),
      ],
    );
  }

  Widget _label(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 10,
          color: Colors.grey[500],
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }
}
