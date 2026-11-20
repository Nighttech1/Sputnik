import 'sync_service.dart';

/// Заглушка: на не-web платформах ничего не делаем.
void registerWebLifecycleFlush(Future<void> Function() callback) {}
void unregisterWebLifecycleFlush(Future<void> Function() callback) {}
void initWebLifecycleSync(SyncService syncService) {}
