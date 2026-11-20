import 'dart:convert';

import '../database/app_database.dart';

/// CRUD для настроек (settings)
class SettingsRepository {
  static const _key = 'settings';
  final AppDatabase _db;

  SettingsRepository(this._db);

  Future<Map<String, dynamic>> getAll() async {
    final json = await _db.getJson(_key);
    if (json == null) return {};
    final map = jsonDecode(json);
    if (map is! Map) return {};
    return Map<String, dynamic>.from(map);
  }

  Future<void> saveAll(Map<String, dynamic> settings) async {
    await _db.saveJson(_key, jsonEncode(settings));
  }

  Future<T?> get<T>(String key) async {
    final map = await getAll();
    final v = map[key];
    return v is T ? v : null;
  }

  Future<void> set(String key, dynamic value) async {
    final map = await getAll();
    map[key] = value;
    await saveAll(map);
  }

  Future<void> remove(String key) async {
    final map = await getAll();
    map.remove(key);
    await saveAll(map);
  }
}
