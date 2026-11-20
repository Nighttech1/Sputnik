import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';

/// Иконка: на web рендерится через встроенный шрифт Flutter MaterialIcons
/// (те же кодовые точки, что у Icon), чтобы не зависеть от CanvasKit.
class AppIcon extends StatelessWidget {
  const AppIcon(
    this.icon, {
    super.key,
    this.size,
    this.color,
  });

  final IconData icon;
  final double? size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final effectiveSize = size ?? IconTheme.of(context).size ?? 24.0;
    final effectiveColor = color ?? IconTheme.of(context).color;

    if (kIsWeb) {
      return Text(
        String.fromCharCode(icon.codePoint),
        style: TextStyle(
          fontFamily: icon.fontFamily ?? 'MaterialIcons',
          fontSize: effectiveSize,
          color: effectiveColor,
        ),
      );
    }
    return Icon(icon, size: effectiveSize, color: effectiveColor);
  }
}
