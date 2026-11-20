import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:sputnik_flutter/screens/temporal/temporal_screen.dart';
import 'package:sputnik_flutter/services/calendar_feed_service.dart';

void main() {
  group('CalendarFeedService', () {
    test('publicIcalUrl encodes calendar id', () {
      expect(
        CalendarFeedService.publicIcalUrl('user@gmail.com'),
        'https://calendar.google.com/calendar/ical/user%40gmail.com/public/basic.ics',
      );
    });

    test('publicIcalUrl for default calendar id is valid', () {
      final url = CalendarFeedService.publicIcalUrl(defaultCalendarId);
      expect(url, contains('calendar.google.com'));
      expect(url, contains('/ical/'));
      expect(url, endsWith('/public/basic.ics'));
      expect(Uri.tryParse(url), isNotNull);
    });

    test('getUpcomingEvents returns empty for empty calendar id', () async {
      final events = await CalendarFeedService.getUpcomingEvents('');
      expect(events, isEmpty);
    });

    test('CalendarEvent has required fields', () {
      final e = CalendarEvent(
        start: DateTime(2025, 2, 25, 10, 0),
        end: DateTime(2025, 2, 25, 11, 0),
        summary: 'Test',
      );
      expect(e.summary, 'Test');
      expect(e.start.isBefore(e.end), isTrue);
    });

    test('calendarIdFromEmbedUrl decodes base64 src', () {
      const email = 'test@example.com';
      final encoded = base64.encode(utf8.encode(email));
      final url = 'https://calendar.google.com/calendar/embed?src=$encoded&ctz=UTC';
      expect(CalendarFeedService.calendarIdFromEmbedUrl(url), email);
    });

    test('calendarIdFromEmbedUrl returns null for empty or invalid url', () {
      expect(CalendarFeedService.calendarIdFromEmbedUrl(''), isNull);
      expect(CalendarFeedService.calendarIdFromEmbedUrl('https://example.com'), isNull);
    });
  });
}
