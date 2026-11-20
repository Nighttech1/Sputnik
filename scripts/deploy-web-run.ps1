# ASCII-only deploy launcher. Run from project root: d:\Applications\Sputnik
$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Location).Path
$FlutterDir = Join-Path $ProjectRoot "sputnik_flutter"
$BuildWeb = Join-Path $FlutterDir "build\web"

if (-not (Test-Path $FlutterDir)) { Write-Host "sputnik_flutter not found"; exit 1 }
Write-Host "Building Flutter Web..."
Push-Location $FlutterDir
& flutter build web --no-tree-shake-icons
$buildOk = $LASTEXITCODE -eq 0
Pop-Location
if (-not $buildOk) { Write-Host "Build failed"; exit 1 }
if (-not (Test-Path $BuildWeb)) { Write-Host "build/web not found"; exit 1 }
Write-Host "Build ready"

$deployEnvPath = Join-Path $ProjectRoot "deploy.env"
if (-not (Test-Path $deployEnvPath)) { Write-Host "deploy.env not found. Create it or upload build/web manually."; exit 0 }

$vars = @{}
Get-Content $deployEnvPath | ForEach-Object {
    $line = $_.Trim()
    $idx = $line.IndexOf('=')
    if ($idx -gt 0) { $key = $line.Substring(0, $idx).Trim(); $val = $line.Substring($idx + 1).Trim(); $vars[$key] = $val }
}
$host_s = $vars["DEPLOY_HOST"]; $user_s = $vars["DEPLOY_USER"]; $webPath = $vars["DEPLOY_WEB_PATH"]
if (-not $webPath -or -not $host_s -or -not $user_s) { Write-Host "Missing vars in deploy.env"; exit 0 }

$sshTarget = $user_s + "@" + $host_s
Write-Host "Uploading to $sshTarget ..."
$cmd1 = "rm -rf /tmp/sputnik_web; mkdir -p /tmp/sputnik_web"
& ssh $sshTarget $cmd1
$remoteDest = $sshTarget + ":" + "/tmp/sputnik_web/"
& scp -r ($BuildWeb + "\*") $remoteDest
if ($LASTEXITCODE -ne 0) { Write-Host "scp failed"; exit 1 }

$remoteCmd = @"
mkdir -p "$webPath"; find "$webPath" -mindepth 1 -maxdepth 1 -exec rm -rf {} \; 2>/dev/null; cp -r /tmp/sputnik_web/* "$webPath/"; rm -rf /tmp/sputnik_web
"@
& ssh $sshTarget $remoteCmd
if ($LASTEXITCODE -ne 0) { Write-Host "Server copy failed"; exit 1 }
Write-Host "Done. Open https://sputnik.nighttech.ru/"
