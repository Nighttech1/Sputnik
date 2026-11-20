import 'package:flutter/material.dart';

import '../services/sync_service.dart';
import 'app_icon.dart';

/// Две кнопки в AppBar: получить с сервера (облако), отправить на сервер (стрелка).
/// Синхронизация только по нажатию; после правок пользователь жмёт стрелку для push.
/// Облако закрашивается после успешного pull; стрелка закрашивается на 15 сек после успешного push.
class SyncIndicator extends StatelessWidget {
  final SyncService syncService;

  const SyncIndicator({
    super.key,
    required this.syncService,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _PullButton(syncService: syncService),
        const SizedBox(width: 4),
        _PushButton(syncService: syncService),
      ],
    );
  }
}

class _PullButton extends StatelessWidget {
  final SyncService syncService;

  const _PullButton({required this.syncService});

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<SyncStatus>(
      stream: syncService.pullStatusStream,
      initialData: syncService.pullStatus,
      builder: (context, snapshot) {
        final status = snapshot.data ?? SyncStatus.idle;
        return IconButton(
          icon: AppIcon(_pullIcon(status), size: 22, color: _pullColor(context, status)),
          color: _pullColor(context, status),
          iconSize: 22,
          tooltip: _pullTooltip(status),
          onPressed: () async {
            final ok = await syncService.pull();
            if (!context.mounted) return;
            if (ok) {
              final spheres = syncService.lastPullSpheresCount ?? 0;
              final habits = syncService.lastPullHabitsCount ?? 0;
              final dreams = syncService.lastPullDreamsCount ?? 0;
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    'С сервера получено: $spheres сфер, $habits привычек, $dreams мечтаний.',
                  ),
                  duration: const Duration(seconds: 4),
                ),
              );
            } else {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Ошибка pull: ${syncService.lastError ?? "неизвестно"}')),
              );
            }
          },
        );
      },
    );
  }

  IconData _pullIcon(SyncStatus status) {
    switch (status) {
      case SyncStatus.idle:
        return Icons.cloud_outlined;
      case SyncStatus.syncing:
        return Icons.cloud_sync;
      case SyncStatus.success:
        return Icons.cloud_done;
      case SyncStatus.error:
      case SyncStatus.offline:
        return Icons.cloud_off;
    }
  }

  Color _pullColor(BuildContext context, SyncStatus status) {
    final scheme = Theme.of(context).colorScheme;
    switch (status) {
      case SyncStatus.idle:
        return scheme.onSurface.withValues(alpha: 0.7);
      case SyncStatus.syncing:
        return scheme.primary;
      case SyncStatus.success:
        return scheme.primary;
      case SyncStatus.error:
        return scheme.error;
      case SyncStatus.offline:
        return scheme.onSurface.withValues(alpha: 0.5);
    }
  }

  String _pullTooltip(SyncStatus status) {
    switch (status) {
      case SyncStatus.idle:
        return 'Получить данные с сервера';
      case SyncStatus.syncing:
        return 'Загрузка...';
      case SyncStatus.success:
        return 'Данные получены с сервера';
      case SyncStatus.error:
        return 'Ошибка: ${syncService.lastError ?? "неизвестно"}';
      case SyncStatus.offline:
        return 'Нет сети. Нажмите для повтора';
    }
  }
}

class _PushButton extends StatelessWidget {
  final SyncService syncService;

  const _PushButton({required this.syncService});

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<SyncStatus>(
      stream: syncService.pushStatusStream,
      initialData: syncService.pushStatus,
      builder: (context, snapshot) {
        final status = snapshot.data ?? SyncStatus.idle;
        final isFailed = status == SyncStatus.error || status == SyncStatus.offline;
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              icon: AppIcon(_pushIcon(status), size: 22, color: _pushColor(context, status)),
              color: _pushColor(context, status),
              iconSize: 22,
              tooltip: _pushTooltip(status),
              onPressed: () => syncService.push(),
            ),
            if (isFailed)
              Padding(
                padding: const EdgeInsets.only(left: 2),
                child: TextButton(
                  style: TextButton.styleFrom(
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    foregroundColor: Theme.of(context).colorScheme.error,
                  ),
                  onPressed: () => syncService.push(),
                  child: const Text('Повторить', style: TextStyle(fontSize: 12)),
                ),
              ),
          ],
        );
      },
    );
  }

  IconData _pushIcon(SyncStatus status) {
    switch (status) {
      case SyncStatus.idle:
        return Icons.arrow_circle_up_outlined;
      case SyncStatus.syncing:
        return Icons.cloud_sync;
      case SyncStatus.success:
        return Icons.arrow_circle_up;
      case SyncStatus.error:
      case SyncStatus.offline:
        return Icons.arrow_circle_up_outlined;
    }
  }

  Color _pushColor(BuildContext context, SyncStatus status) {
    final scheme = Theme.of(context).colorScheme;
    switch (status) {
      case SyncStatus.idle:
        return scheme.onSurface.withValues(alpha: 0.7);
      case SyncStatus.syncing:
        return scheme.primary;
      case SyncStatus.success:
        return scheme.primary;
      case SyncStatus.error:
        return scheme.error;
      case SyncStatus.offline:
        return scheme.onSurface.withValues(alpha: 0.5);
    }
  }

  String _pushTooltip(SyncStatus status) {
    switch (status) {
      case SyncStatus.idle:
        return 'Отправить данные на сервер';
      case SyncStatus.syncing:
        return 'Отправка...';
      case SyncStatus.success:
        return 'Данные сохранены на сервере';
      case SyncStatus.error:
        return 'Ошибка: ${syncService.lastError ?? "неизвестно"}';
      case SyncStatus.offline:
        return 'Нет сети. Нажмите для повтора';
    }
  }
}
