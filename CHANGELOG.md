# Регистрация изменений (Sputnik Migration)

Все изменения, вносимые при миграции, записываются здесь для возможности отката.

---

## 2026-02-12

### Objectives: мобильная версия, переименования

#### 1. Мобильная версия — минимум 3 сферы в ряду
- _crossAxisCount: на экранах < 768px отображается 3 колонки (раньше 1–2)

#### 2. Переименования
- Annual Progress → Progress (sphere_tile)
- Загрузить картинку → Load a picture (neural_synapse_modal)
- Chronological Evolution Tree → Evolution Tree (neural_synapse_modal)

#### Изменённые файлы
- `lib/screens/objectives/objectives_screen.dart` — _crossAxisCount
- `lib/widgets/objectives/neural_synapse_modal.dart` — тексты
- `lib/widgets/objectives/sphere_tile.dart` — ANNUAL PROGRESS → PROGRESS

---

### Objectives: древо — % у целей, мигание картинки

#### 1. % выполнения у месячных целей
- Под кругом справа от названия цели отображается процент (например «Цель 11» → «Цель 11  75%»)

#### 2. Мигание картинки сферы
- Картинка вынесена в _SphereImageCached — перестраивается только при смене imageUrl
- Добавлен gaplessPlayback: true для Image.memory и Image.network
- Ключ RepaintBoundary: sphere.id (стабильный при обновлении целей)

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — _YearTimelineBar, _SphereImageCached

---

### Objectives: хронологическое древо — выравнивание, масштаб

#### 1. Круги не смещаются при добавлении целей
- Row: crossAxisAlignment: start — все колонки выровнены по верху, круги остаются на одной линии

#### 2. Масштаб таймлайна 25–100%
- Слайдер «Масштаб» над древом (25%, 50%, 75%, 100%)
- Масштабируются: круги, шрифты, ширина колонок

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — _TimelineSection, _YearTimelineBar

---

### Objectives: хронологическое древо — drag-прокрутка, линия сзади

#### 1. Прокрутка древа
- Горизонтальная прокрутка: зажать ЛКМ и тянуть влево/вправо (GestureDetector.onHorizontalDragUpdate)
- Колесико мыши остаётся для вертикальной прокрутки окна

#### 2. Таймлайн за кругами
- Круги с непрозрачной заливкой (Color 0xFF0f172a) — линия не просвечивает сквозь них
- Линия рисуется первой в Stack (слой сзади)

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — GestureDetector, _ProgressCirclePainter, пустые круги

---

### Objectives: хронологическое древо — прокрутка, линия сзади

#### 1. Прокрутка в области древа
- При курсоре в поле древа вертикальная прокрутка вкладки отключена (SingleChildScrollView с NeverScrollableScrollPhysics)
- Горизонтальная прокрутка древа работает через Listener

#### 2. Линия таймлайна
- Линия рисуется первой в Stack (слой сзади), круги — вторыми (спереди)
- Все круги выровнены по центру таймлайна (SizedBox + Center)

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — _TimelineSection, _YearTimelineBar

---

### Objectives: хронологическое древо — линия за кругами, все цели, overflow

#### 1. Линия таймлайна за кругами
- Линия рисуется первой в Stack (слой сзади), круги — вторыми (спереди)

#### 2. Overflow
- Ширина увеличена до 900px, SingleChildScrollView(horizontal) для прокрутки при переполнении

#### 3. Все цели месяца под кругами
- Под каждым месячным кругом отображаются все цели месяца (вертикально), а не только первая

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — _YearTimelineBar

---

### Objectives: хронологическое древо — layout, круги, текст

#### 1. Переключатель года
- Перенесён в правый верхний угол, зафиксирован (не скроллится с древом)

#### 2. Вертикальная полоска
- Убрана вертикальная полоска таймлайна слева

#### 3. Круги на линии
- Все месячные и годовой круги размещены посередине горизонтального таймлайна (Stack, линия под кругами)

#### 4. Масштаб и текст
- Месячные круги увеличены в 2 раза (24→48 px)
- Под кругами: текст целей (месячные — первая цель месяца, годовой — текст годовой цели)

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — _YearTimelineBar, убран _TimelineLinePainter

---

### Objectives: хронологическое древо по эскизу

#### 1. Структура по эскизу
- Убрана общая таймлайн-линия сверху над годовыми целями
- Для каждой годовой цели: [вертикальная полоса слева] [горизонтальная линия с кругами месяцев] [круг годовой цели справа]
- При добавлении годовой цели она сразу появляется в древе (hasAnyData учитывает yearlyGoals)
- При добавлении месячных целей на линии появляются круги месяцев (привязанные к годовой цели через yearlyGoalId)

#### 2. Линия года
- Горизонтальная линия заполняется пропорционально прошедшим дням года (yearProgress)

#### 3. Круги — зелёный контур по % выполнения
- _ProgressCircle: контур круга заполняется дугой по прогрессу (0–100%)
- Цвет зелёный (#4ade80) для всех кругов (годовых и месячных)

#### Изменённые файлы
- `lib/widgets/objectives/neural_synapse_modal.dart` — убрана верхняя линия, структура [линия][круг], _ProgressCircle, _ProgressCirclePainter

---

### Objectives: перетаскивание сфер, Annual Strategy overflow

#### 1. Перетаскивание сфер
- LongPressDraggable + DragTarget на плитках сфер
- Зажмите плитку и перетащите на другую — порядок сохраняется в БД

#### 2. Annual Strategy — overflow
- SingleChildScrollView + LayoutBuilder для прокрутки при переполнении
- Уменьшен padding (24→16), ListView заменён на Column с карточками
- Поле ввода названия и кнопка ADD YEARLY GOAL всегда доступны

#### Изменённые файлы
- `lib/screens/objectives/objectives_screen.dart` — _reorderSpheres, DragTarget, LongPressDraggable
- `lib/widgets/objectives/neural_synapse_modal.dart` — _YearlyGoalsSection: SingleChildScrollView, LayoutBuilder

---

### Objectives: хронологическое древо, годовые цели, UI-правки

#### 1. Годовая цель — один прогресс-бар
- Убран дублирующий TrapezoidProgressBar; оставлен только толстый Slider (trackHeight: 12) с ползунком

#### 2. Annual Strategy — показ всех годовых целей
- При добавлении годовой цели отображаются все цели года (ListView.builder, высота 180px)

#### 3. Кнопки месяца и года — одинаковый размер
- Унифицированы padding и constraints (IconButton minWidth/minHeight: 36, SizedBox 80 для лейбла)

#### 4. Мерцание картинки при смене месяца
- Картинка сферы обёрнута в RepaintBoundary с ValueKey для предотвращения перерисовки

#### 5. Месячная цель — привязка к годовой
- В Goal добавлено поле yearlyGoalId
- В карточке месячной цели добавлен dropdown выбора годовой цели
- Новая цель по умолчанию привязывается к первой годовой цели

#### 6. Хронологическое древо — структура
- Слева от каждого круга годовой цели — вертикальная полоса (_TimelineLinePainter)
- Справа от круга — горизонтальный таймлайн года (_YearTimelineBar): тонкая линия, заполняющаяся по прогрессу года
- На таймлайне — 12 кругов по месяцам с целями, привязанными к данной годовой цели (yearlyGoalId)

#### Изменённые файлы
- `lib/models/goal.dart` — yearlyGoalId
- `lib/widgets/objectives/neural_synapse_modal.dart` — прогресс-бар, Annual Strategy, кнопки, RepaintBoundary, dropdown, _YearTimelineBar, _TimelineLinePainter

---

### Objectives: доработки (добавление/удаление, прогресс-бары, картинка, год)

#### 1. Добавление и удаление сфер
- Кнопка «Добавить сферу» на экране Objectives
- Диалог ввода названия новой сферы
- Удаление: long press на плитке или кнопка в модалке Neural Synapse
- Подтверждение перед удалением

#### 2. Прогресс-бары — трапеция, толще
- `lib/widgets/objectives/trapezoid_progress_bar.dart` — виджет с clip-path трапеции
- Замена LinearProgressIndicator на TrapezoidProgressBar в SphereTile и NeuralSynapseModal
- Высота 8–12 px (вместо 2–4)

#### 3. Вкладка сферы (Neural Synapse)
- **3.1** Клик по области картинки открывает выбор файла (image_picker)
- Картинка сохраняется как base64 data URL в sphere.image
- **3.2** Overflow года: Flexible + mainAxisSize.min в Row выбора года
- **3.3** При смене года в Annual Strategy → январь выбранного года в месячных целях
- Добавлен селектор года для месячных целей (prev/next)
- Исправлен ключ месяца: monthIdx 0→Jan = "YYYY-01" (данные 1:1 в дерево эволюции)

#### Зависимости
- image_picker: ^1.0.7

---

### Шаг 3.2: Objectives — Сферы и цели

#### Dashboard
- `lib/screens/objectives/objectives_screen.dart` — экран с GridView плиток сфер
- `lib/widgets/objectives/sphere_tile.dart` — плитка в стиле folder-card (clip-path, glow)
- 8 дефолтных сфер: Работа, Финансы, Здоровье Красота, Софт скиллс, Яркость, Семья, Окружение, Личное

#### Neural Synapse Modal
- `lib/widgets/objectives/neural_synapse_modal.dart` — модалка при тапе на сферу:
  - Chronos Control — навигация по месяцам (prev/next, dropdown)
  - Annual Strategy — годовые цели (yearlyGoalsArray), add/remove, slider прогресса
  - Monthly Targets — список целей месяца, add/remove, collapse/expand
  - Chronological Evolution Tree — горизонтальный timeline по месяцам с нодами

#### Редактирование
- TextField для текста целей, Slider для прогресса
- Тактический лог (note) в развёрнутом виде цели
- Сохранение через SphereRepository.update

#### Изменённые файлы
- `lib/models/sphere.dart` — copyWith для Sphere, MonthData, YearlyGoalItem
- `lib/app_providers.dart` — SphereRepository в провайдерах
- `lib/router/app_router.dart` — objectives route → ObjectivesScreen

---

### Шаг 3.1: Базовый layout и навигация

#### Порт облачного сервера
- defaultSyncBaseUrl: `http://194.156.119.190:1`
- backend env.example, server.js: PORT=1

#### Созданные файлы
- `lib/router/app_router.dart` — go_router, 6 маршрутов (objectives, temporal, biometrics, path, dreams, ai-core)
- `lib/screens/shell_screen.dart` — адаптивная оболочка: BottomNav <600px, NavigationRail >1200px

#### Изменённые файлы
- `pubspec.yaml` — google_fonts
- `app_providers.dart` — MaterialApp.router, тема с Orbitron/JetBrains Mono
- `web/index.html` — preconnect для Google Fonts

#### Тема
- Dark: surface #050505, primary #22d3ee, secondary #4ade80
- Orbitron — заголовки, JetBrains Mono — текст

---

### Пути хранения данных (дублирование)

#### Облачный сервер (194.156.119.190)
- `Sputnik шаблон html/backend/env.example` — пути по умолчанию: `/root/Sputnik/sputnik_data.db`, `/root/Sputnik/memory_storage`
- `sync-service.js` — создание папки при первом запуске
- `server.js` — дефолты для MEMORY_STORAGE_PATH и SPUTNIK_DB_PATH

#### Компьютер (D:\Applications\Sputnik)
- `lib/services/data_path_config.dart` — конфиг путей (вне БД)
- `lib/services/data_path_service.dart` — смена пути + миграция БД
- `lib/database/connection/connection_native.dart` — использование DataPathConfig
- Default: Windows `D:\Applications\Sputnik`, Linux/macOS `~/Sputnik`

#### SyncService
- Default syncBaseUrl: `http://194.156.119.190:3000`

#### Будущий экран настроек
- DataPathService.migrateToNewPath(newPath) — перенос БД при смене папки
- Ключи: syncBaseUrl, syncApiPassword, localDataPath (см. STORAGE_PATHS.md)

---

### Шаг 2.2: Сервис синхронизации

#### Созданные файлы
- `sputnik_flutter/lib/services/sync_service.dart` — SyncService: pull(), push(), sync(), statusStream
- `sputnik_flutter/lib/widgets/sync_indicator.dart` — индикатор в AppBar (иконка облака)
- `sputnik_flutter/lib/screens/home_screen.dart` — главный экран с AppBar и sync
- `sputnik_flutter/lib/app_providers.dart` — инициализация БД, репозиториев, SyncService
- `sputnik_flutter/test/sync_service_test.dart` — тесты SyncService

#### Изменённые файлы
- `sputnik_flutter/pubspec.yaml` — http, connectivity_plus
- `sputnik_flutter/lib/main.dart` — запуск через AppProviders

#### Конфиг
- Настройки: `syncBaseUrl`, `syncApiPassword` (SettingsRepository)

---

### Шаг 2.1: Локальная база данных (офлайн-first)

#### Созданные файлы
- `sputnik_flutter/lib/database/app_database.dart` — схема drift (таблица sync_data)
- `sputnik_flutter/lib/database/app_database.g.dart` — сгенерированный код drift
- `sputnik_flutter/lib/database/connection/connection.dart` — условный экспорт native/web
- `sputnik_flutter/lib/database/connection/connection_native.dart` — NativeDatabase (iOS, Android, Desktop)
- `sputnik_flutter/lib/database/connection/connection_web.dart` — WasmDatabase (sqlite3.wasm)
- `sputnik_flutter/lib/database/connection/connection_stub.dart` — заглушка для тестов
- `sputnik_flutter/lib/services/database_service.dart` — инициализация БД
- `sputnik_flutter/lib/repositories/sputnik_repository.dart` — полный дамп load/save
- `sputnik_flutter/lib/repositories/sphere_repository.dart` — CRUD сфер
- `sputnik_flutter/lib/repositories/habit_repository.dart` — CRUD привычек
- `sputnik_flutter/lib/repositories/dream_repository.dart` — CRUD мечт
- `sputnik_flutter/lib/repositories/milestone_repository.dart` — CRUD вех
- `sputnik_flutter/lib/repositories/settings_repository.dart` — CRUD настроек
- `sputnik_flutter/lib/repositories/repositories.dart` — экспорт репозиториев
- `sputnik_flutter/web/sqlite3.wasm` — WebAssembly модуль SQLite
- `sputnik_flutter/web/drift_worker.dart.js` — worker для drift на Web
- `sputnik_flutter/test/database_test.dart` — тесты CRUD

#### Изменённые файлы
- `sputnik_flutter/pubspec.yaml` — path_provider, path, build_runner
- `sputnik_flutter/lib/utils/export_parser.dart` — исправлен вызов jsonDecode
- `sputnik_flutter/lib/models/sphere.dart` — корректная обработка Map/List из JSON (Map&lt;dynamic,dynamic&gt;)
- `sputnik_flutter/lib/models/sputnik_data.dart` — то же для fromJson (исправление падающих тестов из 1.3)

#### Схема БД
- `sync_data`: key (TEXT PK), value (TEXT), updated_at (INTEGER) — совпадает с backend

---

### Шаг 1.3: Модели данных и миграция схемы

#### Созданные файлы
- `sputnik_flutter/lib/models/goal.dart` — модель Goal (месячная/годовая цель)
- `sputnik_flutter/lib/models/sphere.dart` — модель Sphere (MonthData, YearlyGoalData, YearlyGoalItem)
- `sputnik_flutter/lib/models/habit.dart` — модель Habit (+ HabitArchiveEntry)
- `sputnik_flutter/lib/models/dream.dart` — модель Dream
- `sputnik_flutter/lib/models/milestone.dart` — модель Milestone
- `sputnik_flutter/lib/models/sputnik_data.dart` — контейнер SyncData (для API)
- `sputnik_flutter/lib/utils/export_parser.dart` — парсер JSON из LocalStorage
- `sputnik_flutter/test/models_test.dart` — unit-тесты моделей
- `Sputnik шаблон html/export_data.html` — страница экспорта из LocalStorage

---

## 2026-02-12 (ранее)

### Шаг 1.2: Расширение Backend API

#### Созданные файлы
- `Sputnik шаблон html/backend/sync-service.js` — сервис SQLite для sync

#### Изменённые файлы
- `Sputnik шаблон html/backend/server.js` — добавлены GET/PUT /api/sync, импорт SyncService
- `Sputnik шаблон html/backend/package.json` — добавлена зависимость better-sqlite3
- `Sputnik шаблон html/backend/env.example` — добавлена SPUTNIK_DB_PATH

#### CORS
- Добавлен метод PUT в Access-Control-Allow-Methods

---

### Шаг 1.1: Инициализация Flutter

#### Созданные файлы
- `sputnik_flutter/` — весь проект Flutter (pubspec, lib, web)
- `sputnik_flutter/lib/main.dart`, `lib/screens/`, `lib/widgets/`, `lib/services/`, `lib/models/`
- `sputnik_flutter/web/index.html`, `web/manifest.json`, `web/icons/`

---
