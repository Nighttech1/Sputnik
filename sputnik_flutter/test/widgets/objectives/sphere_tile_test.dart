import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/widgets/objectives/sphere_tile.dart';

void main() {
  testWidgets('SphereTile shows all yearly goals for current year',
      (tester) async {
    final currentYear = DateTime.now().year.toString();
    final sphere = Sphere(
      id: 's1',
      name: 'Work',
      yearlyGoalsArray: {
        currentYear: const [
          YearlyGoalItem(id: 'g1', text: 'Launch MVP', progress: 25),
          YearlyGoalItem(id: 'g2', text: 'Hire first teammate', progress: 10),
          YearlyGoalItem(id: 'g3', text: 'Reach PMF', progress: 5),
        ],
      },
      months: const {},
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 380,
            height: 320,
            child: SphereTile(
              sphere: sphere,
              onTap: () {},
            ),
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Launch MVP'), findsOneWidget);
    expect(find.text('Hire first teammate'), findsOneWidget);
    expect(find.text('Reach PMF'), findsOneWidget);
  });
}

