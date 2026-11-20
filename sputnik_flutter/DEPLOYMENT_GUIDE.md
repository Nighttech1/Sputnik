# Деплой Sputnik Life OS на веб-сервер

## Кратко

1. **Frontend** — Flutter Web → загрузить `build/web/` на хостинг
2. **Backend** — Memory API (Node.js) → Docker на сервере
3. **Настройка** — в приложении указать URL Memory API и пароль

Голос (Piper) можно добавить позже — приложение работает и без него.

---

## Безопасный протокол деплоя (анти-падение)

Причина прошлого инцидента была в backend/PM2, а не в заголовке вкладки или иконке.  
Поэтому для следующих релизов используй только safe-последовательность:

1. Собирать и выкладывать **только web-часть**, не останавливая PM2.
2. После выкладки обязательно проверить:
   - `https://sputnik.nighttech.ru/` (страница открывается),
   - `https://sputnik.nighttech.ru/api/sync` (не `502`),
   - заголовок `<title>Sputnik Life OS</title>`,
   - доступность `favicon.png` и `icons/Icon-192.png`.
3. Не выполнять `pm2 kill`, `pm2 stop all`, `pm2 delete all` во время деплоя фронта.

Готовый скрипт из корня проекта:

```powershell
.\scripts\deploy-sputnik-safe.ps1
```

Если нужно одновременно пересобрать иконки из нового исходника логотипа:

```powershell
.\scripts\deploy-sputnik-safe.ps1 -LogoSourcePath "C:\path\to\logo.png"
```

Этот скрипт намеренно **не трогает backend-процессы**.

---

## Деплой на https://sputnik.nighttech.ru/

**Цель:** приложение открывается по адресу [https://sputnik.nighttech.ru/](https://sputnik.nighttech.ru/).

### 1. Сборка

Из корня проекта:

```powershell
cd sputnik_flutter
flutter build web
```

Или одной командой из корня репозитория:

```powershell
.\scripts\deploy-web-to-nighttech.ps1
```

Скрипт соберёт проект и подскажет, куда загрузить файлы (или загрузит сам по SSH, если в `deploy.env` указан `DEPLOY_WEB_PATH`).

### 2. Загрузка на сервер

Загрузи **всё содержимое** папки `sputnik_flutter\build\web\` в **корень сайта** домена sputnik.nighttech.ru:

- **Через панель хостинга** (Beget, reg.ru и т.п.): Файловый менеджер → сайт sputnik.nighttech.ru → загрузить файлы и папки из `build/web/` в корень (обычно `public_html` или `www`).
- **По SSH** (если есть доступ): в `deploy.env` добавь строку `DEPLOY_WEB_PATH=/путь/к/корню/сайта` (например `/var/www/sputnik.nighttech.ru`), затем снова запусти `.\scripts\deploy-web-to-nighttech.ps1` — скрипт выполнит загрузку через `scp`.

### 3. Проверка

- Открой [https://sputnik.nighttech.ru/](https://sputnik.nighttech.ru/) — должна загрузиться Sputnik Life OS.
- Backend (Sync/Memory) уже доступен по `http://sputnik.nighttech.ru:83` — в настройках приложения укажи этот URL и пароль при необходимости.

**Если видишь ошибку «Incorrect response MIME type. Expected application/wasm»:** сервер уже отдаёт правильный тип; чаще всего мешает старый кэш или Service Worker. Сделай одно из:
1. **Жёсткое обновление:** Ctrl+Shift+R (Windows/Linux) или Cmd+Shift+R (Mac).
2. **Очистка данных сайта:** DevTools → Application → Storage → «Clear site data» для sputnik.nighttech.ru.
3. **Режим инкогнито:** открой сайт в новом окне инкогнито — там кэш и старый SW не используются.

**Если в разделе Temporal календарь не открывается («Сайт calendar.google.com не позволяет установить соединение»):** приложение встраивает iframe с атрибутом `credentialless`, что должно работать при заголовке `Cross-Origin-Embedder-Policy: credentialless` на сервере. Если календарь по-прежнему не загружается, на сервере в конфиге nginx замени `Cross-Origin-Embedder-Policy "credentialless"` на `Cross-Origin-Embedder-Policy "unsafe-none"` и перезагрузи nginx (`nginx -s reload`). См. `scripts/nginx-sputnik.conf`.

### 4. SPA и маршруты

Сервер должен отдавать `index.html` для путей вроде `/ai-core`, `/objectives` и т.д. Если после загрузки при переходе по ссылкам появляется 404 — настрой fallback на `index.html` (см. шаг 2 ниже: nginx или `.htaccess`).

---

## Шаг 1: Сборка Flutter Web

```bash
cd sputnik_flutter
flutter build web
```

Результат: папка `build/web/` с файлами:
- `index.html`
- `main.dart.js`
- `flutter_bootstrap.js`
- `assets/`
- `canvaskit/` или `flutter.js` (в зависимости от рендерера)
- `piper_tts_loader.js`
- и др.

---

## Шаг 2: Загрузка Frontend на хостинг

### Вариант A: Beget / shared hosting

1. Зайти в панель → Файловый менеджер
2. Перейти в `public_html` (или корень сайта)
3. Загрузить **все содержимое** папки `build/web/`:
   - `index.html` — в корень
   - `main.dart.js`, `flutter_bootstrap.js`, `manifest.json`, `favicon.png` — в корень
   - Папки `assets/`, `canvaskit/` (или `flutter.js`) — целиком
   - `piper_tts_loader.js` — в корень

### Вариант B: Свой сервер (nginx)

Полный пример с SSL и встраиванием Google Calendar — в корне проекта: `scripts/nginx-sputnik.conf`. Там задано `Cross-Origin-Embedder-Policy: credentialless`, чтобы iframe календаря загружался (при `require-corp` браузер блокирует cross-origin без заголовка CORP). После изменения конфига на сервере выполни: `sudo nginx -t && sudo systemctl reload nginx`.

Минимальный пример:

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/sputnik;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        add_header Cache-Control "public, max-age=31536000";
    }
}
```

### SPA: fallback на index.html

Для корректной работы маршрутов (например `/ai-core`) сервер должен отдавать `index.html` при запросе несуществующего пути. На Apache добавь в `.htaccess`:

```apache
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>
```

---

## Шаг 3: Backend (Memory API + Sync)

Backend для памяти AI и синхронизации данных лежит в `Sputnik шаблон html/backend/`.

**Если сервер уже с папкой `/root/Sputnik` и Memory для Кортаны:** пошаговая настройка БД и backend — в [scripts/SERVER_SETUP_4.2.5.md](../scripts/SERVER_SETUP_4.2.5.md). Там же описан скрипт `scripts/setup-server-backend.sh` для установки зависимостей и создания `.env` на сервере.

### 3.1 Подготовка

1. Скопировать `env.example` → `.env`
2. Заполнить `.env`:
   ```env
   PORT=3000
   API_PASSWORD=твой_надёжный_пароль
   MEMORY_STORAGE_PATH=/app/memory_storage
   AI_PROVIDER=none
   ```

### 3.2 Docker

На сервере:

```bash
cd backend
docker build -t sputnik-memory-api .
docker run -d \
  --name sputnik-memory \
  -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  --restart unless-stopped \
  sputnik-memory-api
```

### 3.3 Поддомен и SSL

Создать поддомен `cortana-api.your-domain.com` (или `api.your-domain.com`), направить на порт 3000, включить SSL (Let's Encrypt).

Проверка: `https://cortana-api.your-domain.com/health` должен вернуть `{"status":"ok",...}`.

---

## Шаг 4: Настройка приложения

### Вариант A: Через настройки в приложении

1. Открыть приложение в браузере
2. AI Core → шестерёнка (Настройки)
3. В разделе **Память**:
   - **Memory API URL:** `https://cortana-api.your-domain.com`
   - **Пароль:** пароль из `.env` (API_PASSWORD)
4. Сохранить

### Вариант B: В коде (для постоянного деплоя)

В `lib/config/api_keys.dart` задать:

```dart
const String defaultMemoryApiUrl = 'https://cortana-api.your-domain.com';
```

Тогда URL подставится автоматически. Пароль всё равно вводится в настройках один раз и сохраняется в браузере.

---

Теперь память AI будет сохраняться на сервере. Все данные (цели, привычки, мечты, чат) хранятся локально в браузере (IndexedDB/SQLite) и синхронизируются с Memory API при необходимости.

---

## Синхронизация данных (Sync API)

Данные приложения (сферы, привычки, мечты, вехи, настройки) синхронизируются с облаком через **Sync API** (отдельно от Memory API).

### Эндпоинты

- **GET /api/sync** — возвращает полный дамп данных (JSON: spheres, habits, dreams, milestones, settings). Заголовок: `x-api-password: твой_пароль`.
- **PUT /api/sync** — принимает полный дамп и сохраняет в SQLite на сервере. Заголовок: `x-api-password: твой_пароль`.

Backend уже содержит `sync-service.js` и маршруты в `server.js`. Переменная окружения: `SPUTNIK_DB_PATH` (путь к файлу `sputnik_data.db`), по умолчанию `/root/Sputnik/sputnik_data.db` или `./sputnik_data.db`.

### Настройка в приложении

- **URL синхронизации** — адрес backend без слэша в конце, например `https://cortana-api.твой-домен.ru`.
- **Пароль API** — тот же, что в `.env` (API_PASSWORD).

Если в настройках не указаны, используется значение по умолчанию из кода. После настройки нажми на иконку облака в приложении для pull/push.

**Текущий развёрнутый сервер (шаг 4.2.5):**

- URL: `http://sputnik.nighttech.ru:83` (домен привязан к порту 83)
- Пароль API: `REPLACE_WITH_SYNC_PASSWORD`

В приложении: Objectives → шестерёнка / «Сохранение данных» → вписать URL и пароль → сохранить. Затем «Синхронизировать» (pull).

### Проверка

```bash
curl -H "x-api-password: ТВОЙ_ПАРОЛЬ" https://твой-api/api/sync
```

Должен вернуться JSON с ключами spheres, habits, dreams, milestones, settings.

---

## Чеклист

- [ ] `flutter build web` выполнен
- [ ] Файлы из `build/web/` загружены на хостинг
- [ ] Сайт открывается по домену
- [ ] Backend запущен в Docker
- [ ] `/health` отвечает
- [ ] В приложении указаны Memory API URL и пароль
- [ ] Память загружается (кнопка «Загрузить сейчас» в настройках)

---

## Голос (Piper)

Голос можно включить позже в настройках AI Core. По умолчанию на Web используется браузерный TTS или Piper (если включён). Для Piper на Web нужна загрузка WASM — может быть медленнее на слабых устройствах.
