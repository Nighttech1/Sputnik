# Сборка Flutter Web и при необходимости загрузка на sputnik.nighttech.ru
# Запускать из корня проекта: d:\Applications\Sputnik
# Опционально: в deploy.env задать DEPLOY_WEB_PATH (путь на сервере к корню сайта) для автозагрузки по SSH

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Location).Path
$FlutterDir = Join-Path $ProjectRoot "sputnik_flutter"
$BuildWeb = Join-Path $FlutterDir "build\web"

if (-not (Test-Path $FlutterDir)) {
    Write-Host "Папка sputnik_flutter не найдена. Запускай из корня проекта Sputnik."
    exit 1
}

Write-Host "Сборка Flutter Web (полный шрифт иконок — без tree-shake)..."
Push-Location $FlutterDir
& flutter build web --no-tree-shake-icons
$buildOk = $LASTEXITCODE -eq 0
Pop-Location
if (-not $buildOk) {
    Write-Host "Сборка не удалась."
    exit 1
}

if (-not (Test-Path $BuildWeb)) {
    Write-Host "Папка build/web не найдена после сборки."
    exit 1
}

Write-Host "Сборка готова: $BuildWeb"

# Проверяем deploy.env для автозагрузки
$deployEnvPath = Join-Path $ProjectRoot "deploy.env"
if (-not (Test-Path $deployEnvPath)) {
    Write-Host ""
    Write-Host "Create deploy.env with DEPLOY_HOST, DEPLOY_USER, DEPLOY_WEB_PATH for SSH upload."
    Write-Host "Or upload build/web manually to the site root. See DEPLOYMENT_GUIDE.md"
    exit 0
}

$vars = @{}
$b = [char]0x5B; $e = [char]0x5D
$part1 = $b + "A-Za-z_" + $e; $part2 = $b + "A-Za-z0-9_" + $e + "*"
$envLinePattern = "^\s*(" + $part1 + $part2 + ")\s*=\s*(.*)$"
Get-Content $deployEnvPath | ForEach-Object {
    if ($_ -match $envLinePattern) {
        $vars[$matches[1]] = $matches[2].Trim()
    }
}
$host_s = $vars["DEPLOY_HOST"]
$user_s = $vars["DEPLOY_USER"]
$webPath = $vars["DEPLOY_WEB_PATH"]
$at = [char]64

if (-not $webPath -or -not $host_s -or -not $user_s) {
    Write-Host ""
    Write-Host "Missing DEPLOY_WEB_PATH or DEPLOY_HOST/DEPLOY_USER in deploy.env. Upload skipped."
    Write-Host ("Upload build folder manually: " + $BuildWeb)
    Write-Host "See sputnik_flutter\DEPLOYMENT_GUIDE.md"
    exit 0
}

$pathLabel = " path: "; Write-Host ("Uploading to " + $user_s + $at + $host_s + $pathLabel + $webPath)
# Create temp dir on server for upload
$sshTarget = $user_s + $at + $host_s
$cmd1 = "rm -rf /tmp/sputnik_web; mkdir -p /tmp/sputnik_web"
& ssh $sshTarget $cmd1
# Upload build/web contents to server
$remoteDest = $sshTarget + [char]58 + "/tmp/sputnik_web/"; & scp -r ($BuildWeb + "\*") $remoteDest
if ($LASTEXITCODE -ne 0) {
    Write-Host "scp failed. Check SSH access and path."
    exit 1
}
# Deploy: clear site root on server, then copy build
$remoteCmd = @"
mkdir -p "$webPath"; find "$webPath" -mindepth 1 -maxdepth 1 -exec rm -rf {} \; 2>/dev/null; cp -r /tmp/sputnik_web/* "$webPath/"; rm -rf /tmp/sputnik_web
"@
& ssh $sshTarget $remoteCmd
if ($LASTEXITCODE -ne 0) {
    Write-Host ("Copy to server failed. Path: " + $webPath)
    exit 1
}
Write-Host ([char]68 + [char]111 + [char]110 + [char]101 + [char]46 + [char]32 + [char]79 + [char]112 + [char]101 + [char]110 + [char]32 + [char]104 + [char]116 + [char]116 + [char]112 + [char]115 + [char]58 + [char]47 + [char]47 + [char]115 + [char]112 + [char]117 + [char]116 + [char]110 + [char]105 + [char]107 + [char]46 + [char]110 + [char]105 + [char]103 + [char]104 + [char]116 + [char]101 + [char]99 + [char]104 + [char]46 + [char]114 + [char]117 + [char]47)
