import 'package:flutter_test/flutter_test.dart';

import 'package:sputnik_flutter/screens/lock_screen.dart';

void main() {
  group('LockScreen', () {
    test('default password is forward unto dawn', () {
      expect(defaultAppPassword, 'forward unto dawn');
    });
  });
}
