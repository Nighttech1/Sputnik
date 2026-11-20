import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/goal.dart';

void main() {
  test('legacy Goal json without weeks still parses', () {
    final g = Goal.fromJson({
      'id': '1',
      'text': 'Ship',
      'progress': 40,
    });
    expect(g.weeks, isEmpty);
    expect(g.rolledProgress, 40);
  });

  test('day checkboxes roll up to week and month donut', () {
    var g = Goal(
      id: 'm1',
      text: 'Month',
      weeks: defaultMonthWeeks(prefix: 'w'),
    );
    expect(g.rolledProgress, 0);
    final w0 = g.weeks.first;
    final days = w0.days.map((d) => d.copyWith(done: true)).toList();
    g = g.copyWith(
      weeks: [w0.copyWith(days: days), ...g.weeks.skip(1)],
    );
    expect(g.weeks.first.progress, 100);
    expect(g.rolledProgress, 25);
    final json = g.toJson();
    expect(json['weeks'], isNotEmpty);
    expect(Goal.fromJson(json).rolledProgress, 25);
  });
}
