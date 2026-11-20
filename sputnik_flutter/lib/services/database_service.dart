import 'dart:async';

import '../database/app_database.dart';
import '../database/connection/connection.dart';

/// Сервис локальной БД (офлайн-first).
/// Инициализирует drift + sqlite3 (на Web — sqlite3.wasm).
class DatabaseService {
  AppDatabase? _db;
  final Completer<AppDatabase> _completer = Completer<AppDatabase>();

  DatabaseService() {
    _init();
  }

  Future<void> _init() async {
    try {
      final connection = createConnection();
      _db = AppDatabase(connection);
      if (!_completer.isCompleted) _completer.complete(_db!);
    } catch (e, st) {
      if (!_completer.isCompleted) _completer.completeError(e, st);
      rethrow;
    }
  }

  Future<AppDatabase> get database async => _completer.future;

  Future<void> close() async {
    final db = _db;
    if (db != null) {
      await db.close();
      _db = null;
    }
  }
}
