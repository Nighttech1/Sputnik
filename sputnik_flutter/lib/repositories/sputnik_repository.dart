import '../database/app_database.dart';
import '../models/models.dart';

/// Репозиторий для полного дампа данных Sputnik.
/// Работает с БД в формате backend (sync_data: key-value JSON).
class SputnikRepository {
  final AppDatabase _db;

  SputnikRepository(this._db);

  /// Загрузить все данные
  Future<SputnikData> loadAll() async {
    final dump = await _db.getFullDump();
    return SputnikData.fromJson(dump);
  }

  /// Сохранить все данные
  Future<void> saveAll(SputnikData data) async {
    await _db.saveFullDump(data.toJson());
  }

  /// Дельта для push: только ключи с updatedAt > [sinceMs].
  Future<Map<String, dynamic>> loadDelta(int sinceMs) async {
    return _db.getDumpUpdatedAfter(sinceMs);
  }
}
