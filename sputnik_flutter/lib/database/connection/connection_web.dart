import 'package:drift/drift.dart';
import 'package:drift/wasm.dart';


/// Создание подключения к БД на Web (sqlite3.wasm, IndexedDB/OPFS)
DatabaseConnection createConnection() {
  return DatabaseConnection.delayed(
    Future(() async {
      final result = await WasmDatabase.open(
        databaseName: 'sputnik_db',
        sqlite3Uri: Uri.parse('sqlite3.wasm'),
        driftWorkerUri: Uri.parse('drift_worker.dart.js'),
      );
      if (result.missingFeatures.isNotEmpty) {
        // ignore: avoid_print
        print('Drift Web: используем ${result.chosenImplementation} '
            'из-за отсутствия: ${result.missingFeatures}');
      }
      return result.resolvedExecutor;
    }),
  );
}
