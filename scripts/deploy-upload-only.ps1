# Upload existing build\web only. Run from project root. Uses zip to avoid scp nested-dir issues.
$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Location).Path

function Get-SshKeyArgs([string]$projectRoot) {
    $loader = Join-Path $projectRoot "vps door\load-ssh-env.ps1"
    if (-not (Test-Path -LiteralPath $loader)) { return @() }
    . $loader
    if ($env:VERNATUN_SSH_KEY -and (Test-Path -LiteralPath $env:VERNATUN_SSH_KEY)) {
        return @("-i", $env:VERNATUN_SSH_KEY)
    }
    return @()
}

$sshKeyArgs = Get-SshKeyArgs $ProjectRoot
$BuildWeb = Join-Path $ProjectRoot "sputnik_flutter\build\web"
if (-not (Test-Path $BuildWeb)) { Write-Host "build/web not found. Run deploy-web-run.ps1 first."; exit 1 }

$deployEnvPath = Join-Path $ProjectRoot "deploy.env"
if (-not (Test-Path $deployEnvPath)) { Write-Host "deploy.env not found"; exit 1 }
$vars = @{}
Get-Content $deployEnvPath | ForEach-Object {
    $line = $_.Trim(); $idx = $line.IndexOf('=')
    if ($idx -gt 0) { $key = $line.Substring(0, $idx).Trim(); $val = $line.Substring($idx + 1).Trim(); $vars[$key] = $val }
}
$host_s = $vars["DEPLOY_HOST"]; $user_s = $vars["DEPLOY_USER"]; $webPath = $vars["DEPLOY_WEB_PATH"]
if (-not $webPath -or -not $host_s -or -not $user_s) { Write-Host "Missing vars in deploy.env"; exit 1 }

$zipPath = Join-Path $ProjectRoot "sputnik_web_deploy.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Write-Host "Creating zip..."
Compress-Archive -Path $BuildWeb -DestinationPath $zipPath -Force

$sshTarget = $user_s + "@" + $host_s
Write-Host "Uploading zip to $sshTarget ..."
& scp @sshKeyArgs $zipPath ($sshTarget + ":/tmp/sputnik_web.zip")
if ($LASTEXITCODE -ne 0) { Write-Host "scp failed"; exit 1 }
Remove-Item $zipPath -Force -ErrorAction SilentlyContinue

$remoteCmd = "rm -rf /tmp/sputnik_web; mkdir -p /tmp/sputnik_web; unzip -o /tmp/sputnik_web.zip -d /tmp/sputnik_web; chmod -R a+rX /tmp/sputnik_web; mkdir -p `"$webPath`"; find `"$webPath`" -mindepth 1 -maxdepth 1 -exec rm -rf {} \; 2>/dev/null; cp -r /tmp/sputnik_web/web/* `"$webPath/`"; rm -rf /tmp/sputnik_web /tmp/sputnik_web.zip"
Write-Host "Extracting and copying on server..."
& ssh @sshKeyArgs $sshTarget $remoteCmd
if ($LASTEXITCODE -ne 0) { Write-Host "Server extract/copy failed"; exit 1 }
Write-Host "Done. Open https://sputnik.nighttech.ru/"
