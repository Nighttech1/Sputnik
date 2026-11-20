import 'dart:typed_data';

/// Заглушка: на не-web платформах не вызывается (используется FilePicker).
void downloadFileWeb(String fileName, Uint8List bytes) {
  assert(false, 'downloadFileWeb only used on web');
}
