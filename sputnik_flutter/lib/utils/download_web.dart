import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

/// На web: скачивание файла через Blob + программный клик по ссылке.
void downloadFileWeb(String fileName, Uint8List bytes) {
  final buffer = bytes.buffer.toJS;
  final parts = [buffer].toJS;
  final blob = web.Blob(parts as JSArray<web.BlobPart>, web.BlobPropertyBag(type: 'application/zip'));
  final url = web.URL.createObjectURL(blob);
  final anchor = web.HTMLAnchorElement()
    ..href = url
    ..download = fileName;
  web.document.body?.append(anchor);
  anchor.click();
  anchor.remove();
  web.URL.revokeObjectURL(url);
}
