import 'dart:convert';

import 'package:flutter/material.dart';

import '../../models/models.dart';

/// Карточка мечты в стиле folder-card
class DreamCard extends StatefulWidget {
  final Dream dream;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  const DreamCard({
    super.key,
    required this.dream,
    required this.onTap,
    required this.onDelete,
  });

  @override
  State<DreamCard> createState() => _DreamCardState();
}

class _DreamCardState extends State<DreamCard> {
  static const _defaultImageUrl =
      'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    final isMobile = MediaQuery.of(context).size.width < 600;
    final titleFontSize = isMobile ? 12.0 : null;
    final descFontSize = isMobile ? 10.0 : 11.0;

    final imageSrc = widget.dream.image.trim().isNotEmpty
        ? widget.dream.image
        : _defaultImageUrl;

    final Widget imageWidget = imageSrc.startsWith('data:image')
        ? _buildDataImage(imageSrc, primary)
        : Image.network(
            imageSrc,
            fit: BoxFit.contain,
            cacheWidth: 800,
            cacheHeight: 711,
            errorBuilder: (_, __, ___) => _buildErrorImage(primary),
            loadingBuilder: (context, child, loadingProgress) {
              if (loadingProgress == null) return child;
              return Center(
                child: CircularProgressIndicator(
                  value: loadingProgress.expectedTotalBytes != null
                      ? loadingProgress.cumulativeBytesLoaded /
                          (loadingProgress.expectedTotalBytes ?? 1)
                      : null,
                ),
              );
            },
          );

    return MouseRegion(
          cursor: SystemMouseCursors.click,
          child: GestureDetector(
            onTap: widget.onTap,
            child: Container(
              width: double.infinity,
              height: double.infinity,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: primary.withValues(alpha: 0.3)),
            boxShadow: [
              BoxShadow(
                color: primary.withValues(alpha: 0.15),
                blurRadius: 20,
                spreadRadius: 0,
              ),
            ],
          ),
          clipBehavior: Clip.antiAlias,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Container(color: Colors.black),
              Positioned.fill(
                child: Center(
                  child: imageWidget,
                ),
              ),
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
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              widget.dream.title.isNotEmpty
                                  ? widget.dream.title.toUpperCase()
                                  : 'UNTITLED DREAM',
                              style: theme.textTheme.titleMedium?.copyWith(
                                color: Colors.white,
                                letterSpacing: isMobile ? 1.0 : 2.0,
                                fontWeight: FontWeight.w600,
                                fontSize: titleFontSize ?? theme.textTheme.titleMedium?.fontSize,
                              ),
                              maxLines: isMobile ? 1 : 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          IconButton(
                            onPressed: () => widget.onDelete(),
                            icon: const Icon(Icons.delete_outline, size: 18),
                            style: IconButton.styleFrom(
                              foregroundColor: Colors.red.shade400,
                              padding: const EdgeInsets.all(4),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        widget.dream.description.isNotEmpty
                            ? widget.dream.description
                            : 'No description yet',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: Colors.grey.shade400,
                          fontSize: descFontSize,
                        ),
                        maxLines: isMobile ? 1 : 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDataImage(String dataUrl, Color primary) {
    try {
      final base64 = dataUrl.split(',').last;
      return Image.memory(
        base64Decode(base64),
        fit: BoxFit.contain,
        cacheWidth: 800,
        cacheHeight: 711,
        errorBuilder: (_, __, ___) => _buildErrorImage(primary),
      );
    } catch (_) {
      return _buildErrorImage(primary);
    }
  }

  Widget _buildErrorImage(Color primary) => Container(
        color: const Color(0xFF111827),
        child: Icon(Icons.image_not_supported, size: 48, color: primary.withValues(alpha: 0.5)),
      );
}
