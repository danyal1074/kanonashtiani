<#
.SYNOPSIS
    استقرار امن کد از ویندوز روی سرور تولید (بدون rsync) با tar + scp

.DESCRIPTION
    مراحل:
      1) بسته‌بندی فایل‌های کد محلی (بدون data، uploads، .env، node_modules، .git)
      2) اسنپ‌شات از کد فعلی سرور در data/backups
      3) آپلود و استخراج روی /var/www/kanonashtiani
      4) ری‌استارت سرویس + بررسی سلامت (HTTP 200)
      5) در صورت شکست: بازگردانی خودکار از اسنپ‌شات

.EXAMPLE
    ./scripts/deploy-push.ps1 -DryRun
    ./scripts/deploy-push.ps1
    ./scripts/deploy-push.ps1 -Paths server,routes  # فقط فایل‌های مشخص
#>
[CmdletBinding()]
param(
    [string[]]$Paths = @('package.json', 'server', 'public', 'scripts', 'deploy', 'docs', 'templates'),
    [string]$Remote = 'roshd',
    [string]$RemoteRoot = '/var/www/kanonashtiani',
    [string]$Service = 'kanonashtiani.service',
    [int]$HealthPort = 3000,
    [switch]$DryRun,
    [switch]$SkipDbBackup,
    [switch]$NoRestart
)

$ErrorActionPreference = 'Stop'
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$stamp = "push-$ts"
$localTar = Join-Path $env:TEMP "$stamp.tar.gz"
$remoteTar = "/tmp/$stamp.tar.gz"
$workspace = (Get-Location).Path

Write-Host "== استقرار $stamp ==" -ForegroundColor Cyan

# --- 1. اعتبارسنجی مسیرها ---
$missing = $Paths | Where-Object { -not (Test-Path (Join-Path $workspace $_)) }
if ($missing) { throw "مسیر(های) ناموجود: $($missing -join ', ')" }

# --- 2. بسته‌بندی محلی (از طریق پوشه مرحله‌ای ASCII، چون tar.exe مسیر فارسی را نمی‌فهمد) ---
Write-Host "[1/5] بسته‌بندی محلی..." -ForegroundColor Yellow
$stage = Join-Path $env:TEMP "roshd-stage-$ts"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

foreach ($p in $Paths) {
    $src = Join-Path $workspace $p
    if (Test-Path $src -PathType Container) {
        # نکته: server/data بخشی از کد است و باید منتقل شود؛ فقط node_modules و .git کنار گذاشته می‌شوند
        & robocopy $src (Join-Path $stage $p) /E /XD node_modules .git /XF .env *.log /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "robocopy شکست خورد برای $p (exit $LASTEXITCODE)" }
    } else {
        Copy-Item $src (Join-Path $stage $p) -Force
    }
}

& tar -czf $localTar -C $stage .
if ($LASTEXITCODE -ne 0) { throw "بسته‌بندی شکست خورد (exit $LASTEXITCODE)" }
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
$size = [math]::Round((Get-Item $localTar).Length / 1MB, 2)
Write-Host "    بسته: $localTar ($size MB)" -ForegroundColor Green

if ($DryRun) {
    Write-Host "[DryRun] فقط بسته محلی ساخته شد؛ هیچ ارسالی انجام نشد." -ForegroundColor Cyan
    Write-Host "    محتوا:" -ForegroundColor DarkGray
    & tar -tzf $localTar | Select-Object -First 8 | ForEach-Object { Write-Host "      $_" -ForegroundColor DarkGray }
    return
}

# --- 3. اسنپ‌شات روی سرور (+ بکاپ دیتابیس) ---
Write-Host "[2/5] اسنپ‌شات کد فعلی سرور..." -ForegroundColor Yellow
$snap = "data/backups/code-before-$stamp.tar.gz"
$pathList = ($Paths -join ' ')
& ssh $Remote "cd $RemoteRoot && tar czf $snap $pathList 2>/dev/null; ls -lh $snap"
if ($LASTEXITCODE -ne 0) { throw "اسنپ‌شات سرور شکست خورد" }

if (-not $SkipDbBackup) {
    Write-Host "    بکاپ دیتابیس..." -ForegroundColor Yellow
    & ssh $Remote "cd $RemoteRoot && npm run backup --silent 2>&1 | tail -3"
}

# --- 4. آپلود و استخراج ---
Write-Host "[3/5] آپلود..." -ForegroundColor Yellow
& scp -q $localTar "${Remote}:$remoteTar"
if ($LASTEXITCODE -ne 0) { throw "آپلود شکست خورد" }

Write-Host "[4/5] استخراج روی سرور..." -ForegroundColor Yellow
& ssh $Remote "cd $RemoteRoot && tar xzf $remoteTar --overwrite && rm -f $remoteTar && echo OK"
if ($LASTEXITCODE -ne 0) { throw "استخراج شکست خورد" }

# --- 5. ری‌استارت و بررسی سلامت ---
if ($NoRestart) {
    Write-Host "[5/5] ری‌استارت انجام نشد (-NoRestart)." -ForegroundColor Cyan
} else {
    Write-Host "[5/5] ری‌استارت و بررسی سلامت..." -ForegroundColor Yellow
    & ssh $Remote "systemctl restart $Service && sleep 4 && curl -s -o /dev/null -w '%{http_code}' --max-time 15 http://127.0.0.1:$HealthPort/" | Tee-Object -Variable code | Out-Null
    $code = ($code | Out-String).Trim()
    Write-Host "    HTTP: $code" -ForegroundColor Green

    if ($code -ne '200') {
        Write-Host "!! سلامت ناموفق — بازگردانی از اسنپ‌شات..." -ForegroundColor Red
        & ssh $Remote "cd $RemoteRoot && tar xzf $snap --overwrite && systemctl restart $Service && sleep 4 && curl -s -o /dev/null -w 'rollback HTTP: %{http_code}\n' http://127.0.0.1:$HealthPort/"
        throw "دیپلوی ناموفق بود و به نسخه قبل بازگشت. لاگ: journalctl -u $Service -n 50"
    }
    & ssh $Remote "journalctl -u $Service -n 5 --no-pager | tail -5"
}

Remove-Item $localTar -Force -ErrorAction SilentlyContinue
Write-Host "== پایان: $stamp ==" -ForegroundColor Cyan
