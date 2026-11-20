import 'dart:convert';

import '../models/sputnik_data.dart';
import '../models/sphere.dart';
import '../models/habit.dart';
import '../models/dream.dart';
import '../models/milestone.dart';

/// Парсер данных из LocalStorage старого приложения.
/// Ключи: sputnik_spheres_v2, sputnik_habits_v2, sputnik_dreams_v2, sputnik_milestones_v2,
/// sputnik_bg_image, sputnik_calendar_id, sputnik_bg_brightness, cortana_settings
class ExportParser {
  /// Парсит JSON в формате экспорта из старого приложения.
  /// Формат: { spheres: [...], habits: [...], dreams: [...], milestones: {...}, settings: {...} }
  /// или отдельные ключи: { sputnik_spheres_v2: "[...]", ... }
  static SputnikData parse(dynamic json) {
    if (json is String) {
      try {
        json = jsonDecode(json);
      } catch (_) {
        json = <String, dynamic>{};
      }
    }
    if (json is! Map<String, dynamic>) {
      json = <String, dynamic>{};
    }

    // Если это уже формат sync (spheres, habits, ...)
    if (json.containsKey('spheres')) {
      return SputnikData.fromJson(json);
    }

    // Формат из localStorage (отдельные ключи)
    final spheres = _parseSpheres(json['sputnik_spheres_v2']);
    final habits = _parseHabits(json['sputnik_habits_v2']);
    final dreams = _parseDreams(json['sputnik_dreams_v2']);
    final milestones = _parseMilestones(json['sputnik_milestones_v2']);
    final settings = <String, dynamic>{
      'bgImage': json['sputnik_bg_image'],
      'calendarId': json['sputnik_calendar_id'],
      'bgBrightness': json['sputnik_bg_brightness'],
    };
    final cortana = _parseJson(json['cortana_settings']);
    if (cortana.isNotEmpty) {
      settings['cortana'] = cortana;
    }

    return SputnikData(
      spheres: spheres,
      habits: habits,
      dreams: dreams,
      milestones: milestones,
      settings: settings,
    );
  }

  static List<Sphere> _parseSpheres(dynamic value) {
    if (value == null) return [];
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return [];
      }
    }
    if (value is! List) return [];
    return value
        .map((s) => Sphere.fromJson(s is Map<String, dynamic> ? s : {}))
        .toList();
  }

  static List<Habit> _parseHabits(dynamic value) {
    if (value == null) return [];
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return [];
      }
    }
    if (value is! List) return [];
    return value
        .map((h) => Habit.fromJson(h is Map<String, dynamic> ? h : {}))
        .toList();
  }

  static List<Dream> _parseDreams(dynamic value) {
    if (value == null) return [];
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return [];
      }
    }
    if (value is! List) return [];
    return value
        .map((d) => Dream.fromJson(d is Map<String, dynamic> ? d : {}))
        .toList();
  }

  static Map<String, MilestoneData> _parseMilestones(dynamic value) {
    if (value == null) return {};
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return {};
      }
    }
    if (value is! Map) return {};
    final result = <String, MilestoneData>{};
    for (final e in value.entries) {
      result[e.key.toString()] = MilestoneData.fromJson(
        e.value is Map<String, dynamic> ? e.value : {},
      );
    }
    return result;
  }

  static Map<String, dynamic> _parseJson(dynamic value) {
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return {};
      }
    }
    if (value is Map<String, dynamic>) return value;
    return {};
  }
}
