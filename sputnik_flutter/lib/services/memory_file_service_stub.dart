/// Заглушка для Web — запись в файлы недоступна.
class MemoryFileService {
  static const List<String> defaultFolderNames = ['Алик', 'цели', 'привычки', 'мечты', 'разное'];

  static Future<void> saveToPath({
    required String basePath,
    required String timestamp,
    required String title,
    required String summary,
    required String content,
    String? folder,
  }) async {}

  static Future<List<String>> listFolders(String basePath) async => List.from(defaultFolderNames);

  static Future<String> getFolderContent(String basePath, String folderName) async => '';

  static Future<int> syncSessionsToPath({
    required String basePath,
    required List<Map<String, String>> sessions,
  }) async => 0;
}
