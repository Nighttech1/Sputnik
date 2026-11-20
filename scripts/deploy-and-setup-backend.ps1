# Деплой и настройка backend на сервере по SSH
# Запускать из корня проекта (d:\Applications\Sputnik). Требуется deploy.env с DEPLOY_HOST, DEPLOY_USER, DEPLOY_PATH.
# Оркестратор/агенты запускают этот скрипт после того как пользователь настроил SSH и создал deploy.env.

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Location).Path
if (-not (Test-Path "$ProjectRoot\deploy.env")) {
    Write-Host "Файл deploy.env не найден в корне проекта. Создай его (см. план 4.2.5)."
    exit 1
}

$vars = @{}
Get-Content "$ProjectRoot\deploy.env" | ForEach-Object {
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
        $vars[$matches[1]] = $matches[2].Trim()
    }
}
$host_s = $vars["DEPLOY_HOST"]
$user_s = $vars["DEPLOY_USER"]
$path_s = $vars["DEPLOY_PATH"]
if (-not $host_s -or -not $user_s -or -not $path_s) {
    Write-Host "В deploy.env должны быть DEPLOY_HOST, DEPLOY_USER, DEPLOY_PATH."
    exit 1
}

$backendSource = Join-Path $ProjectRoot "Sputnik шаблон html\backend"
if (-not (Test-Path $backendSource)) {
    Write-Host "Папка backend не найдена: $backendSource"
    exit 1
}

Write-Host "Копирую backend на сервер ${user_s}@${host_s}:${path_s}/backend ..."
$zipPath = Join-Path $ProjectRoot "backend_deploy.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
# Архив с одной папкой backend/ в корне (для unzip -d . на сервере)
Compress-Archive -Path $backendSource -DestinationPath $zipPath -Force
ssh "${user_s}@${host_s}" "rm -rf ${path_s}/backend"
& scp $zipPath "${user_s}@${host_s}:${path_s}/backend.zip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$pathEsc = $path_s -replace "'", "'\\''"
& ssh "${user_s}@${host_s}" "cd '$pathEsc' && unzip -o backend.zip && rm backend.zip"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Remove-Item $zipPath -Force -ErrorAction SilentlyContinue

# Экранируем путь для bash; .env и npm install в каталоге backend
$remoteCmd = "cd '$pathEsc/backend' && ls -la && ( [ -f .env ] || ( ( [ -f env.example ] && cp env.example .env ) || ( echo 'PORT=83' > .env && echo MEMORY_STORAGE_PATH=$pathEsc/memory_storage >> .env && echo SPUTNIK_DB_PATH=$pathEsc/sputnik_data.db >> .env ) ) ) && sed -i 's|MEMORY_STORAGE_PATH=.*|MEMORY_STORAGE_PATH=$pathEsc/memory_storage|' .env 2>/dev/null; sed -i 's|SPUTNIK_DB_PATH=.*|SPUTNIK_DB_PATH=$pathEsc/sputnik_data.db|' .env 2>/dev/null; npm install && echo Done"
Write-Host "Выполняю на сервере: создание .env, npm install ..."
& ssh "${user_s}@${host_s}" $remoteCmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Done. Backend at $path_s/backend. Run: ssh ${user_s}@${host_s} -t ""cd $path_s/backend && node server.js"""
