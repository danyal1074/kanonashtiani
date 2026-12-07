# راه‌اندازی DSH روی لپ‌تاپ دوم با حساب دیگر

هدف: روی لپ‌تاپ دوم، DeepSeek Harness با حساب دیگر نصب شود و **دقیقاً همان توانایی‌های این گفتگو** را داشته باشد:
دسترسی خواندن/نوشتن به کد پروژه، اتصال SSH به سرور، بکاپ، استقرار و ری‌استارت سرویس.

---

## ۱. نصب DeepSeek Harness

1. از `https://harness.deepseek.com` نسخه‌ی Windows را نصب کنید (نسخه‌ی فعلی این سیستم: `0.2.2-rc.5`).
2. برنامه را باز کنید و با **حساب دوم** خودتان وارد شوید.
3. کلید API همان حساب به‌صورت خودکار در پروفایل کاربری ذخیره می‌شود
   (`%USERPROFILE%\.dsh\.credentials.yaml`).
   ⚠️ این فایل را از این سیستم کپی **نکنید** — با حساب جدید، خودِ برنامه کلید و سهمیه‌ی همان حساب را استفاده می‌کند.

## ۲. پیش‌نیازهای لپ‌تاپ دوم

| ابزار | چرا |
|---|---|
| **Git for Windows** | کلون پروژه و `scp`/`ssh` |
| **Node.js ≥ 22.13** | `node --check`، اجرای محلی سرور و تست‌ها |
| **PowerShell 5.1 یا بالاتر** | اجرای اسکریپت آماده‌سازی (روی ویندوز از قبل هست) |

نصب سریع با winget:

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
```

## ۳. اسکریپت آماده‌سازی

فایل `scripts/bootstrap-agent-laptop.ps1` را روی لپ‌تاپ دوم اجرا کنید:

```powershell
powershell -ExecutionPolicy Bypass -File .\bootstrap-agent-laptop.ps1
```

این اسکریپت:
- کلید SSH جدید `roshd_deploy` می‌سازد (اگر نباشد)
- `~/.ssh/config` و `known_hosts` را تنظیم می‌کند
- پروژه را از GitHub کلون می‌کند
- کلید عمومی را چاپ می‌کند تا برای افزودن به سرور بفرستید

## ۴. افزودن کلید به سرور

کلید عمومی چاپ‌شده (خطی که با `ssh-ed25519` شروع می‌شود) را برای ایجنت بفرستید.
ایجنت آن را در `/root/.ssh/authorized_keys` سرور اضافه می‌کند. بعد:

```powershell
ssh roshd "hostname; curl -s http://127.0.0.1:3000/api/health"
```

اگر جواب `{"ok":true}` داد، دسترسی کامل است.

## ۵. نقشه‌ی محیط‌ها

| محیط | مسیر | سرویس | پورت | دامنه |
|---|---|---|---|---|
| اصلی | `/var/www/kanonashtiani` | `kanonashtiani.service` | 3000 | panel.kanonashtiani.ir |
| دمو | `/var/www/kanonashtiani-demo` | `kanonashtiani-demo.service` | 3003 | demo.kanonashtiani.ir |

- دیتابیس اصلی: `/var/www/kanonashtiani/data/roshd.db`
- بکاپ‌ها: `/var/www/kanonashtiani/data/backups/`
- فایل محیطی: `/var/www/kanonashtiani/.env` (کلید پیامک — هرگز commit نکنید)

## ۶. روتین تغییر و استقرار

```powershell
# ۱) بکاپ کد + دیتابیس روی سرور
ssh roshd "cd /var/www/kanonashtiani && tar czf data/backups/code-before-change-`$(date +%Y%m%d-%H%M%S).tar.gz server public && npm run backup --silent"

# ۲) ارسال فایل‌های تغییرکرده (مثال)
scp server/routes/teacher.js roshd:/var/www/kanonashtiani/server/routes/

# ۳) ری‌استارت و بررسی سلامت
ssh roshd "systemctl restart kanonashtiani.service && sleep 4 && curl -s http://127.0.0.1:3000/api/health"

# ۴) لاگ
ssh roshd "journalctl -u kanonashtiani.service -n 30 --no-pager"
```

بازگردانی: فایل tar بکاپ را روی سرور باز کنید و سرویس را ری‌استارت کنید.

## ۷. قواعد کاری (از این گفتگو)

- هیچ پکیج npm اضافه نکنید؛ پروژه عمداً بدون وابستگی است.
- تغییر ساختار دیتابیس فقط با migration جدید و افزایشی در `server/db.js`.
- ظاهر کلاسیک پنل معلم و آیکن‌های سه‌بعدی `.icon-3d` را تغییر ندهید.
- ابتدا روی **دمو** تست کنید، سپس با تأیید صریح روی **اصلی**.
- پس از هر تغییر: `node --check` روی فایل‌های ویرایش‌شده و بررسی `/api/health`.

## ۸. نکته‌ی امنیتی

در حال حاضر دسترسی با کاربر `root` است. برای لپ‌تاپ دوم توصیه می‌شود یک کاربر اختصاصی
(مثلاً `deploy`) با کلید جدا ساخته شود و فقط اجازه‌ی ری‌استارت سرویس داشته باشد.
اگر بخواهید، ایجنت این کار را روی سرور انجام می‌دهد.
