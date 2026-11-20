import 'dart:io';

import 'package:flutter/foundation.dart' show debugPrint;
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:piper_tts_plugin/piper_tts_plugin.dart';

/// Piper TTS — голос Cortana из assets. Windows и Android.
class PiperTtsService {
  static const _modelAsset = 'assets/voices/piper/ru_RU-irina-medium.onnx';
  static const _configAsset = 'assets/voices/piper/ru_RU-irina-medium.onnx.json';

  final PiperTtsPlugin _piper = PiperTtsPlugin();
  final AudioPlayer _player = AudioPlayer();
  bool _loaded = false;
  double _pitch = 1.1;
  double _rate = 0.95;
  String? _modelPath;
  String? _configPath;
  bool _chunkedStopRequested = false;

  Future<bool> get isAvailable async =>
      Platform.isWindows || Platform.isAndroid;

  Future<void> warmup() async {}

  /// Высота тона (0.5–2.0). Применяется при воспроизведении через [AudioPlayer.setPitch].
  Future<void> setPitch(double pitch) async {
    _pitch = pitch.clamp(0.5, 2.0);
  }

  Future<void> setRate(double rate) async {
    _rate = rate.clamp(0.5, 2.0);
  }

  Future<void> init() async {
    if (_loaded) return;
    try {
      await _extractAssets();
      if (_modelPath != null && _configPath != null) {
        await _piper.loadViaPath(modelPath: _modelPath!, configPath: _configPath!);
        _loaded = _piper.isLoaded;
      }
    } catch (_) {
      _loaded = false;
    }
  }

  Future<void> _extractAssets() async {
    final dir = await getApplicationDocumentsDirectory();
    final piperDir = Directory('${dir.path}/piper_voice');
    if (!await piperDir.exists()) await piperDir.create(recursive: true);

    final modelFile = File('${piperDir.path}/ru_RU-irina-medium.onnx');
    final configFile = File('${piperDir.path}/ru_RU-irina-medium.onnx.json');

    if (!await modelFile.exists()) {
      final bytes = await rootBundle.load(_modelAsset);
      await modelFile.writeAsBytes(bytes.buffer.asUint8List());
    }
    if (!await configFile.exists()) {
      final bytes = await rootBundle.load(_configAsset);
      await configFile.writeAsBytes(bytes.buffer.asUint8List());
    }

    _modelPath = modelFile.path;
    _configPath = configFile.path;
  }

  Future<void> speak(String text) async {
    if (text.trim().isEmpty) return;
    if (!_loaded) await init();
    if (!_piper.isLoaded) return;

    try {
      final dir = await getTemporaryDirectory();
      final outPath = '${dir.path}/cortana_speech_${DateTime.now().millisecondsSinceEpoch}.wav';
      final outFile = File(outPath);
      await _piper.synthesizeToFile(text: text.trim(), outputPath: outPath);
      if (await outFile.exists()) {
        await _player.setFilePath(outPath);
        await _player.setPitch(_pitch);
        await _player.setSpeed(_rate);
        await _player.play();
        await _player.processingStateStream.firstWhere(
          (s) => s == ProcessingState.completed || s == ProcessingState.idle,
        );
        await outFile.delete();
      }
    } catch (_) {}
  }

  /// Конвейер: синтез фраз в WAV, очередь в [ConcatenatingAudioSource] для gapless-воспроизведения.
  /// Синтез N+1 запускается параллельно воспроизведению N (два слота), чтобы минимизировать паузы между фразами.
  Future<void> speakChunked(List<String> phrases) async {
    if (phrases.isEmpty) return;
    _chunkedStopRequested = false;
    if (!_loaded) await init();
    if (!_piper.isLoaded) return;

    final dir = await getTemporaryDirectory();
    final pathsToDelete = <String>[];
    final queue = ConcatenatingAudioSource(children: []);
    await _player.setAudioSource(queue);

    Future<String?> _synthToPath(int index) async {
      if (_chunkedStopRequested || index >= phrases.length) return null;
      final phrase = phrases[index].trim();
      if (phrase.isEmpty) return null;
      try {
        final outPath = '${dir.path}/cortana_chunk_${DateTime.now().millisecondsSinceEpoch}_$index.wav';
        await _piper.synthesizeToFile(text: phrase, outputPath: outPath);
        if (_chunkedStopRequested) return null;
        if (await File(outPath).exists()) return outPath;
      } catch (e) {
        debugPrint('[TTS] Piper chunk $index error: $e');
      }
      return null;
    }

    try {
      if (phrases.length == 1) {
        final path = await _synthToPath(0);
        if (path == null || _chunkedStopRequested) return;
        pathsToDelete.add(path);
        await queue.add(AudioSource.file(path));
        await _player.setPitch(_pitch);
        await _player.setSpeed(_rate);
        await _player.play();
      } else {
        // Два слота: синтез i и i+1 идут параллельно, добавляем по порядку — меньше пауз между фразами.
        Future<String?> slotA = _synthToPath(0);
        Future<String?> slotB = _synthToPath(1);
        for (var i = 0; i < phrases.length && !_chunkedStopRequested; i++) {
          final path = await (i.isEven ? slotA : slotB);
          if (path == null) continue;
          pathsToDelete.add(path);
          await queue.add(AudioSource.file(path));
          if (i == 0) {
            await _player.setPitch(_pitch);
            await _player.setSpeed(_rate);
            await _player.play();
          }
          final nextIndex = i + 2;
          if (nextIndex < phrases.length) {
            if (i.isEven) {
              slotA = _synthToPath(nextIndex);
            } else {
              slotB = _synthToPath(nextIndex);
            }
          }
        }
      }

      if (!_chunkedStopRequested && pathsToDelete.isNotEmpty) {
        await _player.processingStateStream.firstWhere(
          (s) => s == ProcessingState.completed || s == ProcessingState.idle,
        );
      }
    } finally {
      for (final p in pathsToDelete) {
        try {
          await File(p).delete();
        } catch (_) {}
      }
    }
  }

  Future<void> stop() async {
    _chunkedStopRequested = true;
    await _player.stop();
  }

  void dispose() {
    _player.dispose();
  }
}
