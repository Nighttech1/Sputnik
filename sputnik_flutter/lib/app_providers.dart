import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';

import 'database/app_database.dart';
import 'repositories/repositories.dart';
import 'router/app_router.dart';
import 'services/backup_service.dart';
import 'services/section_background_service.dart';
import 'services/tts_service.dart';
import 'services/data_path_service.dart';
import 'services/database_service.dart';
import 'services/sync_service.dart';
import 'services/web_lifecycle.dart';

/// Инициализация приложения: БД → репозитории → SyncService
class AppProviders extends StatefulWidget {
  const AppProviders({super.key});

  @override
  State<AppProviders> createState() => _AppProvidersState();
}

class _AppProvidersState extends State<AppProviders> {
  late final DatabaseService _dbService;
  AppDatabase? _db;
  SputnikRepository? _sputnikRepo;
  SphereRepository? _sphereRepo;
  HabitRepository? _habitRepo;
  MilestoneRepository? _milestoneRepo;
  DreamRepository? _dreamRepo;
  SettingsRepository? _settingsRepo;
  SyncService? _syncService;
  BackupService? _backupService;
  TtsService? _ttsService;
  SectionBackgroundService? _sectionBackgroundService;
  String? _error;
  late final ValueNotifier<bool> _unlockNotifier;

  @override
  void initState() {
    super.initState();
    _unlockNotifier = ValueNotifier<bool>(false);
    _dbService = DatabaseService();
    _init();
  }

  Future<void> _init() async {
    try {
      final db = await _dbService.database;
      final sputnikRepo = SputnikRepository(db);
      final sphereRepo = SphereRepository(db);
      final habitRepo = HabitRepository(db);
      final milestoneRepo = MilestoneRepository(db);
      final dreamRepo = DreamRepository(db);
      final settingsRepo = SettingsRepository(db);
      final sectionBackgroundService = SectionBackgroundService(db);
      await sectionBackgroundService.ensureLoaded();
      final syncService = SyncService(sputnikRepo, settingsRepo, sectionBackgroundService);
      final backupService = BackupService(db, settingsRepo);
      final ttsService = TtsService();
      try {
        if (kIsWeb) {
          final usePiperOnWeb = await settingsRepo.get<bool>('usePiperOnWeb') ?? true;
          await ttsService.init(usePiperOnWeb: usePiperOnWeb);
          final voiceId = await settingsRepo.get<String>('ttsVoiceId') ?? 'piper_irina';
          await ttsService.setVoice(voiceId);
          final pitchRaw = await settingsRepo.get<num>('ttsPitch');
          await ttsService.setPitch((pitchRaw?.toDouble() ?? TtsService.defaultPitch).clamp(0.5, 2.0));
          final rateRaw = await settingsRepo.get<num>('ttsRate');
          await ttsService.setRate((rateRaw?.toDouble() ?? TtsService.defaultRate).clamp(0.5, 2.0));
        } else {
          await ttsService.init();
          final voiceId = await settingsRepo.get<String>('ttsVoiceId') ?? 'piper_irina';
          await ttsService.setVoice(voiceId);
          final pitchRaw = await settingsRepo.get<num>('ttsPitch');
          await ttsService.setPitch((pitchRaw?.toDouble() ?? TtsService.defaultPitch).clamp(0.5, 2.0));
          final rateRaw = await settingsRepo.get<num>('ttsRate');
          await ttsService.setRate((rateRaw?.toDouble() ?? TtsService.defaultRate).clamp(0.5, 2.0));
        }
      } catch (e) {
        debugPrint('[TTS] Init error: $e');
      }

      // Память с сервера не подгружается автоматически — Кортана обращается к папкам памяти по запросу.

      if (mounted) {
        setState(() {
          _db = db;
          _sputnikRepo = sputnikRepo;
          _sphereRepo = sphereRepo;
          _habitRepo = habitRepo;
          _milestoneRepo = milestoneRepo;
          _dreamRepo = dreamRepo;
          _settingsRepo = settingsRepo;
          _syncService = syncService;
          _backupService = backupService;
          _ttsService = ttsService;
          _sectionBackgroundService = sectionBackgroundService;
          _error = null;
        });
        // C-158: hydrate from VPS SoT on start (pull refuses thinner remote)
        syncService.pullOnStart();
        if (kIsWeb) {
          try { initWebLifecycleSync(syncService); } catch (_) {}
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    }
  }

  @override
  void dispose() {
    _unlockNotifier.dispose();
    _syncService?.dispose();
    _dbService.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return MaterialApp(
        theme: _theme,
        home: Scaffold(
          body: Center(
            child: Text('Ошибка загрузки: $_error'),
          ),
        ),
      );
    }

    if (_syncService == null) {
      return MaterialApp(
        theme: _theme,
        home: const Scaffold(
          body: Center(
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }

    return MultiProvider(
      providers: [
        Provider<DatabaseService>.value(value: _dbService),
        Provider<DataPathService>.value(value: DataPathService()),
        Provider<AppDatabase>.value(value: _db!),
        Provider<SputnikRepository>.value(value: _sputnikRepo!),
        Provider<SphereRepository>.value(value: _sphereRepo!),
        Provider<HabitRepository>.value(value: _habitRepo!),
        Provider<MilestoneRepository>.value(value: _milestoneRepo!),
        Provider<DreamRepository>.value(value: _dreamRepo!),
        Provider<SettingsRepository>.value(value: _settingsRepo!),
        Provider<SyncService>.value(value: _syncService!),
        Provider<BackupService>.value(value: _backupService!),
        Provider<TtsService>.value(value: _ttsService!),
        ChangeNotifierProvider<SectionBackgroundService>.value(value: _sectionBackgroundService!),
      ],
      child: MaterialApp.router(
        title: 'Sputnik Life OS',
        onGenerateTitle: (_) => 'Sputnik Life OS',
        debugShowCheckedModeBanner: false,
        theme: _theme,
        routerConfig: createAppRouter(_unlockNotifier),
      ),
    );
  }

  static TextTheme get _textTheme => TextTheme(
        headlineLarge: GoogleFonts.orbitron(fontSize: 28, fontWeight: FontWeight.w600),
        headlineMedium: GoogleFonts.orbitron(fontSize: 24, fontWeight: FontWeight.w500),
        headlineSmall: GoogleFonts.orbitron(fontSize: 20),
        titleLarge: GoogleFonts.jetBrainsMono(fontSize: 18, fontWeight: FontWeight.w500),
        titleMedium: GoogleFonts.jetBrainsMono(fontSize: 16),
        bodyLarge: GoogleFonts.jetBrainsMono(fontSize: 16),
        bodyMedium: GoogleFonts.jetBrainsMono(fontSize: 14),
        bodySmall: GoogleFonts.jetBrainsMono(fontSize: 12),
        labelLarge: GoogleFonts.jetBrainsMono(fontSize: 14, fontWeight: FontWeight.w500),
      );

  ThemeData get _theme => ThemeData(
        colorScheme: ColorScheme.dark(
          primary: const Color(0xFF22d3ee),
          secondary: const Color(0xFF4ade80),
          surface: const Color(0xFF050505),
        ),
        scaffoldBackgroundColor: const Color(0xFF050505),
        useMaterial3: true,
        textTheme: _textTheme,
      );
}
