# One-time: setup SSH key and copy to server using password from deploy.env
# Run from project root. Removes DEPLOY_PASSWORD from deploy.env after success.

$ErrorActionPreference = "Stop"
$ProjectRoot = (Get-Location).Path
if (-not (Test-Path "$ProjectRoot\deploy.env")) { Write-Host "deploy.env not found"; exit 1 }

$vars = @{}
Get-Content "$ProjectRoot\deploy.env" -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $vars[$matches[1]] = $matches[2].Trim() }
}
$host_s = $vars["DEPLOY_HOST"]
$user_s = $vars["DEPLOY_USER"]
$pass_s = $vars["DEPLOY_PASSWORD"]
if (-not $host_s -or -not $user_s) { Write-Host "Need DEPLOY_HOST, DEPLOY_USER in deploy.env"; exit 1 }

$keyPath = "$env:USERPROFILE\.ssh\id_ed25519"
$keyPub = "$keyPath.pub"

if (-not (Test-Path $keyPub)) {
    Write-Host "Generating SSH key..."
    New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.ssh" | Out-Null
    ssh-keygen -t ed25519 -N '""' -f $keyPath -q
}
$pubKey = Get-Content $keyPub -Raw
$pubKey = $pubKey.Trim()

if (-not $pass_s) {
    Write-Host "No DEPLOY_PASSWORD in deploy.env. Run: ssh $user_s@${host_s} ""mkdir -p .ssh && echo $pubKey >> .ssh/authorized_keys"" and enter password once."
    exit 0
}

# Try plink (PuTTY) - accepts password on Windows
$plinkExe = $null
foreach ($p in @((Get-Command plink -ErrorAction SilentlyContinue).Path, "$env:LOCALAPPDATA\Programs\PuTTY\plink.exe", "$ProjectRoot\scripts\plink.exe")) {
    if ($p -and (Test-Path $p)) { $plinkExe = $p; break }
}
if (-not $plinkExe) {
    Write-Host "Downloading plink.exe (PuTTY) for one-time password auth..."
    $plinkUrl = "https://the.earth.li/~sgtatham/putty/latest/w64/plink.exe"
    try {
        Invoke-WebRequest -Uri $plinkUrl -OutFile "$ProjectRoot\scripts\plink.exe" -UseBasicParsing
        $plinkExe = "$ProjectRoot\scripts\plink.exe"
    } catch { Write-Host "Download failed: $_" }
}
if ($plinkExe) {
    # Encode key in base64 so no shell escaping issues on server
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pubKey))
    $cmd = "mkdir -p .ssh && chmod 700 .ssh && echo '" + $b64 + "' | base64 -d >> .ssh/authorized_keys && chmod 600 .ssh/authorized_keys"
    & $plinkExe -ssh "${user_s}@${host_s}" -pw $pass_s -batch $cmd
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Key copied via plink. Removing DEPLOY_PASSWORD from deploy.env"
        (Get-Content "$ProjectRoot\deploy.env" -Encoding UTF8) | Where-Object { $_ -notmatch '^\s*DEPLOY_PASSWORD\s*=' } | Set-Content "$ProjectRoot\deploy.env" -Encoding UTF8
        Write-Host "Test: ssh ${user_s}@${host_s} echo ok"
        exit 0
    }
    Write-Host "plink failed (wrong password or host?). Trying fallback..."
}

# Fallback: use ssh with stdin (Windows OpenSSH may not read stdin for password)
# Use sshpass if on WSL/path, else manual
$sshpass = Get-Command sshpass -ErrorAction SilentlyContinue
if ($sshpass) {
    $cmd = "mkdir -p .ssh && echo '$pubKey' >> .ssh/authorized_keys"
    & sshpass -p $pass_s ssh -o StrictHostKeyChecking=no "${user_s}@${host_s}" $cmd
    if ($LASTEXITCODE -eq 0) {
        (Get-Content "$ProjectRoot\deploy.env" -Encoding UTF8) | Where-Object { $_ -notmatch '^\s*DEPLOY_PASSWORD\s*=' } | Set-Content "$ProjectRoot\deploy.env" -Encoding UTF8
        Write-Host "Key copied. DEPLOY_PASSWORD removed from deploy.env"
        exit 0
    }
}

# No plink/sshpass: try PowerShell SSH module or .NET to run ssh with password
# Windows OpenSSH doesn't accept password on stdin - try with Start-Process and key-based auth in one go by using cmdkey or we run a process that types the password. Actually the only reliable way without plink is to run ssh and have the user type the password. So:
Write-Host "plink and sshpass not found. Copying key via ssh (you may need to enter password once)..."
$remoteCmd = "mkdir -p .ssh && echo '$pubKey' >> .ssh/authorized_keys"
& ssh -o StrictHostKeyChecking=accept-new "${user_s}@${host_s}" $remoteCmd
if ($LASTEXITCODE -eq 0) {
    (Get-Content "$ProjectRoot\deploy.env" -Encoding UTF8) | Where-Object { $_ -notmatch '^\s*DEPLOY_PASSWORD\s*=' } | Set-Content "$ProjectRoot\deploy.env" -Encoding UTF8
    Write-Host "Key copied. DEPLOY_PASSWORD removed."
} else {
    Write-Host "Failed. Install PuTTY (plink) and run again, or run manually: Get-Content $keyPub | ssh ${user_s}@${host_s} 'mkdir -p .ssh && cat >> .ssh/authorized_keys'"
    exit 1
}
