@echo off
chcp 65001 >nul
echo ========================================
echo   Sputnik - запуск для телефона
echo ========================================
echo.
echo Запускаю веб-сервер...
echo После запуска откройте на телефоне:
echo   http://ВАШ_IP:ПОРТ
echo.
echo Узнать IP: ipconfig (ищите IPv4)
echo.
cd /d "%~dp0sputnik_flutter"
flutter run -d web-server --web-hostname 0.0.0.0
pause
