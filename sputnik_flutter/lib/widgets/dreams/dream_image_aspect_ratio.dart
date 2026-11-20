import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import 'package:image/image.dart' as img;

/// Кэш aspect ratio по ключу (URL или хэш data URL), чтобы не пересчитывать при каждом перестроении.
final Map<String, double> _aspectRatioCache = {};

/// Допустимый диапазон пропорций карточки, чтобы ни одна не выделялась аномальной высотой.
const double minCardAspectRatio = 0.55;
const double maxCardAspectRatio = 1.85;

double _clampRatio(double ratio) {
  if (ratio.isNaN || ratio <= 0) return maxCardAspectRatio;
  return ratio.clamp(minCardAspectRatio, maxCardAspectRatio);
}

String _cacheKey(String src) {
  if (src.startsWith('data:image')) {
    if (src.length <= 150) return src;
    final extra = src.length > 300 ? src.substring(200, 300).hashCode : 0;
    return 'data:${src.length}:${src.hashCode}:$extra';
  }
  return src;
}

/// Возвращает aspect ratio (width/height) изображения по data URL или null при ошибке.
/// Использует кэш по ключу источника.
Future<double?> getAspectRatioFromDataUrl(String dataUrl) async {
  final key = _cacheKey(dataUrl);
  final cached = _aspectRatioCache[key];
  if (cached != null) return cached;
  try {
    final base64 = dataUrl.split(',').last;
    final bytes = base64Decode(base64);
    final decoded = img.decodeImage(bytes);
    if (decoded == null) return null;
    final w = decoded.width;
    final h = decoded.height;
    if (h == 0) return null;
    final ratio = _clampRatio(w / h);
    _aspectRatioCache[key] = ratio;
    return ratio;
  } catch (_) {
    return null;
  }
}

/// Возвращает aspect ratio по [ImageProvider] (например NetworkImage) через resolve.
/// Для [NetworkImage] использует url как ключ кэша.
Future<double?> getAspectRatioFromProvider(ImageProvider provider) async {
  String? cacheKey;
  if (provider is NetworkImage) {
    cacheKey = _cacheKey(provider.url);
    final cached = _aspectRatioCache[cacheKey];
    if (cached != null) return cached;
  }
  final config = ImageConfiguration();
  final completer = Completer<double?>();
  final stream = provider.resolve(config);
  late ImageStreamListener listener;
  listener = ImageStreamListener((ImageInfo info, bool synchronousCall) {
    final image = info.image;
    final w = image.width.toDouble();
    final h = image.height.toDouble();
    if (h > 0) {
      final ratio = _clampRatio(w / h);
      if (cacheKey != null) _aspectRatioCache[cacheKey] = ratio;
      completer.complete(ratio);
    } else {
      completer.complete(null);
    }
    stream.removeListener(listener);
  }, onError: (exception, stackTrace) {
    completer.complete(null);
    stream.removeListener(listener);
  });
  stream.addListener(listener);
  return completer.future;
}
