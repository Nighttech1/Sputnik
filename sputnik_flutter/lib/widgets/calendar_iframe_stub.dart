import 'package:flutter/material.dart';

/// Заглушка для не-web платформ (iframe недоступен)
Widget buildCalendarIframe(String embedUrl) {
  return Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.calendar_month, size: 48),
        const SizedBox(height: 16),
        Text(
          'Календарь доступен только в веб-версии',
          style: TextStyle(color: Colors.grey[400]),
        ),
      ],
    ),
  );
}
