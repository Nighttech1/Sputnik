/// Архив месяца по привычке
class HabitArchiveEntry {
  final int completionRate;
  final int bestStreak;
  final Map<String, bool> completedDays;
  final String note;
  final String archivedAt;

  const HabitArchiveEntry({
    this.completionRate = 0,
    this.bestStreak = 0,
    this.completedDays = const {},
    this.note = '',
    this.archivedAt = '',
  });

  factory HabitArchiveEntry.fromJson(Map<String, dynamic> json) {
    final completedDays = <String, bool>{};
    for (final e in (json['completedDays'] as Map<String, dynamic>? ?? {}).entries) {
      completedDays[e.key] = e.value == true;
    }
    return HabitArchiveEntry(
      completionRate: (json['completionRate'] is int)
          ? json['completionRate'] as int
          : int.tryParse(json['completionRate']?.toString() ?? '0') ?? 0,
      bestStreak: (json['bestStreak'] is int)
          ? json['bestStreak'] as int
          : int.tryParse(json['bestStreak']?.toString() ?? '0') ?? 0,
      completedDays: completedDays,
      note: json['note'] as String? ?? '',
      archivedAt: json['archivedAt'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'completionRate': completionRate,
        'bestStreak': bestStreak,
        'completedDays': completedDays,
        'note': note,
        'archivedAt': archivedAt,
      };
}

/// Привычка (Biometrics)
class Habit {
  final String id;
  final String name;
  final Map<String, bool> completedDays;
  final int bestStreak;
  final String journal;
  final String createdAt;
  final Map<String, HabitArchiveEntry> archive;

  const Habit({
    required this.id,
    required this.name,
    this.completedDays = const {},
    this.bestStreak = 0,
    this.journal = '',
    this.createdAt = '',
    this.archive = const {},
  });

  factory Habit.fromJson(Map<String, dynamic> json) {
    final completedDays = <String, bool>{};
    for (final e in (json['completedDays'] as Map<String, dynamic>? ?? {}).entries) {
      completedDays[e.key] = e.value == true;
    }

    final archive = <String, HabitArchiveEntry>{};
    for (final e in (json['archive'] as Map<String, dynamic>? ?? {}).entries) {
      archive[e.key] = HabitArchiveEntry.fromJson(
        e.value is Map<String, dynamic> ? e.value : {},
      );
    }

    return Habit(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      completedDays: completedDays,
      bestStreak: (json['bestStreak'] is int)
          ? json['bestStreak'] as int
          : int.tryParse(json['bestStreak']?.toString() ?? '0') ?? 0,
      journal: json['journal'] as String? ?? '',
      createdAt: json['createdAt'] as String? ?? '',
      archive: archive,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'completedDays': completedDays,
        'bestStreak': bestStreak,
        'journal': journal,
        'createdAt': createdAt,
        'archive': archive.map((k, v) => MapEntry(k, v.toJson())),
      };

  Habit copyWith({
    String? id,
    String? name,
    Map<String, bool>? completedDays,
    int? bestStreak,
    String? journal,
    String? createdAt,
    Map<String, HabitArchiveEntry>? archive,
  }) =>
      Habit(
        id: id ?? this.id,
        name: name ?? this.name,
        completedDays: completedDays ?? Map.from(this.completedDays),
        bestStreak: bestStreak ?? this.bestStreak,
        journal: journal ?? this.journal,
        createdAt: createdAt ?? this.createdAt,
        archive: archive ?? Map.from(this.archive),
      );
}
