import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/models.dart';
import 'package:sputnik_flutter/widgets/objectives/objectives_kanban_modal.dart';

void main() {
  testWidgets('C-30 Kanban shows yearly dropdown, months, evolution tree', (tester) async {
    final sphere = Sphere(
      id: 'work',
      name: 'Работа',
      yearlyGoalsArray: {
        '2026': [const YearlyGoalItem(id: 'yg1', text: 'Консалтинг-поток', progress: 40)],
      },
      months: {
        '2026-08': MonthData(goals: [
          Goal(
            id: 'g1',
            text: 'Competitor Analysis',
            progress: 60,
            yearlyGoalId: 'yg1',
            weeks: defaultMonthWeeks(prefix: 'w1'),
          ),
        ]),
        '2026-09': MonthData(goals: [
          Goal(id: 'g2', text: 'Product Dev', progress: 20, yearlyGoalId: 'yg1'),
        ]),
      },
    );

    await tester.binding.setSurfaceSize(const Size(1440, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ObjectivesKanbanModal(
            sphere: sphere,
            persistSphere: (_) async {},
            onSaved: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('ANNUAL GOAL CONTEXT'), findsOneWidget);
    expect(find.textContaining('Годовая цель'), findsOneWidget);
    expect(find.textContaining('EVOLUTION TREE'), findsOneWidget);
    expect(find.textContaining('Competitor Analysis'), findsWidgets);
    expect(find.textContaining('COMMIT_CHANGES'), findsOneWidget);

    await expectLater(
      find.byType(ObjectivesKanbanModal),
      matchesGoldenFile('goldens/c30_kanban_1440.png'),
    );
  });
}
