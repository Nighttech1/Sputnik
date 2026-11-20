import 'dart:convert';

import 'package:flutter/material.dart';

/// Web: только data URL (без File).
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
  return null;
}
