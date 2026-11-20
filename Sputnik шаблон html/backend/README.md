# Cortana Memory Backend API

Backend сервис для системы долговременной памяти AI-ассистента Cortana.

## 🚀 Быстрый старт на Beget

### Шаг 1: Подготовка файлов

1. Скопируйте файл `.env.example` в `.env`:
   ```bash
   cp .env.example .env
   ```

2. Отредактируйте `.env` файл:
   ```
   PORT=3000
   API_PASSWORD=ваш_секретный_пароль
   MEMORY_STORAGE_PATH=/app/memory_storage
   AI_PROVIDER=none
   ```

### Шаг 2: Загрузка на сервер Beget

1. Зайдите в **Файловый менеджер** вашего Docker-сервера на Beget
2. Создайте папку `cortana-backend`
3. Загрузите туда все файлы из папки `backend`:
   - server.js
   - memory-service.js
   - ai-summarizer.js
   - auth-middleware.js
   - package.json
   - Dockerfile
   - .dockerignore
   - .env

### Шаг 3: Подключение по SSH

1. В панели Beget найдите раздел **SSH-доступ**
2. Подключитесь к серверу:
   ```bash
   ssh ваш_логин@ваш_домен.ru
   ```

3. Перейдите в папку с проектом:
   ```bash
   cd ~/cortana-backend
   ```

### Шаг 4: Сборка Docker образа

```bash
docker build -t cortana-memory-api .
```

### Шаг 5: Запуск контейнера

```bash
docker run -d \
  --name cortana-memory \
  -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  -e MEMORY_BACKUP_PATHS="/mnt/laptop/memory" \
  --restart unless-stopped \
  cortana-memory-api
```

*(Параметр `MEMORY_BACKUP_PATHS` опционален — для дублирования на ноутбук/NAS)*

### Шаг 6: Настройка домена и SSL

1. В панели Beget перейдите в **Домены и поддомены**
2. Создайте поддомен, например: `cortana-api.ваш-домен.ru`
3. Настройте проксирование на порт 3000:
   - Тип: HTTP
   - Порт: 3000
4. Включите SSL сертификат (Let's Encrypt)

### Шаг 7: Проверка работы

Откройте в браузере:
```
https://cortana-api.ваш-домен.ru/health
```

Вы должны увидеть:
```json
{
  "status": "ok",
  "message": "Cortana Memory API работает",
  "timestamp": "..."
}
```

## 📝 API Endpoints

### GET `/health`
Проверка работоспособности API

### GET `/api/memory`
Получить всю память (все сессии объединенные)

**Headers:**
- `x-api-password`: ваш пароль (если установлен)

**Response:**
```json
{
  "success": true,
  "memory": "... содержимое всех сессий ...",
  "stats": {
    "totalSessions": 5,
    "totalSize": 12345,
    "oldestSession": "...",
    "newestSession": "..."
  }
}
```

### GET `/api/sessions`
Получить список всех сессий

### POST `/api/sessions`
Сохранить новую сессию

**Body:**
```json
{
  "title": "Обсуждение целей на 2026",
  "messages": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "userContext": "информация о целях, привычках и т.д.",
  "summary": "Краткое резюме (опционально)",
  "autoSummary": true
}
```

### DELETE `/api/sessions/:sessionId`
Удалить сессию

## 🔧 Полезные команды

### Просмотр логов контейнера
```bash
docker logs cortana-memory
```

### Остановка контейнера
```bash
docker stop cortana-memory
```

### Перезапуск контейнера
```bash
docker restart cortana-memory
```

### Обновление после изменений
```bash
docker stop cortana-memory
docker rm cortana-memory
docker build -t cortana-memory-api .
docker run -d --name cortana-memory -p 3000:3000 -v $(pwd)/memory_storage:/app/memory_storage --restart unless-stopped cortana-memory-api
```

## 📂 Дублирование памяти (телефон + компьютер)

Чтобы Cortana имела память и с телефона, и с компьютера:

1. **Разверните backend на облачном сервере** (VPS, Beget и т.д.)
2. **В приложении** укажите `memoryApiUrl` на облачный сервер — и телефон, и ноутбук будут использовать его
3. **Опционально** — дублируйте память на ноутбук: добавьте в `.env`:
   ```
   MEMORY_BACKUP_PATHS=/mnt/laptop/memory_storage
   ```
   Папка на ноутбуке должна быть смонтирована на сервере (SMB/CIFS, NFS). Если ноутбук выключен — запись в резерв пропустится без ошибки.

## 📁 Структура хранилища

Все сессии сохраняются в папке `memory_storage` в формате Markdown:

```
memory_storage/
├── session_1738425000000.md
├── session_1738426000000.md
└── session_1738427000000.md
```

Каждый файл содержит:
- Заголовок и дату
- Резюме диалога
- Контекст пользователя
- Полную историю сообщений
- Ключевые инсайты

## 🔐 Безопасность

1. **Обязательно** установите пароль в `.env` файле
2. Используйте HTTPS (SSL сертификат)
3. Не храните API ключи в коде - только в `.env`
4. Регулярно делайте резервные копии папки `memory_storage`

## 🆘 Troubleshooting

### Контейнер не запускается
```bash
docker logs cortana-memory
```

### Нет доступа к файлам
Проверьте права на папку:
```bash
chmod -R 755 memory_storage
```

### API не отвечает
Проверьте что контейнер запущен:
```bash
docker ps
```

## 📞 Поддержка

При проблемах проверьте:
1. Логи Docker контейнера
2. Настройки домена и SSL в Beget
3. Файл `.env` (правильность настроек)
4. Доступность порта 3000
