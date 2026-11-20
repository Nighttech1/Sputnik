import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/models.dart';
import '../../repositories/milestone_repository.dart';
import '../../repositories/sphere_repository.dart';
import '../../services/sync_service.dart';
import '../../widgets/path/path_milestone_vision_modal.dart';
import '../../widgets/section_background_buttons.dart';

/// This is the Way — вехи по возрасту с описанием пути по сферам
class PathScreen extends StatefulWidget {
  const PathScreen({super.key});

  @override
  State<PathScreen> createState() => _PathScreenState();
}

class _PathScreenState extends State<PathScreen> {
  static final _ages = List.generate((150 - 30) ~/ 5 + 1, (i) => 30 + i * 5);

  List<Sphere> _spheres = [];
  Map<String, MilestoneData> _milestones = {};
  bool _loading = true;
  int? _editingAge;
  StreamSubscription<SyncStatus>? _syncSub;
  bool _syncSubscribed = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _load();
    if (!_syncSubscribed) {
      _syncSubscribed = true;
      _syncSub = context.read<SyncService>().pullStatusStream.listen((s) {
        if (s == SyncStatus.success && mounted) _load();
      });
    }
  }

  @override
  void dispose() {
    _syncSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final spheres = await context.read<SphereRepository>().getAll();
    final milestones = await context.read<MilestoneRepository>().getAll();
    if (mounted) {
      setState(() {
        _spheres = spheres;
        _milestones = milestones;
        _loading = false;
      });
    }
  }

  MilestoneData _getMilestone(int age) {
    return _milestones[age.toString()] ?? const MilestoneData();
  }

  String _getSpherePath(int age, String sphereId) {
    return _getMilestone(age).spherePaths[sphereId] ?? '';
  }

  Future<void> _saveSpherePath(int age, String sphereId, String text) async {
    final m = _getMilestone(age);
    final newPaths = Map<String, String>.from(m.spherePaths)..[sphereId] = text;
    final data = m.copyWith(spherePaths: newPaths);
    await context.read<MilestoneRepository>().set(age.toString(), data);
    if (mounted) {
      setState(() {
        _milestones = Map.from(_milestones)..[age.toString()] = data;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return Stack(
      children: [
        SingleChildScrollView(
          padding: EdgeInsets.symmetric(
            horizontal: MediaQuery.of(context).size.width < 600 ? 12 : 24,
            vertical: 24,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Column(
                    children: [
                      Text(
                        'THIS IS THE WAY',
                        style: theme.textTheme.headlineMedium?.copyWith(
                          color: primary,
                          letterSpacing: 2,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'LIFE_MILESTONES_TIMELINE',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: primary.withValues(alpha: 0.5),
                          letterSpacing: 4,
                          fontSize: 10,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(width: 16),
                  const SectionBackgroundButtons(routeKey: 'path'),
                ],
              ),
              const SizedBox(height: 32),
              Builder(
                builder: (context) {
                  final screenW = MediaQuery.of(context).size.width;
                  final padH = screenW < 600 ? 12.0 : 24.0;
                  final w = screenW - padH * 2;
                  final isWeb = screenW >= 600;
                  final perRow = isWeb ? 4 : (screenW < 400 ? 1 : 2);
                  const gap = 16.0;
                  final cellW = (w - gap * (perRow - 1)) / perRow;
                  final cellH = cellW * (552 / 480);
                  final size = Size(cellW, cellH);
                  return SizedBox(
                    width: w,
                    child: _PathHexagonGrid(
                      ages: _ages,
                      hexSize: size,
                      perRow: perRow,
                      gap: gap,
                      snake: isWeb,
                      getMilestone: _getMilestone,
                      primary: primary,
                      theme: theme,
                      onTap: (age) => setState(() => _editingAge = age),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
        if (_editingAge != null)
          PathMilestoneVisionModal(
            age: _editingAge!,
            spheres: _spheres,
            getSpherePath: (sid) => _getSpherePath(_editingAge!, sid),
            primary: primary,
            theme: theme,
            onSaveSpherePath: (sid, text) => _saveSpherePath(_editingAge!, sid, text),
            onClose: () => setState(() => _editingAge = null),
          ),
      ],
    );
  }
}

class _PathHexagonGrid extends StatelessWidget {
  final List<int> ages;
  final Size hexSize;
  final int perRow;
  final double gap;
  final bool snake;
  final MilestoneData Function(int) getMilestone;
  final Color primary;
  final ThemeData theme;
  final void Function(int) onTap;

  const _PathHexagonGrid({
    required this.ages,
    required this.hexSize,
    required this.perRow,
    required this.gap,
    required this.snake,
    required this.getMilestone,
    required this.primary,
    required this.theme,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final items = <int>[];
    for (var i = 0; i < ages.length; i += perRow) {
      final row = ages.skip(i).take(perRow).toList();
      if (row.isEmpty) break;
      items.addAll(snake && (i ~/ perRow) % 2 == 1 ? row.reversed : row);
    }
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: gap,
      runSpacing: gap,
      children: items.map((age) => _HexagonAgeButton(
            age: age,
            size: hexSize,
            primary: primary,
            theme: theme,
            hasContent: getMilestone(age).spherePaths.values.any((t) => t.trim().isNotEmpty),
            onTap: () => onTap(age),
          )).toList(),
    );
  }
}

class _HexagonAgeButton extends StatelessWidget {
  final int age;
  final Size size;
  final Color primary;
  final ThemeData theme;
  final bool hasContent;
  final VoidCallback onTap;

  const _HexagonAgeButton({
    required this.age,
    required this.size,
    required this.primary,
    required this.theme,
    required this.hasContent,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: size.width,
        height: size.height,
        child: CustomPaint(
          size: size,
          painter: _HexagonPainter(
            fillColor: primary.withValues(alpha: hasContent ? 0.2 : 0.08),
            borderColor: primary,
            borderWidth: 2,
          ),
          child: Center(
            child: FittedBox(
              fit: BoxFit.contain,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  '$age',
                  style: theme.textTheme.headlineMedium?.copyWith(
                    color: primary,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HexagonPainter extends CustomPainter {
  final Color fillColor;
  final Color borderColor;
  final double borderWidth;

  _HexagonPainter({
    required this.fillColor,
    required this.borderColor,
    this.borderWidth = 2,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final r = math.min(w, h) * 0.45;
    final cx = w / 2;
    final cy = h / 2;

    final path = Path();
    for (var i = 0; i < 6; i++) {
      final angle = math.pi / 6 + i * math.pi / 3;
      final x = cx + r * math.cos(angle);
      final y = cy + r * math.sin(angle);
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    path.close();

    final fillPaint = Paint()..color = fillColor;
    canvas.drawPath(path, fillPaint);

    final borderPaint = Paint()
      ..color = borderColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = borderWidth;
    canvas.drawPath(path, borderPaint);
  }

  @override
  bool shouldRepaint(covariant _HexagonPainter old) =>
      fillColor != old.fillColor || borderColor != old.borderColor || borderWidth != old.borderWidth;
}

class _PathEditorOverlay extends StatefulWidget {
  final int age;
  final List<Sphere> spheres;
  final String Function(String sphereId) getSpherePath;
  final Color primary;
  final Color secondary;
  final ThemeData theme;
  final Future<void> Function(String sphereId, String text) onSaveSpherePath;
  final VoidCallback onClose;

  const _PathEditorOverlay({
    required this.age,
    required this.spheres,
    required this.getSpherePath,
    required this.primary,
    required this.secondary,
    required this.theme,
    required this.onSaveSpherePath,
    required this.onClose,
  });

  @override
  State<_PathEditorOverlay> createState() => _PathEditorOverlayState();
}

class _PathEditorOverlayState extends State<_PathEditorOverlay> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: widget.onClose,
      child: Container(
        color: Colors.black87,
        child: Center(
          child: GestureDetector(
            onTap: () {},
            child: Container(
              width: MediaQuery.of(context).size.width > 700 ? 600 : double.infinity,
              margin: EdgeInsets.all(MediaQuery.of(context).size.width < 400 ? 12 : 24),
              constraints: const BoxConstraints(maxHeight: 500),
              decoration: BoxDecoration(
                color: widget.theme.colorScheme.surface,
                border: Border.all(color: widget.primary.withValues(alpha: 0.3)),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            'AGE ${widget.age} MILESTONE',
                            style: widget.theme.textTheme.titleLarge?.copyWith(
                              color: Colors.white,
                              letterSpacing: 2,
                            ),
                            overflow: TextOverflow.ellipsis,
                            maxLines: 1,
                          ),
                        ),
                        IconButton(
                          onPressed: widget.onClose,
                          icon: const Icon(Icons.close),
                          style: IconButton.styleFrom(foregroundColor: widget.primary),
                        ),
                      ],
                    ),
                  ),
                  if (widget.spheres.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        'Добавьте сферы в разделе Objectives',
                        style: widget.theme.textTheme.bodyMedium?.copyWith(color: Colors.white54),
                      ),
                    )
                  else
                    Expanded(
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Container(
                            width: 56,
                            decoration: BoxDecoration(
                              border: Border(right: BorderSide(color: widget.primary.withValues(alpha: 0.2))),
                            ),
                            child: ListView.builder(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              itemCount: widget.spheres.length,
                              itemBuilder: (context, i) {
                                final s = widget.spheres[i];
                                final isSelected = _selectedIndex == i;
                                return GestureDetector(
                                  onTap: () => setState(() => _selectedIndex = i),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(vertical: 12),
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: isSelected ? widget.primary.withValues(alpha: 0.2) : Colors.transparent,
                                    ),
                                    child: s.icon != null && s.icon!.startsWith('data:image')
                                        ? ClipRRect(
                                            borderRadius: BorderRadius.circular(4),
                                            child: Image.memory(
                                              base64Decode(s.icon!.split(',').last),
                                              width: 32,
                                              height: 32,
                                              fit: BoxFit.cover,
                                              errorBuilder: (_, __, ___) => Text('?', style: TextStyle(fontSize: 24)),
                                            ),
                                          )
                                        : Text(
                                            s.icon ?? '?',
                                            style: TextStyle(fontSize: 24),
                                          ),
                                  ),
                                );
                              },
                            ),
                          ),
                          Expanded(
                            child: _SpherePathTab(
                              key: ValueKey(widget.spheres[_selectedIndex].id),
                              sphereId: widget.spheres[_selectedIndex].id,
                              sphereName: widget.spheres[_selectedIndex].name,
                              initialText: widget.getSpherePath(widget.spheres[_selectedIndex].id),
                              primary: widget.primary,
                              theme: widget.theme,
                              onSave: (text) => widget.onSaveSpherePath(widget.spheres[_selectedIndex].id, text),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SpherePathTab extends StatefulWidget {
  final String sphereId;
  final String sphereName;
  final String initialText;
  final Color primary;
  final ThemeData theme;
  final Future<void> Function(String text) onSave;

  const _SpherePathTab({
    super.key,
    required this.sphereId,
    required this.sphereName,
    required this.initialText,
    required this.primary,
    required this.theme,
    required this.onSave,
  });

  @override
  State<_SpherePathTab> createState() => _SpherePathTabState();
}

class _SpherePathTabState extends State<_SpherePathTab> {
  late TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialText);
  }

  @override
  void didUpdateWidget(_SpherePathTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialText != widget.initialText) {
      _controller.text = widget.initialText;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Описание пути: ${widget.sphereName}',
            style: widget.theme.textTheme.labelSmall?.copyWith(
              color: widget.primary.withValues(alpha: 0.8),
              letterSpacing: 2,
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _controller,
            maxLines: 10,
            minLines: 4,
            onChanged: (v) => widget.onSave(v),
            decoration: InputDecoration(
              hintText: 'Опиши свой путь в этой сфере для данного возраста...',
              border: OutlineInputBorder(
                borderSide: BorderSide(color: widget.primary.withValues(alpha: 0.3)),
              ),
            ),
            style: const TextStyle(color: Colors.white),
          ),
        ],
      ),
    );
  }
}
