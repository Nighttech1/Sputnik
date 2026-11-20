import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../repositories/settings_repository.dart';

/// Пароль по умолчанию для входа в приложение.
const String defaultAppPassword = 'forward unto dawn';

/// Стартовый экран входа: фон (опционально), поле пароля. Даёт время остальным страницам подгрузить данные с сервера.
class LockScreen extends StatefulWidget {
  const LockScreen({
    super.key,
    required this.onUnlock,
  });

  final VoidCallback onUnlock;

  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  final TextEditingController _passwordController = TextEditingController();
  final FocusNode _focusNode = FocusNode();
  bool _obscurePassword = true;
  String? _error;
  String? _backgroundDataUrl;

  @override
  void initState() {
    super.initState();
    _loadBackground();
  }

  Future<void> _loadBackground() async {
    final settings = context.read<SettingsRepository>();
    final url = await settings.get<String>('lockScreenBackground');
    if (mounted) {
      setState(() => _backgroundDataUrl = url);
    }
  }

  @override
  void dispose() {
    _passwordController.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _submit() {
    final entered = _passwordController.text.trim();
    if (entered == defaultAppPassword) {
      setState(() => _error = null);
      widget.onUnlock();
    } else {
      setState(() => _error = 'Неверный пароль');
    }
  }

  DecorationImage? _buildBackgroundDecoration() {
    if (_backgroundDataUrl != null &&
        _backgroundDataUrl!.startsWith('data:') &&
        _decodeDataUrl(_backgroundDataUrl!).isNotEmpty) {
      return DecorationImage(
        image: MemoryImage(_decodeDataUrl(_backgroundDataUrl!)),
        fit: BoxFit.cover,
      );
    }
    return const DecorationImage(
      image: AssetImage('assets/images/lock_screen_default.png'),
      fit: BoxFit.cover,
    );
  }

  Future<void> _pickBackgroundImage() async {
    final picker = ImagePicker();
    final xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile == null || !mounted) return;
    try {
      final bytes = await xFile.readAsBytes();
      final dataUrl = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      await context.read<SettingsRepository>().set('lockScreenBackground', dataUrl);
      if (mounted) setState(() => _backgroundDataUrl = dataUrl);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Не удалось загрузить изображение')),
        );
      }
    }
  }

  Future<void> _clearBackground() async {
    await context.read<SettingsRepository>().remove('lockScreenBackground');
    if (mounted) setState(() => _backgroundDataUrl = null);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;

    return Scaffold(
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: BoxDecoration(
          color: const Color(0xFF050505),
          image: _buildBackgroundDecoration(),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'SPUTNIK',
                    style: theme.textTheme.headlineLarge?.copyWith(
                      color: primary,
                      letterSpacing: 8,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'LIFE OS',
                    style: theme.textTheme.headlineSmall?.copyWith(
                      color: primary.withValues(alpha: 0.8),
                      letterSpacing: 6,
                    ),
                  ),
                  const SizedBox(height: 48),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _passwordController,
                          focusNode: _focusNode,
                          obscureText: _obscurePassword,
                          onSubmitted: (_) => _submit(),
                          decoration: InputDecoration(
                            hintText: 'Пароль',
                            errorText: _error,
                            border: OutlineInputBorder(
                              borderSide: BorderSide(color: primary.withValues(alpha: 0.5)),
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderSide: BorderSide(color: primary.withValues(alpha: 0.5)),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderSide: BorderSide(color: primary, width: 1.5),
                            ),
                          ),
                          style: const TextStyle(color: Colors.white, fontSize: 16),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Tooltip(
                        message: _backgroundDataUrl != null
                            ? 'Фон экрана входа (долгое нажатие — сбросить)'
                            : 'Фон экрана входа',
                        child: IconButton(
                          icon: Icon(Icons.wallpaper, color: primary.withValues(alpha: 0.8)),
                          onPressed: _pickBackgroundImage,
                          onLongPress: _backgroundDataUrl != null ? _clearBackground : null,
                        ),
                      ),
                      Tooltip(
                        message: _obscurePassword ? 'Показать пароль' : 'Скрыть пароль',
                        child: IconButton(
                          icon: Icon(
                            _obscurePassword ? Icons.visibility : Icons.visibility_off,
                            color: primary.withValues(alpha: 0.8),
                          ),
                          onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _submit,
                    style: FilledButton.styleFrom(
                      backgroundColor: primary,
                      foregroundColor: Colors.black,
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                    ),
                    child: const Text('Войти'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  static Uint8List _decodeDataUrl(String dataUrl) {
    try {
      final base64 = dataUrl.split(',').last;
      return base64Decode(base64);
    } catch (_) {
      return Uint8List(0);
    }
  }
}
