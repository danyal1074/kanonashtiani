import { recordUserActivity } from './activity.js';
// نقطه ورود سرور «پلتفرم رشد نخبه»
import './env.js'; // باید اول باشد (اندازه استخر نخ‌ها)
import http from 'node:http';
import path from 'node:path';
import { ROOT, UPLOAD_DIR, get, run, db, closeDb } from './db.js';
import { Router, parseCookies, readBody, sendJson, serveFile, safeJoin, clientIp, isHttps, COOKIE } from './http.js';
import { canReadUpload } from './upload-access.js';
import { HttpError, readToken } from './util.js';
import { feeStatus, runPenaltyJob } from './logic.js';
import { metrics, snapshot } from './metrics.js';
import { allow, purge as purgeBuckets } from './ratelimit.js';
import { backupTick } from './backup.js';
import { mirrorEnabled, syncClasses } from './classroom-classes.js';
import { classroomEnabled, fullSync } from './classroom.js';
import { missingBuiltinBooks } from './book-pages.js';
import { ensureOnlineTable } from './online-classes.js';
import registerCommon from './routes/common.js';
import registerStudent from './routes/student.js';
import registerTeacher from './routes/teacher.js';
import registerManager from './routes/manager.js';
import registerAdmin from './routes/admin.js';
import registerCounselor from './routes/counselor.js';
import registerTextbooks from './routes/textbooks.js';
import registerTextbookExercises from './routes/textbook-exercises.js';
import registerQuestionBank from './routes/question-bank.js';
import registerGroups from './routes/groups.js';
import registerClassroom from './routes/classroom.js';
import { livekitEnabled } from './livekit.js';

ensureOnlineTable();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.ROSHD_HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(ROOT, 'public');
const SLOW_MS = Number(process.env.ROSHD_SLOW_MS || 800);
const LOG_ALL = process.env.ROSHD_LOG === '1';
// سقف نرخ هر کاربر: ۶۰ درخواست پشت‌سرهم و ۸ درخواست در ثانیه در حالت پایدار (کاربر عادی بسیار کمتر مصرف می‌کند)
const USER_LIMIT = { burst: Number(process.env.ROSHD_USER_BURST || 60), perSecond: Number(process.env.ROSHD_USER_RPS || 8) };
// درخواست‌های بدون ورود (صفحه ورود، فروشگاه عمومی): سقف سخاوتمندانه، چون صدها دانش‌آموز ممکن است پشت یک آی‌پی مدرسه باشند.
// مقابله با حدس رمز با شمارنده تلاش ناموفق ورود انجام می‌شود، نه با سقف تعداد درخواست.
const IP_LIMIT = { burst: Number(process.env.ROSHD_IP_BURST || 3000), perSecond: Number(process.env.ROSHD_IP_RPS || 300) };
const ALLOWED_ORIGINS = new Set((process.env.ROSHD_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean));

const LK_ORIGIN = (() => {
  try {
    const u = new URL(String(process.env.LIVEKIT_URL || 'wss://rtc.class.kanonashtiani.ir').replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:'));
    return `${u.origin} ${u.origin.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:')}`;
  } catch { return 'https://rtc.class.kanonashtiani.ir wss://rtc.class.kanonashtiani.ir'; }
})();
const CSP = `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' https: data: blob:; font-src 'self'; connect-src 'self' ${LK_ORIGIN}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;

const router = new Router();
[registerCommon, registerStudent, registerTeacher, registerManager, registerAdmin, registerCounselor, registerTextbooks, registerTextbookExercises, registerQuestionBank, registerGroups, registerClassroom].forEach((r) => r(router));
router.get('/api/health', { auth: false }, () => {
  get('SELECT 1 x'); // اتصال به پایگاه داده زنده است
  return { ok: true, uptime_s: Math.round((Date.now() - metrics.started) / 1000) };
});

const lastSeenTouch = new Map();
function loadUser(req) {
  const tok = parseCookies(req.headers.cookie)[COOKIE];
  const p = readToken(tok);
  if (!p) return {};
  if (p.jti && get('SELECT 1 x FROM revoked_tokens WHERE jti=?', p.jti)) return {};
  const user = get('SELECT id, center_id, role, username, national_code, mobile, full_name, gender, active, pass_hash, must_change_password, is_counselor, counselor_grades_json, counselor_section, (SELECT profile_done FROM students WHERE user_id=users.id) profile_done FROM users WHERE id=?', p.uid);
  if (!user || !user.active || user.role === 'parent') return {};
  // اعتبار توکن پس از تغییر رمز از بین می‌رود
  if (p.pv && p.pv !== user.pass_hash.slice(-8)) return {};
  delete user.pass_hash;
  // ثبت آخرین بازدید (حداکثر هر ۶۰ ثانیه یک‌بار برای هر کاربر)
  try {
    const now = Date.now(), last = lastSeenTouch.get(user.id) || 0;
    if (now - last > 60000) { lastSeenTouch.set(user.id, now); run("UPDATE users SET last_seen_at=datetime('now') WHERE id=?", user.id); }
  } catch { /* ignore */ }
  // مشاهده‌به‌جای کاربر: مدیر سامانه (هر کاربر) یا مدیر کانون (فقط دانش‌آموزان کانون خودش)
  const impersonator = p.imp ? get(`SELECT id, full_name, role FROM users WHERE id=? AND active=1 AND (role='admin' OR (role='manager' AND center_id=? AND ? IN ('student','teacher','counselor')))`, p.imp, user.center_id, user.role) : null;
  return { user, impersonator };
}

// جلوگیری از CSRF: کوکی SameSite=Lax است؛ علاوه بر آن مبدأ درخواست و نوع محتوا نیز بررسی می‌شود.
function checkUnsafeRequest(req, rawBody = false) {
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    let host; try { host = new URL(origin).host; } catch { throw new HttpError(403, 'مبدأ درخواست نامعتبر است'); }
    if (host !== req.headers.host && !ALLOWED_ORIGINS.has(origin)) throw new HttpError(403, 'درخواست از مبدأ غیرمجاز');
  }
  const hasBody = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'];
  const contentType=String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  // Binary routes still reject browser "simple" form content types; Origin and
  // SameSite checks continue to apply. Only explicitly registered raw routes opt in.
  if (hasBody && (rawBody ? ['application/x-www-form-urlencoded', 'multipart/form-data'].includes(contentType) : !/^application\/json\b/i.test(contentType))) throw new HttpError(415, rawBody ? 'نوع محتوای فایل معتبر نیست' : 'نوع محتوا باید JSON باشد');
}

function setSecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
}

async function handle(req, res) {
  const t0 = performance.now();
  metrics.requests++;
  if (++metrics.inflight > metrics.peakInflight) metrics.peakInflight = metrics.inflight;
  let tag = '';
  res.on('close', () => {
    metrics.inflight--;
    const ms = performance.now() - t0;
    if (res.statusCode >= 500) metrics.errors5xx++;
    if (ms > SLOW_MS) metrics.slow++;
    if (LOG_ALL && tag || ms > SLOW_MS || res.statusCode >= 500) console.log(JSON.stringify({ t: new Date().toISOString(), m: req.method, p: tag || req.url.split('?')[0], s: res.statusCode, ms: Math.round(ms) }));
  });
  setSecurityHeaders(req, res);

  try {
    let url, pathname;
    try { url = new URL(req.url, 'http://localhost'); pathname = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'آدرس نامعتبر است'); }

    if (pathname.startsWith('/api/')) {
      tag = pathname;
      const method = req.method;
      if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new HttpError(405, 'روش مجاز نیست');
      const m = router.match(method, pathname);
      if (!m) throw new HttpError(404, 'مسیر یافت نشد');
      const { route, params } = m;
      const { user, impersonator } = loadUser(req);
      const ip = clientIp(req);
      const lim = allow(user ? `u${user.id}` : `ip${ip}`, user ? USER_LIMIT : IP_LIMIT);
      if (!lim.ok) { metrics.rateLimited++; res.setHeader('Retry-After', String(lim.retryAfter)); throw new HttpError(429, 'درخواست‌های شما زیاد است؛ چند ثانیه صبر کنید'); }
      if (method !== 'GET') checkUnsafeRequest(req,route.rawBody === true);
      if (route.auth !== false && !user) throw new HttpError(401, 'لطفاً دوباره وارد شوید');
      if (route.roles && !route.roles.includes(user.role)) throw new HttpError(403, 'به این بخش دسترسی ندارید');
      if (user?.role === 'student' && route.auth !== false && !route.allowLocked) {
        const fee = feeStatus(user.id);
        if (fee?.locked) throw new HttpError(423, fee.lock_message || 'پنل شما به دلیل پرداخت نشدن حق عضویت قفل است');
      }
      const ctx = {
        req, res, user, impersonator, params, query: Object.fromEntries(url.searchParams),
        body: route.rawBody ? {} : (method !== 'GET' ? await readBody(req, pathname === '/api/admin/restore' ? 300 * 1024 * 1024 : (pathname.includes('/barpa-exams/upload') ? 50 * 1024 * 1024 : (pathname.includes('/whiteboard/publish-pdf') ? 35 * 1024 * 1024 : (pathname === '/api/qb/import/validate' ? 30 * 1024 * 1024 : (pathname.startsWith('/api/support/') || pathname.startsWith('/api/admin/support/') ? 16 * 1024 * 1024 : undefined))))) : {}),
        ip, handled: false,
      };
      if (user && !impersonator && pathname !== '/api/me/ping' && !pathname.startsWith('/api/admin/monitor')) { recordUserActivity(user, pathname, method); }
      const out = await route.handler(ctx);
      if (!ctx.handled) sendJson(res, 200, out ?? { ok: true });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'روش مجاز نیست');

    if (pathname.startsWith('/uploads/')) {
      // فایل‌های بارگذاری‌شده فقط برای کاربران واردشده؛ بدون اجرای اسکریپت (sandbox)
      const user = loadUser(req).user;
      if (!user) throw new HttpError(401, 'دسترسی غیرمجاز');
      let name;
      try { name = decodeURIComponent(pathname.slice('/uploads/'.length)); } catch { throw new HttpError(400, 'مسیر نامعتبر'); }
      const f = safeJoin(UPLOAD_DIR, name);
      if (!f) throw new HttpError(400, 'مسیر نامعتبر');
      if (!canReadUpload(user,name)) throw new HttpError(404, 'فایل یافت نشد');
      return await serveFile(req, res, f, { download: url.searchParams.get('dl'), sandbox: true, priv: true });
    }

    res.setHeader('Content-Security-Policy', CSP);
    // Only the pinned, public PDF rendering modules use stored gzip assets.
    // The existing authentication and sandbox policies on user uploads remain unchanged.
    if (/^\/vendor\/pdfjs-6\.5\.438\/(?:pdf(?:\.worker)?\.min\.mjs|wasm\/(?:jbig2|openjpeg)_nowasm_fallback\.js)$/.test(pathname)) {
      return await serveFile(req, res, safeJoin(PUBLIC_DIR, pathname + '.gz'), { precompressed: true });
    }
    const file = safeJoin(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
    if (file && path.extname(file)) return await serveFile(req, res, file);
    return await serveFile(req, res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(`[${req.method} ${tag || req.url}]`, e);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'خطای داخلی سرور' : e.message });
    else res.destroy();
  }
}

const server = http.createServer(handle);
server.keepAliveTimeout = 65_000;   // بیشتر از Nginx تا اتصال‌ها زودتر از پروکسی بسته نشوند
server.headersTimeout = 70_000;
server.requestTimeout = 1_800_000;
server.on('clientError', (err, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });

server.listen(PORT, HOST, Number(process.env.ROSHD_BACKLOG || 1024), () => {
  console.log(`پلتفرم رشد نخبه روی http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} اجرا شد (نخ‌های کمکی: ${process.env.UV_THREADPOOL_SIZE})`);
  if (!get('SELECT COUNT(*) n FROM users').n) console.warn('پایگاه داده خالی است؛ برای ساخت داده نمونه دستور «npm run seed» را اجرا کنید.');
  const missingBooks = missingBuiltinBooks();
  if (missingBooks.length) console.warn(`تصاویر کتاب‌های هوش کمپلکس روی دیسک نیست (${missingBooks.join('، ')}). پوشهٔ data/books را روی سرور منتقل کنید (scripts/deploy_vps.py این کار را انجام می‌دهد).`);
});

// ---------- کارهای زمان‌بندی‌شده (همه با try/catch تا خطا سرور را نیندازد) ----------
const safe = (name, fn) => () => { try { return fn(); } catch (e) { console.error(`[${name}]`, e); } };
const timers = [
  setInterval(safe('penalty', () => { const n = runPenaltyJob(); if (n) console.log(`امتیاز منفی خودکار: ${n} مورد`); }), 10 * 60e3),
  setInterval(safe('backup', () => { const b = backupTick(); if (b) console.log(`پشتیبان خودکار: ${b.name}`); }), 60e3),
  setInterval(safe('wal', () => db.exec('PRAGMA wal_checkpoint(PASSIVE)')), 30 * 60e3),
  setInterval(safe('optimize', () => db.exec('PRAGMA optimize')), 6 * 3600e3),
  setInterval(safe('purge', () => purgeBuckets()), 60e3),
  // همگام‌سازی کامل دانش‌آموزان و کلاس‌ها با «کلاس آنلاین» (جبران تغییرات جاافتاده)
  setInterval(() => { if (mirrorEnabled()) syncClasses().catch((e) => console.warn('[classroom-classes]', e.message)); }, 10 * 60e3),
  setInterval(() => { if (classroomEnabled()) fullSync().catch((e) => console.warn('[classroom-sync]', e.message)); }, 6 * 3600e3),
  setInterval(safe('metrics', () => { const s = snapshot({ reset: true }); if (s.event_loop_ms.p99 > 250) console.warn('تأخیر حلقه رویداد بالاست', JSON.stringify(s.event_loop_ms)); }), 60e3),
];
timers.forEach((t) => t.unref());
setTimeout(safe('penalty', () => runPenaltyJob()), 3000).unref();
setTimeout(() => { if (classroomEnabled()) fullSync().then((r) => console.log(`همگام‌سازی کلاس آنلاین: ${r.total} دانش‌آموز (جدید ${r.created}، به‌روز ${r.updated})`)).catch((e) => console.warn('[classroom-sync]', e.message)); }, 60e3).unref();

// ---------- خاموش شدن تمیز و ثبت خطاهای پیش‌بینی‌نشده ----------
let closing = false;
function shutdown(reason, code = 0) {
  if (closing) return;
  closing = true;
  console.log(`خاموش شدن (${reason})…`);
  const done = () => { try { closeDb(); } catch (e) { console.error(e); } process.exit(code); };
  server.close(done);
  server.closeIdleConnections?.();
  setTimeout(() => { server.closeAllConnections?.(); done(); }, 8000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (e) => { console.error('uncaughtException', e); shutdown('خطای پیش‌بینی‌نشده', 1); });
process.on('unhandledRejection', (e) => { console.error('unhandledRejection', e); });
