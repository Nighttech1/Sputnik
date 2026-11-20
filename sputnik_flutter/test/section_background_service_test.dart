import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/database/app_database.dart';
import 'package:sputnik_flutter/services/section_background_service.dart';

void main() {
  group('SectionBackgroundService', () {
    late AppDatabase db;
    late SectionBackgroundService service;

    setUp(() async {
      db = AppDatabase(LazyDatabase(() async => NativeDatabase.memory()));
      service = SectionBackgroundService(db);
      await service.ensureLoaded();
    });

    tearDown(() async {
      await db.close();
    });

    test('pathToSectionKey maps routes correctly', () {
      expect(pathToSectionKey('/'), 'objectives');
      expect(pathToSectionKey('/temporal'), 'temporal');
      expect(pathToSectionKey('/biometrics'), 'biometrics');
      expect(pathToSectionKey('/path'), 'path');
      expect(pathToSectionKey('/dreams'), 'dreams');
      expect(pathToSectionKey('/ai-core'), 'ai_core');
      expect(pathToSectionKey('/unknown'), 'objectives');
    });

    test('getBackgroundForRoute returns null initially', () async {
      expect(await service.getBackgroundForRoute('objectives'), null);
      expect(service.getCachedBackground('temporal'), null);
    });

    test('setBackgroundForRoute and getBackgroundForRoute', () async {
      await service.setBackgroundForRoute('objectives', '/path/to/image.jpg');
      expect(await service.getBackgroundForRoute('objectives'), '/path/to/image.jpg');
      expect(service.getCachedBackground('objectives'), '/path/to/image.jpg');
    });

    test('clearBackground removes stored value', () async {
      await service.setBackgroundForRoute('dreams', 'data:image/jpeg;base64,abc');
      expect(await service.getBackgroundForRoute('dreams'), 'data:image/jpeg;base64,abc');
      await service.clearBackground('dreams');
      expect(await service.getBackgroundForRoute('dreams'), null);
      expect(service.getCachedBackground('dreams'), null);
    });

    test('local_section_backgrounds key is separate from sync data', () async {
      await service.setBackgroundForRoute('path', 'file:///bg.jpg');
      final json = await db.getJson(localSectionBackgroundsKey);
      expect(json != null, true);
      expect(json, contains('path'));
      expect(json, contains('file:///bg.jpg'));
    });
  });
}
