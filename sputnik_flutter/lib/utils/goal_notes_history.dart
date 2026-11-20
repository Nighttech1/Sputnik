import '../models/goal.dart';
import '../models/sphere.dart';
import 'monthly_goals_shift.dart';

/// Поиск и навигация по tactical / yearly notes без изменения схемы данных.
class GoalNotesHistory {
  const GoalNotesHistory._();

  /// Находит месячную цель в [monthKey]: сначала по [goalId], иначе по [yearlyGoalId].
  static Goal? findMonthlyGoal(
    Sphere sphere,
    String monthKey, {
    required String goalId,
    String? yearlyGoalId,
  }) {
    final goals = sphere.months[monthKey]?.goals ?? const <Goal>[];
    for (final g in goals) {
      if (g.id == goalId) return g;
    }
    if (yearlyGoalId != null) {
      for (final g in goals) {
        if (g.yearlyGoalId == yearlyGoalId) return g;
      }
    }
    return null;
  }

  /// Ключи месяцев (YYYY-MM), где есть цель с тем же id или yearlyGoalId.
  /// Сортировка по возрастанию даты.
  static List<String> monthsWithRelatedGoals(
    Sphere sphere, {
    required String goalId,
    String? yearlyGoalId,
  }) {
    final keys = <String>[];
    for (final e in sphere.months.entries) {
      if (e.value.goals.isEmpty) continue;
      if (parseMonthKey(e.key) == null) continue;
      final found = findMonthlyGoal(
        sphere,
        e.key,
        goalId: goalId,
        yearlyGoalId: yearlyGoalId,
      );
      if (found != null) keys.add(e.key);
    }
    keys.sort((a, b) {
      final da = parseMonthKey(a)!;
      final db = parseMonthKey(b)!;
      return da.compareTo(db);
    });
    return keys;
  }

  /// Годы, в которых есть хотя бы одна годовая цель (с notes или без).
  static List<int> yearsWithYearlyGoals(Sphere sphere) {
    final years = <int>{};
    for (final e in sphere.yearlyGoalsArray.entries) {
      final y = int.tryParse(e.key);
      if (y != null && e.value.isNotEmpty) years.add(y);
    }
    final list = years.toList()..sort();
    return list;
  }

  static List<YearlyGoalItem> yearlyGoalsFor(Sphere sphere, int year) =>
      List<YearlyGoalItem>.from(
        sphere.yearlyGoalsArray[year.toString()] ?? const <YearlyGoalItem>[],
      );
}
