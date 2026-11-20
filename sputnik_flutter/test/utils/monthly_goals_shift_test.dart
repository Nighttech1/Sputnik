import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/goal.dart';
import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/utils/monthly_goals_shift.dart';

void main() {
  group('shiftMonthlyGoalsRight', () {
    test('shifts goals 2 months to the right', () {
      const goalA = Goal(id: 'a', text: 'April task');
      const goalB = Goal(id: 'b', text: 'May task');
      final months = {
        '2026-04': const MonthData(goals: [goalA]),
        '2026-05': const MonthData(goals: [goalB]),
        '2026-06': const MonthData(goals: []),
      };

      final shifted = shiftMonthlyGoalsRight(months, 2);

      expect(shifted.containsKey('2026-04'), isFalse);
      expect(shifted.containsKey('2026-05'), isFalse);
      expect(shifted['2026-06']?.goals.single.text, 'April task');
      expect(shifted['2026-07']?.goals.single.text, 'May task');
    });

    test('handles year rollover when shifting right', () {
      const goal = Goal(id: '1', text: 'Nov task');
      final months = {
        '2026-11': const MonthData(goals: [goal]),
      };

      final shifted = shiftMonthlyGoalsRight(months, 2);

      expect(shifted['2027-01']?.goals.single.text, 'Nov task');
      expect(shifted.containsKey('2026-11'), isFalse);
    });

    test('returns same map when shift is zero', () {
      final months = {
        '2026-04': const MonthData(goals: [Goal(id: '1', text: 'x')]),
      };
      final shifted = shiftMonthlyGoalsRight(months, 0);
      expect(shifted['2026-04']?.goals.single.text, 'x');
    });

    test('shiftSphereMonthlyGoals updates sphere months', () {
      const sphere = Sphere(
        id: 'work',
        name: 'Работа',
        months: {
          '2026-04': MonthData(goals: [Goal(id: '1', text: 'April')]),
        },
      );

      final updated = shiftSphereMonthlyGoals(sphere, 2);

      expect(updated.months['2026-06']?.goals.single.text, 'April');
      expect(updated.months.containsKey('2026-04'), isFalse);
    });
  });

  group('shiftMonthlyGoalsRightForYearlyGoal', () {
    test('shifts only goals with matching yearlyGoalId', () {
      const yg1 = 'yearly-1';
      const yg2 = 'yearly-2';
      final months = {
        '2026-04': MonthData(goals: [
          Goal(id: 'a', text: 'YG1 April', yearlyGoalId: yg1),
          Goal(id: 'b', text: 'YG2 April', yearlyGoalId: yg2),
        ]),
        '2026-05': MonthData(goals: [
          Goal(id: 'c', text: 'YG1 May', yearlyGoalId: yg1),
        ]),
      };

      final shifted = shiftMonthlyGoalsRightForYearlyGoal(months, yg1, 1);

      expect(shifted['2026-04']?.goals.single.text, 'YG2 April');
      expect(shifted['2026-05']?.goals.single.text, 'YG1 April');
      expect(shifted['2026-06']?.goals.single.text, 'YG1 May');
      expect(shifted['2026-07'], isNull);
    });

    test('handles year rollover for single yearly goal', () {
      const yg1 = 'yearly-1';
      final months = {
        '2026-12': MonthData(goals: [
          Goal(id: 'a', text: 'Dec task', yearlyGoalId: yg1),
        ]),
      };

      final shifted = shiftMonthlyGoalsRightForYearlyGoal(months, yg1, 1);

      expect(shifted.containsKey('2026-12'), isFalse);
      expect(shifted['2027-01']?.goals.single.text, 'Dec task');
    });

    test('shiftSphereMonthlyGoalsForYearlyGoal leaves other goals intact', () {
      const yg1 = 'yearly-1';
      const yg2 = 'yearly-2';
      const sphere = Sphere(
        id: 's1',
        name: 'Test',
        months: {
          '2026-03': MonthData(goals: [
            Goal(id: '1', text: 'A', yearlyGoalId: yg1),
            Goal(id: '2', text: 'B', yearlyGoalId: yg2),
          ]),
        },
      );

      final updated = shiftSphereMonthlyGoalsForYearlyGoal(sphere, yg1, 2);

      expect(updated.months['2026-03']?.goals.single.text, 'B');
      expect(updated.months['2026-05']?.goals.single.text, 'A');
    });
  });

  group('parseMonthKey / formatMonthKey / addMonths', () {
    test('parse and format round-trip', () {
      final date = parseMonthKey('2026-04');
      expect(date, DateTime(2026, 4, 1));
      expect(formatMonthKey(date!), '2026-04');
    });

    test('addMonths crosses year boundary', () {
      expect(addMonths(DateTime(2026, 11, 1), 2), DateTime(2027, 1, 1));
    });
  });
}
