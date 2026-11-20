import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/models/goal.dart';
import 'package:sputnik_flutter/models/habit.dart';
import 'package:sputnik_flutter/models/dream.dart';
import 'package:sputnik_flutter/models/milestone.dart';
import 'package:sputnik_flutter/models/sputnik_data.dart';
import 'package:sputnik_flutter/utils/export_parser.dart';

void main() {
  group('Sphere', () {
    test('fromJson toJson round-trip', () {
      final sphere = Sphere(
        id: 'work',
        name: 'Работа',
        image: 'https://example.com/img.jpg',
        yearlyGoals: {
          '2024': YearlyGoalData(text: 'Цель года', progress: 45, isManual: false),
        },
        yearlyGoalsArray: {
          '2024': [
            YearlyGoalItem(id: 'g1', text: 'Подцель 1', progress: 50),
          ],
        },
        months: {
          '2024-00': MonthData(goals: [
            Goal(id: 'm1', text: 'Задача', progress: 100, note: 'Заметка'),
          ]),
        },
      );
      final json = sphere.toJson();
      final restored = Sphere.fromJson(json);
      expect(restored.id, sphere.id);
      expect(restored.name, sphere.name);
      expect(restored.image, sphere.image);
      expect(restored.yearlyGoals['2024']?.text, sphere.yearlyGoals['2024']?.text);
      expect(restored.months['2024-00']?.goals.length, 1);
      expect(restored.months['2024-00']?.goals.first.text, 'Задача');
    });
  });

  group('Habit', () {
    test('fromJson toJson round-trip', () {
      final habit = Habit(
        id: 'h1',
        name: 'Бег',
        completedDays: {'2024-01-15': true, '2024-01-16': true},
        bestStreak: 5,
        journal: 'Заметки',
        createdAt: '2024-01-01T00:00:00.000Z',
      );
      final json = habit.toJson();
      final restored = Habit.fromJson(json);
      expect(restored.id, habit.id);
      expect(restored.name, habit.name);
      expect(restored.completedDays['2024-01-15'], true);
      expect(restored.bestStreak, 5);
    });
  });

  group('Dream', () {
    test('fromJson toJson round-trip', () {
      final dream = Dream(
        id: 'd1',
        title: 'Мечта',
        description: 'Описание',
        image: 'https://example.com/dream.jpg',
      );
      final json = dream.toJson();
      final restored = Dream.fromJson(json);
      expect(restored.id, dream.id);
      expect(restored.title, dream.title);
      expect(restored.image, dream.image);
    });
  });

  group('SputnikData', () {
    test('fromJson toJson round-trip', () {
      final data = SputnikData(
        spheres: [
          Sphere(id: 's1', name: 'Сфера'),
        ],
        habits: [
          Habit(id: 'h1', name: 'Привычка'),
        ],
        dreams: [
          Dream(id: 'd1', title: 'Мечта'),
        ],
        milestones: {
          '25': MilestoneData(title: 'Веха 25', text: 'Описание'),
        },
      );
      final json = data.toJson();
      final restored = SputnikData.fromJson(json);
      expect(restored.spheres.length, 1);
      expect(restored.habits.length, 1);
      expect(restored.dreams.length, 1);
      expect(restored.milestones['25']?.title, 'Веха 25');
    });
  });

  group('ExportParser', () {
    test('parse sync format', () {
      final json = {
        'spheres': [
          {'id': 'work', 'name': 'Работа', 'months': {}, 'yearlyGoals': {}},
        ],
        'habits': [],
        'dreams': [],
        'milestones': {},
        'settings': {},
      };
      final data = ExportParser.parse(json);
      expect(data.spheres.length, 1);
      expect(data.spheres.first.name, 'Работа');
    });

    test('parse localStorage format', () {
      final json = {
        'sputnik_spheres_v2': '[{"id":"w","name":"Work","months":{},"yearlyGoals":{}}]',
        'sputnik_habits_v2': '[]',
        'sputnik_dreams_v2': '[]',
        'sputnik_milestones_v2': '{}',
      };
      final data = ExportParser.parse(json);
      expect(data.spheres.length, 1);
      expect(data.spheres.first.name, 'Work');
    });
  });
}
