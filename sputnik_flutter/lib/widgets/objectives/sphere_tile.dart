import 'dart:convert';
import 'dart:ui';

import 'package:flutter/material.dart';

import '../../models/models.dart';
import 'trapezoid_progress_bar.dart';

/// Плитка сферы в стиле folder-card (clip-path, glow на hover)
class SphereTile extends StatefulWidget {
  final Sphere sphere;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;

  const SphereTile({
    super.key,
    required this.sphere,
    required this.onTap,
    this.onLongPress,
  });

  @override
  State<SphereTile> createState() => _SphereTileState();
}

class _SphereTileState extends State<SphereTile> {
  bool _hovered = false;
  static const _defaultImageUrl =
      'https://images.unsplash.com/photo-1614850523296-d8c1af93d400?w=800&q=80';

  List<YearlyGoalItem> _yearlyGoals(Sphere s) {
    final y = DateTime.now().year.toString();
    final arr = s.yearlyGoalsArray[y];
    if (arr == null || arr.isEmpty) return const [];
    return List<YearlyGoalItem>.from(arr);
  }

  List<Goal> _currentMonthGoals(Sphere s) {
    final now = DateTime.now();
    final key = '${now.year}-${now.month.toString().padLeft(2, '0')}';
    final data = s.months[key];
    return data?.goals ?? [];
  }

  Map<String, List<Goal>> _monthGoalsByYearlyGoal(
    List<Goal> monthGoals,
    List<YearlyGoalItem> yearlyGoals,
  ) {
    final result = <String, List<Goal>>{};
    for (final y in yearlyGoals) {
      result[y.id] = <Goal>[];
    }
    if (yearlyGoals.isEmpty) return result;
    final fallbackYearlyGoalId = yearlyGoals.first.id;
    for (final goal in monthGoals) {
      final link = goal.yearlyGoalId;
      final targetId =
          (link != null && result.containsKey(link)) ? link : fallbackYearlyGoalId;
      result[targetId]!.add(goal);
    }
    return result;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final secondary = theme.colorScheme.secondary;

    final yearlyGoals = _yearlyGoals(widget.sphere);
    final monthGoals = _currentMonthGoals(widget.sphere);
    final monthGoalsByYearly = _monthGoalsByYearlyGoal(monthGoals, yearlyGoals);

    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() => _hovered = true);
      }),
      onExit: (_) => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() => _hovered = false);
      }),
      child: GestureDetector(
        onTap: widget.onTap,
        onLongPress: widget.onLongPress,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final w = constraints.maxWidth;
            if (w <= 0 || !w.isFinite) return const SizedBox.shrink();
            const compactFactor = 1 / 1.3;
            final scale = (w / 200).clamp(0.35, 1.0);
            final uiScale = scale * compactFactor;
            final padding = 24.0 * uiScale;
            final titleSize = (18.0 * uiScale).clamp(10.0, 22.0);
            final labelSize = (8.0 * uiScale).clamp(6.0, 10.0);
            final bodySize = (9.0 * uiScale).clamp(6.0, 12.0);
            final goalTitleSize = (labelSize * 1.5).clamp(9.0, 16.0);
            final monthGoalTextSize = (bodySize * 1.5).clamp(9.0, 16.0);
            final barHeight = (10.0 * uiScale).clamp(4.0, 12.0);
            final barHeightSmall = (8.0 * uiScale).clamp(3.0, 10.0);
            final spacing = 12.0 * uiScale;
            return AnimatedContainer(
              duration: const Duration(milliseconds: 300),
              curve: Curves.easeOut,
              transform: Matrix4.identity()..translate(0.0, _hovered ? -8.0 : 0.0),
              transformAlignment: Alignment.center,
              child: ClipPath(
                clipper: _FolderCardClipper(),
                child: Container(
                  decoration: BoxDecoration(
                color: const Color(0xFF111827).withValues(alpha: 0.8),
                border: Border.all(
                  color: _hovered ? primary : primary.withValues(alpha: 0.3),
                  width: 1,
                ),
                boxShadow: [
                  BoxShadow(
                    color: primary.withValues(alpha: _hovered ? 0.4 : 0.2),
                    blurRadius: _hovered ? 30 : 20,
                    spreadRadius: 0,
                  ),
                ],
              ),
              child: Stack(
                fit: StackFit.expand,
                clipBehavior: Clip.hardEdge,
                children: [
                  // Фоновое изображение
                  Positioned.fill(
                    child: _buildSphereImage(primary),
                  ),
                  // Градиент снизу
                  Positioned.fill(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.transparent,
                            Colors.black.withValues(alpha: 0.3),
                            Colors.black.withValues(alpha: 0.9),
                          ],
                        ),
                      ),
                    ),
                  ),
                  // Контент — FittedBox с SizedBox для bounded constraints (избегаем NaN)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    top: 0,
                    child: Align(
                      alignment: Alignment.bottomCenter,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.bottomCenter,
                        child: SizedBox(
                          width: w,
                          child: Padding(
                            padding: EdgeInsets.all(padding),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  widget.sphere.name.toUpperCase(),
                                  style: theme.textTheme.titleLarge?.copyWith(
                                    color: Colors.white,
                                    letterSpacing: 2 * scale,
                                    fontWeight: FontWeight.w600,
                                    fontSize: titleSize,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              if (widget.sphere.icon != null && widget.sphere.icon!.isNotEmpty)
                                RepaintBoundary(
                                  key: ValueKey('icon_${widget.sphere.id}_${widget.sphere.icon}'),
                                  child: Padding(
                                    padding: EdgeInsets.only(left: 6 * scale),
                                    child: widget.sphere.icon!.startsWith('data:image')
                                        ? ClipRRect(
                                            borderRadius: BorderRadius.circular(4),
                                            child: Image.memory(
                                              base64Decode(widget.sphere.icon!.split(',').last),
                                              key: ValueKey('img_${widget.sphere.id}'),
                                              width: (titleSize * 1.5).clamp(20.0, 40.0),
                                              height: (titleSize * 1.5).clamp(20.0, 40.0),
                                              fit: BoxFit.cover,
                                              gaplessPlayback: true,
                                              errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                                            ),
                                          )
                                        : Text(
                                            widget.sphere.icon!,
                                            key: ValueKey('emoji_${widget.sphere.id}_${widget.sphere.icon}'),
                                            style: TextStyle(fontSize: titleSize * 1.2),
                                          ),
                                  ),
                                ),
                            ],
                          ),
                          SizedBox(height: spacing),
                          // Yearly goals — все цели, при большом числе скролл
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (yearlyGoals.isEmpty)
                                Text(
                                  'NO OBJECTIVE SET',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: Colors.white70,
                                    fontSize: bodySize,
                                  ),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                )
                              else
                                ConstrainedBox(
                                  constraints: BoxConstraints(maxHeight: 140 * uiScale),
                                  child: SingleChildScrollView(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: yearlyGoals
                                          .map(
                                        (goal) => Padding(
                                          padding: EdgeInsets.only(
                                            bottom: 8 * uiScale,
                                          ),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                goal.text.trim().isEmpty
                                                    ? '—'
                                                    : goal.text,
                                                style: _labelStyle(
                                                  primary,
                                                  goalTitleSize,
                                                ),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                              SizedBox(height: 2 * scale),
                                              Row(
                                                children: [
                                                  Expanded(
                                                    child: TrapezoidProgressBar(
                                                      value:
                                                          goal.progress / 100,
                                                      fillColor: primary,
                                                      backgroundColor:
                                                          const Color(
                                                        0xFF111827,
                                                      ),
                                                      height: barHeight,
                                                    ),
                                                  ),
                                                  SizedBox(width: 8 * scale),
                                                  SizedBox(
                                                    width: 30 * scale,
                                                    child: Text(
                                                      '${goal.progress}%',
                                                      style: theme
                                                          .textTheme
                                                          .bodySmall
                                                          ?.copyWith(
                                                        color: primary,
                                                        fontSize: labelSize,
                                                        fontFamily: 'monospace',
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              SizedBox(height: 3 * uiScale),
                                              ...((monthGoalsByYearly[goal.id] ??
                                                      const <Goal>[])
                                                  .map(
                                                    (mGoal) => Padding(
                                                      padding: EdgeInsets.only(
                                                        left: 6 * uiScale,
                                                        top: 2 * uiScale,
                                                      ),
                                                      child: Column(
                                                        crossAxisAlignment:
                                                            CrossAxisAlignment
                                                                .start,
                                                        children: [
                                                          Text(
                                                            mGoal.text
                                                                    .trim()
                                                                    .isEmpty
                                                                ? '—'
                                                                : mGoal.text,
                                                            style: theme
                                                                .textTheme
                                                                .bodySmall
                                                                ?.copyWith(
                                                              color: Colors
                                                                  .white70,
                                                              fontSize:
                                                                  monthGoalTextSize,
                                                            ),
                                                            maxLines: 1,
                                                            overflow:
                                                                TextOverflow
                                                                    .ellipsis,
                                                          ),
                                                          SizedBox(
                                                              height:
                                                                  1 * uiScale),
                                                          Row(
                                                            children: [
                                                              Expanded(
                                                                child:
                                                                    TrapezoidProgressBar(
                                                                  value: mGoal
                                                                          .progress /
                                                                      100,
                                                                  fillColor: secondary
                                                                      .withValues(
                                                                          alpha:
                                                                              0.85),
                                                                  backgroundColor:
                                                                      const Color(
                                                                          0xFF111827),
                                                                  height:
                                                                      barHeightSmall,
                                                                ),
                                                              ),
                                                              SizedBox(
                                                                  width:
                                                                      6 * uiScale),
                                                              SizedBox(
                                                                width:
                                                                    30 * uiScale,
                                                                child: Text(
                                                                  '${mGoal.progress}%',
                                                                  style: theme
                                                                      .textTheme
                                                                      .bodySmall
                                                                      ?.copyWith(
                                                                    color:
                                                                        secondary,
                                                                    fontSize:
                                                                        labelSize,
                                                                    fontFamily:
                                                                        'monospace',
                                                                  ),
                                                                ),
                                                              ),
                                                            ],
                                                          ),
                                                        ],
                                                      ),
                                                    ),
                                                  )),
                                            ],
                                          ),
                                        ),
                                      )
                                      .toList(),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
                ],
              ),
            ),
          ),
        );
          },
        ),
      ),
    );
  }

  TextStyle _labelStyle(Color color, [double fontSize = 8]) {
    return TextStyle(
      color: color,
      fontSize: fontSize,
      letterSpacing: 1,
      fontWeight: FontWeight.bold,
    );
  }

  Widget _buildSphereImage(Color primary) {
    final src = widget.sphere.image ?? _defaultImageUrl;
    final cacheKey = '${widget.sphere.id}_img_${src.length}';
    Widget img;
    if (src.startsWith('data:')) {
      final base64 = src.contains(',') ? src.split(',').last : '';
      try {
        final bytes = base64Decode(base64);
        img = Image.memory(
          bytes,
          key: ValueKey(cacheKey),
          fit: BoxFit.cover,
          gaplessPlayback: true,
          errorBuilder: (_, __, ___) => _fallbackImage(primary),
        );
      } catch (_) {
        img = _fallbackImage(primary);
      }
    } else {
      img = Image.network(
        src,
        key: ValueKey(cacheKey),
        fit: BoxFit.cover,
        gaplessPlayback: true,
        errorBuilder: (_, __, ___) => _fallbackImage(primary),
      );
    }
    return Opacity(opacity: 0.6, child: img);
  }

  Widget _fallbackImage(Color primary) => Container(
        color: const Color(0xFF1a1a2e),
        child: Icon(Icons.image_not_supported, color: primary.withValues(alpha: 0.5)),
      );
}

/// ClipPath для folder-card (как в index.html: 0 10%, 40% 10%, 45% 0, 100% 0...)
class _FolderCardClipper extends CustomClipper<Path> {
  @override
  Path getClip(Size size) {
    final path = Path();
    path.moveTo(0, size.height * 0.10);
    path.lineTo(size.width * 0.40, size.height * 0.10);
    path.lineTo(size.width * 0.45, 0);
    path.lineTo(size.width, 0);
    path.lineTo(size.width, size.height);
    path.lineTo(0, size.height);
    path.close();
    return path;
  }

  @override
  bool shouldReclip(covariant CustomClipper<Path> oldClipper) => false;
}
