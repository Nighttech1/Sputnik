import 'package:drift/drift.dart';


/// Заглушка для платформ без поддержки (тесты)
DatabaseConnection createConnection() {
  throw UnimplementedError('Database not supported on this platform');
}
