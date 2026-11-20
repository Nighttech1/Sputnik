# Сборка Android с чистым Gradle-кэшем (обходит повреждённый кэш)
# Запускать из PowerShell ВНЕ Cursor (иначе файлы заблокированы)

$ErrorActionPreference = "Stop"
$projectRoot = "D:\Applications\Sputnik\sputnik_flutter"

# Используем чистую папку — Gradle создаст кэш с нуля (первая сборка ~5–10 мин)
$gradleHomeFresh = "$projectRoot\.gradle_home_fresh"
$env:GRADLE_USER_HOME = $gradleHomeFresh

Write-Host "Gradle home: $gradleHomeFresh (чистый кэш)" -ForegroundColor Cyan
Write-Host "Проверяю устройства..." -ForegroundColor Yellow
flutter devices

Write-Host "`nЗапускаю сборку на Android..." -ForegroundColor Green
Set-Location $projectRoot
flutter run -d 23117RA68G
