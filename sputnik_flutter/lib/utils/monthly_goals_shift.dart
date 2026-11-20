import '../models/goal.dart';
import '../models/sphere.dart';

/// Парсит ключ месяца «YYYY-MM» в [DateTime] (1-е число месяца).
DateTime? parseMonthKey(String key) {
  final parts = key.split('-');
  if (parts.length != 2) return null;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  if (year == null || month == null || month < 1 || month > 12) return null;
  return DateTime(year, month, 1);
}

/// Форматирует дату в ключ «YYYY-MM».
String formatMonthKey(DateTime date) =>
    '${date.year}-${date.month.toString().padLeft(2, '0')}';

/// Добавляет [months] к дате с учётом перехода года.
DateTime addMonths(DateTime date, int months) {
  var year = date.year;
  var month = date.month + months;
  while (month > 12) {
    month -= 12;
    year++;
  }
  while (month < 1) {
    month += 12;
    year--;
  }
  return DateTime(year, month, 1);
}

/// Сдвигает все месячные цели на [shiftMonths] месяцев вправо (положительное значение).
/// Месяцы без целей не переносятся. Исходные ключи очищаются.
Map<String, MonthData> shiftMonthlyGoalsRight(
  Map<String, MonthData> months,
  int shiftMonths,
) {
  if (shiftMonths == 0) return Map<String, MonthData>.from(months);

  final entries = <({String key, DateTime date, MonthData data})>[];
  for (final e in months.entries) {
    if (e.value.goals.isEmpty) continue;
    final date = parseMonthKey(e.key);
    if (date == null) continue;
    entries.add((key: e.key, date: date, data: e.value));
  }

  entries.sort((a, b) => b.date.compareTo(a.date));

  final result = Map<String, MonthData>.from(months);
  for (final entry in entries) {
    result.remove(entry.key);
  }

  for (final entry in entries) {
    final newKey = formatMonthKey(addMonths(entry.date, shiftMonths));
    result[newKey] = entry.data;
  }

  return result;
}

/// Сдвигает месячные цели с указанным [yearlyGoalId] на [shiftMonths] месяцев вправо.
/// Цели других годовых задач и месяцы без подходящих целей не затрагиваются.
Map<String, MonthData> shiftMonthlyGoalsRightForYearlyGoal(
  Map<String, MonthData> months,
  String yearlyGoalId,
  int shiftMonths,
) {
  if (shiftMonths == 0) return Map<String, MonthData>.from(months);

  final toShift = <({DateTime date, Goal goal})>[];
  for (final e in months.entries) {
    final date = parseMonthKey(e.key);
    if (date == null) continue;
    for (final g in e.value.goals) {
      if (g.yearlyGoalId == yearlyGoalId) {
        toShift.add((date: date, goal: g));
      }
    }
  }

  if (toShift.isEmpty) return Map<String, MonthData>.from(months);

  final result = <String, MonthData>{};
  for (final e in months.entries) {
    final kept = e.value.goals.where((g) => g.yearlyGoalId != yearlyGoalId).toList();
    if (kept.isNotEmpty) {
      result[e.key] = MonthData(goals: kept);
    }
  }

  toShift.sort((a, b) => b.date.compareTo(a.date));

  for (final entry in toShift) {
    final newKey = formatMonthKey(addMonths(entry.date, shiftMonths));
    final existing = result[newKey]?.goals ?? <Goal>[];
    result[newKey] = MonthData(goals: [...existing, entry.goal]);
  }

  return result;
}

/// Сдвигает месячные цели сферы на [shiftMonths] месяцев вправо.
Sphere shiftSphereMonthlyGoals(Sphere sphere, int shiftMonths) {
  if (shiftMonths == 0) return sphere;
  return sphere.copyWith(
    months: shiftMonthlyGoalsRight(sphere.months, shiftMonths),
  );
}

/// Сдвигает месячные цели одной годовой задачи на [shiftMonths] месяцев вправо.
Sphere shiftSphereMonthlyGoalsForYearlyGoal(
  Sphere sphere,
  String yearlyGoalId,
  int shiftMonths,
) {
  if (shiftMonths == 0) return sphere;
  return sphere.copyWith(
    months: shiftMonthlyGoalsRightForYearlyGoal(
      sphere.months,
      yearlyGoalId,
      shiftMonths,
    ),
  );
}
