import 'goal.dart';

/// Данные месяца (ключ: "YYYY-MM")
class MonthData {
  final List<Goal> goals;

  const MonthData({this.goals = const []});

  factory MonthData.fromJson(Map<String, dynamic> json) {
    final goalsList = json['goals'] as List<dynamic>? ?? [];
    return MonthData(
      goals: goalsList
          .map((g) => Goal.fromJson(g as Map<String, dynamic>))
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'goals': goals.map((g) => g.toJson()).toList(),
      };

  MonthData copyWith({List<Goal>? goals}) =>
      MonthData(goals: goals ?? this.goals);
}

/// Цель на год (yearlyGoals)
class YearlyGoalData {
  final String text;
  final int progress;
  final bool isManual;

  const YearlyGoalData({
    this.text = '',
    this.progress = 0,
    this.isManual = false,
  });

  factory YearlyGoalData.fromJson(Map<String, dynamic> json) => YearlyGoalData(
        text: json['text'] as String? ?? '',
        progress: (json['progress'] is int)
            ? json['progress'] as int
            : int.tryParse(json['progress']?.toString() ?? '0') ?? 0,
        isManual: json['isManual'] as bool? ?? false,
      );

  Map<String, dynamic> toJson() => {
        'text': text,
        'progress': progress,
        'isManual': isManual,
      };
}

/// Годовая цель (yearlyGoalsArray)
class YearlyGoalItem {
  final String id;
  final String text;
  final int progress;
  final String notes;

  const YearlyGoalItem({
    required this.id,
    this.text = '',
    this.progress = 0,
    this.notes = '',
  });

  factory YearlyGoalItem.fromJson(Map<String, dynamic> json) => YearlyGoalItem(
        id: json['id'] as String? ?? '',
        text: json['text'] as String? ?? '',
        progress: (json['progress'] is int)
            ? json['progress'] as int
            : int.tryParse(json['progress']?.toString() ?? '0') ?? 0,
        notes: json['notes'] as String? ?? '',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'text': text,
        'progress': progress,
        'notes': notes,
      };

  YearlyGoalItem copyWith({
    String? id,
    String? text,
    int? progress,
    String? notes,
  }) =>
      YearlyGoalItem(
        id: id ?? this.id,
        text: text ?? this.text,
        progress: progress ?? this.progress,
        notes: notes ?? this.notes,
      );
}

/// Сфера жизни (Objectives)
class Sphere {
  final String id;
  final String name;
  final String? image;
  /// Символ/смайлик сферы (emoji или короткий текст)
  final String? icon;
  final Map<String, YearlyGoalData> yearlyGoals;
  final Map<String, List<YearlyGoalItem>> yearlyGoalsArray;
  final Map<String, MonthData> months;

  const Sphere({
    required this.id,
    required this.name,
    this.image,
    this.icon,
    this.yearlyGoals = const {},
    this.yearlyGoalsArray = const {},
    this.months = const {},
  });

  factory Sphere.fromJson(Map<String, dynamic> json) {
    final yearlyGoals = <String, YearlyGoalData>{};
    final rawYearlyGoals = json['yearlyGoals'];
    final yearlyGoalsMap = rawYearlyGoals is Map ? Map<String, dynamic>.from(rawYearlyGoals) : {};
    for (final e in yearlyGoalsMap.entries) {
      yearlyGoals[e.key] = YearlyGoalData.fromJson(
        e.value is Map ? Map<String, dynamic>.from(e.value as Map) : {},
      );
    }

    final yearlyGoalsArray = <String, List<YearlyGoalItem>>{};
    final rawYearlyGoalsArray = json['yearlyGoalsArray'];
    final yearlyGoalsArrayMap = rawYearlyGoalsArray is Map ? Map<String, dynamic>.from(rawYearlyGoalsArray) : {};
    for (final e in yearlyGoalsArrayMap.entries) {
      final list = e.value is List ? e.value as List : [];
      yearlyGoalsArray[e.key] = list
          .map((g) => YearlyGoalItem.fromJson(g is Map ? Map<String, dynamic>.from(g) : {}))
          .toList();
    }

    final months = <String, MonthData>{};
    final rawMonths = json['months'];
    final monthsMap = rawMonths is Map ? Map<String, dynamic>.from(rawMonths) : {};
    for (final e in monthsMap.entries) {
      months[e.key] = MonthData.fromJson(
        e.value is Map ? Map<String, dynamic>.from(e.value as Map) : {},
      );
    }

    return Sphere(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      image: json['image'] as String?,
      icon: json['icon'] as String?,
      yearlyGoals: yearlyGoals,
      yearlyGoalsArray: yearlyGoalsArray,
      months: months,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'image': image,
        'icon': icon,
        'yearlyGoals': yearlyGoals.map((k, v) => MapEntry(k, v.toJson())),
        'yearlyGoalsArray': yearlyGoalsArray.map(
          (k, v) => MapEntry(k, v.map((g) => g.toJson()).toList()),
        ),
        'months': months.map((k, v) => MapEntry(k, v.toJson())),
      };

  Sphere copyWith({
    String? id,
    String? name,
    String? image,
    String? icon,
    Map<String, YearlyGoalData>? yearlyGoals,
    Map<String, List<YearlyGoalItem>>? yearlyGoalsArray,
    Map<String, MonthData>? months,
  }) =>
      Sphere(
        id: id ?? this.id,
        name: name ?? this.name,
        image: image ?? this.image,
        icon: icon ?? this.icon,
        yearlyGoals: yearlyGoals ?? this.yearlyGoals,
        yearlyGoalsArray: yearlyGoalsArray ?? this.yearlyGoalsArray,
        months: months ?? this.months,
      );
}
