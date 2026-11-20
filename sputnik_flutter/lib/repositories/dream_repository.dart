import 'dart:convert';

import '../database/app_database.dart';
import '../models/models.dart';

/// CRUD для мечт (Dreams)
class DreamRepository {
  static const _key = 'dreams';
  final AppDatabase _db;

  DreamRepository(this._db);

  Future<List<Dream>> getAll() async {
    final json = await _db.getJson(_key);
    if (json == null) return [];
    final list = jsonDecode(json);
    if (list is! List) return [];
    return list
        .map((e) => Dream.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> saveAll(List<Dream> dreams) async {
    await _db.saveJson(_key, jsonEncode(dreams.map((e) => e.toJson()).toList()));
  }

  Future<void> add(Dream dream) async {
    final list = await getAll();
    list.add(dream);
    await saveAll(list);
  }

  Future<void> update(Dream dream) async {
    final list = await getAll();
    final i = list.indexWhere((d) => d.id == dream.id);
    if (i >= 0) {
      list[i] = dream;
      await saveAll(list);
    }
  }

  Future<void> delete(String id) async {
    final list = await getAll();
    list.removeWhere((d) => d.id == id);
    await saveAll(list);
  }

  Future<Dream?> getById(String id) async {
    final list = await getAll();
    try {
      return list.firstWhere((d) => d.id == id);
    } catch (_) {
      return null;
    }
  }
}
