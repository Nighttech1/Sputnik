/// Заглушка для Web — Piper не поддерживается.
class PiperTtsService {
  Future<bool> get isAvailable => Future.value(false);
  Future<void> init() async {}
  Future<void> warmup() async {}
  Future<void> setPitch(double pitch) async {}
  Future<void> setRate(double rate) async {}
  Future<void> speak(String text) async {}
  Future<void> speakChunked(List<String> phrases) async {}
  Future<void> stop() async {}
  void dispose() {}
}
