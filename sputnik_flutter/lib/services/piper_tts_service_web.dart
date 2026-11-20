import 'dart:js_interop';
import 'dart:js_interop_unsafe';

/// Piper TTS в браузере через @mintplex-labs/piper-tts-web (WASM).
/// Голос Irina (ru_RU-irina-medium).
class PiperTtsService {
  Future<bool> get isAvailable => Future.value(true);

  Future<void> init() async {
    await _waitReady();
  }

  /// Предзагрузка TtsSession — вызывать при открытии AI Core.
  Future<void> warmup() async {
    await _waitReady();
    final win = globalContext;
    final warmupFn = win.getProperty('piperTtsWarmup'.toJS);
    if (warmupFn == null || warmupFn.isUndefinedOrNull) return;
    final result = (warmupFn as JSFunction).callAsFunction();
    if (result != null) {
      // ignore: invalid_runtime_check_with_js_interop_types
      await (result as JSPromise<JSAny?>).toDart;
    }
  }

  double _pitch = 1.0;
  double _rate = 1.0;

  Future<void> setPitch(double pitch) async {
    _pitch = pitch.clamp(0.5, 2.0);
    final win = globalContext;
    win.setProperty('_piperTtsPitch'.toJS, _pitch.toJS);
  }

  Future<void> setRate(double rate) async {
    _rate = rate.clamp(0.5, 2.0);
    final win = globalContext;
    win.setProperty('_piperTtsRate'.toJS, _rate.toJS);
  }

  Future<void> _waitReady() async {
    final win = globalContext;
    final ready = win.getProperty('piperTtsReady'.toJS);
    if (ready == null || ready.isUndefinedOrNull) return;
    await (ready as JSPromise<JSAny?>).toDart;
  }

  Future<void> speak(String text) async {
    if (text.trim().isEmpty) return;
    await _waitReady();
    final win = globalContext;
    win.setProperty('_piperTtsPitch'.toJS, _pitch.toJS);
    win.setProperty('_piperTtsRate'.toJS, _rate.toJS);
    win.setProperty('_piperTtsText'.toJS, text.toJS);
    final speakFn = win.getProperty('piperTtsSpeak'.toJS);
    if (speakFn == null || speakFn.isUndefinedOrNull) {
      throw StateError('Piper TTS не загружен');
    }
    final result = (speakFn as JSFunction).callAsFunction();
    if (result != null) {
      // ignore: invalid_runtime_check_with_js_interop_types
      await (result as JSPromise<JSAny?>).toDart;
    }
  }

  Future<void> speakChunked(List<String> phrases) async {
    for (final phrase in phrases) {
      if (phrase.trim().isEmpty) continue;
      await speak(phrase);
    }
  }

  Future<void> stop() async {
    try {
      final win = globalContext;
      final stopFn = win.getProperty('piperTtsStop'.toJS);
      if (stopFn != null && !stopFn.isUndefinedOrNull) {
        (stopFn as JSFunction).callAsFunction();
      }
    } catch (_) {}
  }

  void dispose() {
    stop();
  }
}
