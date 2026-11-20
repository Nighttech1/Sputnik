# 🚀 Шпаргалка по командам - Система памяти Cortana

## 📦 Установка на Beget

### 1. Создание .env файла
```bash
# На своем компьютере
cd backend
cp env.example .env
# Отредактируй .env в текстовом редакторе
```

### 2. Подключение по SSH
```bash
ssh u123456@your-server.beget.tech
# Введи пароль когда попросят
```

### 3. Сборка Docker образа
```bash
cd cortana-backend
docker build -t cortana-memory-api .
```

### 4. Запуск контейнера
```bash
docker run -d \
  --name cortana-memory \
  -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  --restart unless-stopped \
  cortana-memory-api
```

---

## 🔍 Проверка и мониторинг

### Проверить запущен ли контейнер
```bash
docker ps
# Должен быть виден контейнер cortana-memory
```

### Посмотреть все контейнеры (включая остановленные)
```bash
docker ps -a
```

### Логи контейнера
```bash
# Все логи
docker logs cortana-memory

# Последние 50 строк
docker logs --tail 50 cortana-memory

# Следить за логами в реальном времени
docker logs -f cortana-memory
```

### Проверка работы API
```bash
# Простая проверка
curl https://cortana-api.your-domain.ru/health

# С подробностями
curl -v https://cortana-api.your-domain.ru/health
```

---

## 🔧 Управление контейнером

### Остановить контейнер
```bash
docker stop cortana-memory
```

### Запустить остановленный контейнер
```bash
docker start cortana-memory
```

### Перезапустить контейнер
```bash
docker restart cortana-memory
```

### Удалить контейнер
```bash
docker stop cortana-memory
docker rm cortana-memory
```

### Удалить образ
```bash
docker rmi cortana-memory-api
```

---

## 🔄 Обновление после изменений

### Полное обновление
```bash
cd cortana-backend

# Останови и удали старый контейнер
docker stop cortana-memory
docker rm cortana-memory

# Пересобери образ
docker build -t cortana-memory-api .

# Запусти новый контейнер
docker run -d \
  --name cortana-memory \
  -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  --restart unless-stopped \
  cortana-memory-api

# Проверь логи
docker logs cortana-memory
```

### Быстрое обновление (если только изменился код)
```bash
docker restart cortana-memory
```

---

## 📁 Работа с файлами памяти

### Посмотреть список сохраненных сессий
```bash
cd cortana-backend/memory_storage
ls -lah
```

### Прочитать содержимое сессии
```bash
cat session_1738425000000.md
```

### Найти сессию по ключевому слову
```bash
grep -r "ключевое слово" memory_storage/
```

### Подсчитать количество сессий
```bash
ls -1 memory_storage/*.md | wc -l
```

### Посмотреть размер хранилища
```bash
du -sh memory_storage/
```

---

## 💾 Резервное копирование

### Создать backup всей памяти
```bash
# Архив с датой
tar -czf memory_backup_$(date +%Y%m%d).tar.gz memory_storage/

# Посмотреть созданный архив
ls -lh memory_backup_*.tar.gz
```

### Скачать backup на компьютер
```bash
# На своем компьютере (не на сервере!)
scp u123456@your-server.beget.tech:~/cortana-backend/memory_backup_*.tar.gz .
```

### Восстановить из backup
```bash
# Распаковать архив
tar -xzf memory_backup_20260201.tar.gz

# Перезапустить контейнер
docker restart cortana-memory
```

---

## 🐛 Отладка проблем

### Войти внутрь контейнера
```bash
docker exec -it cortana-memory sh
# Теперь ты внутри контейнера
ls -la
cat .env
exit
```

### Проверить переменные окружения
```bash
docker exec cortana-memory env
```

### Проверить существование файлов
```bash
docker exec cortana-memory ls -la /app/memory_storage
```

### Проверить доступность порта
```bash
# На сервере
netstat -tuln | grep 3000

# Или
lsof -i :3000
```

### Тест API с паролем
```bash
curl -H "x-api-password: твой_пароль" \
  https://cortana-api.your-domain.ru/api/memory
```

---

## 🧹 Очистка

### Удалить все остановленные контейнеры
```bash
docker container prune
```

### Удалить неиспользуемые образы
```bash
docker image prune
```

### Полная очистка Docker
```bash
docker system prune -a
# ВНИМАНИЕ: удалит ВСЕ неиспользуемые ресурсы!
```

### Очистить старые сессии (старше 30 дней)
```bash
cd memory_storage
find . -name "*.md" -mtime +30 -delete
```

---

## 📊 Статистика

### Посмотреть использование ресурсов
```bash
docker stats cortana-memory
# Нажми Ctrl+C чтобы выйти
```

### Информация о контейнере
```bash
docker inspect cortana-memory
```

### Размер контейнера
```bash
docker ps -s
```

---

## 🔐 Безопасность

### Изменить пароль API
```bash
cd cortana-backend

# Отредактируй .env
nano .env
# Измени API_PASSWORD=новый_пароль
# Нажми Ctrl+X, затем Y, затем Enter

# Пересобери и перезапусти
docker stop cortana-memory
docker rm cortana-memory
docker build -t cortana-memory-api .
docker run -d --name cortana-memory -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  --restart unless-stopped cortana-memory-api
```

### Посмотреть текущие настройки
```bash
cat .env
```

---

## 🌐 Работа с доменом

### Проверить DNS
```bash
nslookup cortana-api.your-domain.ru
```

### Проверить SSL сертификат
```bash
openssl s_client -connect cortana-api.your-domain.ru:443
```

### Проверить HTTP → HTTPS редирект
```bash
curl -I http://cortana-api.your-domain.ru
```

---

## 📝 Полезные алиасы (добавь в ~/.bashrc)

```bash
# Добавь в ~/.bashrc для быстрого доступа
alias cortana-logs='docker logs -f cortana-memory'
alias cortana-restart='docker restart cortana-memory'
alias cortana-status='docker ps | grep cortana'
alias cortana-backup='cd ~/cortana-backend && tar -czf memory_backup_$(date +%Y%m%d).tar.gz memory_storage/'

# Активируй алиасы
source ~/.bashrc
```

Теперь можешь использовать:
```bash
cortana-logs      # Смотреть логи
cortana-restart   # Перезапустить
cortana-status    # Проверить статус
cortana-backup    # Создать backup
```

---

## 🆘 Аварийные команды

### Если контейнер не запускается
```bash
# Посмотри ошибку
docker logs cortana-memory

# Попробуй запустить без -d чтобы видеть вывод
docker run --rm -it --name cortana-memory-test \
  -p 3000:3000 \
  -v $(pwd)/memory_storage:/app/memory_storage \
  cortana-memory-api
```

### Если порт занят
```bash
# Найди процесс на порту 3000
lsof -i :3000

# Убей процесс (замени PID на реальный)
kill -9 PID
```

### Если закончилось место на диске
```bash
# Проверь свободное место
df -h

# Очисти Docker
docker system prune -a

# Удали старые логи
sudo truncate -s 0 /var/log/docker.log
```

---

## 💡 Советы

### Автоматический backup
Создай cron задачу:
```bash
crontab -e

# Добавь строку (backup каждый день в 3:00)
0 3 * * * cd ~/cortana-backend && tar -czf ~/backups/memory_$(date +\%Y\%m\%d).tar.gz memory_storage/
```

### Мониторинг работы
Установи watchtower для авто-обновлений:
```bash
docker run -d \
  --name watchtower \
  -v /var/run/docker.sock:/var/run/docker.sock \
  containrrr/watchtower \
  cortana-memory
```

### Логи в файл
```bash
docker logs cortana-memory > cortana_logs_$(date +%Y%m%d).txt
```

---

**Сохрани этот файл - пригодится! 📌**
