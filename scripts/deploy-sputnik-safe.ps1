param(
    [string]$LogoSourcePath = "",
    [switch]$SkipUpload
)

$ErrorActionPreference = "Stop"

function Read-DeployEnv([string]$path) {
    $vars = @{}
    Get-Content $path | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $vars[$matches[1]] = $matches[2].Trim()
        }
    }
    return $vars
}

function Test-CommandAvailable([string]$name) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        throw "Command not found: $name"
    }
}

function Get-SshKeyArgs([string]$projectRoot) {
    $loader = Join-Path $projectRoot "vps door\load-ssh-env.ps1"
    if (-not (Test-Path -LiteralPath $loader)) { return @() }
    . $loader
    if ($env:VERNATUN_SSH_KEY -and (Test-Path -LiteralPath $env:VERNATUN_SSH_KEY)) {
        return @("-i", $env:VERNATUN_SSH_KEY)
    }
    return @()
}

$ProjectRoot = (Get-Location).Path
$sshKeyArgs = Get-SshKeyArgs $ProjectRoot
$FlutterDir = Join-Path $ProjectRoot "sputnik_flutter"
$BuildWebDir = Join-Path $FlutterDir "build\web"
$DeployEnvPath = Join-Path $ProjectRoot "deploy.env"

if (-not (Test-Path $FlutterDir)) {
    throw "Run this script from project root (d:\Applications\Sputnik)."
}
if (-not (Test-Path $DeployEnvPath)) {
    throw "deploy.env not found in project root."
}

Test-CommandAvailable "flutter"
Test-CommandAvailable "dart"
Test-CommandAvailable "ssh"
Test-CommandAvailable "scp"
Test-CommandAvailable "curl"

$deployVars = Read-DeployEnv $DeployEnvPath
$deployHost = $deployVars["DEPLOY_HOST"]
$deployUser = $deployVars["DEPLOY_USER"]
$deployWebPath = $deployVars["DEPLOY_WEB_PATH"]

if ([string]::IsNullOrWhiteSpace($deployHost) -or [string]::IsNullOrWhiteSpace($deployUser)) {
    throw "DEPLOY_HOST and DEPLOY_USER must be set in deploy.env."
}
if (-not $SkipUpload -and [string]::IsNullOrWhiteSpace($deployWebPath)) {
    throw "DEPLOY_WEB_PATH must be set in deploy.env (or use -SkipUpload)."
}

Write-Host "== Sputnik safe deploy =="
Write-Host "1/6 Prepare branding assets"
Push-Location $FlutterDir
try {
    if (-not [string]::IsNullOrWhiteSpace($LogoSourcePath)) {
        if (-not (Test-Path $LogoSourcePath)) {
            throw "Logo source not found: $LogoSourcePath"
        }
        & dart run tool/process_logo.dart "$LogoSourcePath"
        if ($LASTEXITCODE -ne 0) { throw "Logo processing failed." }
    } else {
        Write-Host "Logo source not provided, using current web icons."
    }

    Write-Host "2/6 Build web bundle"
    & flutter build web --pwa-strategy=none
    if ($LASTEXITCODE -ne 0) { throw "flutter build web failed." }
}
finally {
    Pop-Location
}

if (-not (Test-Path $BuildWebDir)) {
    throw "Build output not found: $BuildWebDir"
}

if (-not $SkipUpload) {
    Write-Host "3/6 Upload build to server"
    $target = "${deployUser}@${deployHost}"
    & scp @sshKeyArgs -r "$BuildWebDir" "${target}:/tmp/sputnik_web"
    if ($LASTEXITCODE -ne 0) { throw "scp upload failed." }

    $webPathEscaped = $deployWebPath -replace "'", "'\\''"
    $remoteCopyCmd = "mkdir -p '$webPathEscaped' && find '$webPathEscaped' -mindepth 1 -maxdepth 1 -exec rm -rf {} \; 2>/dev/null; cp -r /tmp/sputnik_web/* '$webPathEscaped'/ && rm -rf /tmp/sputnik_web"
    & ssh @sshKeyArgs $target $remoteCopyCmd
    if ($LASTEXITCODE -ne 0) { throw "Remote copy failed." }
} else {
    Write-Host "3/6 Upload skipped by -SkipUpload"
}

Write-Host "4/6 Verify API health"
& curl.exe -fsS -I "https://sputnik.nighttech.ru/api/sync"
if ($LASTEXITCODE -ne 0) {
    throw "API health check failed. Backend may be down."
}

Write-Host "5/6 Verify title and icon links"
$indexHtml = & curl.exe -fsS "https://sputnik.nighttech.ru/"
if ($LASTEXITCODE -ne 0) { throw "Cannot fetch site index." }
$indexHtmlText = ($indexHtml | Out-String)
if (-not ($indexHtmlText | Select-String -Pattern "<title>Sputnik Life OS</title>" -SimpleMatch -Quiet)) {
    throw "Title check failed: Sputnik Life OS not found in index.html."
}
if (-not ($indexHtmlText | Select-String -Pattern "favicon.png" -SimpleMatch -Quiet)) {
    throw "Icon link check failed: favicon.png not referenced in index.html."
}

Write-Host "6/6 Verify icon files"
& curl.exe -fsS -I "https://sputnik.nighttech.ru/favicon.png"
if ($LASTEXITCODE -ne 0) { throw "favicon.png is not reachable." }
& curl.exe -fsS -I "https://sputnik.nighttech.ru/icons/Icon-192.png"
if ($LASTEXITCODE -ne 0) { throw "Icon-192.png is not reachable." }

Write-Host ""
Write-Host "Safe deploy completed."
Write-Host "Note: this script does NOT stop/restart PM2 and does NOT touch backend processes."
