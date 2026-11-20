import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../screens/ai_core/ai_core_screen.dart';
import '../screens/biometrics/biometrics_screen.dart';
import '../screens/dreams/dreams_screen.dart';
import '../screens/lock_screen.dart';
import '../screens/objectives/objectives_screen.dart';
import '../screens/path/path_screen.dart';
import '../screens/shell_screen.dart';
import '../screens/temporal/temporal_screen.dart';

/// Маршруты приложения
class AppRoutes {
  static const String lock = '/lock';
  static const String objectives = '/';
  static const String temporal = '/temporal';
  static const String biometrics = '/biometrics';
  static const String path = '/path';
  static const String dreams = '/dreams';
  static const String aiCore = '/ai-core';
}

final _rootNavigatorKey = GlobalKey<NavigatorState>();

GoRouter createAppRouter(ValueNotifier<bool> unlockNotifier) {
  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: AppRoutes.lock,
    refreshListenable: unlockNotifier,
    redirect: (context, state) {
      if (!unlockNotifier.value && state.matchedLocation != AppRoutes.lock) return AppRoutes.lock;
      if (unlockNotifier.value && state.matchedLocation == AppRoutes.lock) return AppRoutes.objectives;
      return null;
    },
    routes: [
      GoRoute(
        path: AppRoutes.lock,
        builder: (context, state) => LockScreen(
          onUnlock: () {
            unlockNotifier.value = true;
            context.go(AppRoutes.objectives);
          },
        ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) => ShellScreen(
          currentLocation: state.uri.path,
          navigationShell: navigationShell,
        ),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.objectives,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: ObjectivesScreen(),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.temporal,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: TemporalScreen(),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.biometrics,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: BiometricsScreen(),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.path,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: PathScreen(),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.dreams,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: DreamsScreen(),
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppRoutes.aiCore,
                pageBuilder: (context, state) => const NoTransitionPage(
                  child: AiCoreScreen(),
                ),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}
