import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/models.dart';
import '../../repositories/repositories.dart';
import '../../repositories/sphere_repository.dart';
import '../../services/backup_service.dart';
import '../../services/sync_service.dart';
import '../../widgets/objectives/objectives_kanban_modal.dart';
import '../../widgets/objectives/sphere_tile.dart';
import '../../widgets/section_background_buttons.dart';

/// Дефолтные сферы при первом запуске (как в index.html)
List<Sphere> get defaultSpheres => [
      Sphere(id: 'work', name: 'Работа', months: {}),
      Sphere(id: 'finance', name: 'Финансы', months: {}),
      Sphere(id: 'health', name: 'Здоровье Красота', months: {}),
      Sphere(id: 'soft', name: 'Софт скиллс', months: {}),
      Sphere(id: 'bright', name: 'Яркость', months: {}),
      Sphere(id: 'family', name: 'Семья', months: {}),
      Sphere(id: 'env', name: 'Окружение', months: {}),
      Sphere(id: 'logic', name: 'Личное', months: {}),
    ];

/// Objectives — Dashboard с плитками сфер
class ObjectivesScreen extends StatefulWidget {
  const ObjectivesScreen({super.key});

  @override
  State<ObjectivesScreen> createState() => _ObjectivesScreenState();
}

class _ObjectivesScreenState extends State<ObjectivesScreen> {
  List<Sphere> _spheres = [];
  bool _loading = true;

  bool _initialized = false;
  StreamSubscription<SyncStatus>? _syncSub;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_initialized) {
      _initialized = true;
      _loadSpheres();
      _syncSub = context.read<SyncService>().pullStatusStream.listen((s) {
        if (s == SyncStatus.success && mounted) _loadSpheres();
      });
    }
  }

  @override
  void dispose() {
    _syncSub?.cancel();
    super.dispose();
  }

  Future<void> _loadSpheres() async {
    final repo = context.read<SphereRepository>();
    final list = await repo.getAll();
    if (mounted) {
      setState(() {
        _spheres = list.isEmpty ? defaultSpheres : list;
        _loading = false;
      });
      if (list.isEmpty) {
        await repo.saveAll(_spheres);
      }
    }
  }

  void _reorderSpheres(int oldIndex, int newIndex) {
    if (oldIndex == newIndex) return;
    setState(() {
      final item = _spheres.removeAt(oldIndex);
      _spheres.insert(newIndex, item);
    });
    context.read<SphereRepository>().saveAll(_spheres);
  }

  void _openSphere(Sphere sphere) {
    if (kIsWeb) {
      showDialog<void>(
        context: context,
        barrierColor: Colors.black54,
        builder: (ctx) => Align(
          alignment: Alignment.center,
          child: Material(
            color: Colors.transparent,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: 1400,
                maxHeight: MediaQuery.of(context).size.height * 0.92,
              ),
              child: ObjectivesKanbanModal.fromRepository(
                sphere: sphere,
                sphereRepository: context.read<SphereRepository>(),
                onSaved: () => _loadSpheres(),
                onDeleted: () {
                  _loadSpheres();
                  Navigator.of(ctx).pop();
                },
              ),
            ),
          ),
        ),
      );
    } else {
      showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        backgroundColor: Colors.transparent,
        builder: (ctx) => SizedBox(
          height: MediaQuery.of(ctx).size.height * 0.94,
          child: ObjectivesKanbanModal.fromRepository(
            sphere: sphere,
            sphereRepository: context.read<SphereRepository>(),
            onSaved: () => _loadSpheres(),
            onDeleted: () => _loadSpheres(),
          ),
        ),
      );
    }
  }

  void _showBackupMenu(BuildContext context, bool isMobile) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _BackupAndSyncSheet(
        onImport: () async {
          Navigator.pop(ctx);
          final confirm = await showDialog<bool>(
            context: context,
            builder: (c) => AlertDialog(
              title: const Text('Восстановить данные?'),
              content: const Text(
                'Текущие данные будут заменены данными из файла. Продолжить?',
              ),
              actions: [
                TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Отмена')),
                FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Восстановить')),
              ],
            ),
          );
          if (confirm != true || !mounted) return;
          try {
            final result = await context.read<BackupService>().importFromFile();
            if (!mounted) return;
            if (result.cancelled) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Выбор файла отменён')),
              );
            } else if (result.success) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Данные восстановлены')),
              );
              _loadSpheres();
            } else {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Ошибка: ${result.error}')),
              );
            }
          } catch (e) {
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Ошибка: $e')),
              );
            }
          }
        },
      ),
    );
  }

  Future<void> _addSphere() async {
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => _AddSphereDialog(),
    );
    if (name == null || name.trim().isEmpty || !mounted) return;
    final id = 'sphere_${DateTime.now().millisecondsSinceEpoch}';
    final sphere = Sphere(id: id, name: name.trim(), months: {});
    await context.read<SphereRepository>().add(sphere);
    _loadSpheres();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: LayoutBuilder(
            builder: (context, _) {
              final isMobile = MediaQuery.of(context).size.width < 600;
              final pad = isMobile ? 12.0 : 24.0;
              final titleSize = isMobile ? 20.0 : 28.0;
              return Padding(
                padding: EdgeInsets.fromLTRB(pad, pad, pad, 16),
                child: isMobile
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'CORE OBJECTIVES',
                            style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                                  color: Theme.of(context).colorScheme.primary,
                                  letterSpacing: 2,
                                  fontSize: titleSize,
                                ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'CORE_OBJECTIVES_LOADED',
                            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                  color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.5),
                                  letterSpacing: 4,
                                  fontSize: 9,
                                ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: FilledButton.icon(
                                  onPressed: _addSphere,
                                  icon: const Icon(Icons.add, size: 18),
                                  label: const Text('Добавить сферу'),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: Theme.of(context).colorScheme.primary,
                                    foregroundColor: Colors.black,
                                  ),
                                ),
                              ),
                              const SectionBackgroundButtons(routeKey: 'objectives'),
                              IconButton(
                                onPressed: () => _showBackupMenu(context, true),
                                icon: const Icon(Icons.folder_open),
                                tooltip: 'Загрузить из файла',
                              ),
                            ],
                          ),
                        ],
                      )
                    : Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'CORE OBJECTIVES',
                                  style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                                        color: Theme.of(context).colorScheme.primary,
                                        letterSpacing: 2,
                                      ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'CORE_OBJECTIVES_LOADED',
                                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                                        color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.5),
                                        letterSpacing: 4,
                                        fontSize: 10,
                                      ),
                                ),
                              ],
                            ),
                          ),
                          FilledButton.icon(
                            onPressed: _addSphere,
                            icon: const Icon(Icons.add, size: 18),
                            label: const Text('Добавить сферу'),
                            style: FilledButton.styleFrom(
                              backgroundColor: Theme.of(context).colorScheme.primary,
                              foregroundColor: Colors.black,
                            ),
                          ),
                          const SectionBackgroundButtons(routeKey: 'objectives'),
                          IconButton(
                            onPressed: () => _showBackupMenu(context, false),
                            icon: const Icon(Icons.folder_open),
                            tooltip: 'Загрузить из файла',
                          ),
                        ],
                      ),
              );
            },
          ),
        ),
        SliverPadding(
          padding: EdgeInsets.symmetric(
            horizontal: MediaQuery.of(context).size.width < 600 ? 8 : 24,
            vertical: 16,
          ),
          sliver: SliverGrid(
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: _crossAxisCount(context),
              mainAxisSpacing: MediaQuery.of(context).size.width < 600 ? 8 : 24,
              crossAxisSpacing: MediaQuery.of(context).size.width < 600 ? 8 : 24,
              childAspectRatio: 0.85,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, index) {
                final sphere = _spheres[index];
                return DragTarget<int>(
                  onWillAcceptWithDetails: (d) => d.data != index,
                  onAcceptWithDetails: (d) => _reorderSpheres(d.data, index),
                  builder: (context, candidates, rejects) {
                    final isTarget = candidates.isNotEmpty;
                    return LongPressDraggable<int>(
                      data: index,
                      feedback: Material(
                        elevation: 8,
                        borderRadius: BorderRadius.circular(8),
                        child: Opacity(
                          opacity: 0.95,
                          child: SizedBox(
                            width: 180,
                            height: 160,
                            child: SphereTile(
                              sphere: sphere,
                              onTap: () {},
                              onLongPress: () {},
                            ),
                          ),
                        ),
                      ),
                      childWhenDragging: Opacity(
                        opacity: 0.3,
                        child: SphereTile(
                          sphere: sphere,
                          onTap: () => _openSphere(sphere),
                          onLongPress: () => _confirmDeleteSphere(sphere),
                        ),
                      ),
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 150),
                        decoration: isTarget
                            ? BoxDecoration(
                                border: Border.all(color: Theme.of(context).colorScheme.primary, width: 2),
                                borderRadius: BorderRadius.circular(8),
                              )
                            : null,
                        child: SphereTile(
                          sphere: sphere,
                          onTap: () => _openSphere(sphere),
                          onLongPress: () => _confirmDeleteSphere(sphere),
                        ),
                      ),
                    );
                  },
                );
              },
              childCount: _spheres.length,
            ),
          ),
        ),
      ],
    );
  }

  int _crossAxisCount(BuildContext context) {
    final w = MediaQuery.of(context).size.width;
    if (w >= 1200) return 4;
    if (w >= 768) return 3;
    return 2; // мобильная версия: 2 папки в ряд
  }

  Future<void> _confirmDeleteSphere(Sphere sphere) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Удалить сферу?'),
        content: Text('Сфера «${sphere.name}» будет удалена безвозвратно.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Отмена')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Удалить'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await context.read<SphereRepository>().delete(sphere.id);
      _loadSpheres();
    }
  }
}

class _AddSphereDialog extends StatefulWidget {
  @override
  State<_AddSphereDialog> createState() => _AddSphereDialogState();
}

class _AddSphereDialogState extends State<_AddSphereDialog> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Новая сфера жизни'),
      content: TextField(
        controller: _controller,
        autofocus: true,
        decoration: const InputDecoration(
          labelText: 'Название',
          hintText: 'Например: Творчество',
        ),
        onSubmitted: (v) => Navigator.pop(context, v.trim()),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Отмена')),
        FilledButton(
          onPressed: () => Navigator.pop(context, _controller.text.trim()),
          child: const Text('Добавить'),
        ),
      ],
    );
  }
}

/// Нижняя панель: импорт из файла
class _BackupAndSyncSheet extends StatefulWidget {
  final VoidCallback onImport;

  const _BackupAndSyncSheet({required this.onImport});

  @override
  State<_BackupAndSyncSheet> createState() => _BackupAndSyncSheetState();
}

class _BackupAndSyncSheetState extends State<_BackupAndSyncSheet> {
  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Сохранение и синхронизация',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    color: Theme.of(context).colorScheme.primary,
                  ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Данные сохраняются автоматически. Отправка на сервер — при закрытии сессии или по кнопке отправки.',
              style: TextStyle(color: Colors.white70, fontSize: 13),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: widget.onImport,
              icon: const Icon(Icons.download),
              label: const Text('Загрузить из файла'),
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}
