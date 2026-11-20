/// День внутри недельной задачи (чекбокс). Additive JSON.
class DayTask {
  final String id;
  final String text;
  final bool done;

  const DayTask({
    required this.id,
    this.text = '',
    this.done = false,
  });

  factory DayTask.fromJson(Map<String, dynamic> json) => DayTask(
        id: json['id'] as String? ?? '',
        text: json['text'] as String? ?? '',
        done: json['done'] as bool? ?? false,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'text': text,
        'done': done,
      };

  DayTask copyWith({String? id, String? text, bool? done}) => DayTask(
        id: id ?? this.id,
        text: text ?? this.text,
        done: done ?? this.done,
      );
}

/// Недельная задача. Донат = доля выполненных дней.
class WeekTask {
  final String id;
  final String text;
  final List<DayTask> days;

  const WeekTask({
    required this.id,
    this.text = '',
    this.days = const [],
  });

  factory WeekTask.fromJson(Map<String, dynamic> json) {
    final raw = json['days'];
    final days = raw is List
        ? raw
            .whereType<Map>()
            .map((e) => DayTask.fromJson(Map<String, dynamic>.from(e)))
            .toList()
        : <DayTask>[];
    return WeekTask(
      id: json['id'] as String? ?? '',
      text: json['text'] as String? ?? '',
      days: days,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'text': text,
        'days': days.map((d) => d.toJson()).toList(),
      };

  int get progress {
    if (days.isEmpty) return 0;
    final done = days.where((d) => d.done).length;
    return ((done / days.length) * 100).round();
  }

  WeekTask copyWith({String? id, String? text, List<DayTask>? days}) =>
      WeekTask(
        id: id ?? this.id,
        text: text ?? this.text,
        days: days ?? this.days,
      );
}

const _weekdayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

List<WeekTask> defaultMonthWeeks({String prefix = 'w'}) {
  return List.generate(4, (wi) {
    final weekId = '$prefix-${wi + 1}';
    return WeekTask(
      id: weekId,
      text: 'Неделя ${wi + 1}',
      days: List.generate(7, (di) {
        return DayTask(
          id: '$weekId-d$di',
          text: _weekdayLabels[di],
          done: false,
        );
      }),
    );
  });
}

/// Месячная или годовая цель
class Goal {
  final String id;
  final String text;
  final int progress;
  final String note;
  final bool isCollapsed;
  /// ID годовой цели, к которой привязана эта месячная цель (для хронологического древа)
  final String? yearlyGoalId;
  /// Недели с дневными чекбоксами (additive; старые дампы без поля → []).
  final List<WeekTask> weeks;

  const Goal({
    required this.id,
    this.text = '',
    this.progress = 0,
    this.note = '',
    this.isCollapsed = false,
    this.yearlyGoalId,
    this.weeks = const [],
  });

  factory Goal.fromJson(Map<String, dynamic> json) {
    final rawWeeks = json['weeks'];
    final weeks = rawWeeks is List
        ? rawWeeks
            .whereType<Map>()
            .map((e) => WeekTask.fromJson(Map<String, dynamic>.from(e)))
            .toList()
        : <WeekTask>[];
    return Goal(
      id: json['id'] as String? ?? '',
      text: json['text'] as String? ?? '',
      progress: (json['progress'] is int)
          ? json['progress'] as int
          : int.tryParse(json['progress']?.toString() ?? '0') ?? 0,
      note: json['note'] as String? ?? '',
      isCollapsed: json['isCollapsed'] as bool? ?? false,
      yearlyGoalId: json['yearlyGoalId'] as String?,
      weeks: weeks,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'text': text,
        'progress': rolledProgress,
        'note': note,
        'isCollapsed': isCollapsed,
        'yearlyGoalId': yearlyGoalId,
        'weeks': weeks.map((w) => w.toJson()).toList(),
      };

  int get rolledProgress {
    if (weeks.isEmpty) return progress;
    final total = weeks.fold<int>(0, (a, w) => a + w.progress);
    return (total / weeks.length).round();
  }

  Goal copyWith({
    String? id,
    String? text,
    int? progress,
    String? note,
    bool? isCollapsed,
    String? yearlyGoalId,
    List<WeekTask>? weeks,
  }) =>
      Goal(
        id: id ?? this.id,
        text: text ?? this.text,
        progress: progress ?? this.progress,
        note: note ?? this.note,
        isCollapsed: isCollapsed ?? this.isCollapsed,
        yearlyGoalId: yearlyGoalId ?? this.yearlyGoalId,
        weeks: weeks ?? this.weeks,
      );
}
