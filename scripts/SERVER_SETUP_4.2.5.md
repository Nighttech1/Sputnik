# Настройка базы данных приложения на сервере (/root/Sputnik)

Ты зашёл на сервер, по пути `/root/Sputnik` уже есть папка приложения и папка **Memory** для Кортаны. Ниже — что сделать, чтобы поднять там базу данных для приложения (Sync API + память Кортаны).

**Два варианта:**
1. **Сделать самому** — шаги ниже (вручную или скрипт на сервере).
2. **Дать доступ оркестратору** — выполнить пункты из плана 4.2.5 «Предоставление доступа оркестратору» (SSH с ноутбука без пароля + файл `deploy.env`), после чего сказать: «настрой на сервере backend и базу». Оркестратор/агенты запустят скрипт `scripts/deploy-and-setup-backend.ps1`, который скопирует backend на сервер и выполнит настройку по SSH.

---

## 1. Структура на сервере

Итоговая структура в `/root/Sputnik`:

```
/root/Sputnik/
├── Memory/          ← уже есть (папка для Кортаны)
├── backend/         ← сюда положить backend (server.js, sync-service.js, package.json и т.д.)
├── sputnik_data.db  ← создастся при первом запуске (база Sync: сферы, привычки, мечты)
└── .env             ← в backend/ или в корне (см. ниже)
```

- **Memory** — используем как хранилище памяти Кортаны (`MEMORY_STORAGE_PATH`).
- **backend/** — код Node.js API (sync + memory).
- **sputnik_data.db** — файл SQLite для синхронизации; создаётся автоматически при первом запуске сервера.

---

## 2. Что сделать по шагам

### Шаг A. Положить backend на сервер

С твоего ноутбука (из папки проекта) выполни в терминале (подставь свой хост и пользователя):

```bash
cd "d:\Applications\Sputnik"
scp -r "Sputnik шаблон html/backend" root@ТВОЙ_СЕРВЕР:/root/Sputnik/
```

Или вручную: скопировать папку `Sputnik шаблон html/backend` на сервер в `/root/Sputnik/backend`.

### Шаг B. На сервере: перейти в backend и создать .env

На сервере:

```bash
cd /root/Sputnik/backend
cp env.example .env
nano .env   # или vi .env
```

В `.env` задать (или оставить по умолчанию):

```env
PORT=1
API_PASSWORD=твой_надёжный_пароль

# Пути на сервере (папка Memory уже есть)
MEMORY_STORAGE_PATH=/root/Sputnik/Memory
SPUTNIK_DB_PATH=/root/Sputnik/sputnik_data.db

AI_PROVIDER=none
```

Сохранить и выйти.

### Шаг C. Установить зависимости и запустить

На сервере:

```bash
cd /root/Sputnik/backend
npm install
node server.js
```

В логах должно быть что-то вроде:
- `База Sputnik sync: /root/Sputnik/sputnik_data.db`
- `Хранилище памяти: /root/Sputnik/Memory`

Файл `sputnik_data.db` создастся в `/root/Sputnik/` при первом запросе к Sync API (или при старте, в зависимости от кода).

### Шаг D. Проверка

- С сервера: `curl -H "x-api-password: твой_пароль" http://localhost:1/health`
- С ноутбука (если порт открыт или настроен nginx): `curl -H "x-api-password: твой_пароль" https://твой-домен/health`
- Sync: `curl -H "x-api-password: твой_пароль" http://localhost:1/api/sync` — должен вернуть JSON (пустой дамп или уже с данными).

### Шаг E. Запуск через pm2 (чтобы работало после выхода)

На сервере:

```bash
cd /root/Sputnik/backend
pm2 start server.js --name sputnik-api
pm2 save
pm2 startup
```

Дальше в приложении на ноутбуке/телефоне указать **URL синхронизации** = `https://твой-домен` (или IP:порт) и **Пароль API** из `.env`.

---

## 3. Скрипт одной командой (опционально)

В репозитории есть скрипт `scripts/setup-server-backend.sh`. Его нужно скопировать на сервер и запустить **из каталога, где уже лежит backend** (например из `/root/Sputnik` после того как backend скопирован в `/root/Sputnik/backend`):

```bash
cd /root/Sputnik
# скрипт создаёт .env из env.example с путями /root/Sputnik, ставит npm install
bash scripts/setup-server-backend.sh
```

(Если скрипт лежит в репозитории на ноутбуке, сначала скопировать его на сервер в `/root/Sputnik/scripts/` или положить содержимое вручную.)

---

Итог: база для приложения — это файл **sputnik_data.db** в `/root/Sputnik/` и работающий процесс **backend** (Sync API + Memory). Всё остальное делаешь ты по шагам выше.
