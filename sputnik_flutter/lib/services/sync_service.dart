import 'dart:async';
import 'dart:convert';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../models/models.dart';
import '../repositories/repositories.dart';
import 'section_background_service.dart';

/// Статус синхронизации
enum SyncStatus {
  idle,
  syncing,
  success,
  error,
  offline,
}

/// Сервис синхронизации с backend.
/// pull() — загрузка с сервера, push() — отправка изменений.
/// Last-write-wins: при конфликте используется более свежая версия (по updatedAt).
class SyncService {
  final SputnikRepository _sputnikRepo;
  // ignore: unused_field
  final SettingsRepository _settingsRepo;
  final SectionBackgroundService? _sectionBackgroundService;

  SyncStatus _status = SyncStatus.idle;
  SyncStatus _pullStatus = SyncStatus.idle;
  SyncStatus _pushStatus = SyncStatus.idle;
  String? _lastError;
  Timer? _connectivityTimer;
  Timer? _autoSyncTimer;
  Timer? _pushSuccessResetTimer;
  String? _lastSyncedFingerprint;
  bool _autoSyncBusy = false;

  /// Количество записей, полученных при последнем успешном pull (для сообщения пользователю).
  int? get lastPullSpheresCount => _lastPullSpheresCount;
  int? get lastPullHabitsCount => _lastPullHabitsCount;
  int? get lastPullDreamsCount => _lastPullDreamsCount;
  int? _lastPullSpheresCount;
  int? _lastPullHabitsCount;
  int? _lastPullDreamsCount;

  SyncService(this._sputnikRepo, this._settingsRepo,
      [this._sectionBackgroundService]);

  SyncStatus get status => _status;
  SyncStatus get pullStatus => _pullStatus;
  SyncStatus get pushStatus => _pushStatus;
  String? get lastError => _lastError;

  Stream<SyncStatus> get statusStream => _statusController.stream;
  Stream<SyncStatus> get pullStatusStream => _pullController.stream;
  Stream<SyncStatus> get pushStatusStream => _pushController.stream;

  final _statusController = StreamController<SyncStatus>.broadcast();
  final _pullController = StreamController<SyncStatus>.broadcast();
  final _pushController = StreamController<SyncStatus>.broadcast();

  void _setStatus(SyncStatus s, [String? error]) {
    _status = s;
    _lastError = error;
    _statusController.add(s);
  }

  void _setPullStatus(SyncStatus s, [String? error]) {
    _pullStatus = s;
    if (error != null) _lastError = error;
    _pullController.add(s);
    _setStatus(s, error);
  }

  void _setPushStatus(SyncStatus s, [String? error]) {
    _pushStatus = s;
    if (error != null) _lastError = error;
    _pushController.add(s);
    _setStatus(s, error);
    if (s == SyncStatus.success) {
      _pushSuccessResetTimer?.cancel();
      _pushSuccessResetTimer = Timer(const Duration(seconds: 15), () {
        _pushStatus = SyncStatus.idle;
        _pushController.add(SyncStatus.idle);
      });
    } else if (s == SyncStatus.offline || s == SyncStatus.error) {
      _pushSuccessResetTimer?.cancel();
      _pushSuccessResetTimer = Timer(const Duration(seconds: 4), () {
        _pushStatus = SyncStatus.idle;
        _pushController.add(SyncStatus.idle);
      });
    }
  }

  /// Облачный сервер: тот же домен по HTTPS (nginx проксирует /api/ и /health на порт 83).
  static const String defaultSyncBaseUrl = 'https://sputnik.nighttech.ru';
  static const String defaultSyncApiPassword = String.fromEnvironment('SYNC_API_PASSWORD');

  /// baseUrl: всегда defaultSyncBaseUrl (настройки из UI убраны).
  Future<String> get _baseUrl async => defaultSyncBaseUrl;

  /// apiPassword: всегда defaultSyncApiPassword.
  Future<String?> get _apiPassword async => defaultSyncApiPassword;

  /// Проверка доступности сети (try/catch при запросе)
  Future<bool> get isOnline async {
    try {
      final url = await _baseUrl;
      if (url.isEmpty) return false;
      final uri = Uri.parse('$url/health');
      final res = await http.get(uri).timeout(
            const Duration(seconds: 5),
            onTimeout: () => throw TimeoutException('health check'),
          );
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Загрузить данные с сервера и заменить локальные
  Future<bool> pull() async {
    if (_pullStatus == SyncStatus.syncing) return false;

    final url = await _baseUrl;
    if (url.isEmpty) {
      _setPullStatus(SyncStatus.error, 'Не задан URL сервера');
      return false;
    }

    _setPullStatus(SyncStatus.syncing);

    try {
      final password = await _apiPassword;
      final uri = Uri.parse('$url/api/sync');
      final headers = <String, String>{
        'Content-Type': 'application/json; charset=utf-8',
        'Accept': 'application/json; charset=utf-8',
        if (password != null && password.isNotEmpty) 'x-api-password': password,
      };

      final res = await http.get(uri, headers: headers).timeout(
            const Duration(seconds: 30),
            onTimeout: () => throw TimeoutException('pull timeout'),
          );

      if (res.statusCode == 401) {
        _setPullStatus(SyncStatus.error, 'Неверный пароль API');
        return false;
      }
      if (res.statusCode != 200) {
        _setPullStatus(SyncStatus.error, 'Ошибка ${res.statusCode}');
        return false;
      }

      final decoded = jsonDecode(res.body);
      if (decoded is! Map) {
        _setPullStatus(SyncStatus.error, 'Неверный ответ сервера');
        return false;
      }
      final json = Map<String, dynamic>.from(decoded);

      final data = SputnikData.fromJson(json);
      final serverPayloadEmpty = data.spheres.isEmpty &&
          data.habits.isEmpty &&
          data.dreams.isEmpty &&
          data.milestones.isEmpty;
      final localAll = await _sputnikRepo.loadAll();
      final localHasData = localAll.spheres.isNotEmpty ||
          localAll.habits.isNotEmpty ||
          localAll.dreams.isNotEmpty ||
          localAll.milestones.isNotEmpty;
      // Защита от затирания: не перезаписывать локальные данные пустым ответом сервера
      if (serverPayloadEmpty && localHasData) {
        _setPullStatus(
          SyncStatus.error,
          'Сервер вернул пустые данные. Локальные данные сохранены.',
        );
        return false;
      }

      // C-154: richer-local — refuse thinner non-empty remote overwrite
      final remoteSpheres = data.spheres.length;
      final remoteHabits = data.habits.length;
      final remoteDreams = data.dreams.length;
      final remoteMilestones = data.milestones.length;
      final localSpheres = localAll.spheres.length;
      final localHabits = localAll.habits.length;
      final localDreams = localAll.dreams.length;
      final localMilestones = localAll.milestones.length;
      final localRicher = (localSpheres > remoteSpheres) ||
          (localHabits > remoteHabits) ||
          (localDreams > remoteDreams) ||
          (localMilestones > remoteMilestones);
      if (localHasData && localRicher) {
        _setPullStatus(
          SyncStatus.error,
          'На устройстве данных больше, чем на сервере. Локальные данные сохранены. '
          'Pull отменён (защита C-154).',
        );
        return false;
      }

      // C-154: per-section — never write empty remote over non-empty local
      final mergedSpheres = data.spheres.isEmpty && localAll.spheres.isNotEmpty
          ? localAll.spheres
          : data.spheres;
      final mergedHabits = data.habits.isEmpty && localAll.habits.isNotEmpty
          ? localAll.habits
          : data.habits;
      final mergedDreams = data.dreams.isEmpty && localAll.dreams.isNotEmpty
          ? localAll.dreams
          : data.dreams;
      final mergedMilestones =
          data.milestones.isEmpty && localAll.milestones.isNotEmpty
              ? localAll.milestones
              : data.milestones;

      // Не перезаписывать локальные настройки, которые пользователь задал только в UI (сервер мог их не получить)
      final mergedSettings = Map<String, dynamic>.from(data.settings);
      final localSettings = await _settingsRepo.getAll();
      const preservedKeys = ['calendarSecretIcalUrl'];
      for (final key in preservedKeys) {
        final serverVal = (mergedSettings[key] ?? '').toString().trim();
        final localVal = (localSettings[key] ?? '').toString().trim();
        if (serverVal.isEmpty && localVal.isNotEmpty) {
          mergedSettings[key] = localSettings[key];
        }
      }
      final mergedSectionBackgrounds = data.sectionBackgrounds.isEmpty &&
              localAll.sectionBackgrounds.isNotEmpty
          ? localAll.sectionBackgrounds
          : data.sectionBackgrounds;
      final dataToSave = SputnikData(
        spheres: mergedSpheres,
        habits: mergedHabits,
        dreams: mergedDreams,
        milestones: mergedMilestones,
        settings: mergedSettings,
        sectionBackgrounds: mergedSectionBackgrounds,
      );
      final isEmpty = dataToSave.spheres.isEmpty &&
          dataToSave.habits.isEmpty &&
          dataToSave.dreams.isEmpty &&
          dataToSave.milestones.isEmpty &&
          dataToSave.settings.isEmpty &&
          dataToSave.sectionBackgrounds.isEmpty;
      if (!isEmpty) {
        await _sputnikRepo.saveAll(dataToSave);
        _sectionBackgroundService?.invalidateCache();
      }
      // C-148: store revision only after a successful pull apply path.
      final pulledRev = _asInt(json['syncRevision']);
      if (pulledRev != null) {
        await _settingsRepo.set(_syncRevisionKey, pulledRev);
      }
      _lastPullSpheresCount = dataToSave.spheres.length;
      _lastPullHabitsCount = dataToSave.habits.length;
      _lastPullDreamsCount = dataToSave.dreams.length;
      await _settingsRepo.set(_hasPulledAtLeastOnceKey, true);
      _lastSyncedFingerprint = _fingerprint(dataToSave);
      // Defer status so UI reads DB in next microtask (Web/Drift visibility).
      await Future<void>.delayed(Duration.zero);
      _setPullStatus(SyncStatus.success);
      return true;
    } on TimeoutException catch (e) {
      _setPullStatus(SyncStatus.offline, e.message);
      return false;
    } catch (e) {
      _setPullStatus(SyncStatus.offline, e.toString());
      return false;
    }
  }

  static const _lastPushAtKey = 'sync_last_push_at';
  static const _hasPulledAtLeastOnceKey = 'sync_has_pulled_once';

  /// C-148 dump-level revision from last successful GET/PUT.
  static const _syncRevisionKey = 'sync_revision';

  static int? _asInt(dynamic v) {
    if (v is int) return v;
    if (v is num) return v.toInt();
    if (v is String) return int.tryParse(v.trim());
    return null;
  }

  Future<int?> _readStoredRevision() async {
    final map = await _settingsRepo.getAll();
    return _asInt(map[_syncRevisionKey]);
  }

  /// Отправить на сервер только изменённые данные (delta). При первом push уходит полный дамп.
  Future<bool> push() async {
    if (_pushStatus == SyncStatus.syncing) return false;

    final url = await _baseUrl;
    if (url.isEmpty) {
      _setPushStatus(SyncStatus.error, 'Не задан URL сервера');
      return false;
    }

    _setPushStatus(SyncStatus.syncing);

    try {
      final hasPulledOnce =
          await _settingsRepo.get<bool>(_hasPulledAtLeastOnceKey) ?? false;
      if (!hasPulledOnce) {
        _setPushStatus(
          SyncStatus.error,
          'Сначала выполните pull (иконка облака), затем push.',
        );
        return false;
      }
      final fullDump = (await _sputnikRepo.loadAll()).toJson();
      final payload = Map<String, dynamic>.from(fullDump);
      if (_sectionBackgroundService != null) {
        payload['section_backgrounds'] =
            await _sectionBackgroundService!.getSectionBackgroundsForSync();
      }
      final hasMeaningfulData = (payload['spheres'] is List &&
              (payload['spheres'] as List).isNotEmpty) ||
          (payload['habits'] is List &&
              (payload['habits'] as List).isNotEmpty) ||
          (payload['dreams'] is List &&
              (payload['dreams'] as List).isNotEmpty) ||
          (payload['milestones'] is Map &&
              (payload['milestones'] as Map).isNotEmpty);
      if (!hasMeaningfulData) {
        _setPushStatus(SyncStatus.success);
        return true;
      }
      // C-148: baseRevision so server rejects stale non-empty dumps.
      final baseRevision = await _readStoredRevision();
      if (baseRevision != null) {
        payload['baseRevision'] = baseRevision;
      }
      final password = await _apiPassword;
      final uri = Uri.parse('$url/api/sync');
      final headers = <String, String>{
        'Content-Type': 'application/json; charset=utf-8',
        if (password != null && password.isNotEmpty) 'x-api-password': password,
        'x-client-has-pulled': hasPulledOnce ? '1' : '0',
        if (baseRevision != null) 'x-sync-base-revision': '$baseRevision',
      };

      final body = jsonEncode(payload);
      debugPrint('[Sync] push sending body length: ${body.length} bytes');
      // Таймаут 120 с: загрузка ~8 MB и сохранение на сервере могут занимать время
      final res = await http.put(uri, headers: headers, body: body).timeout(
            const Duration(seconds: 120),
            onTimeout: () => throw TimeoutException('push timeout'),
          );

      if (res.statusCode == 401) {
        _setPushStatus(SyncStatus.error, 'Неверный пароль API');
        return false;
      }
      if (res.statusCode == 409) {
        String message = 'Сервер отклонил пустой/опасный дамп';
        String code = '';
        try {
          final errDecoded = jsonDecode(res.body);
          if (errDecoded is Map) {
            final err = Map<String, dynamic>.from(errDecoded);
            code = '${err['code'] ?? err['error'] ?? ''}';
            final msg = err['message']?.toString();
            if (msg != null && msg.isNotEmpty) message = msg;
            if (code == 'SYNC_STALE') {
              message = msg ??
                  'На сервере более новые данные. Сначала скачайте, потом сохраняйте.';
            } else if (code == 'SYNC_REVISION_REQUIRED') {
              message =
                  msg ?? 'Нужна свежая загрузка с сервера перед сохранением.';
            } else if (code == 'SYNC_REVISION_INVALID') {
              message = msg ??
                  'Некорректный номер версии. Скачайте данные с сервера.';
            }
          }
        } catch (_) {}
        // C-149: snapshot → pull → restore local intent → retry PUT once.
        if (code == 'SYNC_STALE' || code == 'SYNC_REVISION_REQUIRED') {
          try {
            final preserved = SputnikData.fromJson(payload);
            await pull();
            await _sputnikRepo.saveAll(preserved);
            _sectionBackgroundService?.invalidateCache();

            final retryDump = (await _sputnikRepo.loadAll()).toJson();
            final retryPayload = Map<String, dynamic>.from(retryDump);
            if (_sectionBackgroundService != null) {
              retryPayload['section_backgrounds'] =
                  await _sectionBackgroundService!
                      .getSectionBackgroundsForSync();
            }
            final retryRev = await _readStoredRevision();
            if (retryRev != null) {
              retryPayload['baseRevision'] = retryRev;
            }
            final retryHeaders = <String, String>{
              'Content-Type': 'application/json; charset=utf-8',
              if (password != null && password.isNotEmpty)
                'x-api-password': password,
              'x-client-has-pulled': '1',
              if (retryRev != null) 'x-sync-base-revision': '$retryRev',
            };
            final retryRes = await http
                .put(
                  uri,
                  headers: retryHeaders,
                  body: jsonEncode(retryPayload),
                )
                .timeout(
                  const Duration(seconds: 120),
                  onTimeout: () => throw TimeoutException('push retry timeout'),
                );
            if (retryRes.statusCode == 200) {
              try {
                final okDecoded = jsonDecode(retryRes.body);
                if (okDecoded is Map) {
                  final newRev = _asInt(okDecoded['syncRevision']);
                  if (newRev != null) {
                    await _settingsRepo.set(_syncRevisionKey, newRev);
                  }
                }
              } catch (_) {}
              await _settingsRepo.set(
                  _lastPushAtKey, DateTime.now().millisecondsSinceEpoch);
              _setPushStatus(SyncStatus.success);
              return true;
            }
            try {
              final retryErr = jsonDecode(retryRes.body);
              if (retryErr is Map) {
                final msg = retryErr['message']?.toString();
                if (msg != null && msg.isNotEmpty) message = msg;
              }
            } catch (_) {}
          } catch (_) {
            /* best-effort; fall through to error */
          }
        }
        _setPushStatus(SyncStatus.error, message);
        return false;
      }
      if (res.statusCode != 200) {
        _setPushStatus(SyncStatus.error, 'Ошибка ${res.statusCode}');
        return false;
      }

      try {
        final okDecoded = jsonDecode(res.body);
        if (okDecoded is Map) {
          final newRev = _asInt(okDecoded['syncRevision']);
          if (newRev != null) {
            await _settingsRepo.set(_syncRevisionKey, newRev);
          }
        }
      } catch (_) {}

      await _settingsRepo.set(
          _lastPushAtKey, DateTime.now().millisecondsSinceEpoch);
      _setPushStatus(SyncStatus.success);
      return true;
    } on TimeoutException catch (e) {
      debugPrint('[Sync] push timeout: ${e.message}');
      _setPushStatus(SyncStatus.error, 'Таймаут: ${e.message}');
      return false;
    } catch (e, st) {
      debugPrint('[Sync] push error: $e');
      debugPrint('[Sync] stack: $st');
      _setPushStatus(SyncStatus.error, _shortError(e));
      return false;
    }
  }

  static String _shortError(Object e) {
    final s = e.toString();
    if (s.contains('SocketException') || s.contains('Connection'))
      return 'Сервер недоступен';
    if (s.contains('Failed host lookup') || s.contains('NetworkException'))
      return 'Нет сети';
    if (s.length > 80) return 'Ошибка соединения';
    return s;
  }

  /// pull — загрузка с сервера, перезапись локальных данных
  Future<bool> sync() async {
    return pull();
  }

  StreamSubscription<List<ConnectivityResult>>? _connectivitySub;

  /// C-158: safe start pull — `pull()` refuses thinner remote (C-154) and
  /// applies VPS SoT when remote is equal/richer.
  void pullOnStart() {
    pull().then((_) {});
  }

  String _fingerprint(SputnikData data) {
    final dump = Map<String, dynamic>.from(data.toJson());
    final settings = dump['settings'];
    if (settings is Map) {
      final stableSettings = Map<String, dynamic>.from(settings);
      stableSettings.removeWhere((key, _) => key.startsWith('sync_'));
      dump['settings'] = stableSettings;
    }
    return jsonEncode(dump);
  }

  /// Best-effort live sync. Local writes remain offline-first; the timer only
  /// publishes a changed local dump after the first successful pull and polls
  /// the VPS revision when there are no local changes waiting to be published.
  void startConnectivityListener() {
    stopConnectivityListener();
    _autoSyncTimer = Timer.periodic(const Duration(seconds: 10), (_) {
      _runAutoSyncTick();
    });
  }

  Future<void> _runAutoSyncTick() async {
    if (_autoSyncBusy ||
        _pullStatus == SyncStatus.syncing ||
        _pushStatus == SyncStatus.syncing) return;
    final hasPulled =
        await _settingsRepo.get<bool>(_hasPulledAtLeastOnceKey) ?? false;
    if (!hasPulled) return;
    _autoSyncBusy = true;
    try {
      final local = await _sputnikRepo.loadAll();
      final fingerprint = _fingerprint(local);
      if (_lastSyncedFingerprint == null) {
        _lastSyncedFingerprint = fingerprint;
        return;
      }
      if (fingerprint != _lastSyncedFingerprint) {
        final ok = await push();
        if (ok)
          _lastSyncedFingerprint = _fingerprint(await _sputnikRepo.loadAll());
        return;
      }
      await pull();
    } finally {
      _autoSyncBusy = false;
    }
  }

  void stopConnectivityListener() {
    _connectivitySub?.cancel();
    _connectivitySub = null;
    _connectivityTimer?.cancel();
    _connectivityTimer = null;
    _autoSyncTimer?.cancel();
    _autoSyncTimer = null;
  }

  void dispose() {
    _pushSuccessResetTimer?.cancel();
    _autoSyncTimer?.cancel();
    stopConnectivityListener();
    _statusController.close();
    _pullController.close();
    _pushController.close();
  }
}
