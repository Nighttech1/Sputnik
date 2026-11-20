# 🔧 Исправление CORS ошибки для сохранения памяти

## Проблема

В консоли браузера появляется ошибка:
```
CORS ошибка: Backend сервер не разрешает запросы с этого домена
```

Это означает, что backend сервер не настроен для приема запросов с твоего домена.

## Решение: Настройка CORS на Backend сервере

### Для Node.js/Express (backend/server.js)

Открой файл `backend/server.js` и найди строку где используется `cors`:

```javascript
const cors = require('cors');
app.use(cors());
```

**Исправь на:**

```javascript
const cors = require('cors');
app.use(cors({
    origin: '*', // Разрешить все домены (для разработки)
    // Или укажи конкретные домены:
    // origin: ['http://127.0.0.1:5501', 'http://localhost:5501', 'https://твой-домен.com'],
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-api-password'],
    credentials: true
}));
```

### Если используешь другой backend

**Для Python (Flask):**
```python
from flask_cors import CORS
CORS(app, resources={r"/api/*": {"origins": "*"}})
```

**Для PHP:**
```php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, x-api-password");
```

## После исправления

1. Перезапусти backend сервер
2. Обнови страницу в браузере (F5)
3. Попробуй сохранить сессию снова
4. Проверь консоль - ошибки CORS должны исчезнуть

## Локальное сохранение (резервная копия)

Если CORS не получается исправить сразу, память будет автоматически скачиваться в папку "Загрузки" как JSON файлы. Ты сможешь переместить их в нужную папку вручную.

---

**Важно:** Для production используй конкретные домены вместо `*` для безопасности!
