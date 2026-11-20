import 'dart:convert';

import 'package:drift/drift.dart';

part 'app_database.g.dart';

/// Таблица sync_data — совпадает со схемой backend (sync-service.js)
/// Ключи: spheres, habits, dreams, milestones, settings
class SyncData extends Table {
  TextColumn get key => text()();
  TextColumn get value => text()();
  IntColumn get updatedAt => integer().withDefault(const Constant(0))();

  @override
  Set<Column> get primaryKey => {key};
}

@DriftDatabase(tables: [SyncData])
class AppDatabase extends _$AppDatabase {
  AppDatabase(super.e);

  @override
  int get schemaVersion => 1;

  static const _keys = ['spheres', 'habits', 'dreams', 'milestones', 'settings', 'section_backgrounds'];

  /// Получить JSON по ключу
  Future<String?> getJson(String key) async {
    final row = await (select(syncData)..where((t) => t.key.equals(key)))
        .getSingleOrNull();
    return row?.value;
  }

  /// Сохранить JSON по ключу
  Future<void> saveJson(String key, String value) async {
    await into(syncData).insertOnConflictUpdate(
      SyncDataCompanion.insert(
        key: key,
        value: value,
        updatedAt: Value(DateTime.now().millisecondsSinceEpoch),
      ),
    );
  }

  /// Получить все ключи и значения
  Future<Map<String, String>> getAllJson() async {
    final rows = await select(syncData).get();
    return {for (final r in rows) r.key: r.value};
  }

  /// Сохранить полный дамп (как backend saveFullDump)
  Future<void> saveFullDump(Map<String, dynamic> dump) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    for (final key in _keys) {
      final value = dump[key];
      if (value != null) {
        await into(syncData).insertOnConflictUpdate(
          SyncDataCompanion.insert(
            key: key,
            value: jsonEncode(value),
            updatedAt: Value(now),
          ),
        );
      }
    }
  }

  /// Получить полный дамп (как backend getFullDump)
  Future<Map<String, dynamic>> getFullDump() async {
    final result = <String, dynamic>{
      'spheres': <dynamic>[],
      'habits': <dynamic>[],
      'dreams': <dynamic>[],
      'milestones': <String, dynamic>{},
      'settings': <String, dynamic>{},
      'section_backgrounds': <String, String>{},
    };
    for (final key in _keys) {
      final json = await getJson(key);
      if (json != null) {
        try {
          result[key] = jsonDecode(json);
        } catch (_) {}
      }
    }
    return result;
  }

  /// Дельта: только ключи, обновлённые после [sinceMs] (для delta push).
  Future<Map<String, dynamic>> getDumpUpdatedAfter(int sinceMs) async {
    final query = select(syncData)
      ..where((t) => t.updatedAt.isBiggerThanValue(sinceMs));
    final rows = await query.get();
    final result = <String, dynamic>{};
    for (final r in rows) {
      if (!_keys.contains(r.key)) continue;
      try {
        result[r.key] = jsonDecode(r.value);
      } catch (_) {}
    }
    return result;
  }
}
