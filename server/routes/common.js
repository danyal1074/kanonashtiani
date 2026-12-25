import { resolveBookPage } from '../book-pages.js';
import { availableTextbooks } from './textbooks.js';
import fs from 'node:fs';
import path from 'node:path';
import { CURATED_QUESTIONS } from '../self_exam.js';
// مسیرهای مشترک: ورود، پروفایل، اطلاعیه، پیام‌رسان، صفحه عمومی کانون و فروشگاه
import { all, get, run, tx, ROOT, DATA_DIR } from '../db.js';
import { COOKIE, isHttps, serveFile, parseCookies } from '../http.js';
import { fail, hashPasswordAsync, verifyPasswordAsync, needsRehash, signToken, readToken, ymd, jMonthOf, toEnDigits, clampStr, normalizeIranianMobile, normalizeNationalCode, randomCode, saveUpload } from '../util.js';
import { feeStatus, announcementsFor, contactsOf, levelOf, totalPoints } from '../logic.js';
import { saveUserPasswordVault } from '../credentials-vault.js';
import { counselorCanSee, counselorScope } from '../counselor-access.js';
import { canReadStudentReport } from '../record-access.js';
import { unreadGroupsCount, unreadPvCount } from '../group-access.js';
import { recordStudentActivity } from '../activity.js';

// محدودیت تلاش ناموفق ورود: هر (آی‌پی، شناسه) ۸ بار در ۱۰ دقیقه؛ و سقف کلی هر آی‌پی (مدرسه‌ای با ده‌ها دانش‌آموز پشت یک آی‌پی)
const attempts = new Map();
const WINDOW = 10 * 60e3;
const LIMITS = { pair: 8, ip: Number(process.env.ROSHD_LOGIN_IP_LIMIT || 1000) };
function bump(key) { const now = Date.now(); const x = attempts.get(key); attempts.set(key, x && x.until > now ? { ...x, count: x.count + 1 } : { count: 1, until: now + WINDOW }); }
const blocked = (key, max) => { const a = attempts.get(key); return !!a && a.until > Date.now() && a.count >= max; };
function throttle(ip, id) {
  const pair = `${ip}|${id}`, ipKey = `ip|${ip}`;
  if (blocked(pair, LIMITS.pair) || blocked(ipKey, LIMITS.ip)) fail(429, 'تلاش‌های ناموفق زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید');
  return { failed() { bump(pair); bump(ipKey); }, ok() { attempts.delete(pair); } };
}
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k); }, 60e3).unref();

const cookieHeader = (tok, maxAge, req) => `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${req && isHttps(req) ? '; Secure' : ''}`;
export function setSession(ctx, user, extra = {}) {
  const tok = signToken({ uid: user.id, pv: user.pass_hash.slice(-8), ...extra });
  ctx.res.setHeader('Set-Cookie', cookieHeader(tok, 14 * 86400, ctx.req));
}

export function centerOf(id) {
  return get('SELECT id, name, slug, logo, tagline, color, card_number, card_holder, min_daily_study FROM centers WHERE id=?', id);
}

export function studentInfo(id) {
  return get(`SELECT s.*, c.name class_name, u.full_name FROM students s JOIN users u ON u.id=s.user_id LEFT JOIN classes c ON c.id=s.class_id WHERE s.user_id=?`, id);
}

// اطلاعات اختیاری پروفایل که هنوز ثبت نشده‌اند (فقط برای یادآوری؛ هیچ‌چیز اجباری نیست)
const PROFILE_FIELDS = [['school', 'نام مدرسه'], ['birth_date', 'تاریخ تولد'], ['address', 'نشانی'], ['father_name', 'نام پدر'], ['mother_name', 'نام مادر'], ['phone2', 'شماره تماس دوم']];
export const profileMissing = (s) => PROFILE_FIELDS.filter(([k]) => !String(s?.[k] ?? '').trim()).map(([k, label]) => ({ key: k, label }));

export function isBirthday(birth) {
  if (!birth) return false;
  const [, bm, bd] = jMonthOf(birth);
  const [, tm, td] = jMonthOf(ymd());
  return bm === tm && bd === td;
}

export default function register(r) {
  r.post('/api/auth/login', { auth: false }, async (ctx) => {
    const role = ctx.body.role;
    const id = toEnDigits(clampStr(ctx.body.identifier, 64));
    let pw = String(ctx.body.password || '');
    if (!['student', 'teacher', 'manager', 'admin', 'counselor'].includes(role)) fail(400, 'نقش کاربری نامعتبر است');
    if (!id || !pw) fail(400, 'شناسه و رمز عبور را وارد کنید');
    const t = throttle(ctx.ip, id);
    let user;
    const cleanNc = normalizeNationalCode(id);
    user = get(`SELECT * FROM users WHERE role=? AND (national_code=? OR national_code=? OR username=?)`, role, id, cleanNc || id, id);
    // رمز اولیهٔ دانش‌آموز کد ملی است؛ اگر با ارقام فارسی/عربی تایپ شد، با ارقام انگلیسی هم امتحان می‌شود
    let okPw = !!user && !!user.active && await verifyPasswordAsync(pw, user.pass_hash);
    if (!okPw && user?.active) { const en = toEnDigits(pw); if (en !== pw) { okPw = await verifyPasswordAsync(en, user.pass_hash); if (okPw) pw = en; } }
    if (!okPw) {
      t.failed();
      fail(401, 'نام کاربری/کد ملی یا رمز عبور اشتباه است');
    }
    t.ok();
    if (needsRehash(user.pass_hash)) {
      // به‌روزرسانی شرطی: اگر هم‌زمان نشست دیگری همین حساب را ارتقا داد، هش او حفظ می‌شود (وگرنه توکن آن نشست باطل می‌شد)
      const h = await hashPasswordAsync(pw);
      const r = run('UPDATE users SET pass_hash=? WHERE id=? AND pass_hash=?', h, user.id, user.pass_hash);
      user.pass_hash = r.changes ? h : get('SELECT pass_hash FROM users WHERE id=?', user.id).pass_hash;
    }
    setSession(ctx, user);
    if (user.role !== 'admin') saveUserPasswordVault(user.id, pw, user.id);
    return { ok: true, role: user.role };
  });

  r.post('/api/auth/logout', { auth: false, allowLocked: true }, (ctx) => {
    // نشست خروج‌شده باطل می‌شود (کوکی کپی‌شده هم دیگر کار نمی‌کند)
    const p = readToken(parseCookies(ctx.req.headers.cookie)[COOKIE]);
    if (p?.jti) { run('INSERT OR IGNORE INTO revoked_tokens (jti, exp) VALUES (?,?)', p.jti, p.exp); run('DELETE FROM revoked_tokens WHERE exp < ?', Date.now()); }
    ctx.res.setHeader('Set-Cookie', cookieHeader('', 0, ctx.req));
    return { ok: true };
  });

  r.post('/api/auth/stop-impersonate', { allowLocked: true }, (ctx) => {
    if (!ctx.impersonator) fail(400, 'در حالت مشاهده‌به‌جای کاربر نیستید');
    const admin = get('SELECT * FROM users WHERE id=?', ctx.impersonator.id);
    setSession(ctx, admin);
    return { ok: true };
  });

  // انتخاب ظاهر فقط برای حساب جاری مدیر یا معلم؛ اطلاعات آموزشی تغییر نمی‌کند.
  r.put('/api/me/look', { roles: ['manager', 'teacher'], allowLocked: true }, (ctx) => {
    const look = ctx.body.look === 'classic' ? 'classic' : ctx.body.look === 'new' ? 'new' : null;
    if (!look) fail(400, 'ظاهر نامعتبر است');
    run('UPDATE users SET ui_look=? WHERE id=?', look, ctx.user.id);
    return { ok: true, look };
  });
  r.get('/api/me', { allowLocked: true }, (ctx) => {
    const u = ctx.user;
    const out = { user: u, impersonator: ctx.impersonator, center: u.center_id ? centerOf(u.center_id) : null, today: ymd(), must_change_password: !!u.must_change_password };
    if (u.role === 'student') {
      const s = studentInfo(u.id);
      const total = totalPoints(u.id);
      out.student = s ? { grade: s.grade, class_id: s.class_id, class_name: s.class_name, school: s.school, profile_done: true, missing: profileMissing(s), avatar: s.avatar, birthday: isBirthday(s.birth_date), points: total, level: levelOf(total) } : { grade: 7, class_id: null, class_name: null, school: '', avatar: 'sprout', birthday: false, points: total, level: levelOf(total) };
      out.fee = feeStatus(u.id);
    }
    if (u.role === 'parent') out.children = all(`SELECT u.id, u.full_name, s.grade, s.avatar, c.name class_name FROM parent_children pc JOIN users u ON u.id=pc.student_id JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id WHERE pc.parent_id=? ORDER BY s.grade`, u.id);
    out.unseen = u.role === 'manager' || u.role === 'admin' ? [] : announcementsFor(u).filter((a) => !a.seen_at).reverse();
    const directUnread = get('SELECT COUNT(*) n FROM messages WHERE to_id=? AND read_at IS NULL', u.id).n;
    out.unread_direct = directUnread;
    out.unread_groups = unreadGroupsCount(u);
    out.unread_pv = unreadPvCount(u);
    out.unread = directUnread + out.unread_groups + out.unread_pv;
    if (['student', 'teacher', 'manager', 'admin'].includes(u.role)) out.textbooks_enabled = availableTextbooks(u).length > 0;
    // معلم بدون انتخاب قبلی، همان ظاهر فانتزی فعلی را می‌بیند.
    if (['manager', 'teacher'].includes(u.role)) {
      const saved = get('SELECT ui_look FROM users WHERE id=?', u.id)?.ui_look;
      out.ui_look = ['classic', 'new'].includes(saved) ? saved : u.role === 'teacher' ? 'classic' : 'new';
    }
    out.is_counselor = Boolean(u.is_counselor);
    out.counselor_section = u.counselor_section || '';
    try { out.counselor_grades = JSON.parse(u.counselor_grades_json || '[]'); } catch { out.counselor_grades = []; }
    if (u.role === 'counselor' || u.is_counselor) out.counselor_class_ids = counselorScope(u).classes;
    return out;
  });

  r.post('/api/me/ping', { allowLocked: true }, (ctx) => {
    if (ctx.user?.role === 'student' && !ctx.impersonator) {
      recordStudentActivity(ctx.user, clampStr(ctx.body?.page || '/home', 80), { force: true });
    }
    return { ok: true };
  });

  r.post('/api/me/password', { allowLocked: true }, async (ctx) => {
    const { current, next } = ctx.body;
    const row = get('SELECT pass_hash, national_code FROM users WHERE id=?', ctx.user.id);
    if (!(await verifyPasswordAsync(current || '', row.pass_hash))) fail(400, 'رمز فعلی اشتباه است');
    if (!next || String(next).length < 6) fail(400, 'رمز جدید باید حداقل ۶ کاراکتر باشد');
    if (ctx.user.must_change_password && row.national_code && toEnDigits(String(next)) === row.national_code) fail(400, 'رمز جدید نباید با رمز اولیه یکسان باشد');
    const h = await hashPasswordAsync(next);
    run('UPDATE users SET pass_hash=?, must_change_password=0 WHERE id=?', h, ctx.user.id); if (ctx.user) ctx.user.must_change_password = 0;
    setSession(ctx, { id: ctx.user.id, pass_hash: h });
    return { ok: true };
  });

  r.put('/api/me/avatar', { roles: ['student'] }, (ctx) => {
    let av;
    if (ctx.body.file) {
      const data = ctx.body.file.data;
      if (typeof data !== 'string' || data.length > 3 * 1024 * 1024) fail(400, 'حجم عکس حداکثر ۲ مگابایت است');
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
      if (!match) fail(400, 'فقط عکس PNG، JPG یا WebP مجاز است');
      const bytes = Buffer.from(match[2], 'base64');
      const valid = match[1] === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
        : match[1] === 'jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      if (!valid) fail(400, 'محتوای عکس معتبر نیست');
      av = '/uploads/' + saveUpload(ctx.body.file, 2);
    } else {
      av = clampStr(ctx.body.avatar, 32);
      const allowed = ['sprout','star','zap','flame','compass','bulb','flask','book','trophy','target','heart','globe','calculator','languages','gamepad','award'];
      if (!allowed.includes(av)) fail(400, 'آواتار نامعتبر');
    }
    run('UPDATE students SET avatar=? WHERE user_id=?', av, ctx.user.id);
    return { ok: true };
  });

  // ---------- اطلاعیه‌ها ----------
  r.get('/api/announcements', { allowLocked: true }, (ctx) => announcementsFor(ctx.user));
  r.post('/api/announcements/:id/seen', { allowLocked: true }, (ctx) => {
    const a = announcementsFor(ctx.user).find((x) => x.id === Number(ctx.params.id));
    if (!a) fail(404, 'اطلاعیه یافت نشد');
    run('INSERT OR IGNORE INTO announcement_views (announcement_id, user_id) VALUES (?,?)', a.id, ctx.user.id);
    return { ok: true };
  });

  // ---------- پیام‌رسان داخلی امن ----------
  r.get('/api/messages/contacts', {}, (ctx) => {
    const contacts = contactsOf(ctx.user);
    const last = all(`SELECT CASE WHEN from_id=? THEN to_id ELSE from_id END other, MAX(id) mid FROM messages WHERE from_id=? OR to_id=? GROUP BY other`, ctx.user.id, ctx.user.id, ctx.user.id);
    const lastMap = Object.fromEntries(last.map((l) => [l.other, get('SELECT body, created_at, from_id FROM messages WHERE id=?', l.mid)]));
    const unread = Object.fromEntries(all('SELECT from_id, COUNT(*) n FROM messages WHERE to_id=? AND read_at IS NULL GROUP BY from_id', ctx.user.id).map((x) => [x.from_id, x.n]));
    return contacts.map((c) => ({ ...c, last: lastMap[c.id] || null, unread: unread[c.id] || 0 }))
      .sort((a, b) => (b.last?.created_at || '').localeCompare(a.last?.created_at || ''));
  });
  r.get('/api/messages/:uid', {}, (ctx) => {
    const other = Number(ctx.params.uid);
    if (!contactsOf(ctx.user).some((c) => c.id === other)) fail(403, 'امکان گفت‌وگو با این کاربر وجود ندارد');
    run('UPDATE messages SET read_at=datetime(\'now\') WHERE to_id=? AND from_id=? AND read_at IS NULL', ctx.user.id, other);
    return all(`SELECT id, from_id, body, created_at, read_at FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 200`, ctx.user.id, other, other, ctx.user.id).reverse();
  });
  r.post('/api/messages', {}, (ctx) => {
    const to = Number(ctx.body.to);
    const body = clampStr(ctx.body.body, 2000);
    if (!body) fail(400, 'متن پیام خالی است');
    if (!contactsOf(ctx.user).some((c) => c.id === to)) fail(403, 'امکان ارسال پیام به این کاربر وجود ندارد');
    const res = run('INSERT INTO messages (center_id, from_id, to_id, body) VALUES (?,?,?,?)', ctx.user.center_id, ctx.user.id, to, body);
    return get('SELECT id, from_id, body, created_at, read_at FROM messages WHERE id=?', res.lastInsertRowid);
  });

  // ---------- صفحه عمومی کانون و فروشگاه ----------
  // حالت نمایشی: نمونهٔ دمو با داده‌های ساختگی؛ نسخهٔ واقعی false است
  r.get('/api/public/mode', { auth: false }, () => ({ demo: process.env.ROSHD_DEMO === '1' }));
  r.get('/api/public/centers', { auth: false }, () => all('SELECT name, slug, logo, tagline, color FROM centers ORDER BY id'));
  r.get('/api/public/center/:slug', { auth: false }, (ctx) => {
    const c = get('SELECT id, name, slug, logo, tagline, about, color FROM centers WHERE slug=?', ctx.params.slug);
    if (!c) fail(404, 'کانون یافت نشد');
    const stats = {
      students: get(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='student' AND active=1`, c.id).n,
      teachers: get(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='teacher' AND active=1`, c.id).n,
      products: get('SELECT COUNT(*) n FROM products WHERE center_id=? AND active=1', c.id).n,
    };
    const products = all('SELECT id, title, kind, grade, description, price, discount_percent, cover, color FROM products WHERE center_id=? AND active=1 ORDER BY id', c.id);
    return { center: c, stats, products };
  });
  r.get('/api/public/product/:id', { auth: false }, (ctx) => {
    const p = get('SELECT p.id, p.center_id, p.title, p.kind, p.grade, p.description, p.details, p.price, p.discount_percent, p.cover, p.color, c.slug, c.name center_name FROM products p JOIN centers c ON c.id=p.center_id WHERE p.id=? AND p.active=1', Number(ctx.params.id));
    if (!p) fail(404, 'محصول یافت نشد');
    p.related = all('SELECT id, title, kind, price, discount_percent, cover, color FROM products WHERE center_id=? AND id<>? AND active=1 LIMIT 3', p.center_id, p.id);
    return p;
  });

  function priceCart(centerId, items, code) {
    if (!Array.isArray(items) || !items.length) fail(400, 'سبد خرید خالی است');
    const lines = items.slice(0, 50).map((it) => {
      const p = get('SELECT id, title, price, discount_percent, kind, cover, download_url FROM products WHERE id=? AND center_id=? AND active=1', Number(it.id), centerId);
      if (!p) fail(400, 'یکی از محصولات سبد دیگر موجود نیست');
      const qty = Math.max(1, Math.min(10, Number(it.qty) || 1));
      const unit = Math.round(p.price * (100 - p.discount_percent) / 100);
      return { id: p.id, title: p.title, kind: p.kind, cover: p.cover, qty, unit, total: unit * qty, download_url: p.download_url };
    });
    const subtotal = lines.reduce((s, l) => s + l.total, 0);
    let percent = 0;
    if (code) {
      const dc = get('SELECT percent FROM discount_codes WHERE center_id=? AND code=? AND active=1', centerId, clampStr(code, 30).toUpperCase());
      if (!dc) fail(400, 'کد تخفیف معتبر نیست');
      percent = dc.percent;
    }
    const discount = Math.round(subtotal * percent / 100);
    return { lines, subtotal, percent, discount, total: subtotal - discount };
  }
  r.post('/api/shop/quote', { roles: ['student', 'parent'] }, (ctx) => priceCart(ctx.user.center_id, ctx.body.items, ctx.body.code));
  r.post('/api/shop/checkout', { roles: ['student', 'parent'] }, (ctx) => {
    const q = priceCart(ctx.user.center_id, ctx.body.items, ctx.body.code);
    // درگاه پرداخت شبیه‌سازی‌شده: پرداخت موفق و صدور کد پیگیری
    const tracking = 'RSH-' + randomCode(8);
    tx(() => {
      run('INSERT INTO orders (center_id, user_id, items, subtotal, discount, total, code, tracking_code) VALUES (?,?,?,?,?,?,?,?)',
        ctx.user.center_id, ctx.user.id, JSON.stringify(q.lines), q.subtotal, q.discount, q.total, ctx.body.code ? String(ctx.body.code).toUpperCase() : null, tracking);
      if (q.total > 0) run(`INSERT INTO transactions (center_id, type, amount, title, category, date, ref) VALUES (?,?,?,?,?,?,?)`,
        ctx.user.center_id, 'income', q.total, `فروش فروشگاه - ${ctx.user.full_name}`, 'فروشگاه', ymd(), tracking);
    });
    return { ok: true, tracking_code: tracking, ...q };
  });
  r.get('/api/shop/orders', { roles: ['student', 'parent'] }, (ctx) =>
    all('SELECT id, items, total, discount, tracking_code, created_at FROM orders WHERE user_id=? ORDER BY id DESC', ctx.user.id).map((o) => ({ ...o, items: JSON.parse(o.items) })));

  // ---------- بانک کتاب‌ها و آزمون‌های هوش (Option 2) ----------
  const BOOK_ROLES = ['teacher', 'manager', 'admin'];
  r.get('/api/exam-books', { roles: BOOK_ROLES }, (ctx) => {
    if (ctx.user.role === 'admin') {
      return all('SELECT * FROM exam_books ORDER BY is_custom ASC, id ASC');
    }
    return all('SELECT * FROM exam_books WHERE center_id=? OR center_id IS NULL ORDER BY is_custom ASC, id ASC', ctx.user.center_id);
  });

  r.get('/api/exam-books/:id/topics', { roles: BOOK_ROLES }, (ctx) => {
    const id = ctx.params.id;
    const book = ctx.user.role === 'admin'
      ? get('SELECT * FROM exam_books WHERE id=?', id)
      : get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', id, ctx.user.center_id);
    if (!book) fail(404, 'کتاب آزمون یافت نشد');

    if (id === 'hoosh_6') {
      const p = path.join(ROOT, 'server', 'data', 'hoosh_topics.json');
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    } else if (id === 'hoosh_8_9') {
      const p = path.join(ROOT, 'server', 'data', 'hoosh_topics_8_9.json');
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
    if (book.topics_json) {
      try { return JSON.parse(book.topics_json); } catch { /* */ }
    }
    const count = book.topics_count || 10;
    const sample = [];
    for (let i = 1; i <= count; i++) {
      sample.push({
        id: i,
        title: `مبحث ${i}: فصل آزمون تحلیلی`,
        sectionId: 1,
        sectionTitle: 'سؤالات استخراج‌شده کتاب',
        chapterId: 1,
        chapterTitle: 'بخش تمرینات و آزمون‌ها',
        bookStartPage: i * 2,
        bookEndPage: i * 2 + 1,
        pageCount: 2
      });
    }
    return sample;
  });

  r.get('/api/exam-books/:id/pages/:n', { roles: BOOK_ROLES }, async (ctx) => {
    const id = ctx.params.id;
    const book = ctx.user.role === 'admin'
      ? get('SELECT * FROM exam_books WHERE id=?', id)
      : get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', id, ctx.user.center_id);
    if (!book) fail(404, 'کتاب آزمون یافت نشد');

    const n = Number(ctx.params.n);
    if (!Number.isInteger(n) || n < 1 || (book.pages_count && n > book.pages_count)) {
      fail(400, 'شماره صفحه نامعتبر است');
    }

    const pageFile = resolveBookPage(id, n);
    if (!pageFile) {
      fail(404, 'صفحه مورد نظر یافت نشد');
    }

    ctx.handled = true;
    return await serveFile(ctx.req, ctx.res, pageFile, { priv: true });
  });

  // ---------- مشاور تحصیلی کانون (Option 3) ----------
  r.get('/api/counselor', { allowLocked: true }, (ctx) => {
    const candidates = all(`SELECT id, full_name, role,center_id,is_counselor,counselor_grades_json FROM users WHERE center_id=? AND (role IN ('counselor','manager') OR (role='teacher' AND is_counselor=1)) AND active=1 ORDER BY CASE role WHEN 'counselor' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END,id`,ctx.user.center_id);
    const student = ctx.user.role === 'student' ? get('SELECT s.*,u.center_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=?',ctx.user.id) : null;
    const c = candidates.find(c => c.role === 'manager' || !student || counselorCanSee(c,student));
    if (!c) return { id: null };
    return {
      id: c.id,
      full_name: c.full_name,
      role: 'counselor',
      can_request_session: c.role === 'counselor' || c.is_counselor === 1,
      title: 'مشاور ارشد تحصیلی و استعدادپروری',
      bio: 'پاسخگوی سوالات آموزشی، تحلیل آزمون‌های برپا، هدایت تحصیلی و حل چالش‌های یادگیری شما',
      center_id: ctx.user.center_id
    };
  });
  r.get('/api/counselor/quick-chips', { allowLocked: true }, () => [
    { id: 1, label: 'برنامه‌ریزی برای آزمون برپا', prompt: 'سلام استاد، لطفاً برای برنامه‌ریزی آزمون جامع مرحله بعد راهنمایی‌ام کنید.' },
    { id: 2, label: 'روش مطالعه و تست‌زنی هوش', prompt: 'سلام، برای مباحث هوش تحلیلی و کلامی چه روش تمرین و تست‌زنی را پیشنهاد می‌کنید؟' },
    { id: 3, label: 'افت نمرات مستمر و بی‌انگیزگی', prompt: 'استاد، اخیراً احساس خستگی و افت نمره در کلاس‌ها دارم، چطور انگیزه پیدا کنم؟' },
    { id: 4, label: 'درخواست مشاوره آنلاین / تلفنی', prompt: 'سلام و احترام، مایل هستم یک جلسه مشاوره تحصیلی برای بررسی روند پیشرفت داشته باشم.' }
  ]);

  // ---------- کارنامه رسمی آزمون جامع «طرح برپا» (Option 9) ----------
  r.get('/api/barpa-exams/reports', { allowLocked: true }, (ctx) => {
    let rows;
    const cols = 'id, center_id, exam_id, exam_title, grade, student_id, candidate_code, student_name, school_name, total_attendees, overall_traz, overall_rank_all, overall_rank_center, overall_percentage, overall_correct, overall_wrong, overall_unanswered, total_questions, subjects_json, categories_json, created_at';
    if (ctx.user.role === 'student') {
      rows = all(`SELECT ${cols} FROM comprehensive_exam_reports WHERE student_id=? ORDER BY id DESC`, ctx.user.id);
    } else if (ctx.user.role === 'parent') {
      const children = all('SELECT student_id FROM parent_children WHERE parent_id=?', ctx.user.id).map((x) => x.student_id);
      if (!children.length) return [];
      rows = all(`SELECT ${cols} FROM comprehensive_exam_reports WHERE student_id IN (${children.map(() => '?').join(',')}) ORDER BY id DESC`, ...children);
    } else if (ctx.user.role === 'admin') {
      rows = all(`SELECT r.id, r.center_id, r.exam_id, r.exam_title, r.grade, r.student_id, r.candidate_code, u.full_name student_name, r.school_name, r.total_attendees, r.overall_traz, r.overall_rank_all, r.overall_rank_center, r.overall_percentage, r.overall_correct, r.overall_wrong, r.overall_unanswered, r.total_questions, r.subjects_json, r.categories_json, r.created_at, u.mobile FROM comprehensive_exam_reports r JOIN users u ON u.id=r.student_id ORDER BY r.overall_traz DESC`);
    } else {
      // teacher and manager: only their center
      rows = all(`SELECT r.id, r.center_id, r.exam_id, r.exam_title, r.grade, r.student_id, r.candidate_code, u.full_name student_name, r.school_name, r.total_attendees, r.overall_traz, r.overall_rank_all, r.overall_rank_center, r.overall_percentage, r.overall_correct, r.overall_wrong, r.overall_unanswered, r.total_questions, r.subjects_json, r.categories_json, r.created_at, u.mobile FROM comprehensive_exam_reports r JOIN users u ON u.id=r.student_id WHERE r.center_id=? ORDER BY r.overall_traz DESC`, ctx.user.center_id);
    }
    return rows.filter(r=>canReadStudentReport(ctx.user,r.student_id)).map((r) => ({
      ...r,
      subjects: JSON.parse(r.subjects_json || '[]'),
      categories: JSON.parse(r.categories_json || '[]')
    }));
  });

  r.get('/api/barpa-exams/reports/:id', { allowLocked: true }, (ctx) => {
    const row = get('SELECT * FROM comprehensive_exam_reports WHERE id=?', Number(ctx.params.id));
    if (!row) fail(404, 'کارنامه آزمون جامع یافت نشد');
    if (!canReadStudentReport(ctx.user,row.student_id)) fail(403, 'دسترسی غیرمجاز به این کارنامه');
    if (ctx.user.role === 'student' && row.student_id !== ctx.user.id) {
      fail(403, 'دسترسی غیرمجاز به این کارنامه');
    }
    if (ctx.user.role === 'parent') {
      const allowed = all('SELECT student_id FROM parent_children WHERE parent_id=?', ctx.user.id).map((x) => x.student_id);
      if (!allowed.includes(row.student_id)) fail(403, 'دسترسی غیرمجاز به کارنامه');
    }
    if (ctx.user.role === 'teacher' || ctx.user.role === 'manager' || ctx.user.role === 'counselor') {
      if (row.center_id !== ctx.user.center_id) fail(403, 'دسترسی غیرمجاز به این کارنامه');
    }
    return {
      ...row,
      subjects: JSON.parse(row.subjects_json || '[]'),
      categories: JSON.parse(row.categories_json || '[]'),
      answers: JSON.parse(row.answers_json || '[]')
    };
  });

  // ---------- پشتیبانی آنلاین (چت زنده و اسکرین‌شات برای همه نقش‌ها) ----------
  try {
    run(`CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      center_id INTEGER,
      user_name TEXT NOT NULL DEFAULT '',
      user_role TEXT NOT NULL DEFAULT '',
      user_grade INTEGER,
      user_class TEXT NOT NULL DEFAULT '',
      page_url TEXT NOT NULL DEFAULT '',
      page_title TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'bug',
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      attachment_url TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      admin_note TEXT NOT NULL DEFAULT '',
      resolved_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    for (const col of [
      'ALTER TABLE support_tickets ADD COLUMN user_grade INTEGER',
      "ALTER TABLE support_tickets ADD COLUMN user_class TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE support_tickets ADD COLUMN attachment_url TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE support_tickets ADD COLUMN attachment_name TEXT NOT NULL DEFAULT ''",
    ]) { try { run(col); } catch {} }
    run(`CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL DEFAULT '',
      sender_role TEXT NOT NULL DEFAULT '',
      is_staff INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL DEFAULT '',
      attachment_url TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    run('CREATE INDEX IF NOT EXISTS ix_support_msg_ticket ON support_messages(ticket_id, id ASC)');
  } catch {}

  r.post('/api/support/tickets', { allowLocked: true }, (ctx) => {
    const title = String(ctx.body?.title || '').trim();
    const description = String(ctx.body?.description || '').trim();
    if (!title || title.length < 3) fail(400, 'عنوان مشکل را حداقل با ۳ کاراکتر وارد کنید');
    if (!description || description.length < 3) fail(400, 'توضیحات مشکل را حداقل با ۳ کاراکتر وارد کنید');
    const allowedCats = new Set(['bug', 'ui', 'access', 'question', 'other']);
    const category = allowedCats.has(ctx.body?.category) ? ctx.body.category : 'bug';
    const pageUrl = String(ctx.body?.page_url || '').slice(0, 300);
    const pageTitle = String(ctx.body?.page_title || '').slice(0, 200);
    let attachmentUrl = '';
    let attachmentName = '';
    if (ctx.body?.file?.data) {
      const saved = saveUpload(ctx.body.file, 8);
      if (saved) {
        attachmentUrl = `/uploads/${saved}`;
        attachmentName = String(ctx.body.file.name || 'screenshot.png').slice(0, 120);
      }
    }
    let userGrade = null;
    let userClass = '';
    if (ctx.user.role === 'student') {
      const st = get('SELECT s.grade, c.name AS class_name FROM students s LEFT JOIN classes c ON c.id=s.class_id WHERE s.user_id=?', ctx.user.id);
      if (st) {
        userGrade = st.grade ?? null;
        userClass = st.class_name || '';
      }
    }
    const userName = ctx.user.full_name || ctx.user.username || '';
    const res = run(
      `INSERT INTO support_tickets (user_id, center_id, user_name, user_role, user_grade, user_class, page_url, page_title, category, title, description, attachment_url, attachment_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.user.id,
      ctx.user.center_id || null,
      userName,
      ctx.user.role || '',
      userGrade,
      userClass,
      pageUrl,
      pageTitle,
      category,
      title.slice(0, 160),
      description.slice(0, 2000),
      attachmentUrl,
      attachmentName
    );
    const ticketId = res.lastInsertRowid;
    run(
      `INSERT INTO support_messages (ticket_id, sender_id, sender_name, sender_role, is_staff, body, attachment_url, attachment_name)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
      ticketId, ctx.user.id, userName, ctx.user.role || '', description.slice(0, 2000), attachmentUrl, attachmentName
    );
    const ticket = get('SELECT * FROM support_tickets WHERE id=?', ticketId);
    return { ok: true, ticket };
  });

  r.get('/api/support/my-tickets', { allowLocked: true }, (ctx) => {
    const items = all(
      `SELECT st.id, st.title, st.description, st.category, st.status, st.admin_note,
              st.page_url, st.page_title, st.attachment_url, st.attachment_name, st.created_at, st.updated_at,
              (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = st.id) AS messages_count,
              (SELECT m.body FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_message,
              (SELECT m.is_staff FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_sender_is_staff
       FROM support_tickets st
       WHERE st.user_id=?
       ORDER BY st.updated_at DESC, st.id DESC
       LIMIT 40`,
      ctx.user.id
    );
    return { items };
  });

  r.get('/api/support/tickets/:id/messages', { allowLocked: true }, (ctx) => {
    const id = Number(ctx.params.id);
    const ticket = get('SELECT * FROM support_tickets WHERE id=?', id);
    if (!ticket) fail(404, 'گفتگوی پشتیبانی یافت نشد');
    if (ticket.user_id !== ctx.user.id && ctx.user.role !== 'admin') fail(403, 'دسترسی غیرمجاز');
    let messages = all('SELECT * FROM support_messages WHERE ticket_id=? ORDER BY id ASC', id);
    if (!messages.length) {
      messages = [{
        id: 0, ticket_id: id, sender_id: ticket.user_id, sender_name: ticket.user_name,
        sender_role: ticket.user_role, is_staff: 0, body: ticket.description,
        attachment_url: ticket.attachment_url || '', attachment_name: ticket.attachment_name || '',
        created_at: ticket.created_at
      }];
      if (ticket.admin_note) {
        messages.push({
          id: 1, ticket_id: id, sender_id: 0, sender_name: 'پشتیبانی سامانه',
          sender_role: 'admin', is_staff: 1, body: ticket.admin_note,
          attachment_url: '', attachment_name: '', created_at: ticket.updated_at
        });
      }
    }
    return { ticket, messages };
  });

  r.post('/api/support/tickets/:id/messages', { allowLocked: true }, (ctx) => {
    const id = Number(ctx.params.id);
    const ticket = get('SELECT * FROM support_tickets WHERE id=?', id);
    if (!ticket) fail(404, 'گفتگوی پشتیبانی یافت نشد');
    if (ticket.user_id !== ctx.user.id && ctx.user.role !== 'admin') fail(403, 'دسترسی غیرمجاز');
    const body = String(ctx.body?.body || '').trim();
    let attachmentUrl = '';
    let attachmentName = '';
    if (ctx.body?.file?.data) {
      const saved = saveUpload(ctx.body.file, 8);
      if (saved) {
        attachmentUrl = `/uploads/${saved}`;
        attachmentName = String(ctx.body.file.name || 'screenshot.png').slice(0, 120);
      }
    }
    if (!body && !attachmentUrl) fail(400, 'متن پیام یا اسکرین‌شات را وارد کنید');
    const isStaff = ctx.user.role === 'admin' ? 1 : 0;
    const senderName = isStaff ? (ctx.user.full_name || 'پشتیبانی سامانه') : (ctx.user.full_name || ctx.user.username || '');
    const res = run(
      `INSERT INTO support_messages (ticket_id, sender_id, sender_name, sender_role, is_staff, body, attachment_url, attachment_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id, ctx.user.id, senderName, ctx.user.role || '', isStaff, body.slice(0, 2000), attachmentUrl, attachmentName
    );
    const nextStatus = (!isStaff && ticket.status === 'resolved') ? 'open' : ticket.status;
    run("UPDATE support_tickets SET status=?, updated_at=datetime('now') WHERE id=?", nextStatus, id);
    return { ok: true, message: get('SELECT * FROM support_messages WHERE id=?', res.lastInsertRowid) };
  });
}
