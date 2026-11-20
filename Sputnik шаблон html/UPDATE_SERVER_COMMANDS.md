# Команды для обновления server.js на сервере

## Вариант 1: Копирование файла с компьютера на сервер (SCP)

Если у тебя есть файл `server.js` на компьютере, скопируй его на сервер:

```bash
# В терминале на ТВОЕМ компьютере (не на сервере!)
scp backend/server.js u123456@194.156.119.190:/home/u123456/cortana-backend/server.js
```

**Что делает:**
- `scp` - команда копирования файла
- `backend/server.js` - путь к файлу на твоем компьютере
- `u123456@194.156.119.190:/home/u123456/cortana-backend/server.js` - куда копировать (замени на свои данные)

**После копирования:**
- Подключись к серверу по SSH
- Перезапусти сервер (см. команды ниже)

---

## Вариант 2: Редактирование прямо на сервере (через nano)

Если ты уже открыл файл через nano на сервере, вот что нужно сделать:

### Шаг 1: Найди строки с CORS (примерно строки 11-19)

В nano нажми `Ctrl + W` (поиск) и введи: `cors`

### Шаг 2: Замени настройки CORS

Найди эти строки:
```javascript
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-api-password'],
  credentials: false
}));
```

**Замени на:**
```javascript
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-api-password', 'Authorization'],
  exposedHeaders: ['Content-Type'],
  credentials: false,
  preflightContinue: false,
  optionsSuccessStatus: 204
}));

// Явная обработка OPTIONS запросов (preflight)
app.options('*', cors());
```

### Шаг 3: Сохрани файл

- Нажми `Ctrl + X` (выход)
- Нажми `Y` (да, сохранить)
- Нажми `Enter` (подтвердить имя файла)

---

## Вариант 3: Создать файл заново через команды

Если проще, можешь создать файл прямо на сервере через команды:

```bash
# На сервере, в папке с backend проектом
cat > server.js << 'EOF'
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const MemoryService = require('./memory-service');
const AISummarizer = require('./ai-summarizer');
const authMiddleware = require('./auth-middleware');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
// Настройка CORS для разрешения запросов с любых доменов
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-api-password', 'Authorization'],
  exposedHeaders: ['Content-Type'],
  credentials: false,
  preflightContinue: false,
  optionsSuccessStatus: 204
}));

// Явная обработка OPTIONS запросов (preflight)
app.options('*', cors());

app.use(express.json({ limit: '10mb' }));

// ... (остальной код файла)
EOF
```

**⚠️ ВНИМАНИЕ:** Этот вариант перезапишет весь файл! Используй только если уверен.

---

## После обновления файла: Перезапуск сервера

### Шаг 1: Найди процесс backend

```bash
ps aux | grep "node server.js"
```

Запомни номер процесса (PID) - первое число в строке.

### Шаг 2: Останови процесс

```bash
kill <PID>
```

Замени `<PID>` на номер процесса из предыдущего шага.

### Шаг 3: Запусти сервер заново

**Вариант А: В фоне (рекомендуется)**

```bash
cd /home/u123456/cortana-backend
nohup node server.js > server.log 2>&1 &
```

**Вариант Б: В текущем терминале (для теста)**

```bash
cd /home/u123456/cortana-backend
node server.js
```

### Шаг 4: Проверь работу

В новом терминале (или на своем компьютере):

```bash
curl http://194.156.119.190:3000/health
```

Должен вернуть: `{"status":"ok","message":"Cortana Memory API работает",...}`

---

## Быстрая проверка CORS

После перезапуска проверь CORS заголовки:

```bash
curl -X OPTIONS http://194.156.119.190:3000/api/sessions \
  -H "Origin: http://127.0.0.1:5501" \
  -H "Access-Control-Request-Method: POST" \
  -v
```

В ответе должны быть заголовки:
- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type, x-api-password, Authorization`

---

## Готово!

После перезапуска сервера:
1. Обнови страницу в браузере (F5)
2. Попробуй сохранить сессию в чате
3. Проверь консоль браузера (F12) - не должно быть CORS ошибок!
