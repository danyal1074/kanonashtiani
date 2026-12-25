<#
.SYNOPSIS
    آماده‌سازی لپ‌تاپ دوم برای اتصال ایجنت به پروژه «رشد نخبه» و سرور.

.DESCRIPTION
    1) بررسی ابزارهای لازم (git, ssh, node)
    2) ساخت کلید SSH اختصاصی (اگر نباشد)
    3) تنظیم ~/.ssh/config و known_hosts
    4) کلون پروژه از GitHub
    5) چاپ کلید عمومی برای افزودن به سرور توسط ایجنت

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\bootstrap-agent-laptop.ps1
    powershell -ExecutionPolicy Bypass -File .\bootstrap-agent-laptop.ps1 -TargetDir "C:\work\roshd"
#>
[CmdletBinding()]
param(
    [string]$TargetDir = (Join-Path $HOME 'Projects\roshd-elite-platform'),
    [string]$RepoUrl   = 'https://github.com/danyal1074/kanonashtiani.git',
    [string]$HostAlias = 'roshd',
    [string]$HostName  = 'roshd.digiral.ir',
    [string]$KeyName   = 'roshd_deploy'
)

$ErrorActionPreference = 'Stop'
$sshDir = Join-Path $HOME '.ssh'
$keyPath = Join-Path $sshDir $KeyName

function Section($t) { Write-Host ""; Write-Host "== $t ==" -ForegroundColor Cyan }

# ---------- 1) ابزارها ----------
Section "1/5 بررسی ابزارها"
$missing = @()
foreach ($t in 'git', 'ssh', 'ssh-keygen') {
    if (Get-Command $t -ErrorAction SilentlyContinue) { Write-Host "  ok   $t" -ForegroundColor Green }
    else { Write-Host "  کم است: $t" -ForegroundColor Red; $missing += $t }
}
$nodeOk = Get-Command node -ErrorAction SilentlyContinue
if ($nodeOk) {
    $v = (& node -v)
    if ([version](($v -replace '^v', '')) -ge [version]'22.13.0') { Write-Host "  ok   node $v" -ForegroundColor Green }
    else { Write-Host "  هشدار: node $v قدیمی است (حداقل 22.13 لازم است)" -ForegroundColor Yellow }
} else { Write-Host "  هشدار: node نصب نیست (برای تست‌ها لازم است)" -ForegroundColor Yellow }

if ($missing) {
    Write-Host ""
    Write-Host "ابتدا نصب کنید:" -ForegroundColor Yellow
    if ($missing -contains 'git') { Write-Host "  winget install --id Git.Git -e" }
    Write-Host "  winget install --id OpenJS.NodeJS.LTS -e"
    throw "پیش‌نیازها کامل نیستند."
}

# ---------- 2) کلید SSH ----------
Section "2/5 کلید SSH"
if (-not (Test-Path $sshDir)) { New-Item -ItemType Directory -Path $sshDir | Out-Null }
if (Test-Path $keyPath) {
    Write-Host "  کلید از قبل هست: $keyPath" -ForegroundColor Yellow
} else {
    & ssh-keygen -t ed25519 -f $keyPath -N '""' -C "dsh-agent-$(hostname)" | Out-Null
    if (-not (Test-Path $keyPath)) { throw "ساخت کلید شکست خورد." }
    Write-Host "  کلید ساخته شد: $keyPath" -ForegroundColor Green
}

# ---------- 3) config و known_hosts ----------
Section "3/5 تنظیم اتصال"
$cfgPath = Join-Path $sshDir 'config'
$block = @"
Host $HostAlias
  HostName $HostName
  User root
  IdentityFile ~/.ssh/$KeyName
  IdentitiesOnly yes
"@
$current = ''
if (Test-Path $cfgPath) { $current = Get-Content $cfgPath -Raw }
if ($current -notmatch "(?m)^Host\s+$HostAlias\s*$") {
    Add-Content -Path $cfgPath -Value "`r`n$block" -Encoding ASCII
    Write-Host "  به ~/.ssh/config اضافه شد" -ForegroundColor Green
} else {
    Write-Host "  از قبل در ~/.ssh/config هست" -ForegroundColor Yellow
}

$knownPath = Join-Path $sshDir 'known_hosts'
$hostKey = "$HostName ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPgVWzPpjvqqObuDm5IQ7pJDa3ovNh453q1joovhk9oR"
$known = ''
if (Test-Path $knownPath) { $known = Get-Content $knownPath -Raw }
if ($known -notmatch [regex]::Escape($HostName)) {
    Add-Content -Path $knownPath -Value $hostKey -Encoding ASCII
    Write-Host "  کلید میزبان (known_hosts) ثبت شد" -ForegroundColor Green
} else {
    Write-Host "  کلید میزبان از قبل ثبت است" -ForegroundColor Yellow
}

# ---------- 4) کلون پروژه ----------
Section "4/5 کلون پروژه"
if (Test-Path (Join-Path $TargetDir '.git')) {
    Write-Host "  پوشه از قبل یک مخزن گیت است: $TargetDir" -ForegroundColor Yellow
} else {
    $parent = Split-Path $TargetDir -Parent
    if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    & git clone $RepoUrl $TargetDir
    if ($LASTEXITCODE -ne 0) { throw "کلون شکست خورد. اینترنت یا دسترسی GitHub را بررسی کنید." }
    Write-Host "  کلون شد: $TargetDir" -ForegroundColor Green
}

# ---------- 5) کلید عمومی ----------
Section "5/5 مرحله بعد"
$pub = (Get-Content "$keyPath.pub" -Raw).Trim()
Write-Host ""
Write-Host "این خط را برای ایجنت بفرستید تا روی سرور ثبت کند:" -ForegroundColor Yellow
Write-Host ""
Write-Host $pub -ForegroundColor White
Write-Host ""
Write-Host "سپس تست کنید:" -ForegroundColor Cyan
Write-Host "  ssh $HostAlias `"hostname; curl -s http://127.0.0.1:3000/api/health`""
Write-Host ""
Write-Host "و پوشه‌ی زیر را در DSH به‌عنوان Workspace باز کنید:" -ForegroundColor Cyan
Write-Host "  $TargetDir"
