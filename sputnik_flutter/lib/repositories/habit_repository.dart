import 'dart:convert';

import '../database/app_database.dart';
import '../models/models.dart';

/// CRUD для привычек (Biometrics)
class HabitRepository {
  static const _key = 'habits';
  final AppDatabase _db;

  HabitRepository(this._db);

  Future<List<Habit>> getAll() async {
    final json = await _db.getJson(_key);
    if (json == null) return [];
    final list = jsonDecode(json);
    if (list is! List) return [];
    return list
        .map((e) => Habit.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> saveAll(List<Habit> habits) async {
    await _db.saveJson(_key, jsonEncode(habits.map((e) => e.toJson()).toList()));
  }

  Future<void> add(Habit habit) async {
    final list = await getAll();
    list.add(habit);
    await saveAll(list);
  }

  Future<void> update(Habit habit) async {
    final list = await getAll();
    final i = list.indexWhere((h) => h.id == habit.id);
    if (i >= 0) {
      list[i] = habit;
      await saveAll(list);
    }
  }

  Future<void> delete(String id) async {
    final list = await getAll();
    list.removeWhere((h) => h.id == id);
    await saveAll(list);
  }

  Future<Habit?> getById(String id) async {
    final list = await getAll();
    try {
      return list.firstWhere((h) => h.id == id);
    } catch (_) {
      return null;
    }
  }
}
