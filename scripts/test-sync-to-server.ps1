# Отправка тестовых данных на облачный Sync API и проверка на сервере
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path "$ProjectRoot\deploy.env")) { Write-Host "deploy.env not found"; exit 1 }
$vars = @{}
Get-Content "$ProjectRoot\deploy.env" -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $vars[$matches[1]] = $matches[2].Trim() }
}
$host_s = $vars["DEPLOY_HOST"]
$user_s = $vars["DEPLOY_USER"]
$path_s = $vars["DEPLOY_PATH"]
$apiPassword = "REPLACE_WITH_SYNC_PASSWORD"
$baseUrl = "http://sputnik.nighttech.ru:83"

$payload = @{
    spheres = @(
        @{
            id = "test_sphere_1"
            name = "Test sphere agent"
            months = @{
                "2026-02" = @{ goals = @(@{ id = "g1"; text = "Month goal"; progress = 75; isManual = $true }) }
            }
            yearlyGoalsArray = @{
                "2026" = @(
                    @{ id = "yg1"; text = "Year goal 85%"; progress = 85; notes = "Sync check" }
                )
            }
        }
    )
    habits = @(
        @{ id = "habit_agent_1"; name = "Habit from agent"; createdAt = "2026-02-21T12:00:00.000Z"; completedDays = @{}; bestStreak = 0; journal = "" }
    )
    dreams = @(
        @{ id = "dream_agent_1"; title = "Dream from agent"; description = "Random data for cloud check"; imageBase64 = $null; createdAt = "2026-02-21T12:00:00.000Z" }
    )
    milestones = @{
        "35" = @{ spherePaths = @{ work = "Path at 35" }; notes = "" }
    }
    settings = @{ testSync = "2026-02-21"; source = "test-sync-script" }
} | ConvertTo-Json -Depth 10 -Compress

$headers = @{
    "Content-Type" = "application/json"
    "x-api-password" = $apiPassword
}
Write-Host "Sending PUT $baseUrl/api/sync ..."
$putOk = $false
try {
    $r = Invoke-RestMethod -Uri "$baseUrl/api/sync" -Method Put -Body $payload -Headers $headers -TimeoutSec 10
    Write-Host "Response: $r"
    $putOk = $true
} catch {
    Write-Host "From local machine: $($_.Exception.Message)"
}
if (-not $putOk) {
    Write-Host "Putting from server (localhost) via SSH..."
    $tmpFile = [System.IO.Path]::GetTempFileName()
    $payload | Out-File -FilePath $tmpFile -Encoding utf8NoBOM
    & scp $tmpFile "${user_s}@${host_s}:${path_s}/sync-payload.json"
    & ssh "${user_s}@${host_s}" "curl -s -X PUT -H 'Content-Type: application/json' -H 'x-api-password: $apiPassword' -d @${path_s}/sync-payload.json http://localhost:83/api/sync"
    Remove-Item $tmpFile -ErrorAction SilentlyContinue
}

Write-Host "Checking on server (DB keys + Memory folder)..."
ssh "${user_s}@${host_s}" "cd ${path_s}/backend; node check-sync-db.js ${path_s}/sputnik_data.db 2>/dev/null || echo 'Upload scripts/check-sync-db.js to server once'; ls -la ${path_s}/Memory"
