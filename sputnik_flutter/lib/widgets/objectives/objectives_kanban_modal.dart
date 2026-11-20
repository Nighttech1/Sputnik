import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';

import '../../models/models.dart';
import '../../repositories/sphere_repository.dart';
import 'evolution_tree.dart';
import 'goal_notes_workspace.dart';

class _KanbanHud {
  static const bg = Color(0xFF0A1622);
  static const panel = Color(0xCC0D1B2A);
  static const cyan = Color(0xFF00E5FF);
  static const green = Color(0xFF00FF88);
  static const text = Color(0xFFE6F7FF);
  static const muted = Color(0xFF7A9BB0);
}

/// Контекст сферы: годовая цель → месячные карточки → недели/дни + Evolution Tree (C-30).
class ObjectivesKanbanModal extends StatefulWidget {
  final Sphere sphere;
  final Future<void> Function(Sphere sphere) persistSphere;
  final VoidCallback onSaved;
  final VoidCallback? onDeleted;

  const ObjectivesKanbanModal({
    super.key,
    required this.sphere,
    required this.persistSphere,
    required this.onSaved,
    this.onDeleted,
  });

  /// Convenience for screens that still hold [SphereRepository].
  factory ObjectivesKanbanModal.fromRepository({
    Key? key,
    required Sphere sphere,
    required SphereRepository sphereRepository,
    required VoidCallback onSaved,
    VoidCallback? onDeleted,
  }) {
    return ObjectivesKanbanModal(
      key: key,
      sphere: sphere,
      persistSphere: sphereRepository.update,
      onSaved: onSaved,
      onDeleted: onDeleted,
    );
  }

  @override
  State<ObjectivesKanbanModal> createState() => _ObjectivesKanbanModalState();
}

class _ObjectivesKanbanModalState extends State<ObjectivesKanbanModal> {
  late Sphere _sphere;
  late DateTime _anchorMonth;
  late int _year;
  String? _yearlyId;
  int _treeYear = DateTime.now().year;
  Timer? _autoSave;

  static const _monthNames = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
  ];

  @override
  void initState() {
    super.initState();
    _sphere = widget.sphere;
    final now = DateTime.now();
    _year = now.year;
    _treeYear = now.year;
    _anchorMonth = DateTime(now.year, now.month);
    var ys = _yearlyList(_year);
    if (ys.isEmpty) {
      // Ensure visible board on first open (Client C-30).
      final id = 'yg-auto-${now.millisecondsSinceEpoch}';
      final item = YearlyGoalItem(id: id, text: 'Годовая цель $_year');
      final map = Map<String, List<YearlyGoalItem>>.from(_sphere.yearlyGoalsArray);
      map[_year.toString()] = [item];
      _sphere = _sphere.copyWith(yearlyGoalsArray: map);
      ys = [item];
      _yearlyId = id;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _scheduleSave();
      });
    } else {
      _yearlyId = ys.first.id;
    }
  }

  @override
  void dispose() {
    _autoSave?.cancel();
    _saveSilently();
    super.dispose();
  }

  List<YearlyGoalItem> _yearlyList(int year) =>
      List<YearlyGoalItem>.from(_sphere.yearlyGoalsArray[year.toString()] ?? const []);

  String _key(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}';

  List<DateTime> get _visibleMonths => [
        DateTime(_anchorMonth.year, _anchorMonth.month - 1),
        _anchorMonth,
        DateTime(_anchorMonth.year, _anchorMonth.month + 1),
      ];

  List<Goal> _goalsForMonth(DateTime m) {
    final all = _sphere.months[_key(m)]?.goals ?? const <Goal>[];
    if (_yearlyId == null) return all;
    return all.where((g) => g.yearlyGoalId == _yearlyId).toList();
  }

  void _scheduleSave() {
    _autoSave?.cancel();
    _autoSave = Timer(const Duration(milliseconds: 450), _saveSilently);
  }

  Future<void> _saveSilently() async {
    _autoSave?.cancel();
    if (!mounted) return;
    await widget.persistSphere(_sphere);
    widget.onSaved();
  }

  void _replaceGoal(DateTime month, Goal updated) {
    final key = _key(month);
    final existing = _sphere.months[key] ?? const MonthData();
    final goals = List<Goal>.from(existing.goals);
    final i = goals.indexWhere((g) => g.id == updated.id);
    if (i < 0) return;
    goals[i] = updated.copyWith(progress: updated.rolledProgress);
    final months = Map<String, MonthData>.from(_sphere.months)
      ..[key] = MonthData(goals: goals);
    setState(() => _sphere = _sphere.copyWith(months: months));
    _scheduleSave();
  }

  void _updateGoalInMonth(String monthKey, Goal updated) {
    final existing = _sphere.months[monthKey];
    if (existing == null) return;
    final goals = List<Goal>.from(existing.goals);
    final i = goals.indexWhere((g) => g.id == updated.id);
    if (i < 0) return;
    goals[i] = updated;
    final months = Map<String, MonthData>.from(_sphere.months)
      ..[monthKey] = MonthData(goals: goals);
    setState(() => _sphere = _sphere.copyWith(months: months));
    _scheduleSave();
  }

  Future<void> _addGoal(DateTime month) async {
    if (_yearlyId == null) return;
    final key = _key(month);
    final existing = _sphere.months[key] ?? const MonthData();
    final goal = Goal(
      id: 'g-${DateTime.now().millisecondsSinceEpoch}',
      text: 'Месячная цель',
      progress: 0,
      yearlyGoalId: _yearlyId,
      weeks: defaultMonthWeeks(prefix: 'w-${DateTime.now().millisecondsSinceEpoch}'),
    );
    final months = Map<String, MonthData>.from(_sphere.months)
      ..[key] = MonthData(goals: [...existing.goals, goal]);
    setState(() => _sphere = _sphere.copyWith(months: months));
    _scheduleSave();
  }

  Future<void> _addYearlyGoal() async {
    final id = 'yg-${DateTime.now().millisecondsSinceEpoch}';
    final item = YearlyGoalItem(id: id, text: 'Новая годовая цель');
    final map = Map<String, List<YearlyGoalItem>>.from(_sphere.yearlyGoalsArray);
    final list = List<YearlyGoalItem>.from(map[_year.toString()] ?? const []);
    list.add(item);
    map[_year.toString()] = list;
    setState(() {
      _sphere = _sphere.copyWith(yearlyGoalsArray: map);
      _yearlyId = id;
    });
    _scheduleSave();
  }

  List<Goal> _monthGoals(int monthIdx, int year) {
    final month = monthIdx + 1;
    final key = '$year-${month.toString().padLeft(2, '0')}';
    return _sphere.months[key]?.goals ?? [];
  }

  int _monthProgress(int monthIdx, int year) {
    final goals = _monthGoals(monthIdx, year);
    if (goals.isEmpty) return 0;
    return (goals.fold<int>(0, (a, g) => a + g.rolledProgress) / goals.length).round();
  }

  int _yearlyAvg(int year) {
    final goals = _yearlyList(year);
    if (goals.isEmpty) return 0;
    return (goals.fold<int>(0, (a, g) => a + g.progress) / goals.length).round();
  }

  Future<void> _openLogs(Goal goal, DateTime month) {
    return showTacticalLogsDialog(
      context: context,
      primary: _KanbanHud.cyan,
      goalId: goal.id,
      yearlyGoalId: goal.yearlyGoalId,
      goalTitle: goal.text,
      initialMonth: month,
      getSphere: () => _sphere,
      onUpdateGoalInMonth: _updateGoalInMonth,
      onClosed: _scheduleSave,
      fullscreen: true,
    );
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final yearly = _yearlyList(_year);
    final theme = Theme.of(context);

    return Material(
      color: Colors.transparent,
      child: Container(
        width: size.width * 0.96,
        height: size.height * 0.94,
        decoration: BoxDecoration(
          color: _KanbanHud.bg.withValues(alpha: 0.97),
          borderRadius: BorderRadius.circular(4),
          border: Border.all(color: _KanbanHud.cyan.withValues(alpha: 0.55), width: 1.4),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _TopBar(
              sphereName: _sphere.name,
              year: _year,
              yearly: yearly,
              selectedId: _yearlyId,
              onYear: (y) => setState(() {
                _year = y;
                _anchorMonth = DateTime(y, _anchorMonth.month);
                _treeYear = y;
                final ys = _yearlyList(y);
                _yearlyId = ys.isEmpty ? null : ys.first.id;
              }),
              onSelectYearly: (id) => setState(() => _yearlyId = id),
              onAddYearly: _addYearlyGoal,
              onClose: () => Navigator.of(context).maybePop(),
              onPrevMonths: () => setState(
                () => _anchorMonth = DateTime(_anchorMonth.year, _anchorMonth.month - 1),
              ),
              onNextMonths: () => setState(
                () => _anchorMonth = DateTime(_anchorMonth.year, _anchorMonth.month + 1),
              ),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 4, 16, 8),
              child: Text(
                'OBJECTIVES: ANNUAL GOAL CONTEXT',
                style: TextStyle(
                  color: _KanbanHud.cyan,
                  fontSize: 13,
                  letterSpacing: 2.2,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            Expanded(
              flex: 5,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: _yearlyId == null
                    ? const Center(
                        child: Text(
                          'Выбери или создай годовую цель сверху — здесь появятся её месячные цели.',
                          style: TextStyle(color: _KanbanHud.muted),
                          textAlign: TextAlign.center,
                        ),
                      )
                    : Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          for (var i = 0; i < _visibleMonths.length; i++) ...[
                            if (i > 0) const SizedBox(width: 10),
                            Expanded(
                              child: _MonthColumn(
                                month: _visibleMonths[i],
                                title:
                                    '${_monthNames[_visibleMonths[i].month - 1]} ${_visibleMonths[i].year}',
                                goals: _goalsForMonth(_visibleMonths[i]),
                                onAdd: () => _addGoal(_visibleMonths[i]),
                                onUpdate: (g) => _replaceGoal(_visibleMonths[i], g),
                                onLogs: (g) => _openLogs(g, _visibleMonths[i]),
                              ),
                            ),
                          ],
                        ],
                      ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
              child: Text(
                'EVOLUTION TREE',
                style: theme.textTheme.titleSmall?.copyWith(
                  color: _KanbanHud.cyan,
                  letterSpacing: 2,
                  fontSize: 12,
                ),
              ),
            ),
            Expanded(
              flex: 4,
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: EvolutionTreeSection(
                  sphere: _sphere,
                  year: _treeYear,
                  primary: _KanbanHud.cyan,
                  secondary: _KanbanHud.green,
                  monthGoals: _monthGoals,
                  monthProgress: _monthProgress,
                  yearlyGoals: _yearlyList,
                  yearlyAvg: _yearlyAvg,
                  onYearChanged: (y) => setState(() => _treeYear = y),
                ),
              ),
            ),
            _Footer(onCommit: () async {
              await _saveSilently();
              if (mounted) Navigator.of(context).maybePop();
            }),
          ],
        ),
      ),
    )
        .animate()
        .fadeIn(duration: 160.ms, curve: Curves.easeOutCubic)
        .scale(
          begin: const Offset(0.97, 0.97),
          end: const Offset(1, 1),
          duration: 180.ms,
          curve: Curves.easeOutCubic,
        );
  }
}

class _TopBar extends StatelessWidget {
  final String sphereName;
  final int year;
  final List<YearlyGoalItem> yearly;
  final String? selectedId;
  final ValueChanged<int> onYear;
  final ValueChanged<String?> onSelectYearly;
  final VoidCallback onAddYearly;
  final VoidCallback onClose;
  final VoidCallback onPrevMonths;
  final VoidCallback onNextMonths;

  const _TopBar({
    required this.sphereName,
    required this.year,
    required this.yearly,
    required this.selectedId,
    required this.onYear,
    required this.onSelectYearly,
    required this.onAddYearly,
    required this.onClose,
    required this.onPrevMonths,
    required this.onNextMonths,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: _KanbanHud.cyan.withValues(alpha: 0.25))),
      ),
      child: Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 8,
        runSpacing: 8,
        children: [
          const Icon(Icons.satellite_alt, color: _KanbanHud.cyan, size: 18),
          Text(
            sphereName.toUpperCase(),
            style: const TextStyle(color: _KanbanHud.text, letterSpacing: 1.4, fontSize: 12),
          ),
          IconButton(
            onPressed: () => onYear(year - 1),
            icon: const Icon(Icons.chevron_left, color: _KanbanHud.cyan, size: 18),
          ),
          Text('$year', style: const TextStyle(color: _KanbanHud.cyan, fontWeight: FontWeight.bold)),
          IconButton(
            onPressed: () => onYear(year + 1),
            icon: const Icon(Icons.chevron_right, color: _KanbanHud.cyan, size: 18),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 360, minWidth: 220),
            child: DropdownButtonFormField<String>(
              value: yearly.any((y) => y.id == selectedId) ? selectedId : null,
              dropdownColor: _KanbanHud.bg,
              decoration: InputDecoration(
                isDense: true,
                labelText: 'Годовая цель',
                labelStyle: const TextStyle(color: _KanbanHud.muted, fontSize: 11),
                enabledBorder: OutlineInputBorder(
                  borderSide: BorderSide(color: _KanbanHud.cyan.withValues(alpha: 0.4)),
                ),
                focusedBorder: const OutlineInputBorder(
                  borderSide: BorderSide(color: _KanbanHud.cyan),
                ),
                contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              ),
              items: yearly
                  .map(
                    (y) => DropdownMenuItem(
                      value: y.id,
                      child: Text(
                        y.text.isEmpty ? '(без названия)' : y.text,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: _KanbanHud.text, fontSize: 12),
                      ),
                    ),
                  )
                  .toList(),
              onChanged: onSelectYearly,
            ),
          ),
          TextButton(
            onPressed: onAddYearly,
            child: const Text('+ ГОДОВАЯ', style: TextStyle(color: _KanbanHud.cyan, fontSize: 11)),
          ),
          IconButton(
            onPressed: onPrevMonths,
            tooltip: 'Предыдущие месяцы',
            icon: const Icon(Icons.arrow_back, color: _KanbanHud.cyan, size: 18),
          ),
          IconButton(
            onPressed: onNextMonths,
            tooltip: 'Следующие месяцы',
            icon: const Icon(Icons.arrow_forward, color: _KanbanHud.cyan, size: 18),
          ),
          IconButton(
            onPressed: onClose,
            icon: const Icon(Icons.close, color: _KanbanHud.muted),
          ),
        ],
      ),
    );
  }
}

class _MonthColumn extends StatelessWidget {
  final DateTime month;
  final String title;
  final List<Goal> goals;
  final VoidCallback onAdd;
  final ValueChanged<Goal> onUpdate;
  final ValueChanged<Goal> onLogs;

  const _MonthColumn({
    required this.month,
    required this.title,
    required this.goals,
    required this.onAdd,
    required this.onUpdate,
    required this.onLogs,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: _KanbanHud.panel,
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: _KanbanHud.cyan.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            title,
            style: const TextStyle(
              color: _KanbanHud.cyan,
              fontSize: 11,
              letterSpacing: 1.2,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: ListView.separated(
              itemCount: goals.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (context, i) => _MonthlyGoalCard(
                goal: goals[i],
                onChanged: onUpdate,
                onLogs: () => onLogs(goals[i]),
              ),
            ),
          ),
          TextButton.icon(
            onPressed: onAdd,
            icon: const Icon(Icons.add, size: 14, color: _KanbanHud.cyan),
            label: const Text('МЕСЯЧНАЯ ЦЕЛЬ', style: TextStyle(color: _KanbanHud.cyan, fontSize: 10)),
          ),
        ],
      ),
    );
  }
}

class _MonthlyGoalCard extends StatefulWidget {
  final Goal goal;
  final ValueChanged<Goal> onChanged;
  final VoidCallback onLogs;

  const _MonthlyGoalCard({
    required this.goal,
    required this.onChanged,
    required this.onLogs,
  });

  @override
  State<_MonthlyGoalCard> createState() => _MonthlyGoalCardState();
}

class _MonthlyGoalCardState extends State<_MonthlyGoalCard> {
  late TextEditingController _title;
  bool _open = false;
  final Set<String> _openWeeks = {};

  @override
  void initState() {
    super.initState();
    _title = TextEditingController(text: widget.goal.text);
  }

  @override
  void didUpdateWidget(covariant _MonthlyGoalCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.goal.id != widget.goal.id) {
      _title.text = widget.goal.text;
      _open = false;
      _openWeeks.clear();
    } else if (oldWidget.goal.text != widget.goal.text && _title.text != widget.goal.text) {
      _title.text = widget.goal.text;
    }
  }

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Goal get _g => widget.goal;

  void _emit(Goal g) => widget.onChanged(g.copyWith(progress: g.rolledProgress));

  void _ensureWeeks() {
    if (_g.weeks.isNotEmpty) return;
    _emit(_g.copyWith(weeks: defaultMonthWeeks(prefix: 'w-${_g.id}')));
  }

  @override
  Widget build(BuildContext context) {
    final pct = _g.rolledProgress;
    final complete = pct >= 100;
    final border = complete ? _KanbanHud.green : _KanbanHud.cyan;

    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: const Color(0xAA071018),
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: border.withValues(alpha: complete ? 0.85 : 0.4)),
      ),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _title,
                  style: TextStyle(
                    color: complete ? _KanbanHud.green : _KanbanHud.text,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                  decoration: const InputDecoration(
                    isDense: true,
                    border: InputBorder.none,
                    hintText: 'Месячная цель',
                    hintStyle: TextStyle(color: _KanbanHud.muted, fontSize: 11),
                  ),
                  onChanged: (t) => _emit(_g.copyWith(text: t)),
                ),
              ),
              _MiniDonut(pct: pct, complete: complete),
            ],
          ),
          Row(
            children: [
              IconButton(
                tooltip: 'Раскрыть недели',
                onPressed: () {
                  setState(() => _open = !_open);
                  if (_open) _ensureWeeks();
                },
                icon: Icon(
                  _open ? Icons.expand_less : Icons.expand_more,
                  color: _KanbanHud.cyan,
                  size: 20,
                ),
              ),
              TextButton(
                onPressed: widget.onLogs,
                child: const Text('LOGS', style: TextStyle(color: _KanbanHud.cyan, fontSize: 10)),
              ),
            ],
          ),
          if (_open)
            ..._g.weeks.map((w) {
              final weekOpen = _openWeeks.contains(w.id);
              return Padding(
                padding: const EdgeInsets.only(left: 6, bottom: 6),
                child: Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    border: Border.all(color: _KanbanHud.cyan.withValues(alpha: 0.25)),
                    borderRadius: BorderRadius.circular(3),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          IconButton(
                            onPressed: () => setState(() {
                              if (weekOpen) {
                                _openWeeks.remove(w.id);
                              } else {
                                _openWeeks.add(w.id);
                              }
                            }),
                            icon: Icon(
                              weekOpen ? Icons.expand_less : Icons.expand_more,
                              size: 18,
                              color: _KanbanHud.cyan,
                            ),
                          ),
                          Expanded(
                            child: Text(
                              w.text.isEmpty ? 'Неделя' : w.text,
                              style: const TextStyle(color: _KanbanHud.text, fontSize: 11),
                            ),
                          ),
                          _MiniDonut(pct: w.progress, complete: w.progress >= 100, size: 28),
                        ],
                      ),
                      if (weekOpen)
                        ...w.days.map((d) {
                          return CheckboxListTile(
                            dense: true,
                            contentPadding: const EdgeInsets.only(left: 8),
                            value: d.done,
                            activeColor: _KanbanHud.green,
                            title: Text(
                              d.text,
                              style: const TextStyle(color: _KanbanHud.muted, fontSize: 11),
                            ),
                            onChanged: (v) {
                              final days = w.days
                                  .map((x) => x.id == d.id ? x.copyWith(done: v ?? false) : x)
                                  .toList();
                              final weeks = _g.weeks
                                  .map((x) => x.id == w.id ? x.copyWith(days: days) : x)
                                  .toList();
                              _emit(_g.copyWith(weeks: weeks));
                            },
                          );
                        }),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}

class _MiniDonut extends StatelessWidget {
  final int pct;
  final bool complete;
  final double size;
  const _MiniDonut({required this.pct, required this.complete, this.size = 36});

  @override
  Widget build(BuildContext context) {
    final color = complete ? _KanbanHud.green : _KanbanHud.cyan;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _MiniDonutPainter(pct / 100, color),
        child: Center(
          child: Text(
            '$pct',
            style: TextStyle(color: color, fontSize: size * 0.28, fontWeight: FontWeight.bold),
          ),
        ),
      ),
    );
  }
}

class _MiniDonutPainter extends CustomPainter {
  final double t;
  final Color color;
  _MiniDonutPainter(this.t, this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = math.min(size.width, size.height) * 0.38;
    canvas.drawCircle(
      c,
      r,
      Paint()
        ..color = color.withValues(alpha: 0.25)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4,
    );
    canvas.drawArc(
      Rect.fromCircle(center: c, radius: r),
      -math.pi / 2,
      2 * math.pi * t.clamp(0.0, 1.0),
      false,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(covariant _MiniDonutPainter oldDelegate) =>
      oldDelegate.t != t || oldDelegate.color != color;
}

class _Footer extends StatelessWidget {
  final VoidCallback onCommit;
  const _Footer({required this.onCommit});

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final sync =
        '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}:${now.second.toString().padLeft(2, '0')}';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: _KanbanHud.cyan.withValues(alpha: 0.25))),
      ),
      child: Row(
        children: [
          Text('LAST_SYNC: $sync', style: const TextStyle(color: _KanbanHud.muted, fontSize: 10)),
          const Spacer(),
          TextButton(
            onPressed: onCommit,
            style: TextButton.styleFrom(
              backgroundColor: _KanbanHud.cyan,
              foregroundColor: Colors.black,
            ),
            child: const Text('COMMIT_CHANGES', style: TextStyle(fontWeight: FontWeight.bold)),
          ),
          const SizedBox(width: 12),
          const Text('DATA_INTEGRITY: OPTIMAL',
              style: TextStyle(color: _KanbanHud.green, fontSize: 10)),
        ],
      ),
    );
  }
}
