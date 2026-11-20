import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:sputnik_flutter/database/app_database.dart';
import 'package:sputnik_flutter/models/models.dart';
import 'package:sputnik_flutter/repositories/repositories.dart';
import 'package:sputnik_flutter/screens/dreams/dreams_screen.dart';
import 'package:sputnik_flutter/services/section_background_service.dart';
import 'package:sputnik_flutter/services/sync_service.dart';

void main() {
  group('DreamsScreen', () {
    late AppDatabase db;
    late DreamRepository dreamRepo;
    late SyncService syncService;
    late SectionBackgroundService sectionBg;

    setUp(() async {
      db = AppDatabase(
        LazyDatabase(() async => NativeDatabase.memory()),
      );
      final sputnikRepo = SputnikRepository(db);
      final settingsRepo = SettingsRepository(db);
      sectionBg = SectionBackgroundService(db);
      await sectionBg.ensureLoaded();
      dreamRepo = DreamRepository(db);
      syncService = SyncService(sputnikRepo, settingsRepo, sectionBg);
    });

    tearDown(() async {
      await db.close();
    });

    testWidgets('all dream cells have the same size regardless of dream content',
        (WidgetTester tester) async {
      await dreamRepo.saveAll([
        Dream(id: 'd1', title: 'A', image: ''),
        Dream(id: 'd2', title: 'B', image: ''),
        Dream(id: 'd3', title: 'C', image: ''),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              Provider<DreamRepository>.value(value: dreamRepo),
              Provider<SyncService>.value(value: syncService),
              ChangeNotifierProvider<SectionBackgroundService>.value(value: sectionBg),
            ],
            child: const DreamsScreen(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      final cell1 = find.byKey(const Key('dream_cell_d1'));
      final cell2 = find.byKey(const Key('dream_cell_d2'));
      final cell3 = find.byKey(const Key('dream_cell_d3'));
      final cellAdd = find.byKey(const Key('dream_cell_add'));

      expect(cell1, findsOneWidget);
      expect(cell2, findsOneWidget);
      expect(cell3, findsOneWidget);
      expect(cellAdd, findsOneWidget);

      final size1 = tester.getSize(cell1);
      final size2 = tester.getSize(cell2);
      final size3 = tester.getSize(cell3);
      final sizeAdd = tester.getSize(cellAdd);

      expect(size1.width, equals(size2.width), reason: 'cell 1 and 2 width');
      expect(size1.height, equals(size2.height), reason: 'cell 1 and 2 height');
      expect(size2.width, equals(size3.width), reason: 'cell 2 and 3 width');
      expect(size2.height, equals(size3.height), reason: 'cell 2 and 3 height');
      expect(size3.width, equals(sizeAdd.width), reason: 'cell 3 and add width');
      expect(size3.height, equals(sizeAdd.height), reason: 'cell 3 and add height');
    });
  });
}
