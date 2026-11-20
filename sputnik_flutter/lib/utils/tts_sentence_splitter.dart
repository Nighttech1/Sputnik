/// Разбивка текста на фразы для чанковой озвучки Piper (по предложениям, с лимитом длины).
class TtsSentenceSplitter {
  TtsSentenceSplitter._();

  static const int _minLength = 20;
  static const int _maxLength = 120;

  /// Разбивает текст на фразы по границам предложений (. ! ?).
  /// Фразы короче [_minLength] объединяются со следующей; длиннее [_maxLength] режутся только по границам предложений, никогда не в середине.
  static List<String> splitIntoPhrases(String text) {
    final t = text.trim();
    if (t.isEmpty) return [];

    final sentences = t.split(RegExp(r'(?<=[.!?])\s+'));
    final result = <String>[];
    var buffer = '';

    for (var i = 0; i < sentences.length; i++) {
      var s = sentences[i].trim();
      if (s.isEmpty) continue;

      if (buffer.isNotEmpty) {
        s = '$buffer $s';
        buffer = '';
      }

      if (s.length > _maxLength) {
        final parts = _splitLong(s);
        for (var j = 0; j < parts.length; j++) {
          if (j < parts.length - 1) {
            result.add(parts[j]);
          } else {
            if (parts[j].length >= _minLength) {
              result.add(parts[j]);
            } else {
              buffer = parts[j];
            }
          }
        }
        continue;
      }

      if (s.length < _minLength && i < sentences.length - 1) {
        buffer = s;
        continue;
      }

      result.add(s);
    }

    if (buffer.isNotEmpty) {
      if (result.isNotEmpty) {
        result.add('${result.removeLast()} $buffer');
      } else {
        result.add(buffer);
      }
    }

    return result.where((s) => s.trim().isNotEmpty).toList();
  }

  /// Режет только по границам предложений (. ! ?). Если в пределах лимита нет границы — фраза остаётся целиком (без разреза в середине).
  static List<String> _splitLong(String s) {
    final parts = <String>[];
    var rest = s.trim();
    while (rest.length > _maxLength) {
      final window = rest.substring(0, _maxLength);
      final lastTerminator = _lastSentenceEnd(window);
      if (lastTerminator >= 0) {
        final splitAt = lastTerminator + 1;
        parts.add(rest.substring(0, splitAt).trim());
        rest = rest.substring(splitAt).trim();
      } else {
        // Нет границы предложения в пределах лимита — не режем посередине, оставляем целиком
        parts.add(rest);
        return parts;
      }
    }
    if (rest.isNotEmpty) parts.add(rest);
    return parts;
  }

  static int _lastSentenceEnd(String s) {
    int last = -1;
    for (var i = 0; i < s.length; i++) {
      if (s[i] == '.' || s[i] == '!' || s[i] == '?') last = i;
    }
    return last;
  }
}
