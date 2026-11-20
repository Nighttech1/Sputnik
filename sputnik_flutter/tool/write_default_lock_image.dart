import 'dart:convert';
import 'dart:io';

void main() {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  final path = Directory.current.path + '/assets/images/lock_screen_default.png';
  File(path).parent.createSync(recursive: true);
  File(path).writeAsBytesSync(base64Decode(b64));
  print('Written $path');
}
