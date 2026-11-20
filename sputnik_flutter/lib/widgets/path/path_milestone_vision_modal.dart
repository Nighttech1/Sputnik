import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';

import '../../models/models.dart';

/// Path AGE milestone vision modal (C-28) — Tasks/references/milestone_detailed_notes_vision.png
class PathMilestoneVisionModal extends StatefulWidget {
  final int age;
  final List<Sphere> spheres;
  final String Function(String sphereId) getSpherePath;
  final Future<void> Function(String sphereId, String text) onSaveSpherePath;
  final VoidCallback onClose;
  final Color primary;
  final ThemeData theme;

  const PathMilestoneVisionModal({
    super.key,
    required this.age,
    required this.spheres,
    required this.getSpherePath,
    required this.onSaveSpherePath,
    required this.onClose,
    required this.primary,
    required this.theme,
  });

  @override
  State<PathMilestoneVisionModal> createState() =>
      _PathMilestoneVisionModalState();
}

class _PathMilestoneVisionModalState extends State<PathMilestoneVisionModal> {
  static const cyan = Color(0xFF4EE2EC);
  static const panel = Color(0xE6121B26);

  int _selected = 0;
  late Map<String, TextEditingController> _controllers;
  bool _dirty = false;

  static const quote =
      'The foundation you build now defines the empire of your future. – Path Vision';

  @override
  void initState() {
    super.initState();
    _controllers = {
      for (final s in widget.spheres)
        s.id: TextEditingController(text: widget.getSpherePath(s.id)),
    };
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _commit() async {
    for (final s in widget.spheres) {
      final c = _controllers[s.id];
      if (c == null) continue;
      await widget.onSaveSpherePath(s.id, c.text);
    }
    setState(() => _dirty = false);
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final spheres = widget.spheres;

    return Material(
      color: Colors.black.withValues(alpha: 0.72),
      child: Center(
        child: Container(
          width: size.width > 900 ? 880 : size.width * 0.94,
          height: size.height * 0.88,
          decoration: BoxDecoration(
            color: panel,
            borderRadius: BorderRadius.circular(6),
            border: Border.all(color: cyan.withValues(alpha: 0.7), width: 1.5),
            boxShadow: [
              BoxShadow(
                color: cyan.withValues(alpha: 0.22),
                blurRadius: 28,
                spreadRadius: 1,
              ),
            ],
          ),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 18, 12, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'AGE ${widget.age} MILESTONE',
                        style: const TextStyle(
                          color: cyan,
                          fontSize: 22,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 2.5,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: widget.onClose,
                      icon: const Icon(Icons.close, color: Colors.white70),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: spheres.isEmpty
                    ? const Center(
                        child: Text(
                          'Добавьте сферы в Objectives',
                          style: TextStyle(color: Colors.white54),
                        ),
                      )
                    : Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _SphereRail(
                            spheres: spheres,
                            selected: _selected,
                            cyan: cyan,
                            onSelect: (i) => setState(() => _selected = i),
                          ),
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.fromLTRB(8, 0, 16, 8),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  _QuoteBlock(quote: quote, cyan: cyan),
                                  const SizedBox(height: 12),
                                  Expanded(
                                    child: _SphereBody(
                                      sphere: spheres[_selected],
                                      controller:
                                          _controllers[spheres[_selected].id]!,
                                      cyan: cyan,
                                      onChanged: () =>
                                          setState(() => _dirty = true),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
              ),
              _FooterBar(
                cyan: cyan,
                dirty: _dirty,
                onCommit: () async {
                  await _commit();
                },
                onClose: widget.onClose,
              ),
            ],
          ),
        )
            .animate()
            .fadeIn(duration: 160.ms, curve: Curves.easeOutCubic)
            .scale(
              begin: const Offset(0.96, 0.96),
              end: const Offset(1, 1),
              duration: 180.ms,
              curve: Curves.easeOutCubic,
            ),
      ),
    );
  }
}

class _SphereRail extends StatelessWidget {
  final List<Sphere> spheres;
  final int selected;
  final Color cyan;
  final ValueChanged<int> onSelect;

  const _SphereRail({
    required this.spheres,
    required this.selected,
    required this.cyan,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 64,
      decoration: BoxDecoration(
        border: Border(right: BorderSide(color: cyan.withValues(alpha: 0.25))),
      ),
      child: ListView.builder(
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: spheres.length,
        itemBuilder: (context, i) {
          final s = spheres[i];
          final active = i == selected;
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
            child: InkWell(
              onTap: () => onSelect(i),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: active ? cyan.withValues(alpha: 0.22) : Colors.transparent,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(
                    color: active ? cyan : Colors.transparent,
                  ),
                ),
                child: _sphereIcon(s),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _sphereIcon(Sphere s) {
    if (s.icon != null && s.icon!.startsWith('data:image')) {
      try {
        return ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: Image.memory(
            base64Decode(s.icon!.split(',').last),
            width: 32,
            height: 32,
            fit: BoxFit.cover,
          ),
        );
      } catch (_) {}
    }
    return Text(
      (s.icon != null && s.icon!.length <= 3) ? s.icon! : (s.name.isNotEmpty ? s.name[0] : '?'),
      textAlign: TextAlign.center,
      style: const TextStyle(fontSize: 20, color: Colors.white),
    );
  }
}

class _QuoteBlock extends StatelessWidget {
  final String quote;
  final Color cyan;
  const _QuoteBlock({required this.quote, required this.cyan});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        border: Border(
          right: BorderSide(color: cyan.withValues(alpha: 0.55), width: 2),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '“',
            style: TextStyle(color: cyan, fontSize: 36, height: 0.8),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              quote,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.85),
                fontSize: 13,
                fontStyle: FontStyle.italic,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SphereBody extends StatelessWidget {
  final Sphere sphere;
  final TextEditingController controller;
  final Color cyan;
  final VoidCallback onChanged;

  const _SphereBody({
    required this.sphere,
    required this.controller,
    required this.cyan,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          width: 160,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(4),
            border: Border.all(color: cyan.withValues(alpha: 0.35)),
            color: const Color(0x33000000),
          ),
          clipBehavior: Clip.antiAlias,
          child: sphere.icon != null && sphere.icon!.startsWith('data:image')
              ? Image.memory(
                  base64Decode(sphere.icon!.split(',').last),
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => _placeholder(),
                )
              : _placeholder(),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                '${sphere.name.toUpperCase()}:',
                style: TextStyle(
                  color: cyan,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 1.2,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: TextField(
                  controller: controller,
                  maxLines: null,
                  expands: true,
                  textAlignVertical: TextAlignVertical.top,
                  style: const TextStyle(color: Colors.white70, fontSize: 13, height: 1.4),
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: const Color(0x44000000),
                    hintText:
                        'Describe the path for this sphere at this age…\nWORK & CAREER: …\nFINANCIAL: …',
                    hintStyle: TextStyle(color: Colors.white24, fontSize: 12),
                    border: OutlineInputBorder(
                      borderSide: BorderSide(color: cyan.withValues(alpha: 0.3)),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderSide: BorderSide(color: cyan.withValues(alpha: 0.3)),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderSide: BorderSide(color: cyan),
                    ),
                    contentPadding: const EdgeInsets.all(12),
                  ),
                  onChanged: (_) => onChanged(),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _placeholder() => Center(
        child: Icon(Icons.landscape, color: cyan.withValues(alpha: 0.4), size: 48),
      );
}

class _FooterBar extends StatelessWidget {
  final Color cyan;
  final bool dirty;
  final Future<void> Function() onCommit;
  final VoidCallback onClose;

  const _FooterBar({
    required this.cyan,
    required this.dirty,
    required this.onCommit,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final sync =
        '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}:${now.second.toString().padLeft(2, '0')}';
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: cyan.withValues(alpha: 0.25))),
      ),
      child: Row(
        children: [
          Text(
            'LAST_SYNC: $sync',
            style: TextStyle(color: cyan.withValues(alpha: 0.55), fontSize: 10),
          ),
          const Spacer(),
          FilledButton(
            onPressed: () async {
              await onCommit();
            },
            style: FilledButton.styleFrom(
              backgroundColor: cyan,
              foregroundColor: Colors.black,
            ),
            child: Text(
              dirty ? 'COMMIT_CHANGES' : 'COMMIT_CHANGES',
              style: const TextStyle(fontWeight: FontWeight.bold, letterSpacing: 1),
            ),
          ),
          const SizedBox(width: 8),
          OutlinedButton(
            onPressed: () {},
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFF00FF88),
              side: const BorderSide(color: Color(0xFF00FF88)),
            ),
            child: const Text('ACTIVE'),
          ),
          const SizedBox(width: 8),
          OutlinedButton(
            onPressed: onClose,
            style: OutlinedButton.styleFrom(
              foregroundColor: Colors.white70,
              side: const BorderSide(color: Colors.white38),
            ),
            child: const Text('CLOSE'),
          ),
          const SizedBox(width: 12),
          Text(
            'DATA_INTEGRITY: OPTIMAL',
            style: TextStyle(color: cyan.withValues(alpha: 0.55), fontSize: 10),
          ),
        ],
      ),
    );
  }
}
