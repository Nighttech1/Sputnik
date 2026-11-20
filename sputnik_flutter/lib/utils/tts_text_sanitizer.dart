/// Подготовка текста для TTS: убираем Markdown и символы, которые не должны озвучиваться.
/// Вызывается из [TtsService] перед передачей текста в Piper или flutter_tts.
class TtsTextSanitizer {
  TtsTextSanitizer._();

  /// Возвращает текст, пригодный для озвучивания: без чтения скобок, звёздочек, решёток и т.п.
  static String sanitizeForTts(String input) {
    final t = input.trim();
    if (t.isEmpty) return '';

    String s = t;

    // Ссылки [текст](url) -> только "текст" (до замены URL, чтобы не трогать url внутри скобок)
    s = s.replaceAllMapped(RegExp(r'\[([^\]]*)\]\([^)]*\)'), (m) => m.group(1) ?? '');
    // URL — заменяем на нейтральное слово
    s = s.replaceAll(RegExp(r'https?://[^\s]+', caseSensitive: false), ' ссылка ');

    // Markdown: **bold** и *italic* и _underline_ и `code` -> убираем обёртку, оставляем содержимое
    s = s.replaceAllMapped(RegExp(r'\*\*([^*]+)\*\*'), (m) => m.group(1) ?? '');
    s = s.replaceAllMapped(RegExp(r'\*([^*]+)\*'), (m) => m.group(1) ?? '');
    s = s.replaceAllMapped(RegExp(r'_([^_]+)_'), (m) => m.group(1) ?? '');
    s = s.replaceAllMapped(RegExp(r'`([^`]+)`'), (m) => m.group(1) ?? '');

    // Заголовки ## и ### в начале строки -> убрать
    s = s.replaceAll(RegExp(r'^#{1,6}\s*', multiLine: true), '');
    // Маркеры списка - в начале строки
    s = s.replaceAll(RegExp(r'^\s*[-*]\s+', multiLine: true), '');

    // Символы, которые не должны озвучиваться: заменяем на пробел (чтобы не склеить слова)
    s = s.replaceAll(RegExp(r'[\[\](){}#*\\/|_<>]'), ' ');
    s = s.replaceAll('#', ' ');

    // Множественные пробелы и переносы -> один пробел
    s = s.replaceAll(RegExp(r'\s+'), ' ');
    return s.trim();
  }
}
