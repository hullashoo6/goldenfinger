# One-command deployment to Cloudflare Workers (free plan) for the owner to run:
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1
# Steps: deploy both workers, set the shared WORLD_TOKEN_SECRET, write the two public workers.dev
# addresses into both configs, redeploy so links use them, then run the smoke test.
# Safe to run again: it reuses the same secret (kept in data\.cf-world-token-secret, never committed).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$env:WRANGLER_SEND_METRICS = 'false'
$env:NODE_ENV = 'production'

function Deploy([string]$cfg) {
  Write-Host "`n== Deploying $cfg" -ForegroundColor Cyan
  $lines = & npx wrangler deploy -c $cfg 2>&1 | ForEach-Object { "$_" } | Tee-Object -Variable captured
  $text = ($captured -join "`n")
  if ($LASTEXITCODE -ne 0) { throw "wrangler deploy failed for $cfg" }
  $m = [regex]::Match($text, 'https://[a-z0-9.-]+\.workers\.dev')
  if (-not $m.Success) {
    throw "No workers.dev address found. Open the Cloudflare dashboard > Workers & Pages, choose a workers.dev subdomain, then run this script again."
  }
  return $m.Value
}

function SetSecret([string]$cfg, [string]$value) {
  Write-Host "== Setting WORLD_TOKEN_SECRET on $cfg" -ForegroundColor Cyan
  $value | & npx wrangler secret put WORLD_TOKEN_SECRET -c $cfg
  if ($LASTEXITCODE -ne 0) { throw "Setting the secret failed for $cfg" }
}

& npx wrangler whoami | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Wrangler is not signed in. Run: npx wrangler login" }

New-Item -ItemType Directory -Force data | Out-Null
$secretFile = 'data\.cf-world-token-secret'
if (-not (Test-Path $secretFile)) {
  & node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | Set-Content -NoNewline $secretFile
}
$secret = (Get-Content $secretFile -Raw).Trim()

$world = Deploy 'wrangler.world.toml'
SetSecret 'wrangler.world.toml' $secret
$control = Deploy 'wrangler.control.toml'
SetSecret 'wrangler.control.toml' $secret

Write-Host "`n== Public addresses: control $control, world $world" -ForegroundColor Cyan
foreach ($f in 'wrangler.control.toml', 'wrangler.world.toml') {
  $path = Join-Path (Get-Location) $f
  $c = [IO.File]::ReadAllText($path)
  $c = $c -replace 'CONTROL_ORIGIN = "[^"]*"', "CONTROL_ORIGIN = `"$control`""
  $c = $c -replace 'WORLD_ORIGIN = "[^"]*"', "WORLD_ORIGIN = `"$world`""
  [IO.File]::WriteAllText($path, $c)
}
Deploy 'wrangler.world.toml' | Out-Null
Deploy 'wrangler.control.toml' | Out-Null

Write-Host "`n== Smoke test against $control" -ForegroundColor Cyan
Start-Sleep -Seconds 5
$env:GF_BASE_URL = $control
$env:NODE_ENV = 'development'
& npm run smoke
if ($LASTEXITCODE -ne 0) { throw "Smoke test failed. The workers are deployed; check 'npx wrangler tail -c wrangler.control.toml' for errors." }

Write-Host "`nGoldenFinger is live." -ForegroundColor Green
Write-Host "Dashboard: $control"
Write-Host "Store:     $world (reached through each test's start link)"
