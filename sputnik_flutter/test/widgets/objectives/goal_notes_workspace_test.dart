import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/goal.dart';
import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/widgets/objectives/goal_notes_workspace.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('goal notes workspace dialogs', () {
    testWidgets('tactical logs dialog shows note and month navigation', (tester) async {
      var sphere = Sphere(
        id: 's1',
        name: 'Sphere',
        months: {
          '2026-03': MonthData(goals: [
            const Goal(id: 'g1', text: 'Task A', note: 'hello tactical', yearlyGoalId: 'yg1'),
          ]),
          '2026-02': MonthData(goals: [
            const Goal(id: 'g1', text: 'Task A feb', note: 'february note', yearlyGoalId: 'yg1'),
          ]),
        },
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showTacticalLogsDialog(
                  context: context,
                  primary: Colors.cyan,
                  goalId: 'g1',
                  yearlyGoalId: 'yg1',
                  goalTitle: 'Task A',
                  initialMonth: DateTime(2026, 3, 1),
                  getSphere: () => sphere,
                  onUpdateGoalInMonth: (monthKey, updated) {
                    final goals = List<Goal>.from(sphere.months[monthKey]!.goals);
                    final i = goals.indexWhere((g) => g.id == updated.id);
                    goals[i] = updated;
                    final months = Map<String, MonthData>.from(sphere.months);
                    months[monthKey] = MonthData(goals: goals);
                    sphere = sphere.copyWith(months: months);
                  },
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();

      expect(find.text('TACTICAL LOGS'), findsOneWidget);
      expect(find.text('hello tactical'), findsOneWidget);
      expect(find.byTooltip('Отменить'), findsOneWidget);
      expect(find.byTooltip('Копировать'), findsOneWidget);
      expect(find.byTooltip('Вставить'), findsOneWidget);

      await tester.tap(find.byTooltip('Предыдущий месяц'));
      await tester.pumpAndSettle();
      expect(find.text('february note'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'edited feb');
      await tester.pump();
      expect(sphere.months['2026-02']!.goals.first.note, 'edited feb');
      expect(sphere.months['2026-03']!.goals.first.note, 'hello tactical');
    });

    testWidgets('yearly notes dialog keeps notes when switching years', (tester) async {
      var sphere = Sphere(
        id: 's1',
        name: 'Sphere',
        yearlyGoalsArray: {
          '2026': [
            const YearlyGoalItem(id: 'yg1', text: 'Annual', notes: 'notes 2026'),
          ],
          '2025': [
            const YearlyGoalItem(id: 'yg0', text: 'Past', notes: 'notes 2025'),
          ],
        },
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showYearlyGoalsNotesDialog(
                  context: context,
                  primary: Colors.cyan,
                  initialYear: 2026,
                  getSphere: () => sphere,
                  onUpdateYearlyGoal: (year, index, updated) {
                    final key = year.toString();
                    final arr = List<YearlyGoalItem>.from(sphere.yearlyGoalsArray[key]!);
                    arr[index] = updated;
                    final map = Map<String, List<YearlyGoalItem>>.from(sphere.yearlyGoalsArray);
                    map[key] = arr;
                    sphere = sphere.copyWith(yearlyGoalsArray: map);
                  },
                ),
                child: const Text('open yearly'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('open yearly'));
      await tester.pumpAndSettle();

      expect(find.text('ЗАМЕТКИ ГОДОВЫХ ЦЕЛЕЙ'), findsOneWidget);
      expect(find.text('notes 2026'), findsOneWidget);

      await tester.tap(find.byTooltip('Предыдущий год').first);
      await tester.pumpAndSettle();
      expect(find.text('notes 2025'), findsOneWidget);
      expect(sphere.yearlyGoalsArray['2026']!.first.notes, 'notes 2026');
    });

    testWidgets('NotesTextEditor copy writes to clipboard', (tester) async {
      const channel = SystemChannels.platform;
      final log = <MethodCall>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
        log.add(call);
        return null;
      });

      final controller = TextEditingController(text: 'copy me');
      final undo = UndoHistoryController();

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              height: 240,
              child: NotesTextEditor(
                controller: controller,
                undoController: undo,
                primary: Colors.teal,
                hintText: 'hint',
                onChanged: (_) {},
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.byTooltip('Копировать'));
      await tester.pump();

      expect(
        log.any((c) => c.method == 'Clipboard.setData'),
        isTrue,
      );

      controller.dispose();
      undo.dispose();
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, null);
    });
  });
}
