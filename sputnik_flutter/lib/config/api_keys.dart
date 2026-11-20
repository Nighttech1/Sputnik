/// API-ключ по умолчанию. Реальное значение — в api_keys_secret.dart (в .gitignore).
export 'api_keys_secret.dart' show defaultApiKey, defaultTavilyApiKey;

/// URL Memory API по умолчанию (через HTTPS и nginx proxy на том же домене).
const String defaultMemoryApiUrl = 'https://sputnik.nighttech.ru';
/// Пароль Memory API по умолчанию (тот же, что и для Sync).
const String defaultMemoryApiPassword = 'REPLACE_WITH_SYNC_PASSWORD';
