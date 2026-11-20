import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/database/app_database.dart';
import 'package:sputnik_flutter/models/models.dart';
import 'package:sputnik_flutter/repositories/repositories.dart';

void main() {
  group('Database CRUD', () {
    late AppDatabase db;

    setUp(() async {
      db = AppDatabase(
        // In-memory database for tests
        LazyDatabase(() async => NativeDatabase.memory()),
      );
    });

    tearDown(() async {
      await db.close();
    });

    test('SphereRepository: create and read sphere', () async {
      final repo = SphereRepository(db);
      final sphere = Sphere(
        id: 'test-1',
        name: 'Тестовая сфера',
      );

      await repo.add(sphere);
      final list = await repo.getAll();
      expect(list.length, 1);
      expect(list.first.id, 'test-1');
      expect(list.first.name, 'Тестовая сфера');
    });

    test('SphereRepository: update sphere', () async {
      final repo = SphereRepository(db);
      await repo.add(Sphere(id: 's1', name: 'Old'));
      await repo.update(Sphere(id: 's1', name: 'New'));
      final s = await repo.getById('s1');
      expect(s?.name, 'New');
    });

    test('SphereRepository: delete sphere', () async {
      final repo = SphereRepository(db);
      await repo.add(Sphere(id: 's2', name: 'To delete'));
      await repo.delete('s2');
      final list = await repo.getAll();
      expect(list.length, 0);
    });

    test('SputnikRepository: save and load full dump', () async {
      final repo = SputnikRepository(db);
      final data = SputnikData(
        spheres: [Sphere(id: 'x', name: 'X')],
        habits: [Habit(id: 'h1', name: 'Habit')],
        dreams: [Dream(id: 'd1', title: 'Dream')],
      );

      await repo.saveAll(data);
      final loaded = await repo.loadAll();
      expect(loaded.spheres.length, 1);
      expect(loaded.habits.length, 1);
      expect(loaded.dreams.length, 1);
    });
  });
}
