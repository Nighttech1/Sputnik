import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/widgets/objectives/neural_synapse_modal.dart';

void main() {
  group('Evolution Tree timeline layout', () {
    test('segment width factor and text insets', () {
      expect(evolutionTreeSegmentWidthFactor, 2);
      expect(evolutionTreeMonthColumnWidth(1.0), 112);
      expect(evolutionTreeYearlyColumnWidth(1.0), 200);
      expect(evolutionTreeContentWidth(1.0), 1800);
      expect(evolutionTreeMonthTextWidth(1.0), 100);
      expect(evolutionTreeYearlyTextWidth(1.0), 188);
    });

    test('layout scales with timeline zoom', () {
      expect(evolutionTreeContentWidth(2.0), 3600);
      expect(evolutionTreeMonthColumnWidth(2.0), 224);
      expect(evolutionTreeMonthTextWidth(2.0), 212);
    });
  });
}
