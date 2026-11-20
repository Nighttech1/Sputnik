// ignore_for_file: avoid_web_libraries_in_flutter

import 'dart:html' as html;

import 'sync_service.dart';

final _callbacks = <Future<void> Function()>[];
bool _inited = false;

void registerWebLifecycleFlush(Future<void> Function() callback) {
  _callbacks.add(callback);
}

void unregisterWebLifecycleFlush(Future<void> Function() callback) {
  _callbacks.remove(callback);
}

void initWebLifecycleSync(SyncService _) {
  if (_inited) return;
  _inited = true;
  try {
    html.document.title = 'Sputnik Life OS';
    html.window.onBeforeUnload.listen((_) => runFlushCallbacks());
    html.document.onVisibilityChange.listen((_) {
      if (html.document.hidden == true) runFlushCallbacks();
    });
  } catch (_) {}
}

/// Вызывает все зарегистрированные flush-коллбэки (например, перед выгрузкой страницы).
void runFlushCallbacks() {
  for (final cb in _callbacks) {
    cb();
  }
}
