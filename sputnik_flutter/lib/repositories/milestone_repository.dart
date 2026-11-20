import 'dart:convert';

import '../database/app_database.dart';
import '../models/models.dart';

/// CRUD для вех (This is the Way). Ключ — возраст (строка).
class MilestoneRepository {
  static const _key = 'milestones';
  final AppDatabase _db;

  MilestoneRepository(this._db);

  Future<Map<String, MilestoneData>> getAll() async {
    final json = await _db.getJson(_key);
    if (json == null) return {};
    final map = jsonDecode(json);
    if (map is! Map) return {};
    final result = <String, MilestoneData>{};
    for (final e in (map as Map<String, dynamic>).entries) {
      result[e.key] = MilestoneData.fromJson(
        e.value is Map<String, dynamic> ? e.value : {},
      );
    }
    return result;
  }

  Future<void> saveAll(Map<String, MilestoneData> milestones) async {
    final map = <String, dynamic>{};
    for (final e in milestones.entries) {
      map[e.key] = e.value.toJson();
    }
    await _db.saveJson(_key, jsonEncode(map));
  }

  Future<void> set(String ageKey, MilestoneData data) async {
    final map = await getAll();
    map[ageKey] = data;
    await saveAll(map);
  }

  Future<void> delete(String ageKey) async {
    final map = await getAll();
    map.remove(ageKey);
    await saveAll(map);
  }

  Future<MilestoneData?> getByAge(String ageKey) async {
    final map = await getAll();
    return map[ageKey];
  }
}
