import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb, ChangeNotifier;
import 'package:image_picker/image_picker.dart';

import '../database/app_database.dart';
import '../router/app_router.dart';
import 'section_background_file_storage_stub.dart'
    if (dart.library.io) 'section_background_file_storage_io.dart' as file_storage;

/// Ключ в БД для фонов разделов (синхронизируется с сервером).
const String localSectionBackgroundsKey = 'section_backgrounds';

/// Маппинг path → ключ раздела для фона.
String pathToSectionKey(String path) {
  switch (path) {
    case AppRoutes.objectives:
      return 'objectives';
    case AppRoutes.temporal:
      return 'temporal';
    case AppRoutes.biometrics:
      return 'biometrics';
    case AppRoutes.path:
      return 'path';
    case AppRoutes.dreams:
      return 'dreams';
    case AppRoutes.aiCore:
      return 'ai_core';
    default:
      return 'objectives';
  }
}

/// Сервис фонов разделов: хранение в БД (ключ [localSectionBackgroundsKey]), файлы только на native.
class SectionBackgroundService extends ChangeNotifier {
  SectionBackgroundService(this._db);

  final AppDatabase _db;
  Map<String, String>? _cache;

  Future<void> _ensureCache() async {
    if (_cache != null) return;
    final json = await _db.getJson(localSectionBackgroundsKey);
    if (json != null) {
      try {
        final decoded = jsonDecode(json);
        if (decoded is Map) {
          _cache = Map<String, String>.from(
            decoded.map((k, v) => MapEntry(k.toString(), v.toString())),
          );
          return;
        }
      } catch (_) {}
    }
    _cache = {};
  }

  /// Загрузить кэш (вызвать до использования getCachedBackground).
  Future<void> ensureLoaded() async {
    await _ensureCache();
  }

  /// Получить путь/URL фона для раздела (async).
  Future<String?> getBackgroundForRoute(String routeKey) async {
    await _ensureCache();
    return _cache![routeKey];
  }

  /// Синхронно получить из кэша (после ensureLoaded).
  String? getCachedBackground(String routeKey) => _cache?[routeKey];

  /// Установить фон для раздела (path или data URL).
  Future<void> setBackgroundForRoute(String routeKey, String pathOrUri) async {
    await _ensureCache();
    _cache![routeKey] = pathOrUri;
    await _db.saveJson(localSectionBackgroundsKey, jsonEncode(_cache));
    notifyListeners();
  }

  /// Удалить фон раздела.
  Future<void> clearBackground(String routeKey) async {
    await _ensureCache();
    _cache!.remove(routeKey);
    await _db.saveJson(localSectionBackgroundsKey, jsonEncode(_cache));
    notifyListeners();
  }

  /// Сбросить кэш (вызвать после pull, чтобы подхватить данные с сервера).
  /// После сброса асинхронно перезагружает кэш из БД и уведомляет слушателей.
  void invalidateCache() {
    _cache = null;
    notifyListeners();
    Future<void>.microtask(() async {
      await _ensureCache();
      if (hasListeners) notifyListeners();
    });
  }

  /// Вернуть карту фонов для отправки на сервер. На native пути к файлам конвертируются в data URL.
  Future<Map<String, String>> getSectionBackgroundsForSync() async {
    await _ensureCache();
    final map = Map<String, String>.from(_cache!);
    if (kIsWeb) return map;
    final out = <String, String>{};
    for (final e in map.entries) {
      final v = e.value;
      if (v.startsWith('data:')) {
        out[e.key] = v;
      } else {
        final dataUrl = await file_storage.pathToDataUrl(v);
        if (dataUrl != null) out[e.key] = dataUrl;
      }
    }
    return out;
  }

  /// Выбрать изображение и сохранить как фон раздела.
  /// На native — сохраняет в section_backgrounds/{routeKey}.jpg, в БД — путь.
  /// На Web — в БД сохраняется data URL.
  Future<bool> pickAndSetBackgroundForRoute(String routeKey) async {
    final picker = ImagePicker();
    final xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile == null) return false;

    final bytes = await xFile.readAsBytes();
    if (bytes.isEmpty) return false;

    if (kIsWeb) {
      final base64 = base64Encode(bytes);
      final dataUrl = 'data:image/jpeg;base64,$base64';
      await setBackgroundForRoute(routeKey, dataUrl);
      return true;
    }

    final path = await file_storage.saveSectionBackgroundBytes(routeKey, bytes);
    if (path != null) {
      await setBackgroundForRoute(routeKey, path);
      return true;
    }

    return false;
  }
}
