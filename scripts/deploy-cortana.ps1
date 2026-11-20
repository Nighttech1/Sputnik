$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vars = @{}
Get-Content (Join-Path $root 'deploy.env') | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { $vars[$matches[1]] = $matches[2].Trim() } }
$target = "$($vars.DEPLOY_USER)@$($vars.DEPLOY_HOST)"
$sshArgs = @('-i',$vars.DEPLOY_SSH_KEY,'-p',$vars.DEPLOY_SSH_PORT,'-o','BatchMode=yes','-o','IdentitiesOnly=yes')
$scpArgs = @('-i',$vars.DEPLOY_SSH_KEY,'-P',$vars.DEPLOY_SSH_PORT,'-o','BatchMode=yes','-o','IdentitiesOnly=yes')
$id = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss')
$archive = Join-Path ([IO.Path]::GetTempPath()) "cortana-$id.tgz"
try {
 & tar -czf $archive --exclude='.env' --exclude='data' --exclude='__pycache__' --exclude='.venv' --exclude='.pytest_cache' --exclude='tests' -C $root cortana_service cortana_rag
 if ($LASTEXITCODE -ne 0) { throw 'Archive failed' }
 & scp @scpArgs $archive "${target}:/tmp/cortana-$id.tgz"
 if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }
 & scp @scpArgs (Join-Path $PSScriptRoot 'publish-cortana.sh') "${target}:/tmp/publish-cortana-$id.sh"
 if ($LASTEXITCODE -ne 0) { throw 'Helper upload failed' }
 & ssh @sshArgs $target "bash /tmp/publish-cortana-$id.sh $id"
 if ($LASTEXITCODE -ne 0) { throw 'Cortana deploy failed' }
} finally { Remove-Item -LiteralPath $archive -ErrorAction SilentlyContinue }
