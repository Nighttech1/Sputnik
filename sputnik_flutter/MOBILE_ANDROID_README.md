# Запуск Sputnik на Android-телефоне

## Статус

- Платформа Android добавлена (`flutter create . --platforms=android`)
- Телефон 23117RA68G обнаружен (`flutter devices`)
- **Gradle на диске D:** — `GRADLE_USER_HOME` указывает на `D:\Applications\Sputnik\sputnik_flutter\.gradle_home`

## Хранение материалов на D:

Все материалы Gradle (кэш, зависимости) сохраняются на диске D: в папке проекта:

- **GRADLE_USER_HOME** = `D:\Applications\Sputnik\sputnik_flutter\.gradle_home`
- Переменная задана через `SETX` (постоянно для пользователя)

## Если сборка падает с ошибкой «Corrupted IndexBlock»

Кэш Gradle повреждён. Выполните:

1. **Закройте Cursor** (и все IDE) — иначе файлы кэша заблокированы
2. Откройте **PowerShell** (не из Cursor)
3. Запустите скрипт:

```powershell
cd D:\Applications\Sputnik\sputnik_flutter
.\scripts\gradle_reset_and_build.ps1
```

Скрипт остановит Gradle daemon, удалит повреждённый кэш и запустит сборку.

## Обычный запуск

```powershell
cd D:\Applications\Sputnik\sputnik_flutter
flutter devices
flutter run -d 23117RA68G
```

## Освобождение места на C:

После успешной сборки на D: можно удалить старый кэш на C: (если он ещё есть):

```powershell
# Убедитесь, что Cursor и Gradle закрыты
Remove-Item "C:\Users\alexk\.gradle" -Recurse -Force -ErrorAction SilentlyContinue
```

## Опционально: Flutter pub cache на D:

Пакеты Dart по умолчанию в `%LOCALAPPDATA%\Pub\Cache`. Чтобы хранить их на D::

```powershell
SETX PUB_CACHE "D:\Applications\Sputnik\sputnik_flutter\.pub_cache"
mkdir "D:\Applications\Sputnik\sputnik_flutter\.pub_cache" -Force
# Перезапустите терминал, затем: flutter pub get
```
