import 'sync_service.dart';

import 'web_lifecycle_stub.dart'
    if (dart.library.js_interop) 'web_lifecycle_web.dart' as impl;

void registerWebLifecycleFlush(Future<void> Function() callback) =>
    impl.registerWebLifecycleFlush(callback);
void unregisterWebLifecycleFlush(Future<void> Function() callback) =>
    impl.unregisterWebLifecycleFlush(callback);
void initWebLifecycleSync(SyncService syncService) =>
    impl.initWebLifecycleSync(syncService);
