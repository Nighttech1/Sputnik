import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/models.dart';
import '../../repositories/dream_repository.dart';
import '../../services/sync_service.dart';
import '../../widgets/dreams/dream_card.dart';
import '../../widgets/dreams/dream_edit_modal.dart';
import '../../widgets/section_background_buttons.dart';

/// Dreams — карточки мечтаний с изображениями
class DreamsScreen extends StatefulWidget {
  const DreamsScreen({super.key});

  @override
  State<DreamsScreen> createState() => _DreamsScreenState();
}

class _DreamsScreenState extends State<DreamsScreen> {
  List<Dream> _dreams = [];
  bool _loading = true;

  bool _initialized = false;
  StreamSubscription<SyncStatus>? _syncSub;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_initialized) {
      _initialized = true;
      _loadDreams();
      _syncSub = context.read<SyncService>().pullStatusStream.listen((s) {
        if (s == SyncStatus.success && mounted) _loadDreams();
      });
    }
  }

  @override
  void dispose() {
    _syncSub?.cancel();
    super.dispose();
  }

  Future<void> _loadDreams() async {
    final list = await context.read<DreamRepository>().getAll();
    if (mounted) {
      setState(() {
        _dreams = list;
        _loading = false;
      });
    }
  }

  void _openDream(Dream? dream) {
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
                maxWidth: 700,
                maxHeight: MediaQuery.of(context).size.height * 0.9,
              ),
              child: DreamEditModal(
                dream: dream,
                dreamRepository: context.read<DreamRepository>(),
                onSaved: () {
                  _loadDreams();
                  Navigator.of(ctx).pop();
                },
                onDeleted: dream != null
                    ? () {
                        _loadDreams();
                        Navigator.of(ctx).pop();
                      }
                    : null,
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
        builder: (ctx) => DreamEditModal(
          dream: dream,
          dreamRepository: context.read<DreamRepository>(),
          onSaved: () {
            _loadDreams();
            Navigator.of(ctx).pop();
          },
          onDeleted: dream != null
              ? () {
                  _loadDreams();
                  Navigator.of(ctx).pop();
                }
              : null,
        ),
      );
    }
  }

  Future<void> _confirmDelete(Dream dream) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Удалить мечту?'),
        content: Text('«${dream.title.isNotEmpty ? dream.title : 'Без названия'}» будет удалена безвозвратно.'),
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
      await context.read<DreamRepository>().delete(dream.id);
      _loadDreams();
    }
  }

  Future<void> _clearAllDreams() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Очистить раздел «Мечты»?'),
        content: const Text(
          'Все мечты будут удалены локально и отправлены на сервер (пустой список). Действие необратимо.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Отмена')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Очистить всё'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await context.read<DreamRepository>().saveAll([]);
    _loadDreams();
    await context.read<SyncService>().push();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Раздел «Мечты» очищен, данные отправлены на сервер')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final isMobile = MediaQuery.of(context).size.width < 600;

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              isMobile ? 12 : 24,
              isMobile ? 12 : 24,
              isMobile ? 12 : 24,
              16,
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'DREAM BOARD',
                        style: theme.textTheme.headlineMedium?.copyWith(
                          color: primary,
                          letterSpacing: 2,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'VISUALIZATION_MATRIX',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: primary.withValues(alpha: 0.5),
                          letterSpacing: 4,
                          fontSize: 10,
                        ),
                      ),
                    ],
                  ),
                ),
                const SectionBackgroundButtons(routeKey: 'dreams'),
                IconButton(
                  onPressed: _dreams.isEmpty ? null : _clearAllDreams,
                  icon: const Icon(Icons.delete_sweep),
                  tooltip: 'Очистить раздел (удалить все мечты и отправить на сервер)',
                ),
              ],
            ),
          ),
        ),
        SliverPadding(
          padding: EdgeInsets.symmetric(
            horizontal: isMobile ? 12 : 24,
            vertical: 16,
          ),
          sliver: SliverToBoxAdapter(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final width = constraints.maxWidth;
                final crossCount = width >= 1200 ? 3 : (isMobile ? 1 : 2);
                const spacing = 24.0;
                const mobileSpacing = 12.0;
                final s = isMobile ? mobileSpacing : spacing;
                const defaultRatio = 1.125;
                final cellWidth = (width - s * (crossCount - 1)) / crossCount;
                final cellHeight = cellWidth / defaultRatio;
                return Wrap(
                  spacing: s,
                  runSpacing: s,
                  children: [
                    ..._dreams.map(
                      (dream) => SizedBox(
                        key: Key('dream_cell_${dream.id}'),
                        width: cellWidth,
                        height: cellHeight,
                        child: DreamCard(
                          dream: dream,
                          onTap: () => _openDream(dream),
                          onDelete: () => _confirmDelete(dream),
                        ),
                      ),
                    ),
                    SizedBox(
                      key: const Key('dream_cell_add'),
                      width: cellWidth,
                      height: cellHeight,
                      child: _AddDreamCard(onTap: () => _openDream(null)),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ],
    );
  }
}

class _AddDreamCard extends StatelessWidget {
  final VoidCallback onTap;

  const _AddDreamCard({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;

    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.transparent,
          border: Border.all(color: primary.withValues(alpha: 0.2), width: 2),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.add_circle_outline, size: 36, color: primary),
              const SizedBox(height: 8),
              Text(
                'ADD NEW DREAM',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  color: primary,
                  letterSpacing: 2,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
