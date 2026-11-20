# Спецификация: задний фон (картинкой) для каждого раздела

## Архитектор (план)

### Разделы (маршруты)
- `/` (objectives), `/temporal`, `/biometrics`, `/path`, `/dreams`, `/ai-core`

### Хранение
- **Синхронизируется с сервером** (ключ `section_backgrounds` в sync-дампе).
- В БД ключ `section_backgrounds` — JSON-объект: `{ "objectives": "<path_or_data_url>", "temporal": "...", ... }`.
- При push на native пути к файлам конвертируются в data URL для кросс-устройств.

### Источник картинки
- Выбор файла: пакет `image_picker` (уже в проекте).
- Сохранение: в директорию приложения (например `section_backgrounds/`) с именами `objectives.jpg`, `temporal.jpg` и т.д., путь сохранять в `local_section_backgrounds`.
- Web: после выбора сохранять в кэш/память и хранить data URL или путь в IndexedDB/локальном хранилище — по возможности без тяжёлого base64 в основном хранилище.

### Отображение
- В **ShellScreen** оборачивать `child` в `Stack`: нижний слой — `Container` с `DecorationImage` (картинка по пути для текущего `currentLocation`), поверх — затемнение (например `Container(color: Colors.black.withOpacity(0.3))`), затем `child`.
- Если пути нет — фон не показывать (как сейчас).
- Соответствие маршрут → ключ: `/` → `objectives`, `/temporal` → `temporal`, `/biometrics` → `biometrics`, `/path` → `path`, `/dreams` → `dreams`, `/ai-core` → `ai_core`.

### UI для загрузки фона
- В каждом разделе добавить возможность «Установить фон»: кнопка в шапке экрана (или в меню раздела) → выбор изображения → сохранение в `section_backgrounds/` и обновление `local_section_backgrounds`.
- Опционально: «Удалить фон» для текущего раздела.

### Зависимости
- `image_picker` — уже есть.
- Работа с файлами: `path_provider` для директории приложения, `dart:io` File — только для не-Web; для Web — использовать bytes/data URL и по возможности сохранять в кэш (например через `flutter_secure_storage` или простой key-value по пути).

---

## Задача для кодера (агента)

1. **Сервис/репозиторий фонов**
   - Класс (например `SectionBackgroundService` или через `AppDatabase` + хелпер): чтение/запись карты `Map<String, String>` для ключа `local_section_backgrounds` в БД (отдельно от sync-ключей).
   - Методы: `Future<String?> getBackgroundForRoute(String route)`, `Future<void> setBackgroundForRoute(String route, String pathOrDataUri)`, `Future<void> clearBackground(String route)`.

2. **Сохранение файла после выбора**
   - При выборе изображения (ImagePicker) сохранять в поддиректорию приложения (например `section_backgrounds`) с именем по маршруту (objectives, temporal, …). На Web — сохранять data URL или кэшировать bytes и записывать в то же хранилище строку (path или data URL).

3. **ShellScreen**
   - По `currentLocation` определять ключ раздела, запрашивать путь/URL фона у сервиса, оборачивать `child` в `Stack`: фон (Image/DecorationImage), затемнение, контент.

4. **Кнопка «Установить фон»**
   - На каждом экране (Objectives, Temporal, Biometrics, Path, Dreams, AI Core) в AppBar или в верхнем меню раздела добавить иконку/кнопку «Установить фон» → ImagePicker → сохранение через сервис и обновление UI (setState или провайдер).

5. **Типизация**
   - Строгая типизация, null-safety; без dynamic для ключей маршрутов (использовать константы из `AppRoutes` или enum).

6. **Проверка**
   - После реализации запустить `flutter analyze` и исправить замечания; по возможности проверить на одном разделе (например Objectives) выбор и отображение фона.
