import 'package:flutter/material.dart';

/// Прогресс-бар в форме трапеции (толще, с глубиной как на референсе)
class TrapezoidProgressBar extends StatelessWidget {
  final double value;
  final Color fillColor;
  final Color backgroundColor;
  final double height;

  const TrapezoidProgressBar({
    super.key,
    required this.value,
    required this.fillColor,
    required this.backgroundColor,
    this.height = 12,
  });

  @override
  Widget build(BuildContext context) {
    return ClipPath(
      clipper: _TrapezoidBarClipper(),
      child: SizedBox(
        height: height,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final fillWidth = constraints.maxWidth * value.clamp(0.0, 1.0);
            return Stack(
              children: [
                Positioned.fill(child: Container(color: backgroundColor)),
                Positioned(
                  left: 0,
                  top: 0,
                  bottom: 0,
                  child: SizedBox(
                    width: fillWidth,
                    child: Container(color: fillColor),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _TrapezoidBarClipper extends CustomClipper<Path> {
  @override
  Path getClip(Size size) {
    // Трапеция: верх шире низа (или наоборот) — создаёт эффект толщины/глубины
    // Левый край наклонён внутрь сверху вниз, правый — внутрь сверху вниз
    const slant = 4.0; // отступ для скоса
    final path = Path();
    path.moveTo(0, slant);
    path.lineTo(slant, 0);
    path.lineTo(size.width - slant, 0);
    path.lineTo(size.width, slant);
    path.lineTo(size.width, size.height - slant);
    path.lineTo(size.width - slant, size.height);
    path.lineTo(slant, size.height);
    path.lineTo(0, size.height - slant);
    path.close();
    return path;
  }

  @override
  bool shouldReclip(covariant CustomClipper<Path> oldClipper) => false;
}
