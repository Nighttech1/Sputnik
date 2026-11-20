import 'sphere.dart';
import 'habit.dart';
import 'dream.dart';
import 'milestone.dart';

/// Полный дамп данных для синхронизации (формат API /api/sync)
class SputnikData {
  final List<Sphere> spheres;
  final List<Habit> habits;
  final List<Dream> dreams;
  final Map<String, MilestoneData> milestones;
  final Map<String, dynamic> settings;
  /// Фоны разделов (ключ раздела → path или data URL). Синхронизируется с сервером.
  final Map<String, String> sectionBackgrounds;

  const SputnikData({
    this.spheres = const [],
    this.habits = const [],
    this.dreams = const [],
    this.milestones = const {},
    this.settings = const {},
    this.sectionBackgrounds = const {},
  });

  factory SputnikData.fromJson(Map<String, dynamic> json) {
    final spheresList = json['spheres'];
    final spheres = (spheresList is List ? spheresList : [])
        .map((s) => Sphere.fromJson(s is Map ? Map<String, dynamic>.from(s) : {}))
        .toList();

    final habitsList = json['habits'];
    final habits = (habitsList is List ? habitsList : [])
        .map((h) => Habit.fromJson(h is Map ? Map<String, dynamic>.from(h) : {}))
        .toList();

    final dreamsList = json['dreams'];
    final dreams = (dreamsList is List ? dreamsList : [])
        .map((d) => Dream.fromJson(d is Map ? Map<String, dynamic>.from(d) : {}))
        .toList();

    final milestones = <String, MilestoneData>{};
    final rawMilestones = json['milestones'];
    final milestonesMap = rawMilestones is Map ? Map<String, dynamic>.from(rawMilestones) : {};
    for (final e in milestonesMap.entries) {
      milestones[e.key] = MilestoneData.fromJson(
        e.value is Map ? Map<String, dynamic>.from(e.value as Map) : {},
      );
    }

    final rawSettings = json['settings'];
    final settings = rawSettings is Map ? Map<String, dynamic>.from(rawSettings) : <String, dynamic>{};

    final rawSectionBg = json['section_backgrounds'];
    final sectionBackgrounds = <String, String>{};
    if (rawSectionBg is Map) {
      for (final e in rawSectionBg.entries) {
        final k = e.key?.toString();
        final v = e.value?.toString();
        if (k != null && v != null) sectionBackgrounds[k] = v;
      }
    }

    return SputnikData(
      spheres: spheres,
      habits: habits,
      dreams: dreams,
      milestones: milestones,
      settings: settings,
      sectionBackgrounds: sectionBackgrounds,
    );
  }

  Map<String, dynamic> toJson() => {
        'spheres': spheres.map((s) => s.toJson()).toList(),
        'habits': habits.map((h) => h.toJson()).toList(),
        'dreams': dreams.map((d) => d.toJson()).toList(),
        'milestones': milestones.map((k, v) => MapEntry(k, v.toJson())),
        'settings': settings,
        'section_backgrounds': sectionBackgrounds,
      };
}
