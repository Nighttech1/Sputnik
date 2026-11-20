import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/models.dart';
import '../../repositories/habit_repository.dart';
import '../../services/sync_service.dart';
import '../../widgets/objectives/trapezoid_progress_bar.dart';
import '../../widgets/section_background_buttons.dart';

/// Biometrics — трекер привычек
class BiometricsScreen extends StatefulWidget {
  const BiometricsScreen({super.key});

  @override
  State<BiometricsScreen> createState() => _BiometricsScreenState();
}

class _BiometricsScreenState extends State<BiometricsScreen> {
  List<Habit> _habits = [];
  bool _loading = true;
  String? _selectedJournalId;
  String? _archiveOpenId;
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  StreamSubscription<SyncStatus>? _syncSub;
  bool _syncSubscribed = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _loadHabits();
    if (!_syncSubscribed) {
      _syncSubscribed = true;
      _syncSub = context.read<SyncService>().pullStatusStream.listen((s) {
        if (s == SyncStatus.success && mounted) _loadHabits();
      });
    }
  }

  Future<void> _loadHabits() async {
    var list = await context.read<HabitRepository>().getAll();
    final repo = context.read<HabitRepository>();
    for (var i = 0; i < list.length; i++) {
      final updated = _maybeAutoArchive(list[i]);
      if (updated != null) {
        await repo.update(updated);
        list = await repo.getAll();
      }
    }
    if (mounted) setState(() {
      _habits = list;
      _loading = false;
    });
  }

  @override
  void dispose() {
    _syncSub?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  List<Habit> get _filteredHabits {
    if (_searchQuery.trim().isEmpty) return _habits;
    final q = _searchQuery.trim().toLowerCase();
    return _habits.where((h) => h.name.toLowerCase().contains(q)).toList();
  }

  /// Автоархив при переходе на новый месяц. Журнал сохраняется.
  Habit? _maybeAutoArchive(Habit h) {
    final now = DateTime.now();
    final prevMonth = now.month == 1 ? DateTime(now.year - 1, 12, 1) : DateTime(now.year, now.month - 1, 1);
    final prevMonthKey = '${prevMonth.year}-${prevMonth.month.toString().padLeft(2, '0')}';

    final hasPrevMonthData = h.completedDays.keys.any((k) => k.startsWith(prevMonthKey));
    if (!hasPrevMonthData || h.archive.containsKey(prevMonthKey)) return null;

    final prevMonthDays = Map<String, bool>.fromEntries(
      h.completedDays.entries.where((e) => e.key.startsWith(prevMonthKey)),
    );
    if (prevMonthDays.isEmpty) return null;

    final lastDay = DateTime(prevMonth.year, prevMonth.month + 1, 0).day;
    int completed = 0;
    for (int i = 1; i <= lastDay; i++) {
      final key = '$prevMonthKey-${i.toString().padLeft(2, '0')}';
      if (h.completedDays[key] == true) completed++;
    }
    final rate = lastDay > 0 ? (completed * 100 / lastDay).round() : 0;
    final prevMonthHabit = h.copyWith(completedDays: prevMonthDays);
    final monthBestStreak = _calculateBestStreak(prevMonthHabit);

    final entry = HabitArchiveEntry(
      completionRate: rate,
      bestStreak: monthBestStreak,
      completedDays: prevMonthDays,
      note: '',
      archivedAt: DateTime.now().toIso8601String(),
    );
    final newArchive = Map<String, HabitArchiveEntry>.from(h.archive);
    newArchive[prevMonthKey] = entry;

    final newCompletedDays = Map<String, bool>.from(h.completedDays)
      ..removeWhere((k, _) => k.startsWith(prevMonthKey));

    return h.copyWith(
      archive: newArchive,
      completedDays: newCompletedDays,
      bestStreak: 0,
      journal: h.journal,
    );
  }

  static String _dateKey([int daysAgo = 0]) {
    final d = DateTime.now().subtract(Duration(days: daysAgo));
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  static String _dateKeyForDay(int dayOfMonth) {
    final now = DateTime.now();
    final d = DateTime(now.year, now.month, dayOfMonth);
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  static int _getCurrentStreak(Habit h) {
    int streak = 0;
    var check = DateTime.now();
    while (true) {
      final key = '${check.year}-${check.month.toString().padLeft(2, '0')}-${check.day.toString().padLeft(2, '0')}';
      if (h.completedDays[key] == true) {
        streak++;
        check = check.subtract(const Duration(days: 1));
      } else {
        break;
      }
    }
    return streak;
  }

  static int _calculateBestStreak(Habit h) {
    final dates = h.completedDays.entries
        .where((e) => e.value)
        .map((e) => e.key)
        .toList()
      ..sort();
    if (dates.isEmpty) return 0;
    int maxStreak = 1, current = 1;
    for (int i = 1; i < dates.length; i++) {
      final prev = DateTime.parse(dates[i - 1]);
      final curr = DateTime.parse(dates[i]);
      final diff = curr.difference(prev).inDays;
      if (diff == 1) {
        current++;
        if (current > maxStreak) maxStreak = current;
      } else {
        current = 1;
      }
    }
    return maxStreak;
  }

  static int _getMonthlyRate(Habit h) {
    final now = DateTime.now();
    final last = DateTime(now.year, now.month + 1, 0).day;
    int completed = 0;
    for (int i = 1; i <= last; i++) {
      final key = _dateKeyForDay(i);
      if (h.completedDays[key] == true) completed++;
    }
    return last > 0 ? (completed * 100 / last).round() : 0;
  }

  static int _getTotalCompletions(Habit h) =>
      h.completedDays.values.where((v) => v).length;

  bool _isCompletedToday(Habit h) => h.completedDays[_dateKey()] == true;
  bool _isCompletedOnDay(Habit h, int dayOfMonth) =>
      h.completedDays[_dateKeyForDay(dayOfMonth)] == true;

  Future<void> _toggleToday(Habit h) async {
    final key = _dateKey();
    final newDays = Map<String, bool>.from(h.completedDays);
    newDays[key] = !(newDays[key] ?? false);
    final best = _calculateBestStreak(h.copyWith(completedDays: newDays));
    final updated = h.copyWith(
      completedDays: newDays,
      bestStreak: h.bestStreak > best ? h.bestStreak : best,
    );
    await context.read<HabitRepository>().update(updated);
    _loadHabits();
  }

  Future<void> _toggleDay(Habit h, int dayOfMonth) async {
    final key = _dateKeyForDay(dayOfMonth);
    final newDays = Map<String, bool>.from(h.completedDays);
    newDays[key] = !(newDays[key] ?? false);
    final best = _calculateBestStreak(h.copyWith(completedDays: newDays));
    final updated = h.copyWith(
      completedDays: newDays,
      bestStreak: h.bestStreak > best ? h.bestStreak : best,
    );
    await context.read<HabitRepository>().update(updated);
    _loadHabits();
  }

  Future<void> _updateJournal(Habit h, String journal) async {
    final updated = h.copyWith(journal: journal);
    await context.read<HabitRepository>().update(updated);
    if (mounted) {
      setState(() {
        final i = _habits.indexWhere((x) => x.id == h.id);
        if (i >= 0) _habits[i] = updated;
      });
    }
  }

  Future<void> _addHabit() async {
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) {
        final c = TextEditingController();
        return AlertDialog(
          title: const Text('Новая привычка'),
          content: TextField(
            controller: c,
            autofocus: true,
            decoration: const InputDecoration(
              labelText: 'Название',
              hintText: 'Например: Утренняя зарядка',
            ),
            onSubmitted: (v) => Navigator.pop(ctx, v.trim()),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Отмена')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, c.text.trim()),
              child: const Text('Добавить'),
            ),
          ],
        );
      },
    );
    if (name == null || name.trim().isEmpty || !mounted) return;
    final id = 'habit_${DateTime.now().millisecondsSinceEpoch}';
    final habit = Habit(
      id: id,
      name: name.trim(),
      createdAt: DateTime.now().toIso8601String(),
    );
    await context.read<HabitRepository>().add(habit);
    _loadHabits();
  }

  Future<void> _deleteHabit(Habit h) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Удалить привычку?'),
        content: Text('«${h.name}» будет удалена безвозвратно.'),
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
      await context.read<HabitRepository>().delete(h.id);
      _loadHabits();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final secondary = theme.colorScheme.secondary;

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return SingleChildScrollView(
      padding: EdgeInsets.symmetric(
        horizontal: MediaQuery.of(context).size.width < 600 ? 12 : 24,
        vertical: 24,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final narrow = constraints.maxWidth < 500;
              return Flex(
                direction: narrow ? Axis.vertical : Axis.horizontal,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                crossAxisAlignment: narrow ? CrossAxisAlignment.start : CrossAxisAlignment.end,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        'HABIT TRACKER',
                        style: theme.textTheme.headlineMedium?.copyWith(
                          color: primary,
                          letterSpacing: 2,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'BIOMETRICS_ACTIVE',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: primary.withValues(alpha: 0.5),
                          letterSpacing: 4,
                          fontSize: 10,
                        ),
                      ),
                    ],
                  ),
                  if (narrow) const SizedBox(height: 12),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const SectionBackgroundButtons(routeKey: 'biometrics'),
                      FilledButton.icon(
                    onPressed: _addHabit,
                    icon: const Icon(Icons.add, size: 18),
                    label: Text(narrow ? 'Добавить' : 'Добавить привычку'),
                    style: FilledButton.styleFrom(
                      backgroundColor: primary,
                      foregroundColor: Colors.black,
                    ),
                  ),
                    ],
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _searchController,
            onChanged: (v) => setState(() => _searchQuery = v),
            decoration: InputDecoration(
              hintText: 'Поиск привычек...',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: _searchQuery.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear),
                      onPressed: () {
                        _searchController.clear();
                        setState(() => _searchQuery = '');
                      },
                    )
                  : null,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: BorderSide(color: primary.withValues(alpha: 0.5)),
              ),
              filled: true,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            ),
          ),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final crossCount = constraints.maxWidth > 900 ? 3 : (constraints.maxWidth > 600 ? 2 : 1);
              final isMobile = crossCount == 1;
              final aspectRatio = isMobile ? 1.45 : 0.85;
              final spacing = isMobile ? 8.0 : 16.0;
              final habits = _filteredHabits;
              return GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: crossCount,
                mainAxisSpacing: spacing,
                crossAxisSpacing: spacing,
                childAspectRatio: aspectRatio,
                children: [
                  ...habits.map((h) => _HabitCard(
                        habit: h,
                        compact: isMobile,
                        primary: primary,
                        secondary: secondary,
                        theme: theme,
                        isCompletedToday: _isCompletedToday(h),
                        currentStreak: _getCurrentStreak(h),
                        monthlyRate: _getMonthlyRate(h),
                        totalCompletions: _getTotalCompletions(h),
                        isJournalOpen: _selectedJournalId == h.id,
                        isArchiveOpen: _archiveOpenId == h.id,
                        onToggleToday: () => _toggleToday(h),
                        onToggleDay: (day) => _toggleDay(h, day),
                        isCompletedOnDay: (day) => _isCompletedOnDay(h, day),
                        onJournalSaved: (v) => _updateJournal(h, v),
                        onDelete: () => _deleteHabit(h),
                        onToggleJournal: () => setState(() {
                          _selectedJournalId = _selectedJournalId == h.id ? null : h.id;
                          _archiveOpenId = _archiveOpenId == h.id ? null : _archiveOpenId;
                        }),
                        onToggleArchive: () => setState(() {
                          _archiveOpenId = _archiveOpenId == h.id ? null : h.id;
                          _selectedJournalId = _selectedJournalId == h.id ? null : _selectedJournalId;
                        }),
                      )),
                  _AddHabitCard(onTap: _addHabit, primary: primary),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

class _HabitCard extends StatefulWidget {
  final Habit habit;
  final bool compact;
  final Color primary;
  final Color secondary;
  final ThemeData theme;
  final bool isCompletedToday;
  final int currentStreak;
  final int monthlyRate;
  final int totalCompletions;
  final bool isJournalOpen;
  final bool isArchiveOpen;
  final VoidCallback onToggleToday;
  final void Function(int day) onToggleDay;
  final bool Function(int day) isCompletedOnDay;
  final void Function(String) onJournalSaved;
  final VoidCallback onDelete;
  final VoidCallback onToggleJournal;
  final VoidCallback onToggleArchive;

  const _HabitCard({
    required this.habit,
    this.compact = false,
    required this.primary,
    required this.secondary,
    required this.theme,
    required this.isCompletedToday,
    required this.currentStreak,
    required this.monthlyRate,
    required this.totalCompletions,
    required this.isJournalOpen,
    required this.isArchiveOpen,
    required this.onToggleToday,
    required this.onToggleDay,
    required this.isCompletedOnDay,
    required this.onJournalSaved,
    required this.onDelete,
    required this.onToggleJournal,
    required this.onToggleArchive,
  });

  @override
  State<_HabitCard> createState() => _HabitCardState();
}

class _HabitCardState extends State<_HabitCard> {
  late TextEditingController _journalController;

  @override
  void initState() {
    super.initState();
    _journalController = TextEditingController(text: widget.habit.journal);
  }

  @override
  void didUpdateWidget(_HabitCard old) {
    super.didUpdateWidget(old);
    if (old.habit.journal != widget.habit.journal) {
      _journalController.text = widget.habit.journal;
    }
  }

  @override
  void dispose() {
    _journalController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final daysInMonth = DateTime(now.year, now.month + 1, 0).day;
    final pad = widget.compact ? 10.0 : 16.0;
    final gap = widget.compact ? 6.0 : 8.0;
    final gapM = widget.compact ? 8.0 : 12.0;

    return Container(
      padding: EdgeInsets.all(pad),
      decoration: BoxDecoration(
        color: widget.theme.colorScheme.surface,
        border: Border.all(color: widget.primary.withValues(alpha: 0.2)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  widget.habit.name,
                  style: widget.theme.textTheme.titleLarge?.copyWith(color: Colors.white),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (widget.habit.archive.isNotEmpty)
                IconButton(
                  onPressed: widget.onToggleArchive,
                  icon: const Icon(Icons.archive_outlined),
                  style: IconButton.styleFrom(
                    foregroundColor: widget.isArchiveOpen ? Colors.orange : Colors.orange.withValues(alpha: 0.7),
                  ),
                  tooltip: 'Архив',
                ),
              IconButton(
                onPressed: () {
                  if (widget.isJournalOpen) {
                    widget.onJournalSaved(_journalController.text);
                  }
                  widget.onToggleJournal();
                },
                icon: const Icon(Icons.book_outlined),
                style: IconButton.styleFrom(
                  foregroundColor: widget.isJournalOpen ? widget.primary : widget.primary.withValues(alpha: 0.7),
                ),
                tooltip: 'Журнал',
              ),
              IconButton(
                onPressed: widget.onDelete,
                icon: const Icon(Icons.delete_outline),
                style: IconButton.styleFrom(foregroundColor: Colors.grey),
                tooltip: 'Удалить',
              ),
            ],
          ),
          SizedBox(height: gap),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '${DateTime.now().month.toString().padLeft(2, '0')}/${DateTime.now().year}',
                style: widget.theme.textTheme.bodySmall?.copyWith(
                  color: widget.primary.withValues(alpha: 0.8),
                  fontSize: 10,
                  letterSpacing: 1,
                ),
              ),
              Text(
                '${widget.monthlyRate}%',
                style: widget.theme.textTheme.bodySmall?.copyWith(
                  color: widget.monthlyRate == 100 ? widget.secondary : widget.primary,
                  fontWeight: FontWeight.bold,
                  fontSize: 11,
                ),
              ),
            ],
          ),
          SizedBox(height: 4),
          TrapezoidProgressBar(
            value: widget.monthlyRate / 100,
            fillColor: widget.monthlyRate == 100 ? widget.secondary : widget.primary,
            backgroundColor: Colors.grey.shade800,
            height: widget.compact ? 10 : 12,
          ),
          SizedBox(height: gapM),
          LayoutBuilder(
            builder: (context, constraints) {
              final narrow = constraints.maxWidth < 200;
              return narrow
                  ? Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        Text('Streak: ${widget.currentStreak}', style: widget.theme.textTheme.titleMedium?.copyWith(color: widget.primary)),
                        Text('Best: ${widget.habit.bestStreak}', style: widget.theme.textTheme.bodySmall?.copyWith(color: widget.secondary)),
                        Text('Total: ${widget.totalCompletions}', style: widget.theme.textTheme.bodySmall?.copyWith(color: widget.primary.withValues(alpha: 0.8))),
                      ],
                    )
                  : Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(child: Text('Streak: ${widget.currentStreak}', style: widget.theme.textTheme.titleMedium?.copyWith(color: widget.primary), overflow: TextOverflow.ellipsis)),
                        Flexible(child: Text('Best: ${widget.habit.bestStreak}', style: widget.theme.textTheme.bodySmall?.copyWith(color: widget.secondary), overflow: TextOverflow.ellipsis)),
                        Flexible(child: Text('Total: ${widget.totalCompletions}', style: widget.theme.textTheme.bodySmall?.copyWith(color: widget.primary.withValues(alpha: 0.8)), overflow: TextOverflow.ellipsis)),
                      ],
                    );
            },
          ),
          SizedBox(height: gapM),
          Wrap(
            spacing: widget.compact ? 3 : 4,
            runSpacing: widget.compact ? 3 : 4,
            children: List.generate(daysInMonth, (i) {
              final day = i + 1;
              final done = widget.isCompletedOnDay(day);
              final cell = widget.compact ? 24.0 : 28.0;
              return GestureDetector(
                onTap: () => widget.onToggleDay(day),
                child: Container(
                  width: cell,
                  height: cell,
                  decoration: BoxDecoration(
                    color: done ? widget.secondary : Colors.grey.shade800,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    '$day',
                    style: TextStyle(
                      fontSize: 10,
                      color: done ? Colors.black : Colors.grey.shade400,
                    ),
                  ),
                ),
              );
            }),
          ),
          SizedBox(height: gapM),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: widget.onToggleToday,
              style: FilledButton.styleFrom(
                backgroundColor: widget.isCompletedToday ? widget.secondary : Colors.transparent,
                foregroundColor: widget.isCompletedToday ? Colors.black : widget.primary,
                side: BorderSide(color: widget.primary.withValues(alpha: 0.5)),
              ),
              child: Text(widget.isCompletedToday ? '✓ ВЫПОЛНЕНО' : 'ОТМЕТИТЬ СЕГОДНЯ'),
            ),
          ),
          if (widget.isJournalOpen) ...[
            SizedBox(height: gapM),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 120),
              child: TextField(
                controller: _journalController,
                maxLines: 4,
                minLines: 1,
                decoration: InputDecoration(
                  labelText: 'Журнал',
                  hintText: 'Заметки, мысли, прогресс...',
                  border: OutlineInputBorder(borderSide: BorderSide(color: widget.primary.withValues(alpha: 0.3))),
                ),
                onChanged: (_) {}, // Сохраняется при закрытии журнала
              ),
            ),
          ],
          if (widget.isArchiveOpen && widget.habit.archive.isNotEmpty) ...[
            SizedBox(height: gapM),
            ...widget.habit.archive.entries.map((e) => Container(
                    padding: const EdgeInsets.all(8),
                    margin: const EdgeInsets.only(bottom: 4),
                    decoration: BoxDecoration(
                      color: Colors.black26,
                      border: Border.all(color: Colors.orange.withValues(alpha: 0.3)),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(e.key, style: const TextStyle(fontWeight: FontWeight.bold)),
                        Text('Выполнено: ${e.value.completionRate}%, Streak: ${e.value.bestStreak}'),
                        if (e.value.note.isNotEmpty) Text(e.value.note, style: const TextStyle(fontSize: 12)),
                      ],
                    ),
                  )),
            ],
          ],
        ),
      ),
    );
  }
}

class _AddHabitCard extends StatelessWidget {
  final VoidCallback onTap;
  final Color primary;

  const _AddHabitCard({required this.onTap, required this.primary});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          border: Border.all(color: primary.withValues(alpha: 0.3), width: 2),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.add_circle_outline, size: 48, color: primary.withValues(alpha: 0.7)),
              const SizedBox(height: 8),
              Text('Добавить привычку', style: TextStyle(color: primary.withValues(alpha: 0.8))),
            ],
          ),
        ),
      ),
    );
  }
}
