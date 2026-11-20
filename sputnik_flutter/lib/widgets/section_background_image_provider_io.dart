import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';

/// Native: путь к файлу или data URL.
ImageProvider? sectionBackgroundImageProvider(String? pathOrUri) {
  if (pathOrUri == null || pathOrUri.isEmpty) return null;
  if (pathOrUri.startsWith('data:')) {
    final base64 = pathOrUri.replaceFirst(RegExp(r'^data:image/\w+;base64,'), '');
    try {
      return MemoryImage(base64Decode(base64));
    } catch (_) {
      return null;
    }
  }
  final file = File(pathOrUri);
  if (file.existsSync()) {
    return FileImage(file);
  }
  return null;
}
