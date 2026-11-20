import 'dart:async';

import 'package:flutter/foundation.dart' show debugPrint, kIsWeb;
import 'package:flutter_tts/flutter_tts.dart';

import '../utils/tts_sentence_splitter.dart';
import '../utils/tts_text_sanitizer.dart';
import 'piper_tts_service.dart';

/// Сервис озвучивания. Piper (голос Cortana) на Windows/Android; на Web — опционально (может лагать).
class TtsService {
  /// Дефолт высоты тона для более женственного звучания (1.0 = нейтрально).
  static const double defaultPitch = 1.1;
  /// Дефолт скорости речи (1.0 = нейтрально; чуть ниже — спокойнее).
  static const double defaultRate = 0.95;

  final FlutterTts _tts = FlutterTts();
  PiperTtsService? _piper;
  bool _initialized = false;
  bool _usePiper = true;
  bool _usePiperOnWeb = false;

  Future<void> init({bool? usePiperOnWeb}) async {
    if (usePiperOnWeb != null) {
      if (kIsWeb && _initialized && usePiperOnWeb != _usePiperOnWeb) {
        _piper?.dispose();
        _piper = null;
        _initialized = false;
      }
      _usePiperOnWeb = usePiperOnWeb;
    }
    if (_initialized) return;
    if (kIsWeb) {
      if (!_usePiperOnWeb) {
        _piper = null;
        _usePiper = false;
      } else {
        _piper = PiperTtsService();
        final available = await _piper!.isAvailable;
        if (available) {
          try {
            await _piper!.init();
            _usePiper = true;
            if (kIsWeb) {
              debugPrint('[TTS] Piper Web: инициализирован');
              unawaited(_piper!.warmup());
            }
          } catch (e) {
            _usePiper = false;
            debugPrint('[TTS] Piper Web: ошибка инициализации — $e');
          }
        } else {
          _usePiper = false;
        }
      }
      await _tts.setLanguage('ru-RU');
    } else {
      _piper = PiperTtsService();
      final available = await _piper!.isAvailable;
      if (available) {
        try {
          await _piper!.init();
          _usePiper = true;
        } catch (_) {
          _usePiper = false;
        }
      } else {
        _usePiper = false;
      }
      await _tts.setLanguage('ru-RU');
      await _tts.setSpeechRate((_rate - 0.5) / 1.5);
      await _tts.setVolume(1.0);
      await _tts.setPitch(_pitch);
    }
    _initialized = true;
  }

  /// Предзагрузка Piper при заходе в AI Core — сессия готова к speak() без задержки.
  void warmupPiper() {
    if (kIsWeb && _usePiperOnWeb && _piper != null) {
      unawaited(_piper!.warmup());
    }
  }

  /// Список доступных голосов (для flutter_tts)
  Future<List<Voice>> getVoices() async {
    await init();
    if (_usePiper) {
      return [const Voice(id: 'piper_irina', name: 'Cortana (Piper)', locale: 'ru-RU')];
    }
    final voices = await _tts.getVoices;
    if (voices == null) return [];
    final result = <Voice>[];
    for (final v in voices) {
      final m = v is Map ? Map<String, dynamic>.from(v) : null;
      if (m == null) continue;
      final name = m['name']?.toString() ?? '';
      final locale = m['locale']?.toString() ?? '';
      if (name.isNotEmpty) result.add(Voice(id: name, name: name, locale: locale));
    }
    return result;
  }

  bool _preferPiper = true;
  double _pitch = defaultPitch;
  double _rate = defaultRate;

  /// Установить высоту тона (0.5–2.0). Применяется к Piper и Web-голосам.
  Future<void> setPitch(double pitch) async {
    _pitch = pitch.clamp(0.5, 2.0);
    if (_preferPiper && _usePiper && _piper != null) {
      await _piper!.setPitch(_pitch);
    } else {
      await _tts.setPitch(_pitch);
    }
  }

  /// Установить скорость речи (0.5–2.0). Применяется к Piper и Web-голосам.
  Future<void> setRate(double rate) async {
    _rate = rate.clamp(0.5, 2.0);
    if (_preferPiper && _usePiper && _piper != null) {
      await _piper!.setRate(_rate);
    } else {
      await _tts.setSpeechRate((_rate - 0.5) / 1.5);
    }
  }

  /// Установить голос (piper_irina или пусто = Cortana/Piper, иначе системный)
  Future<void> setVoice(String voiceId) async {
    await init();
    _preferPiper = voiceId.isEmpty || voiceId == 'piper_irina';
    if (voiceId.isEmpty || voiceId == 'piper_irina') {
      await setPitch(_pitch);
      await setRate(_rate);
      return;
    }
    await _tts.setVoice({'name': voiceId, 'locale': voiceId.contains('-') ? voiceId.split('-').take(2).join('-') : 'ru-RU'});
    await setPitch(_pitch);
  }

  /// Озвучить текст — Piper на desktop (если выбран), flutter_tts на Web.
  /// Текст санитизируется; для Piper используется чанковая озвучка (конвейер по фразам), без блокировки UI.
  Future<void> speak(String text) async {
    final sanitized = TtsTextSanitizer.sanitizeForTts(text);
    if (sanitized.isEmpty) return;
    await init();
    await _tts.stop();
    if (_preferPiper && _usePiper && _piper != null) {
      final phrases = TtsSentenceSplitter.splitIntoPhrases(sanitized);
      if (phrases.isEmpty) return;
      if (phrases.length == 1) {
        try {
          await _piper!.speak(phrases.single).timeout(const Duration(seconds: 90));
        } catch (e) {
          debugPrint('[TTS] Piper speak error: $e');
          rethrow;
        }
        return;
      }
      try {
        unawaited(_piper!.speakChunked(phrases).timeout(const Duration(minutes: 5)));
      } catch (e) {
        debugPrint('[TTS] Piper speakChunked error: $e');
        rethrow;
      }
    } else {
      if (kIsWeb && _preferPiper) {
        debugPrint('[TTS] Piper Web: используется браузерный голос (usePiper=$_usePiper, piper=${_piper != null})');
      }
      await _tts.speak(sanitized);
    }
  }

  /// Потоковая озвучка: накапливает весь ответ и озвучивает одним вызовом.
  /// Одно сообщение Кортаны = один чанк, без пауз между предложениями.
  Future<void> speakStream(Stream<String> chunkStream) async {
    final buffer = StringBuffer();
    await for (final chunk in chunkStream) {
      buffer.write(chunk);
    }
    final raw = buffer.toString().trim();
    if (raw.isNotEmpty) {
      await speak(raw);
    }
  }

  /// Остановить озвучивание
  Future<void> stop() async {
    await _piper?.stop();
    await _tts.stop();
  }

  /// Очистить
  void dispose() {
    _piper?.dispose();
    _tts.stop();
  }
}

class Voice {
  final String id;
  final String name;
  final String locale;

  const Voice({required this.id, required this.name, required this.locale});
}
