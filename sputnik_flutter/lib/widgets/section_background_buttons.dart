import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/section_background_service.dart';

/// Кнопки «Установить фон» и «Удалить фон» для раздела.
class SectionBackgroundButtons extends StatelessWidget {
  const SectionBackgroundButtons({
    super.key,
    required this.routeKey,
  });

  final String routeKey;

  @override
  Widget build(BuildContext context) {
    return Consumer<SectionBackgroundService>(
      builder: (context, service, _) {
        final hasBackground = service.getCachedBackground(routeKey) != null;
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              onPressed: () async {
                final ok = await service.pickAndSetBackgroundForRoute(routeKey);
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(ok ? 'Фон установлен' : 'Не удалось установить фон'),
                    ),
                  );
                }
              },
              icon: const Icon(Icons.wallpaper),
              tooltip: 'Установить фон',
            ),
            if (hasBackground)
              IconButton(
                onPressed: () async {
                  await service.clearBackground(routeKey);
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Фон удалён')),
                    );
                  }
                },
                icon: const Icon(Icons.delete_outline),
                tooltip: 'Удалить фон',
              ),
          ],
        );
      },
    );
  }
}
