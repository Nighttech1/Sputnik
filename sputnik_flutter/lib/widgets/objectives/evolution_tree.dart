import 'package:flutter/material.dart';

import '../../models/models.dart';

/// Базовая ширина таймлайна Evolution Tree (до множителя отрезков).
const double evolutionTreeTimelineBaseWidth = 900;

/// Множитель длины отрезков между кружками месяцев (названия целей).
const double evolutionTreeSegmentWidthFactor = 2;

/// Горизонтальные отступы текста внутри колонки месяца — чтобы соседние подписи не наезжали.
const double evolutionTreeTextHorizontalInset = 6;

const double _evolutionTreeMonthColumnBaseWidth = 56;
const double _evolutionTreeYearlyColumnBaseWidth = 100;

double evolutionTreeContentWidth(double scale) =>
    evolutionTreeTimelineBaseWidth * evolutionTreeSegmentWidthFactor * scale;

double evolutionTreeMonthColumnWidth(double scale) =>
    _evolutionTreeMonthColumnBaseWidth * evolutionTreeSegmentWidthFactor * scale;

double evolutionTreeYearlyColumnWidth(double scale) =>
    _evolutionTreeYearlyColumnBaseWidth * evolutionTreeSegmentWidthFactor * scale;

double evolutionTreeMonthTextWidth(double scale) =>
    (evolutionTreeMonthColumnWidth(scale) - 2 * evolutionTreeTextHorizontalInset)
        .clamp(24.0, double.infinity);

double evolutionTreeYearlyTextWidth(double scale) =>
    (evolutionTreeYearlyColumnWidth(scale) - 2 * evolutionTreeTextHorizontalInset)
        .clamp(24.0, double.infinity);

/// Хронологическое древо целей (VPS Neural Synapse / C-30).
class EvolutionTreeSection extends StatefulWidget {
  final Sphere sphere;
  final int year;
  final Color primary;
  final Color secondary;
  final List<Goal> Function(int, int) monthGoals;
  final int Function(int, int) monthProgress;
  final List<YearlyGoalItem> Function(int) yearlyGoals;
  final int Function(int) yearlyAvg;
  final void Function(int) onYearChanged;
  final void Function(YearlyGoalItem)? onShiftYearlyGoals;

  const EvolutionTreeSection({
    super.key,
    required this.sphere,
    required this.year,
    required this.primary,
    required this.secondary,
    required this.monthGoals,
    required this.monthProgress,
    required this.yearlyGoals,
    required this.yearlyAvg,
    required this.onYearChanged,
    this.onShiftYearlyGoals,
  });

  @override
  State<EvolutionTreeSection> createState() => _EvolutionTreeSectionState();
}

class _EvolutionTreeSectionState extends State<EvolutionTreeSection> {
  final _scrollController = ScrollController();
  double _timelineScale = 1.0;

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = widget.primary;
    final secondary = widget.secondary;
    final year = widget.year;
    final monthGoals = widget.monthGoals;
    final yearlyGoals = widget.yearlyGoals;
    final yearlyAvg = widget.yearlyAvg;
    final onYearChanged = widget.onYearChanged;
    final onShiftYearlyGoals = widget.onShiftYearlyGoals;
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];

    final hasAnyData = List.generate(12, (i) => monthGoals(i, year)).any((g) => g.isNotEmpty) ||
        yearlyGoals(year).isNotEmpty;
    final now = DateTime.now();
    final isCurrentYear = year == now.year;
    final yearProgress = isCurrentYear
        ? (now.month - 1 + (now.day / DateTime(now.year, now.month + 1, 0).day)) / 12
        : 0.0;

    final scrollableContent = GestureDetector(
      onHorizontalDragUpdate: (e) {
        if (_scrollController.hasClients) {
          _scrollController.jumpTo(
            (_scrollController.offset - e.delta.dx)
                .clamp(0.0, _scrollController.position.maxScrollExtent),
          );
        }
      },
      child: SingleChildScrollView(
        controller: _scrollController,
        physics: const NeverScrollableScrollPhysics(),
        scrollDirection: Axis.horizontal,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (hasAnyData) ...[
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('$year GOAL',
                      style: TextStyle(color: primary, fontSize: 9, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  ...yearlyGoals(year).map((yg) {
                    final goalsForYg =
                        (mIdx) => monthGoals(mIdx, year).where((g) => g.yearlyGoalId == yg.id).toList();
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (onShiftYearlyGoals != null)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 4),
                              child: TextButton.icon(
                                onPressed: () => onShiftYearlyGoals(yg),
                                icon: Icon(Icons.arrow_forward,
                                    size: 12, color: primary.withValues(alpha: 0.85)),
                                label: Text(
                                  'Сдвинуть: ${yg.text.isEmpty ? 'годовая цель' : yg.text}',
                                  style: TextStyle(
                                      color: primary.withValues(alpha: 0.85), fontSize: 9),
                                  overflow: TextOverflow.ellipsis,
                                ),
                                style: TextButton.styleFrom(
                                  padding:
                                      const EdgeInsets.symmetric(horizontal: 4, vertical: 0),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                ),
                              ),
                            ),
                          SizedBox(
                            width: evolutionTreeContentWidth(_timelineScale),
                            child: _YearTimelineBar(
                              yearProgress: yearProgress,
                              isCurrentYear: isCurrentYear,
                              primary: primary,
                              secondary: secondary,
                              monthNames: monthNames,
                              goalsForYg: goalsForYg,
                              monthProgress: (mIdx) {
                                final g = goalsForYg(mIdx);
                                if (g.isEmpty) return 0;
                                return (g.fold<int>(0, (a, x) => a + x.rolledProgress) / g.length)
                                    .round();
                              },
                              yearlyGoal: yg,
                              scale: _timelineScale,
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                  if (yearlyGoals(year).isEmpty)
                    SizedBox(
                      width: evolutionTreeContentWidth(_timelineScale),
                      child: _YearTimelineBar(
                        yearProgress: yearProgress,
                        isCurrentYear: isCurrentYear,
                        primary: primary,
                        secondary: secondary,
                        monthNames: monthNames,
                        goalsForYg: (_) => [],
                        monthProgress: (_) => 0,
                        yearlyGoal: null,
                        yearlyProgressFallback: yearlyAvg(year),
                        scale: _timelineScale,
                      ),
                    ),
                ],
              ),
            ],
            if (!hasAnyData)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  'No Evolutionary Data Recorded for $year',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: Colors.white38, fontSize: 10, letterSpacing: 2),
                ),
              ),
          ],
        ),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(
            children: [
              Text('Масштаб', style: TextStyle(color: primary, fontSize: 9)),
              const SizedBox(width: 8),
              Expanded(
                child: SliderTheme(
                  data: SliderTheme.of(context).copyWith(
                    trackHeight: 3,
                    thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
                    overlayShape: const RoundSliderOverlayShape(overlayRadius: 10),
                  ),
                  child: Slider(
                    value: _timelineScale,
                    min: 1.0,
                    max: 2.5,
                    divisions: 6,
                    activeColor: primary,
                    onChanged: (v) => setState(() => _timelineScale = v),
                  ),
                ),
              ),
              SizedBox(
                width: 36,
                child: Text(
                  '${(_timelineScale * 100).round()}%',
                  style: TextStyle(color: primary, fontSize: 9),
                ),
              ),
            ],
          ),
        ),
        Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.topRight,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 48),
              child: scrollableContent,
            ),
            Positioned(
              top: 0,
              right: 0,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.6),
                  border: Border.all(color: primary.withValues(alpha: 0.2)),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      onPressed: () => onYearChanged(year - 1),
                      icon: const Icon(Icons.chevron_left, size: 14),
                      color: primary,
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                    ),
                    SizedBox(
                      width: 44,
                      child: Text('$year',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                              color: primary, fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                    IconButton(
                      onPressed: () => onYearChanged(year + 1),
                      icon: const Icon(Icons.chevron_right, size: 14),
                      color: primary,
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _YearTimelineBar extends StatelessWidget {
  final double yearProgress;
  final bool isCurrentYear;
  final Color primary;
  final Color secondary;
  final List<String> monthNames;
  final List<Goal> Function(int) goalsForYg;
  final int Function(int) monthProgress;
  final YearlyGoalItem? yearlyGoal;
  final int yearlyProgressFallback;
  final double scale;

  const _YearTimelineBar({
    required this.yearProgress,
    required this.isCurrentYear,
    required this.primary,
    required this.secondary,
    required this.monthNames,
    required this.goalsForYg,
    required this.monthProgress,
    this.yearlyGoal,
    this.yearlyProgressFallback = 0,
    this.scale = 1.0,
  });

  @override
  Widget build(BuildContext context) {
    const lineHeight = 4.0;
    const baseMonthCircleSize = 48.0;
    const baseYearlyCircleSize = 80.0;
    final monthCircleSize = baseMonthCircleSize * scale;
    final yearlyCircleSize = baseYearlyCircleSize * scale;
    final circleCenterY = yearlyCircleSize / 2;
    final monthFontSize = (7 * scale).clamp(6.0, 14.0);
    final goalFontSize = (8 * scale).clamp(6.0, 14.0);
    final yearlyFontSize = (9 * scale).clamp(7.0, 14.0);
    final columnWidth = evolutionTreeMonthColumnWidth(scale);
    final yearlyColumnWidth = evolutionTreeYearlyColumnWidth(scale);
    final monthTextWidth = evolutionTreeMonthTextWidth(scale);
    final yearlyTextWidth = evolutionTreeYearlyTextWidth(scale);

    return LayoutBuilder(
      builder: (context, constraints) {
        final fillW = constraints.maxWidth * yearProgress.clamp(0.0, 1.0);
        final contentWidth = evolutionTreeContentWidth(scale);
        return SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: SizedBox(
            width: contentWidth,
            child: Stack(
              alignment: Alignment.center,
              clipBehavior: Clip.none,
              children: [
                Positioned(
                  left: 0,
                  right: 0,
                  top: circleCenterY - lineHeight / 2,
                  height: lineHeight,
                  child: Stack(
                    children: [
                      Container(
                        decoration: BoxDecoration(
                          color: primary.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                      if (isCurrentYear)
                        Positioned(
                          left: 0,
                          top: 0,
                          bottom: 0,
                          child: SizedBox(
                            width: fillW,
                            child: Container(
                              decoration: BoxDecoration(
                                color: primary.withValues(alpha: 0.9),
                                borderRadius: BorderRadius.circular(2),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ...List.generate(12, (mIdx) {
                      final goals = goalsForYg(mIdx);
                      final prog = monthProgress(mIdx);
                      return SizedBox(
                        width: columnWidth,
                        child: ClipRect(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              SizedBox(
                                height: yearlyCircleSize,
                                width: columnWidth,
                                child: Center(
                                  child: goals.isEmpty
                                      ? Container(
                                          width: monthCircleSize,
                                          height: monthCircleSize,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: const Color(0xFF0f172a),
                                            border: Border.all(
                                                color: primary.withValues(alpha: 0.2), width: 1),
                                          ),
                                        )
                                      : _ProgressCircle(
                                          size: monthCircleSize,
                                          progress: prog,
                                          fontSize: (10 * scale).clamp(6.0, 14.0),
                                        ),
                                ),
                              ),
                              const SizedBox(height: 4),
                              SizedBox(
                                width: monthTextWidth,
                                child: Text(
                                  monthNames[mIdx].substring(0, 3),
                                  style: TextStyle(color: primary, fontSize: monthFontSize),
                                  textAlign: TextAlign.center,
                                  overflow: TextOverflow.clip,
                                ),
                              ),
                              if (goals.isNotEmpty) ...[
                                const SizedBox(height: 2),
                                ...goals.map((g) => Padding(
                                      padding: const EdgeInsets.only(bottom: 4),
                                      child: SizedBox(
                                        width: monthTextWidth,
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.center,
                                          children: [
                                            Text(
                                              g.text.isEmpty ? '—' : g.text,
                                              style: TextStyle(
                                                  color: Colors.white70, fontSize: goalFontSize),
                                              textAlign: TextAlign.center,
                                              softWrap: true,
                                              overflow: TextOverflow.clip,
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${g.rolledProgress}%',
                                              style:
                                                  TextStyle(color: primary, fontSize: goalFontSize),
                                              textAlign: TextAlign.center,
                                              overflow: TextOverflow.clip,
                                            ),
                                          ],
                                        ),
                                      ),
                                    )),
                              ],
                            ],
                          ),
                        ),
                      );
                    }),
                    SizedBox(
                      width: yearlyColumnWidth,
                      child: ClipRect(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            SizedBox(
                              height: yearlyCircleSize,
                              width: yearlyColumnWidth,
                              child: Center(
                                child: _ProgressCircle(
                                  size: yearlyCircleSize,
                                  progress: yearlyGoal?.progress ?? yearlyProgressFallback,
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            SizedBox(
                              width: yearlyTextWidth,
                              child: Text(
                                yearlyGoal?.text.isEmpty ?? true ? '—' : yearlyGoal!.text,
                                style: TextStyle(color: Colors.white, fontSize: yearlyFontSize),
                                textAlign: TextAlign.center,
                                softWrap: true,
                                overflow: TextOverflow.clip,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _ProgressCircle extends StatelessWidget {
  final double size;
  final int progress;
  final double? fontSize;

  const _ProgressCircle({required this.size, required this.progress, this.fontSize});

  static const _green = Color(0xFF4ade80);

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          CustomPaint(
            painter: _ProgressCirclePainter(progress: progress.clamp(0, 100)),
            size: Size(size, size),
          ),
          Text(
            '$progress%',
            style: TextStyle(
                color: _green, fontSize: fontSize ?? 14, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}

class _ProgressCirclePainter extends CustomPainter {
  final int progress;

  _ProgressCirclePainter({required this.progress});

  static const _green = Color(0xFF4ade80);

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width / 2 - 2;
    const strokeWidth = 3.0;

    final fillPaint = Paint()
      ..color = const Color(0xFF0f172a)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(center, radius + strokeWidth / 2, fillPaint);

    final bgPaint = Paint()
      ..color = _green.withValues(alpha: 0.2)
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(center, radius, bgPaint);

    if (progress > 0) {
      final sweepAngle = (progress / 100) * 2 * 3.14159265359;
      final arcPaint = Paint()
        ..color = _green
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.round;
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        -3.14159265359 / 2,
        sweepAngle,
        false,
        arcPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _ProgressCirclePainter old) => old.progress != progress;
}
