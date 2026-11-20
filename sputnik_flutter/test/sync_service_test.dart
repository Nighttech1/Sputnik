import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/database/app_database.dart';
import 'package:sputnik_flutter/repositories/repositories.dart';
import 'package:sputnik_flutter/services/sync_service.dart';

// ignore: depend_on_referenced_packages
import 'package:drift/drift.dart';
import 'package:drift/native.dart';

void main() {
  group('SyncService', () {
    late AppDatabase db;
    late SputnikRepository sputnikRepo;
    late SettingsRepository settingsRepo;
    late SyncService syncService;

    setUp(() async {
      db = AppDatabase(LazyDatabase(() async => NativeDatabase.memory()));
      sputnikRepo = SputnikRepository(db);
      settingsRepo = SettingsRepository(db);
      syncService = SyncService(sputnikRepo, settingsRepo);
    });

    tearDown(() async {
      syncService.dispose();
      await db.close();
    });

    test('uses default URL and password from constants', () {
      expect(SyncService.defaultSyncBaseUrl, isNotEmpty);
      expect(SyncService.defaultSyncApiPassword, isNotEmpty);
    });

    test('blocks push before first successful pull', () async {
      final ok = await syncService.push();
      expect(ok, isFalse);
      expect(syncService.lastError, contains('Сначала выполните pull'));
    });

    test('does not block push after pull flag is set', () async {
      await settingsRepo.set('sync_has_pulled_once', true);
      await settingsRepo.set('sync_last_push_at', DateTime.now().millisecondsSinceEpoch);
      await syncService.push();
      expect(syncService.lastError ?? '', isNot(contains('Сначала выполните pull')));
    });
  });
}
