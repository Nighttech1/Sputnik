import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';

import '../../models/models.dart';
import '../../repositories/dream_repository.dart';

/// Модальное окно редактирования мечты
class DreamEditModal extends StatefulWidget {
  final Dream? dream;
  final DreamRepository dreamRepository;
  final VoidCallback onSaved;
  final VoidCallback? onDeleted;

  const DreamEditModal({
    super.key,
    this.dream,
    required this.dreamRepository,
    required this.onSaved,
    this.onDeleted,
  });

  @override
  State<DreamEditModal> createState() => _DreamEditModalState();
}

class _DreamEditModalState extends State<DreamEditModal> {
  late TextEditingController _imageController;
  late TextEditingController _titleController;
  late TextEditingController _descriptionController;
  late TextEditingController _detailsController;
  late TextEditingController _materialsController;

  Dream? _newDream;

  Dream get _dream => widget.dream ?? _newDream!;

  @override
  void initState() {
    super.initState();
    if (widget.dream == null) {
      _newDream = Dream(
        id: 'dream_${DateTime.now().millisecondsSinceEpoch}',
        title: '',
        description: '',
        details: '',
        materials: '',
        image: '',
        createdAt: DateTime.now().toIso8601String(),
      );
    }
    _imageController = TextEditingController(text: _dream.image);
    _titleController = TextEditingController(text: _dream.title);
    _descriptionController = TextEditingController(text: _dream.description);
    _detailsController = TextEditingController(text: _dream.details);
    _materialsController = TextEditingController(text: _dream.materials);
  }

  @override
  void dispose() {
    _imageController.dispose();
    _titleController.dispose();
    _descriptionController.dispose();
    _detailsController.dispose();
    _materialsController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final dream = _dreamValue;
    if (widget.dream == null) {
      await widget.dreamRepository.add(dream);
    } else {
      await widget.dreamRepository.update(dream);
    }
    widget.onSaved();
  }

  Dream get _dreamValue => Dream(
        id: _dream.id,
        title: _titleController.text.trim(),
        description: _descriptionController.text.trim(),
        details: _detailsController.text.trim(),
        materials: _materialsController.text.trim(),
        image: _imageController.text.trim(),
        createdAt: _dream.createdAt.isNotEmpty ? _dream.createdAt : DateTime.now().toIso8601String(),
      );

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile == null || !mounted) return;
    try {
      final bytes = await xFile.readAsBytes();
      final resized = await _resizeImage(bytes, 800);
      final base64 = base64Encode(resized);
      final dataUrl = 'data:image/jpeg;base64,$base64';
      _imageController.text = dataUrl;
      setState(() {});
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Не удалось загрузить изображение')),
        );
      }
    }
  }

  static Future<Uint8List> _resizeImage(Uint8List bytes, int maxSize) async {
    final decoded = img.decodeImage(bytes);
    if (decoded == null) return bytes;
    final w = decoded.width;
    final h = decoded.height;
    if (w <= maxSize && h <= maxSize) return bytes;
    final resized = img.copyResize(decoded, width: maxSize, height: maxSize);
    return Uint8List.fromList(img.encodeJpg(resized, quality: 85));
  }

  Future<void> _delete() async {
    if (widget.onDeleted == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Удалить мечту?'),
        content: const Text('Запись будет удалена безвозвратно.'),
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
      await widget.dreamRepository.delete(_dream.id);
      widget.onDeleted!();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;

    return Container(
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: primary.withValues(alpha: 0.3)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  widget.dream == null ? 'НОВАЯ МЕЧТА' : 'РЕДАКТИРОВАТЬ МЕЧТУ',
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: primary,
                    letterSpacing: 2,
                  ),
                ),
                Row(
                  children: [
                    if (widget.onDeleted != null)
                      IconButton(
                        onPressed: _delete,
                        icon: const Icon(Icons.delete_outline),
                        style: IconButton.styleFrom(foregroundColor: Colors.red),
                      ),
                    IconButton(
                      onPressed: () => Navigator.pop(context),
                      icon: const Icon(Icons.close),
                      style: IconButton.styleFrom(foregroundColor: primary),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _imageController,
                          decoration: InputDecoration(
                            labelText: 'URL изображения',
                            hintText: 'https://... или загрузить с устройства',
                            border: OutlineInputBorder(
                              borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
                            ),
                          ),
                          style: const TextStyle(color: Colors.white),
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: _pickImage,
                        icon: const Icon(Icons.photo_library, size: 18),
                        label: const Text('С устройства'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: primary,
                          side: BorderSide(color: primary.withValues(alpha: 0.5)),
                        ),
                      ),
                    ],
                  ),
                  if (_imageController.text.trim().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: _AsyncImagePreview(src: _imageController.text.trim(), primary: primary),
                    ),
                  ],
                  const SizedBox(height: 16),
                  TextField(
                    controller: _titleController,
                    decoration: InputDecoration(
                      labelText: 'Название',
                      hintText: 'Моя мечта...',
                      border: OutlineInputBorder(
                        borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
                      ),
                    ),
                    style: const TextStyle(color: Colors.white),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _descriptionController,
                    decoration: InputDecoration(
                      labelText: 'Описание',
                      hintText: 'Краткое описание мечты...',
                      border: OutlineInputBorder(
                        borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
                      ),
                    ),
                    style: const TextStyle(color: Colors.white),
                    minLines: 1,
                    maxLines: null,
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _detailsController,
                    decoration: InputDecoration(
                      labelText: 'Подробности',
                      hintText: 'План достижения, визуализация...',
                      border: OutlineInputBorder(
                        borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
                      ),
                    ),
                    style: const TextStyle(color: Colors.white),
                    minLines: 1,
                    maxLines: null,
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _materialsController,
                    decoration: InputDecoration(
                      labelText: 'Материалы',
                      hintText: 'Ссылки, вдохновение...',
                      border: OutlineInputBorder(
                        borderSide: BorderSide(color: primary.withValues(alpha: 0.3)),
                      ),
                    ),
                    style: const TextStyle(color: Colors.white),
                    minLines: 1,
                    maxLines: null,
                  ),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _save,
                    style: FilledButton.styleFrom(
                      backgroundColor: primary,
                      foregroundColor: Colors.black,
                    ),
                    child: const Text('СОХРАНИТЬ'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Превью изображения без блокировки UI: декодирование data URL в микрозадаче.
class _AsyncImagePreview extends StatelessWidget {
  final String src;
  final Color primary;

  const _AsyncImagePreview({required this.src, required this.primary});

  Future<Uint8List?> _decodeDataUrl(String dataUrl) async {
    try {
      final base64 = dataUrl.split(',').last;
      return base64Decode(base64);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!src.startsWith('data:image')) {
      return Container(
        height: 160,
        width: double.infinity,
        color: const Color(0xFF0d0d0d),
        alignment: Alignment.center,
        child: Image.network(
          src,
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) => _buildError(primary),
        ),
      );
    }
    return FutureBuilder<Uint8List?>(
      future: Future.microtask(() => _decodeDataUrl(src)),
      builder: (context, snapshot) {
        if (!snapshot.hasData || snapshot.data == null) {
          return Container(
            height: 160,
            width: double.infinity,
            color: const Color(0xFF0d0d0d),
            child: snapshot.connectionState == ConnectionState.waiting
                ? const Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)))
                : Center(child: Text('Ошибка загрузки', style: TextStyle(color: Colors.grey.shade400))),
          );
        }
        return Container(
          height: 160,
          width: double.infinity,
          color: const Color(0xFF0d0d0d),
          alignment: Alignment.center,
          child: Image.memory(
            snapshot.data!,
            fit: BoxFit.contain,
            errorBuilder: (_, __, ___) => _buildError(primary),
          ),
        );
      },
    );
  }

  Widget _buildError(Color primary) => Container(
        height: 160,
        color: Colors.grey.shade800,
        child: Center(child: Text('Ошибка загрузки', style: TextStyle(color: Colors.grey.shade400))),
      );
}
