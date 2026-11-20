import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/goal.dart';
import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/utils/goal_notes_history.dart';

void main() {
  group('GoalNotesHistory', () {
    late Sphere sphere;

    setUp(() {
      sphere = Sphere(
        id: 'work',
        name: 'Work',
        yearlyGoalsArray: {
          '2025': [
            const YearlyGoalItem(id: 'yg1', text: 'Ship', progress: 10, notes: 'year notes'),
          ],
          '2024': [
            const YearlyGoalItem(id: 'yg-old', text: 'Old', progress: 100, notes: 'past year'),
          ],
        },
        months: {
          '2025-03': MonthData(goals: [
            const Goal(
              id: 'g1',
              text: 'March task',
              progress: 40,
              note: 'march log',
              yearlyGoalId: 'yg1',
            ),
          ]),
          '2025-02': MonthData(goals: [
            const Goal(
              id: 'g1',
              text: 'Feb task',
              progress: 20,
              note: 'feb log',
              yearlyGoalId: 'yg1',
            ),
          ]),
          '2025-01': MonthData(goals: [
            const Goal(
              id: 'other',
              text: 'Unrelated',
              note: 'should not match by id',
              yearlyGoalId: 'yg-other',
            ),
            const Goal(
              id: 'g2',
              text: 'Related by yearly',
              note: 'jan related',
              yearlyGoalId: 'yg1',
            ),
          ]),
        },
      );
    });

    test('findMonthlyGoal prefers same id', () {
      final goal = GoalNotesHistory.findMonthlyGoal(
        sphere,
        '2025-03',
        goalId: 'g1',
        yearlyGoalId: 'yg1',
      );
      expect(goal?.note, 'march log');
      expect(goal?.text, 'March task');
    });

    test('findMonthlyGoal falls back to yearlyGoalId', () {
      final goal = GoalNotesHistory.findMonthlyGoal(
        sphere,
        '2025-01',
        goalId: 'g1',
        yearlyGoalId: 'yg1',
      );
      expect(goal?.id, 'g2');
      expect(goal?.note, 'jan related');
    });

    test('findMonthlyGoal returns null when nothing matches', () {
      final goal = GoalNotesHistory.findMonthlyGoal(
        sphere,
        '2024-12',
        goalId: 'g1',
        yearlyGoalId: 'yg1',
      );
      expect(goal, isNull);
    });

    test('monthsWithRelatedGoals lists chronological keys', () {
      final keys = GoalNotesHistory.monthsWithRelatedGoals(
        sphere,
        goalId: 'g1',
        yearlyGoalId: 'yg1',
      );
      expect(keys, ['2025-01', '2025-02', '2025-03']);
    });

    test('yearsWithYearlyGoals returns sorted years', () {
      expect(GoalNotesHistory.yearsWithYearlyGoals(sphere), [2024, 2025]);
    });

    test('yearlyGoalsFor preserves existing notes', () {
      final goals = GoalNotesHistory.yearlyGoalsFor(sphere, 2024);
      expect(goals, hasLength(1));
      expect(goals.first.notes, 'past year');
    });

    test('round-trip does not drop note/notes fields', () {
      final restored = Sphere.fromJson(sphere.toJson());
      expect(restored.months['2025-02']?.goals.first.note, 'feb log');
      expect(restored.yearlyGoalsArray['2025']?.first.notes, 'year notes');
    });
  });
}
