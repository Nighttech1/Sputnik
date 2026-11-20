import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../models/goal.dart';
import '../../models/sphere.dart';
import '../../utils/goal_notes_history.dart';
import '../../utils/monthly_goals_shift.dart';

typedef SphereGetter = Sphere Function();

const double goalNotesDialogMaxWidth = 960;

/// Широкое центрированное окно tactical logs для одной месячной цели.
Future<void> showTacticalLogsDialog({
  required BuildContext context,
  required Color primary,
  required String goalId,
  String? yearlyGoalId,
  required String goalTitle,
  required DateTime initialMonth,
  required SphereGetter getSphere,
  required void Function(String monthKey, Goal updated) onUpdateGoalInMonth,
  VoidCallback? onClosed,
  bool fullscreen = false,
}) {
  final size = MediaQuery.sizeOf(context);
  final maxWidth = fullscreen ? size.width * 0.98 : goalNotesDialogMaxWidth;
  return showDialog<void>(
    context: context,
    barrierDismissible: true,
    builder: (ctx) => _CenteredNotesShell(
      primary: primary,
      maxWidth: maxWidth,
      fullscreen: fullscreen,
      child: _TacticalLogsWorkspace(
        primary: primary,
        goalId: goalId,
        yearlyGoalId: yearlyGoalId,
        goalTitle: goalTitle,
        initialMonth: initialMonth,
        getSphere: getSphere,
        onUpdateGoalInMonth: onUpdateGoalInMonth,
        onClose: () {
          onClosed?.call();
          Navigator.of(ctx).pop();
        },
      ),
    ),
  );
}

/// Широкое центрированное окно заметок годовых целей (с навигацией по годам).
Future<void> showYearlyGoalsNotesDialog({
  required BuildContext context,
  required Color primary,
  required int initialYear,
  required SphereGetter getSphere,
  required void Function(int year, int index, YearlyGoalItem updated) onUpdateYearlyGoal,
  VoidCallback? onClosed,
}) {
  return showDialog<void>(
    context: context,
    barrierDismissible: true,
    builder: (ctx) => _CenteredNotesShell(
      primary: primary,
      maxWidth: goalNotesDialogMaxWidth,
      child: _YearlyGoalsNotesWorkspace(
        primary: primary,
        initialYear: initialYear,
        getSphere: getSphere,
        onUpdateYearlyGoal: onUpdateYearlyGoal,
        onClose: () {
          onClosed?.call();
          Navigator.of(ctx).pop();
        },
      ),
    ),
  );
}

class _CenteredNotesShell extends StatelessWidget {
  final Color primary;
  final double maxWidth;
  final Widget child;
  final bool fullscreen;

  const _CenteredNotesShell({
    required this.primary,
    required this.maxWidth,
    required this.child,
    this.fullscreen = false,
  });

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final width = fullscreen ? size.width * 0.98 : size.width * 0.92;
    final height = fullscreen ? size.height * 0.94 : size.height * 0.85;
    return Dialog(
      backgroundColor: Colors.transparent,
      insetPadding: EdgeInsets.symmetric(
        horizontal: fullscreen ? 8 : 16,
        vertical: fullscreen ? 8 : 24,
      ),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: maxWidth,
          maxHeight: height,
          minWidth: width < maxWidth ? width : maxWidth * 0.6,
        ),
        child: Material(
          color: Theme.of(context).colorScheme.surface,
          elevation: 8,
          borderRadius: BorderRadius.circular(12),
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: primary.withValues(alpha: 0.35)),
            ),
            child: SizedBox(
              width: width.clamp(320.0, maxWidth),
              height: height,
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}

class _TacticalLogsWorkspace extends StatefulWidget {
  final Color primary;
  final String goalId;
  final String? yearlyGoalId;
  final String goalTitle;
  final DateTime initialMonth;
  final SphereGetter getSphere;
  final void Function(String monthKey, Goal updated) onUpdateGoalInMonth;
  final VoidCallback onClose;

  const _TacticalLogsWorkspace({
    required this.primary,
    required this.goalId,
    required this.yearlyGoalId,
    required this.goalTitle,
    required this.initialMonth,
    required this.getSphere,
    required this.onUpdateGoalInMonth,
    required this.onClose,
  });

  @override
  State<_TacticalLogsWorkspace> createState() => _TacticalLogsWorkspaceState();
}

class _TacticalLogsWorkspaceState extends State<_TacticalLogsWorkspace> {
  static const _monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  late DateTime _month;
  late TextEditingController _controller;
  late UndoHistoryController _undoController;
  Goal? _currentGoal;

  String get _monthKey => formatMonthKey(_month);

  @override
  void initState() {
    super.initState();
    _month = DateTime(widget.initialMonth.year, widget.initialMonth.month, 1);
    _controller = TextEditingController();
    _undoController = UndoHistoryController();
    _loadFromSphere();
  }

  void _loadFromSphere() {
    final goal = GoalNotesHistory.findMonthlyGoal(
      widget.getSphere(),
      _monthKey,
      goalId: widget.goalId,
      yearlyGoalId: widget.yearlyGoalId,
    );
    _currentGoal = goal;
    final text = goal?.note ?? '';
    if (_controller.text != text) {
      _controller.value = TextEditingValue(
        text: text,
        selection: TextSelection.collapsed(offset: text.length),
      );
    }
  }

  void _shiftMonth(int delta) {
    setState(() {
      _month = addMonths(_month, delta);
      _loadFromSphere();
    });
  }

  void _onChanged(String value) {
    final goal = _currentGoal;
    if (goal == null) return;
    final updated = goal.copyWith(note: value);
    _currentGoal = updated;
    widget.onUpdateGoalInMonth(_monthKey, updated);
  }

  @override
  void dispose() {
    _controller.dispose();
    _undoController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final title = (_currentGoal?.text.isNotEmpty ?? false)
        ? _currentGoal!.text
        : (widget.goalTitle.isEmpty ? 'Месячная цель' : widget.goalTitle);
    final hasGoal = _currentGoal != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _NotesHeader(
          primary: widget.primary,
          title: 'TACTICAL LOGS',
          subtitle: title,
          onClose: widget.onClose,
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Row(
            children: [
              _PeriodChip(
                primary: widget.primary,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      onPressed: () => _shiftMonth(-1),
                      icon: const Icon(Icons.chevron_left),
                      color: widget.primary,
                      tooltip: 'Предыдущий месяц',
                    ),
                    SizedBox(
                      width: 72,
                      child: Text(
                        _monthNames[_month.month - 1],
                        textAlign: TextAlign.center,
                        style: TextStyle(color: widget.primary, fontSize: 13),
                      ),
                    ),
                    IconButton(
                      onPressed: () => _shiftMonth(1),
                      icon: const Icon(Icons.chevron_right),
                      color: widget.primary,
                      tooltip: 'Следующий месяц',
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              _PeriodChip(
                primary: widget.primary,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      onPressed: () => setState(() {
                        _month = DateTime(_month.year - 1, _month.month, 1);
                        _loadFromSphere();
                      }),
                      icon: const Icon(Icons.chevron_left),
                      color: widget.primary,
                      tooltip: 'Предыдущий год',
                    ),
                    SizedBox(
                      width: 56,
                      child: Text(
                        '${_month.year}',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(color: Colors.white70),
                      ),
                    ),
                    IconButton(
                      onPressed: () => setState(() {
                        _month = DateTime(_month.year + 1, _month.month, 1);
                        _loadFromSphere();
                      }),
                      icon: const Icon(Icons.chevron_right),
                      color: widget.primary,
                      tooltip: 'Следующий год',
                    ),
                  ],
                ),
              ),
              const Spacer(),
              Text(
                hasGoal ? _monthKey : 'нет цели в $_monthKey',
                style: theme.textTheme.bodySmall?.copyWith(color: Colors.white54),
              ),
            ],
          ),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: hasGoal
                ? NotesTextEditor(
                    controller: _controller,
                    undoController: _undoController,
                    primary: widget.primary,
                    hintText: 'Tactical log notes...',
                    onChanged: _onChanged,
                  )
                : _EmptyNotesState(
                    primary: widget.primary,
                    message:
                        'Нет месячной цели за $_monthKey.\nПереключите период, чтобы просмотреть прошедшие записи.',
                  ),
          ),
        ),
      ],
    );
  }
}

class _YearlyGoalsNotesWorkspace extends StatefulWidget {
  final Color primary;
  final int initialYear;
  final SphereGetter getSphere;
  final void Function(int year, int index, YearlyGoalItem updated) onUpdateYearlyGoal;
  final VoidCallback onClose;

  const _YearlyGoalsNotesWorkspace({
    required this.primary,
    required this.initialYear,
    required this.getSphere,
    required this.onUpdateYearlyGoal,
    required this.onClose,
  });

  @override
  State<_YearlyGoalsNotesWorkspace> createState() => _YearlyGoalsNotesWorkspaceState();
}

class _YearlyGoalsNotesWorkspaceState extends State<_YearlyGoalsNotesWorkspace> {
  late int _year;

  @override
  void initState() {
    super.initState();
    _year = widget.initialYear;
  }

  List<YearlyGoalItem> get _goals =>
      GoalNotesHistory.yearlyGoalsFor(widget.getSphere(), _year);

  @override
  Widget build(BuildContext context) {
    final goals = _goals;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _NotesHeader(
          primary: widget.primary,
          title: 'ЗАМЕТКИ ГОДОВЫХ ЦЕЛЕЙ',
          subtitle: 'Год $_year',
          onClose: widget.onClose,
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Row(
            children: [
              _PeriodChip(
                primary: widget.primary,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      onPressed: () => setState(() => _year -= 1),
                      icon: const Icon(Icons.chevron_left),
                      color: widget.primary,
                      tooltip: 'Предыдущий год',
                    ),
                    SizedBox(
                      width: 64,
                      child: Text(
                        '$_year',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: widget.primary, fontSize: 14),
                      ),
                    ),
                    IconButton(
                      onPressed: () => setState(() => _year += 1),
                      icon: const Icon(Icons.chevron_right),
                      color: widget.primary,
                      tooltip: 'Следующий год',
                    ),
                  ],
                ),
              ),
              const Spacer(),
              Text(
                goals.isEmpty ? 'нет целей' : '${goals.length} цел.',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Colors.white54),
              ),
            ],
          ),
        ),
        Expanded(
          child: goals.isEmpty
              ? _EmptyNotesState(
                  primary: widget.primary,
                  message:
                      'Нет годовых целей за $_year.\nПереключите год, чтобы просмотреть прошедшие заметки.',
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  itemCount: goals.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 16),
                  itemBuilder: (context, index) {
                    final goal = goals[index];
                    return _YearlyNoteCard(
                      key: ValueKey('${_year}_${goal.id}'),
                      goal: goal,
                      primary: widget.primary,
                      onChanged: (notes) {
                        widget.onUpdateYearlyGoal(
                          _year,
                          index,
                          goal.copyWith(notes: notes),
                        );
                        setState(() {});
                      },
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _YearlyNoteCard extends StatefulWidget {
  final YearlyGoalItem goal;
  final Color primary;
  final ValueChanged<String> onChanged;

  const _YearlyNoteCard({
    super.key,
    required this.goal,
    required this.primary,
    required this.onChanged,
  });

  @override
  State<_YearlyNoteCard> createState() => _YearlyNoteCardState();
}

class _YearlyNoteCardState extends State<_YearlyNoteCard> {
  late TextEditingController _controller;
  late UndoHistoryController _undoController;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.goal.notes);
    _undoController = UndoHistoryController();
  }

  @override
  void didUpdateWidget(_YearlyNoteCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.goal.id != widget.goal.id ||
        (oldWidget.goal.notes != widget.goal.notes &&
            widget.goal.notes != _controller.text)) {
      _controller.text = widget.goal.notes;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    _undoController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final label = widget.goal.text.isEmpty ? 'Цель' : widget.goal.text;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: widget.primary.withValues(alpha: 0.9),
              ),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
        const SizedBox(height: 6),
        SizedBox(
          height: 220,
          child: NotesTextEditor(
            controller: _controller,
            undoController: _undoController,
            primary: widget.primary,
            hintText: 'Заметки...',
            onChanged: widget.onChanged,
          ),
        ),
      ],
    );
  }
}

/// Редактор заметок с тулбаром: copy / cut / paste / select all / undo / redo.
class NotesTextEditor extends StatelessWidget {
  final TextEditingController controller;
  final UndoHistoryController undoController;
  final Color primary;
  final String hintText;
  final ValueChanged<String> onChanged;

  const NotesTextEditor({
    super.key,
    required this.controller,
    required this.undoController,
    required this.primary,
    required this.hintText,
    required this.onChanged,
  });

  Future<void> _copySelection() async {
    final sel = controller.selection;
    final text = controller.text;
    final chunk = sel.isValid && !sel.isCollapsed
        ? sel.textInside(text)
        : text;
    if (chunk.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: chunk));
  }

  Future<void> _cutSelection() async {
    final sel = controller.selection;
    if (!sel.isValid || sel.isCollapsed) return;
    final text = controller.text;
    final chunk = sel.textInside(text);
    await Clipboard.setData(ClipboardData(text: chunk));
    final newText = sel.textBefore(text) + sel.textAfter(text);
    controller.value = TextEditingValue(
      text: newText,
      selection: TextSelection.collapsed(offset: sel.start),
    );
    onChanged(newText);
  }

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final paste = data?.text;
    if (paste == null || paste.isEmpty) return;
    final sel = controller.selection;
    final text = controller.text;
    final start = sel.isValid ? sel.start : text.length;
    final end = sel.isValid ? sel.end : text.length;
    final newText = text.replaceRange(start, end, paste);
    final caret = start + paste.length;
    controller.value = TextEditingValue(
      text: newText,
      selection: TextSelection.collapsed(offset: caret),
    );
    onChanged(newText);
  }

  void _selectAll() {
    controller.selection = TextSelection(
      baseOffset: 0,
      extentOffset: controller.text.length,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: primary.withValues(alpha: 0.35)),
        borderRadius: BorderRadius.circular(8),
        color: Colors.black.withValues(alpha: 0.25),
      ),
      child: Column(
        children: [
          Material(
            color: primary.withValues(alpha: 0.08),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Row(
                children: [
                  ValueListenableBuilder<UndoHistoryValue>(
                    valueListenable: undoController,
                    builder: (context, value, _) => Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: 'Отменить',
                          onPressed: value.canUndo ? undoController.undo : null,
                          icon: const Icon(Icons.undo, size: 18),
                          color: primary,
                        ),
                        IconButton(
                          tooltip: 'Повторить',
                          onPressed: value.canRedo ? undoController.redo : null,
                          icon: const Icon(Icons.redo, size: 18),
                          color: primary,
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Вырезать',
                    onPressed: _cutSelection,
                    icon: const Icon(Icons.content_cut, size: 18),
                    color: primary,
                  ),
                  IconButton(
                    tooltip: 'Копировать',
                    onPressed: _copySelection,
                    icon: const Icon(Icons.content_copy, size: 18),
                    color: primary,
                  ),
                  IconButton(
                    tooltip: 'Вставить',
                    onPressed: _paste,
                    icon: const Icon(Icons.content_paste, size: 18),
                    color: primary,
                  ),
                  IconButton(
                    tooltip: 'Выделить всё',
                    onPressed: _selectAll,
                    icon: const Icon(Icons.select_all, size: 18),
                    color: primary,
                  ),
                ],
              ),
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: TextField(
              controller: controller,
              undoController: undoController,
              maxLines: null,
              expands: true,
              keyboardType: TextInputType.multiline,
              textAlignVertical: TextAlignVertical.top,
              enableInteractiveSelection: true,
              magnifierConfiguration: TextMagnifierConfiguration.disabled,
              contextMenuBuilder: (context, editableTextState) {
                return AdaptiveTextSelectionToolbar.editableText(
                  editableTextState: editableTextState,
                );
              },
              onChanged: onChanged,
              decoration: InputDecoration(
                hintText: hintText,
                isDense: true,
                contentPadding: const EdgeInsets.all(14),
                border: InputBorder.none,
              ),
              style: const TextStyle(color: Colors.white70, fontSize: 13, height: 1.45),
            ),
          ),
        ],
      ),
    );
  }
}

class _NotesHeader extends StatelessWidget {
  final Color primary;
  final String title;
  final String subtitle;
  final VoidCallback onClose;

  const _NotesHeader({
    required this.primary,
    required this.title,
    required this.subtitle,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: primary,
                    letterSpacing: 2,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: theme.textTheme.bodySmall?.copyWith(color: Colors.white70),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          FilledButton(
            onPressed: onClose,
            style: FilledButton.styleFrom(
              backgroundColor: primary,
              foregroundColor: Colors.black,
            ),
            child: const Text('Закрыть'),
          ),
        ],
      ),
    );
  }
}

class _PeriodChip extends StatelessWidget {
  final Color primary;
  final Widget child;

  const _PeriodChip({required this.primary, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.35),
        border: Border.all(color: primary.withValues(alpha: 0.25)),
        borderRadius: BorderRadius.circular(4),
      ),
      child: child,
    );
  }
}

class _EmptyNotesState extends StatelessWidget {
  final Color primary;
  final String message;

  const _EmptyNotesState({required this.primary, required this.message});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          message,
          textAlign: TextAlign.center,
          style: TextStyle(color: primary.withValues(alpha: 0.75), height: 1.4),
        ),
      ),
    );
  }
}
