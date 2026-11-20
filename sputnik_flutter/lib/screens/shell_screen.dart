import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../router/app_router.dart';
import '../services/backup_service.dart';
import '../services/section_background_service.dart';
import '../services/sync_service.dart';
import '../widgets/app_icon.dart';
import '../widgets/section_background_image_provider_stub.dart'
    if (dart.library.io) '../widgets/section_background_image_provider_io.dart' as bg_image;
import '../widgets/sync_indicator.dart';

/// Оболочка с адаптивной навигацией.
/// <600px — выпадающее меню слева сверху, ≥600px — вкладки сверху (как на сайтах).
/// Использует [StatefulNavigationShell], чтобы вкладки не пересоздавались при переключении (IndexedStack).
class ShellScreen extends StatefulWidget {
  final String currentLocation;
  final StatefulNavigationShell navigationShell;

  const ShellScreen({
    super.key,
    required this.currentLocation,
    required this.navigationShell,
  });

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> with SingleTickerProviderStateMixin {
  static const double _mobileBreakpoint = 600;
  late TabController _tabController;
  bool _mobileMenuOpen = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 6,
      vsync: this,
      initialIndex: widget.navigationShell.currentIndex,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final sync = context.read<SyncService>();
      sync.startConnectivityListener();
    });
  }

  @override
  void didUpdateWidget(ShellScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_tabController.index != widget.navigationShell.currentIndex) {
      _tabController.index = widget.navigationShell.currentIndex;
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    context.read<SyncService>().stopConnectivityListener();
    super.dispose();
  }

  void _onDestinationSelected(int index) {
    widget.navigationShell.goBranch(index);
    final path = switch (index) {
      0 => AppRoutes.objectives,
      1 => AppRoutes.temporal,
      2 => AppRoutes.biometrics,
      3 => AppRoutes.path,
      4 => AppRoutes.dreams,
      5 => AppRoutes.aiCore,
      _ => AppRoutes.objectives,
    };
    context.go(path);
  }

  Widget _buildBody(Widget child) {
    final routeKey = pathToSectionKey(widget.currentLocation);
    final backgroundUri = context.read<SectionBackgroundService>().getCachedBackground(routeKey);
    final imageProvider = bg_image.sectionBackgroundImageProvider(backgroundUri);

    if (imageProvider == null) {
      return child;
    }

    return Stack(
      fit: StackFit.expand,
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            image: DecorationImage(
              image: imageProvider,
              fit: BoxFit.cover,
            ),
          ),
        ),
        Container(
          color: Colors.black.withValues(alpha: 0.3),
        ),
        child,
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    final isMobile = width < _mobileBreakpoint;

    final navItems = [
      (icon: Icons.grid_view_rounded, label: 'Objectives'),
      (icon: Icons.calendar_month_rounded, label: 'Temporal'),
      (icon: Icons.fitness_center_rounded, label: 'Biometrics'),
      (icon: Icons.flag_rounded, label: 'Path'),
      (icon: Icons.auto_awesome_rounded, label: 'Dreams'),
      (icon: Icons.psychology_rounded, label: 'Cortana'),
    ];

    if (isMobile) {
      return Scaffold(
        appBar: AppBar(
          leading: IconButton(
            icon: const AppIcon(Icons.menu),
            tooltip: 'Меню',
            onPressed: () => setState(() => _mobileMenuOpen = !_mobileMenuOpen),
          ),
          title: const Text('Sputnik Life OS'),
          actions: [
            SyncIndicator(syncService: context.read<SyncService>()),
            IconButton(
              icon: const AppIcon(Icons.archive_outlined),
              tooltip: 'Скачать архив заметок (ZIP)',
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                messenger.showSnackBar(
                  const SnackBar(content: Text('Скачивание архива…')),
                );
                bool ok = false;
                try {
                  ok = await context.read<BackupService>().exportMarkdownArchiveToFile();
                } catch (_) {
                  ok = false;
                }
                if (context.mounted) {
                  messenger.clearSnackBars();
                  messenger.showSnackBar(
                    SnackBar(
                      content: Text(ok ? 'Архив скачан' : 'Отменено'),
                    ),
                  );
                }
              },
            ),
          ],
        ),
        body: Stack(
          children: [
            Consumer<SectionBackgroundService>(
              builder: (context, _, __) => _buildBody(widget.navigationShell),
            ),
            if (_mobileMenuOpen) ...[
              Positioned.fill(
                child: GestureDetector(
                  onTap: () => setState(() => _mobileMenuOpen = false),
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 4, sigmaY: 4),
                    child: Container(
                      color: Colors.black.withValues(alpha: 0.4),
                    ),
                  ),
                ),
              ),
              Positioned(
                top: 0,
                left: 0,
                bottom: 0,
                width: width * 0.7,
                child: Material(
                  color: Theme.of(context).colorScheme.surface,
                  elevation: 8,
                  child: _MobileSideMenu(
                    navItems: navItems,
                    onSelected: (i) {
                      _onDestinationSelected(i);
                      setState(() => _mobileMenuOpen = false);
                    },
                  ),
                ),
              ),
            ],
          ],
        ),
      );
    }

    // Браузер/десктоп: вкладки сверху, только подчёркивание выбранного
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sputnik Life OS'),
        bottom: TabBar(
          controller: _tabController,
          onTap: _onDestinationSelected,
          indicator: UnderlineTabIndicator(
            borderSide: BorderSide(
              color: Theme.of(context).colorScheme.primary,
              width: 2,
            ),
          ),
          dividerColor: Colors.transparent,
          dividerHeight: 0,
          tabs: navItems
              .map((e) => Tab(icon: AppIcon(e.icon, size: 20), text: e.label))
              .toList(),
        ),
        actions: [
          SyncIndicator(syncService: context.read<SyncService>()),
          IconButton(
            icon: const AppIcon(Icons.archive_outlined),
            tooltip: 'Скачать архив заметок (ZIP)',
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              messenger.showSnackBar(
                const SnackBar(content: Text('Скачивание архива…')),
              );
              bool ok = false;
              try {
                ok = await context.read<BackupService>().exportMarkdownArchiveToFile();
              } catch (_) {
                ok = false;
              }
              if (context.mounted) {
                messenger.clearSnackBars();
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(ok ? 'Архив скачан' : 'Отменено'),
                  ),
                );
              }
            },
          ),
        ],
      ),
      body: Consumer<SectionBackgroundService>(
        builder: (context, sectionBg, _) {
          if (_tabController.index != widget.navigationShell.currentIndex) {
            _tabController.index = widget.navigationShell.currentIndex;
          }
          return _buildBody(widget.navigationShell);
        },
      ),
    );
  }
}

class _MobileSideMenu extends StatelessWidget {
  final List<({IconData icon, String label})> navItems;
  final void Function(int) onSelected;

  const _MobileSideMenu({
    required this.navItems,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: ListView.builder(
        padding: const EdgeInsets.symmetric(vertical: 16),
        itemCount: navItems.length,
        itemBuilder: (context, i) {
          final item = navItems[i];
          return ListTile(
            leading: AppIcon(item.icon, color: Theme.of(context).colorScheme.primary),
            title: Text(item.label),
            onTap: () => onSelected(i),
          );
        },
      ),
    );
  }
}
