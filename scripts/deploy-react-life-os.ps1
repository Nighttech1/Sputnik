param([switch]$SkipBuild)
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$vars = @{}
Get-Content (Join-Path $ProjectRoot 'deploy.env') | ForEach-Object {
 if ($_ -match '^([A-Z_]+)=(.*)$') { $vars[$matches[1]] = $matches[2].Trim() }
}
$target = "$($vars.DEPLOY_USER)@$($vars.DEPLOY_HOST)"
$keyArgs = @('-i', $vars.DEPLOY_SSH_KEY, '-p', $vars.DEPLOY_SSH_PORT, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes')
$scpArgs = @('-i', $vars.DEPLOY_SSH_KEY, '-P', $vars.DEPLOY_SSH_PORT, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes')
$app = Join-Path $ProjectRoot 'apps/sputnik-life-os'
if (-not $SkipBuild) {
 Push-Location $app
 try { & npm run build; if ($LASTEXITCODE -ne 0) { throw 'Build failed' } } finally { Pop-Location }
}
$dist = Join-Path $app 'dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw 'Missing dist/index.html' }
if (Get-ChildItem (Join-Path $dist 'assets') -Filter '*.js' | Select-String 'localhost:3099|127\.0\.0\.1:3099' -Quiet) { throw 'Localhost API in production bundle' }
$release = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$archive = Join-Path ([IO.Path]::GetTempPath()) "sputnik-$release.tar.gz"
try {
 & tar -czf $archive -C $dist .
 if ($LASTEXITCODE -ne 0) { throw 'Archive failed' }
 & scp @scpArgs $archive "${target}:/tmp/sputnik-$release.tar.gz"
 if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }
 & scp @scpArgs (Join-Path $PSScriptRoot 'publish-sputnik-web.sh') "${target}:/tmp/publish-sputnik-$release.sh"
 if ($LASTEXITCODE -ne 0) { throw 'Helper upload failed' }
 & ssh @keyArgs $target "bash /tmp/publish-sputnik-$release.sh $release"
 if ($LASTEXITCODE -ne 0) { throw 'Publish failed' }
 & curl.exe -fsS "$($vars.DEPLOY_URL)/health"
 if ($LASTEXITCODE -ne 0) { throw 'API smoke failed' }
 & curl.exe -fsS -o NUL "$($vars.DEPLOY_URL)/"
 if ($LASTEXITCODE -ne 0) { throw 'Web smoke failed' }
} finally { Remove-Item -LiteralPath $archive -ErrorAction SilentlyContinue }
Write-Host "Deployed: $($vars.DEPLOY_URL)"
