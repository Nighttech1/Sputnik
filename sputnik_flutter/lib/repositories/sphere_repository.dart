import 'dart:convert';

import '../database/app_database.dart';
import '../models/models.dart';

/// CRUD для сфер жизни (Objectives)
class SphereRepository {
  static const _key = 'spheres';
  final AppDatabase _db;

  SphereRepository(this._db);

  Future<List<Sphere>> getAll() async {
    final json = await _db.getJson(_key);
    if (json == null) return [];
    final list = jsonDecode(json);
    if (list is! List) return [];
    return list
        .map((e) => Sphere.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> saveAll(List<Sphere> spheres) async {
    await _db.saveJson(_key, jsonEncode(spheres.map((e) => e.toJson()).toList()));
  }

  Future<void> add(Sphere sphere) async {
    final list = await getAll();
    list.add(sphere);
    await saveAll(list);
  }

  Future<void> update(Sphere sphere) async {
    final list = await getAll();
    final i = list.indexWhere((s) => s.id == sphere.id);
    if (i >= 0) {
      list[i] = sphere;
      await saveAll(list);
    }
  }

  Future<void> delete(String id) async {
    final list = await getAll();
    list.removeWhere((s) => s.id == id);
    await saveAll(list);
  }

  Future<Sphere?> getById(String id) async {
    final list = await getAll();
    try {
      return list.firstWhere((s) => s.id == id);
    } catch (_) {
      return null;
    }
  }
}
