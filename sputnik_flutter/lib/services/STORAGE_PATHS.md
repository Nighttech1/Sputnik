# Пути хранения данных Sputnik

## Дублирование данных

Данные хранятся в двух местах:

1. **Облачный сервер** (194.156.119.190) — папка `/root/Sputnik`
   - `sputnik_data.db` — основные данные (сферы, привычки, мечты и т.д.)
   - `memory_storage/` — память AI (сессии)
   - Настройка: `.env` на сервере (`SPUTNIK_DB_PATH`, `MEMORY_STORAGE_PATH`)

2. **Компьютер** — папка `D:\Applications\Sputnik` (Windows) или `~/Sputnik` (Linux/macOS)
   - `sputnik.db` — локальная SQLite
   - Настройка: конфиг `sputnik_config.json` (см. DataPathConfig)

## Смена путей (будущий экран настроек)

При смене расположения папки данные **переносятся** автоматически:

```dart
final dataPathService = context.read<DataPathService>();
final success = await dataPathService.migrateToNewPath(newPath);
if (success) {
  // Показать сообщение: "Перезапустите приложение"
  // Или: перезапустить приложение программно
}
```

Ключи настроек:
- `syncBaseUrl` — URL облачного сервера (по умолчанию `http://sputnik.nighttech.ru:83`)
- `syncApiPassword` — пароль API
- Путь на компьютере — через `DataPathConfig` / `DataPathService`
