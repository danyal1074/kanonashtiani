// پنل مدیر سامانه (کنترل کامل): کانون، کاربران و ورود به پنل همه نقش‌ها، مانیتورینگ زنده، لاگ ممیزی، اعلان و پیامک، تنظیمات، فایل‌ها و پشتیبان‌گیری
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { all, get, run, tx, DB_PATH, DATA_DIR, UPLOAD_DIR, closeDb, openDb, migrate, migrations } from '../db.js';
import { fail, hashPassword, clampStr, toEnDigits, normalizeIranianMobile, normalizeNationalCode, isValidNationalCode, parseBirthDate, saveUpload } from '../util.js';
import { setSession } from './common.js';
import { makeBackup, pruneBackups, BACKUP_DIR } from '../backup.js';
import { addPoints, totalPoints } from '../logic.js';
import { getPointRulesMeta, savePointRules, syncAllBarpaPoints } from '../point-rules.js';
import { snapshot } from '../metrics.js';
import { staticCacheStats } from '../http.js';
import { adminActivityStats } from '../activity.js';
import { saveUserPasswordVault, getUserKnownPassword } from '../credentials-vault.js';
import { classroomEnabled, classroomCall, ClassroomError } from '../classroom.js';
import { ensureOnlineTable, listOnlineClasses, listAllOnlineClasses, createOnlineClass, archiveOnlineClass, pushOnlineClass } from '../online-classes.js';

const A = { roles: ['admin'] };
export { makeBackup };

let auditReady = false;
function ensureAuditTable() {
  if (auditReady) return;
  run(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      details TEXT,
      ip TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
  run('CREATE INDEX IF NOT EXISTS ix_audit_created ON admin_audit_logs(created_at DESC)');
  auditReady = true;
}

function logAudit(ctx, action, targetType = null, targetId = null, details = '') {
  try {
    ensureAuditTable();
    run(
      'INSERT INTO admin_audit_logs (actor_id, action, target_type, target_id, details, ip) VALUES (?,?,?,?,?,?)',
      ctx.user?.id || null,
      String(action),
      targetType,
      targetId != null ? Number(targetId) : null,
      String(details || '').slice(0, 500),
      ctx.ip || ''
    );
  } catch { /* لاگ ممیزی نباید مانع عملیات شود */ }
}

let userColsCache = null;
function userHasCol(col) {
  if (!userColsCache) {
    userColsCache = new Set(all('PRAGMA table_info(users)').map((c) => c.name));
  }
  return userColsCache.has(col);
}

function safeCount(sql, ...params) {
  try { return Number(get(sql, ...params)?.n || 0); } catch { return 0; }
}

function uploadStats() {
  let count = 0;
  let size = 0;
  const files = [];
  try {
    if (fs.existsSync(UPLOAD_DIR)) {
      for (const name of fs.readdirSync(UPLOAD_DIR)) {
        const full = path.join(UPLOAD_DIR, name);
        try {
          const st = fs.statSync(full);
          if (!st.isFile()) continue;
          count++;
          size += st.size;
          files.push({ name, size: st.size, mtime: st.mtimeMs });
        } catch {}
      }
    }
  } catch {}
  return { count, size, files };
}

function collectReferencedUploads() {
  const refs = new Set();
  const addRef = (v) => {
    if (!v || typeof v !== 'string') return;
    const m = v.match(/\/uploads\/([^/?#\s"']+)/);
    if (m) refs.add(path.basename(m[1]));
    else if (!v.includes('/') && /\.[a-z0-9]{2,5}$/i.test(v)) refs.add(path.basename(v));
  };
  const queries = [
    ['SELECT receipt_path v FROM payments WHERE receipt_path IS NOT NULL'],
    ['SELECT avatar v FROM students WHERE avatar IS NOT NULL'],
    ['SELECT url v FROM materials WHERE url IS NOT NULL'],
    ['SELECT file_path v FROM submissions WHERE file_path IS NOT NULL'],
    ['SELECT file_path v FROM homework_uploads WHERE file_path IS NOT NULL'],
    ['SELECT file_path v FROM attendance_excuses WHERE file_path IS NOT NULL'],
    ['SELECT attachment_url v FROM chat_group_messages WHERE attachment_url IS NOT NULL'],
    ['SELECT attachment_url v FROM chat_pv_messages WHERE attachment_url IS NOT NULL'],
    ['SELECT logo v FROM centers WHERE logo IS NOT NULL'],
  ];
  for (const [sql] of queries) {
    try {
      for (const row of all(sql)) addRef(row.v);
    } catch {}
  }
  return refs;
}

export default function register(r) {
  r.get('/api/admin/overview', A, () => {
    const cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    let activity = null;
    try { activity = adminActivityStats(cid); } catch {}
    const up = uploadStats();
    return {
      centers: all(`SELECT c.id, c.name, c.slug, c.logo, c.color, c.tagline, c.created_at,
        (SELECT COUNT(*) FROM users u WHERE u.center_id=c.id AND u.role='student' AND u.active=1) students,
        (SELECT COUNT(*) FROM users u WHERE u.center_id=c.id AND u.role='teacher' AND u.active=1) teachers,
        (SELECT COUNT(*) FROM users u WHERE u.center_id=c.id AND (u.role='counselor' OR u.is_counselor=1) AND u.active=1) counselors,
        (SELECT full_name FROM users u WHERE u.center_id=c.id AND u.role='manager' LIMIT 1) manager
        FROM centers c ORDER BY c.id`),
      totals: get(`SELECT
        (SELECT COUNT(*) FROM users) users,
        (SELECT COUNT(*) FROM users WHERE role='student' AND active=1) students,
        (SELECT COUNT(*) FROM users WHERE role='teacher' AND active=1) teachers,
        (SELECT COUNT(*) FROM users WHERE (role='counselor' OR is_counselor=1) AND active=1) counselors,
        (SELECT COUNT(*) FROM users WHERE role='manager' AND active=1) managers,
        (SELECT COUNT(*) FROM exam_results) results,
        (SELECT COUNT(*) FROM pomodoros) pomodoros,
        (SELECT COUNT(*) FROM messages) messages`),
      activity,
      dbSize: fs.statSync(DB_PATH).size,
      uploadsSize: up.size,
      uploadsCount: up.count,
      backups: fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().reverse().slice(0, 15)
        .map((f) => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size })) : [],
    };
  });

  r.post('/api/admin/centers', A, (ctx) => {
    if (get('SELECT 1 FROM centers LIMIT 1')) fail(403, 'این سامانه اختصاصی کانون آشتیانی است و کانون دیگری ساخته نمی‌شود');
    const b = ctx.body, name = clampStr(b.name, 100), slug = clampStr(b.slug, 40).toLowerCase();
    const mUser = toEnDigits(clampStr(b.manager_username, 40)).toLowerCase();
    if (!name || !/^[a-z0-9-]{3,40}$/.test(slug)) fail(400, 'نام کانون و شناسه لاتین (slug) لازم است');
    if (!/^[a-z0-9_.]{3,40}$/.test(mUser) || !b.manager_password || String(b.manager_password).length < 6) fail(400, 'نام کاربری و رمز (حداقل ۶) مدیر لازم است');
    if (get('SELECT 1 FROM centers WHERE slug=?', slug)) fail(400, 'این شناسه تکراری است');
    if (get(`SELECT 1 FROM users WHERE role='manager' AND username=?`, mUser)) fail(400, 'نام کاربری مدیر تکراری است');
    tx(() => {
      const c = run('INSERT INTO centers (name, slug, tagline, color, logo) VALUES (?,?,?,?,?)', name, slug, clampStr(b.tagline, 150), /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#7c3aed', clampStr(b.logo, 8) || '🌟');
      const cid = Number(c.lastInsertRowid);
      run(`INSERT INTO users (center_id, role, username, pass_hash, full_name) VALUES (?,?,?,?,?)`, cid, 'manager', mUser, hashPassword(b.manager_password), clampStr(b.manager_name, 80) || 'مدیر کانون');
      const classIns = [4, 5, 6, 7, 8, 9];
      for (const g of classIns) run('INSERT INTO classes (center_id, grade, name) VALUES (?,?,?)', cid, g, 'الف');
    });
    return { ok: true };
  });

  r.put('/api/admin/centers/:id', A, (ctx) => {
    const b = ctx.body;
    run('UPDATE centers SET name=COALESCE(?,name), tagline=COALESCE(?,tagline), color=COALESCE(?,color), logo=COALESCE(?,logo) WHERE id=?',
      clampStr(b.name, 100) || null, b.tagline != null ? clampStr(b.tagline, 150) : null, /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : null, b.logo ? clampStr(b.logo, 200000) : null, Number(ctx.params.id));
    logAudit(ctx, 'center.update', 'center', ctx.params.id, `ویرایش کانون: ${b.name || ''}`);
    return { ok: true };
  });

  // آمار کلی واقعی هر کانون
  r.get('/api/admin/stats', A, () => all('SELECT id, name, slug FROM centers ORDER BY id').map((c) => {
    const n = (sql, ...p) => safeCount(sql, c.id, ...p);
    const byGrade = all(`SELECT s.grade, COUNT(*) n FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.role='student' AND u.active=1 GROUP BY s.grade ORDER BY s.grade`, c.id);
    const att = get(`SELECT COUNT(*) total, SUM(a.status='present') present FROM attendance a JOIN classes cl ON cl.id=a.class_id WHERE cl.center_id=?`, c.id);
    return {
      ...c,
      students: n(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='student' AND active=1`),
      teachers: n(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='teacher' AND active=1`),
      counselors: n(`SELECT COUNT(*) n FROM users WHERE center_id=? AND (role='counselor' OR is_counselor=1) AND active=1`),
      parents: n(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='parent' AND active=1`),
      managers: n(`SELECT COUNT(*) n FROM users WHERE center_id=? AND role='manager' AND active=1`),
      classes: n('SELECT COUNT(*) n FROM classes WHERE center_id=?'),
      byGrade,
      payments: {
        approved: get(`SELECT COUNT(*) n, COALESCE(SUM(p.amount),0) sum FROM payments p JOIN users u ON u.id=p.student_id WHERE u.center_id=? AND p.status='approved'`, c.id),
        pending: n(`SELECT COUNT(*) n FROM payments p JOIN users u ON u.id=p.student_id WHERE u.center_id=? AND p.status='pending'`),
      },
      balance: n(`SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END),0) n FROM transactions WHERE center_id=?`),
      exams: n('SELECT COUNT(*) n FROM exams WHERE center_id=?'),
      questions: safeCount('SELECT COUNT(*) n FROM questions WHERE center_id=?', c.id),
      textbooks: safeCount('SELECT COUNT(*) n FROM textbooks'),
      attendance: { records: att.total, present: att.present || 0 },
    };
  }));

  // ---------- مدیران کانون‌ها ----------
  const managerBody = (b, forCreate) => {
    const username = toEnDigits(clampStr(b.username, 40)).toLowerCase(), full_name = clampStr(b.full_name, 80);
    if (!full_name) fail(400, 'نام مدیر لازم است');
    if (!/^[a-z0-9_.]{3,40}$/.test(username)) fail(400, 'نام کاربری: ۳ تا ۴۰ حرف انگلیسی کوچک، عدد، نقطه یا زیرخط');
    if (forCreate && String(b.password || '').length < 6) fail(400, 'رمز حداقل ۶ کاراکتر باشد');
    const mobile = b.mobile ? normalizeIranianMobile(b.mobile) : null;
    if (b.mobile && !mobile) fail(400, 'شماره موبایل معتبر نیست');
    return { username, full_name, mobile };
  };
  r.get('/api/admin/managers', A, () => all(`SELECT u.id, u.full_name, u.username, u.mobile, u.active, u.center_id, c.name center, u.created_at
    FROM users u LEFT JOIN centers c ON c.id=u.center_id WHERE u.role='manager' ORDER BY u.center_id, u.id`));
  r.post('/api/admin/managers', A, (ctx) => {
    const b = ctx.body, m = managerBody(b, true), cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    if (!cid) fail(400, 'کانونی ثبت نشده است');
    if (get(`SELECT 1 FROM users WHERE role='manager' AND username=?`, m.username)) fail(400, 'این نام کاربری قبلاً برای مدیر دیگری ثبت شده');
    const res = run(`INSERT INTO users (center_id, role, username, mobile, pass_hash, full_name) VALUES (?,?,?,?,?,?)`, cid, 'manager', m.username, m.mobile, hashPassword(String(b.password)), m.full_name);
    saveUserPasswordVault(res.lastInsertRowid, String(b.password), ctx.user.id);
    logAudit(ctx, 'manager.create', 'user', res.lastInsertRowid, `ایجاد مدیر: ${m.full_name} (@${m.username})`);
    return { ok: true };
  });
  r.put('/api/admin/managers/:id', A, (ctx) => {
    const id = Number(ctx.params.id), m = managerBody(ctx.body, false);
    if (!get(`SELECT 1 FROM users WHERE id=? AND role='manager'`, id)) fail(404, 'مدیر یافت نشد');
    if (get(`SELECT 1 FROM users WHERE role='manager' AND username=? AND id<>?`, m.username, id)) fail(400, 'این نام کاربری قبلاً ثبت شده');
    run('UPDATE users SET full_name=?, username=?, mobile=? WHERE id=?', m.full_name, m.username, m.mobile, id);
    logAudit(ctx, 'manager.update', 'user', id, `ویرایش مدیر: ${m.full_name}`);
    return { ok: true };
  });

  // ---------- دایرکتوری کامل کاربران با تب، فیلتر، صفحه‌بندی و وضعیت آنلاین ----------
  r.get('/api/admin/users', A, (ctx) => {
    const q = `%${toEnDigits(ctx.query.q || '').trim()}%`;
    return all(`SELECT u.id, u.role, u.full_name, u.username, u.national_code, u.mobile, u.active, c.name center FROM users u LEFT JOIN centers c ON c.id=u.center_id
      WHERE (u.full_name LIKE ? OR u.username LIKE ? OR u.national_code LIKE ? OR u.mobile LIKE ?) ${ctx.query.role ? 'AND u.role=?' : ''}
      ORDER BY u.role, u.full_name LIMIT 60`, ...[q, q, q, q, ...(ctx.query.role ? [ctx.query.role] : [])]);
  });

  r.get('/api/admin/users/directory', A, (ctx) => {
    const qRaw = toEnDigits(ctx.query.q || '').trim();
    const role = String(ctx.query.role || '').trim();
    const grade = Number(ctx.query.grade || 0) || null;
    const classId = Number(ctx.query.class_id || 0) || null;
    const status = String(ctx.query.status || 'active').trim(); // active | inactive | archived | all
    const page = Math.max(1, Number(ctx.query.page || 1));
    const limit = Math.min(200, Math.max(10, Number(ctx.query.limit || 40)));
    const offset = (page - 1) * limit;
    const hasArch = userHasCol('archived_at');

    const where = ["u.role <> 'parent'"];
    const params = [];

    if (status === 'archived' && hasArch) {
      where.push('u.archived_at IS NOT NULL');
    } else if (status === 'inactive') {
      where.push('u.active = 0');
      if (hasArch) where.push('u.archived_at IS NULL');
    } else if (status === 'active') {
      where.push('u.active = 1');
      if (hasArch) where.push('u.archived_at IS NULL');
    }

    if (role === 'counselor') {
      where.push("(u.role = 'counselor' OR u.is_counselor = 1)");
    } else if (role && role !== 'all') {
      where.push('u.role = ?');
      params.push(role);
    }

    if (grade) { where.push('s.grade = ?'); params.push(grade); }
    if (classId) { where.push('s.class_id = ?'); params.push(classId); }

    if (qRaw) {
      const like = `%${qRaw}%`;
      where.push('(u.full_name LIKE ? OR u.username LIKE ? OR u.national_code LIKE ? OR u.mobile LIKE ? OR s.parent_phone LIKE ? OR s.school LIKE ?)');
      params.push(like, like, like, like, like, like);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = get(`SELECT COUNT(*) n FROM users u LEFT JOIN students s ON s.user_id=u.id ${whereSql}`, ...params).n;

    const archSel = hasArch ? 'u.archived_at,' : 'NULL archived_at,';
    const items = all(`
      SELECT u.id, u.role, u.full_name, u.username, u.national_code, u.mobile, u.gender, u.active,
             u.is_counselor, u.must_change_password, ${archSel} u.created_at,
             c.name center, s.grade, s.class_id, cl.name class_name, s.school, s.parent_phone,
             s.birth_date, s.father_name, s.mother_name, s.address,
             (SELECT MAX(0, COALESCE(SUM(p.amount),0)) FROM points p WHERE p.student_id=u.id) total_points,
             (SELECT CASE WHEN sp.last_seen_at >= datetime('now','-5 minutes') THEN 1 ELSE 0 END FROM student_presence sp WHERE sp.user_id=u.id) is_online,
             (SELECT sp.last_seen_at FROM student_presence sp WHERE sp.user_id=u.id) last_seen_at
      FROM users u
      LEFT JOIN centers c ON c.id=u.center_id
      LEFT JOIN students s ON s.user_id=u.id
      LEFT JOIN classes cl ON cl.id=s.class_id
      ${whereSql}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 WHEN 'counselor' THEN 2 WHEN 'teacher' THEN 3 ELSE 4 END, u.full_name
      LIMIT ? OFFSET ?
    `, ...params, limit, offset).map((u) => {
      const cred = getUserKnownPassword(u);
      return { ...u, known_password: cred.password, password_source: cred.source };
    });

    const notArch = hasArch ? 'AND archived_at IS NULL' : '';
    const counts = {
      all: safeCount(`SELECT COUNT(*) n FROM users WHERE role<>'parent' ${notArch}`),
      student: safeCount(`SELECT COUNT(*) n FROM users WHERE role='student' ${notArch}`),
      teacher: safeCount(`SELECT COUNT(*) n FROM users WHERE role='teacher' ${notArch}`),
      counselor: safeCount(`SELECT COUNT(*) n FROM users WHERE (role='counselor' OR is_counselor=1) ${notArch}`),
      manager: safeCount(`SELECT COUNT(*) n FROM users WHERE role='manager' ${notArch}`),
      archived: hasArch ? safeCount(`SELECT COUNT(*) n FROM users WHERE archived_at IS NOT NULL`) : 0,
    };
    const classes = all('SELECT cl.id, cl.grade, cl.name, cl.center_id, ct.name AS center_name FROM classes cl LEFT JOIN centers ct ON ct.id=cl.center_id ORDER BY cl.grade, cl.name, cl.center_id');

    return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)), counts, classes };
  });

  // ساخت کاربر جدید با هر نقش
  r.post('/api/admin/users', A, (ctx) => {
    const b = ctx.body;
    const role = String(b.role || '').trim();
    if (!['student', 'teacher', 'counselor', 'manager'].includes(role)) fail(400, 'نقش کاربری نامعتبر است');
    const cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    if (!cid) fail(400, 'کانونی ثبت نشده است');

    const full_name = clampStr(b.full_name, 80);
    if (!full_name || full_name.length < 2) fail(400, 'نام و نام خانوادگی لازم است');

    const gender = b.gender === 'f' ? 'f' : 'm';
    const rawNc = String(b.national_code ?? '').trim();
    let national_code = null;
    if (rawNc) {
      national_code = normalizeNationalCode(rawNc);
      if (!isValidNationalCode(national_code)) fail(400, 'کد ملی ۱۰ رقمی معتبر نیست');
      if (get('SELECT id FROM users WHERE national_code=?', national_code)) fail(400, 'این کد ملی قبلاً ثبت شده است');
    }

    const rawUser = toEnDigits(clampStr(b.username || '', 40)).toLowerCase();
    const username = rawUser || national_code;
    if (!username || username.length < 3) fail(400, 'نام کاربری حداقل ۳ کاراکتر لازم است');
    if (get('SELECT id FROM users WHERE username=? OR national_code=?', username, username)) fail(400, 'این نام کاربری قبلاً ثبت شده است');

    const password = String(b.password || '') || national_code || '';
    const minLen = role === 'student' ? 4 : 6;
    if (password.length < minLen) fail(400, `رمز عبور حداقل ${minLen} کاراکتر باشد`);

    const mobile = String(b.mobile ?? '').trim() ? normalizeIranianMobile(b.mobile) : null;
    if (String(b.mobile ?? '').trim() && !mobile) fail(400, 'شماره موبایل معتبر نیست');

    const isCounselor = role === 'counselor' || b.is_counselor ? 1 : 0;

    let classRow = null;
    if (role === 'student') {
      classRow = get('SELECT id, grade FROM classes WHERE id=?', Number(b.class_id || 0));
      if (!classRow) classRow = get('SELECT id, grade FROM classes ORDER BY grade, id LIMIT 1');
      if (!classRow) fail(400, 'کلاسی برای ثبت دانش‌آموز یافت نشد');
    }

    const uid = tx(() => {
      const res = run(
        `INSERT INTO users (center_id, role, username, national_code, mobile, pass_hash, full_name, gender, is_counselor, must_change_password)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        cid, role, username, national_code, mobile, hashPassword(password), full_name, gender, isCounselor, b.must_change_password ? 1 : 0
      );
      const id = Number(res.lastInsertRowid);
      if (role === 'student') {
        const parentPhone = String(b.parent_phone ?? '').trim() ? normalizeIranianMobile(b.parent_phone) : null;
        run(
          'INSERT INTO students (user_id, school, grade, class_id, parent_phone, address, avatar, profile_done) VALUES (?,?,?,?,?,?,?,0)',
          id, clampStr(b.school || '', 100), classRow.grade, classRow.id, parentPhone, '', 'sprout'
        );
      }
      return id;
    });

    saveUserPasswordVault(uid, password, ctx.user.id);
    logAudit(ctx, 'user.create', 'user', uid, `ایجاد ${role}: ${full_name} (@${username})`);
    return { ok: true, id: uid, username, password };
  });

  // ویرایش کامل کاربر
  r.put('/api/admin/users/:id', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get('SELECT * FROM users WHERE id=?', id);
    if (!u || u.role === 'admin') fail(404, 'کاربر یافت نشد');
    const b = ctx.body;

    const full_name = b.full_name !== undefined ? clampStr(b.full_name, 80) : u.full_name;
    if (!full_name || full_name.length < 2) fail(400, 'نام و نام خانوادگی معتبر نیست');

    let username = u.username;
    if (b.username !== undefined) {
      const nextU = toEnDigits(clampStr(b.username, 40)).toLowerCase() || null;
      if (nextU && nextU.length < 3) fail(400, 'نام کاربری حداقل ۳ کاراکتر باشد');
      if (nextU && get('SELECT id FROM users WHERE username=? AND id<>?', nextU, id)) fail(400, 'این نام کاربری تکراری است');
      username = nextU;
    }

    let national_code = u.national_code;
    if (b.national_code !== undefined) {
      const rawNc = String(b.national_code ?? '').trim();
      if (!rawNc) national_code = null;
      else {
        const nc = normalizeNationalCode(rawNc);
        if (!isValidNationalCode(nc)) fail(400, 'کد ملی ۱۰ رقمی معتبر نیست');
        if (get('SELECT id FROM users WHERE national_code=? AND id<>?', nc, id)) fail(400, 'این کد ملی تکراری است');
        national_code = nc;
      }
    }

    let mobile = u.mobile;
    if (b.mobile !== undefined) {
      const rawM = String(b.mobile ?? '').trim();
      if (!rawM) mobile = null;
      else {
        mobile = normalizeIranianMobile(rawM);
        if (!mobile) fail(400, 'شماره موبایل معتبر نیست');
      }
    }

    const gender = b.gender === 'f' ? 'f' : (b.gender === 'm' ? 'm' : u.gender);
    const isCounselor = b.is_counselor !== undefined ? (b.is_counselor ? 1 : 0) : u.is_counselor;

    tx(() => {
      run('UPDATE users SET full_name=?, username=?, national_code=?, mobile=?, gender=?, is_counselor=? WHERE id=?',
        full_name, username, national_code, mobile, gender, isCounselor, id);
      if (u.role === 'student') {
        const sSet = [], sVals = [];
        if (b.class_id) {
          const cl = get('SELECT id, grade FROM classes WHERE id=?', Number(b.class_id));
          if (!cl) fail(400, 'کلاس انتخاب‌شده معتبر نیست');
          sSet.push('class_id=?', 'grade=?'); sVals.push(cl.id, cl.grade);
        }
        if (b.school !== undefined) { sSet.push('school=?'); sVals.push(clampStr(b.school, 100)); }
        if (b.father_name !== undefined) { sSet.push('father_name=?'); sVals.push(clampStr(b.father_name, 80)); }
        if (b.mother_name !== undefined) { sSet.push('mother_name=?'); sVals.push(clampStr(b.mother_name, 80)); }
        if (b.address !== undefined) { sSet.push('address=?'); sVals.push(clampStr(b.address, 300)); }
        if (b.parent_phone !== undefined) {
          const rp = String(b.parent_phone ?? '').trim();
          const p = rp ? normalizeIranianMobile(rp) : null;
          if (rp && !p) fail(400, 'شماره موبایل والدین معتبر نیست');
          sSet.push('parent_phone=?'); sVals.push(p);
        }
        if (b.birth_date !== undefined && String(b.birth_date).trim()) {
          let bd;
          try { bd = parseBirthDate(b.birth_date); } catch (e) { fail(400, e.message); }
          sSet.push('birth_date=?'); sVals.push(bd);
        }
        if (sSet.length) run(`UPDATE students SET ${sSet.join(', ')} WHERE user_id=?`, ...sVals, id);
      }
    });

    logAudit(ctx, 'user.update', 'user', id, `ویرایش کاربر: ${full_name}`);
    return { ok: true };
  });

  r.post('/api/admin/users/:id/reset-password', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get('SELECT id, role, full_name FROM users WHERE id=?', id);
    if (!u) fail(404, 'کاربر یافت نشد');
    const pw = String(ctx.body.password || '');
    const minLen = u.role === 'student' ? 4 : 6;
    if (pw.length < minLen) fail(400, `رمز جدید حداقل ${minLen} کاراکتر`);
    const force = ctx.body.must_change_password ? 1 : 0;
    run('UPDATE users SET pass_hash=?, must_change_password=? WHERE id=?', hashPassword(pw), force, id);
    saveUserPasswordVault(id, pw, ctx.user.id);
    logAudit(ctx, 'user.reset_password', 'user', id, `بازنشانی رمز ${u.full_name}${force ? ' (اجبار تغییر)' : ''}`);
    return { ok: true };
  });

  // تغییر سریع نام کاربری و رمز عبور هر کاربر
  r.put('/api/admin/users/:id/credentials', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get("SELECT id, role, full_name, username FROM users WHERE id=? AND role<>'admin'", id);
    if (!u) fail(404, 'کاربر یافت نشد');
    const b = ctx.body || {};
    const updates = [];
    const vals = [];
    let newUsername = u.username;
    if (b.username !== undefined) {
      const nextU = toEnDigits(clampStr(b.username, 40)).toLowerCase();
      if (!nextU || nextU.length < 3) fail(400, 'نام کاربری حداقل ۳ کاراکتر باشد');
      if (get('SELECT id FROM users WHERE username=? AND id<>?', nextU, id)) fail(400, 'این نام کاربری قبلاً برای کاربر دیگری ثبت شده است');
      updates.push('username=?');
      vals.push(nextU);
      newUsername = nextU;
    }
    let newPassword = null;
    if (b.password !== undefined && String(b.password) !== '') {
      const pw = String(b.password);
      const minLen = u.role === 'student' ? 4 : 6;
      if (pw.length < minLen) fail(400, `رمز عبور حداقل ${minLen} کاراکتر باشد`);
      updates.push('pass_hash=?', 'must_change_password=?');
      vals.push(hashPassword(pw), b.must_change_password ? 1 : 0);
      newPassword = pw;
    }
    if (!updates.length) fail(400, 'نام کاربری یا رمز عبور جدیدی وارد نشده است');
    run(`UPDATE users SET ${updates.join(', ')} WHERE id=?`, ...vals, id);
    if (newPassword) saveUserPasswordVault(id, newPassword, ctx.user.id);
    logAudit(ctx, 'user.reset_password', 'user', id, `تغییر اطلاعات ورود ${u.full_name} (@${newUsername})`);
    return { ok: true, username: newUsername, password: newPassword };
  });

  r.post('/api/admin/users/:id/force-password', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get("SELECT id, full_name FROM users WHERE id=? AND role<>'admin'", id);
    if (!u) fail(404, 'کاربر یافت نشد');
    run('UPDATE users SET must_change_password=1 WHERE id=?', id);
    logAudit(ctx, 'user.force_password', 'user', id, `اجبار به تغییر رمز در ورود بعدی: ${u.full_name}`);
    return { ok: true };
  });

  r.post('/api/admin/users/:id/toggle', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get("SELECT id, full_name, active FROM users WHERE id=? AND role<>'admin'", id);
    if (!u) fail(404, 'کاربر یافت نشد');
    run(`UPDATE users SET active=1-active WHERE id=? AND role<>'admin'`, id);
    logAudit(ctx, u.active ? 'user.disable' : 'user.enable', 'user', id, `${u.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'} ${u.full_name}`);
    return { ok: true };
  });

  r.post('/api/admin/users/:id/archive', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get("SELECT id, full_name FROM users WHERE id=? AND role<>'admin'", id);
    if (!u) fail(404, 'کاربر یافت نشد');
    if (userHasCol('archived_at')) {
      run("UPDATE users SET active=0, archived_at=datetime('now'), archived_by=? WHERE id=?", ctx.user.id, id);
    } else {
      run('UPDATE users SET active=0 WHERE id=?', id);
    }
    logAudit(ctx, 'user.archive', 'user', id, `آرشیو کاربر: ${u.full_name}`);
    return { ok: true };
  });

  r.post('/api/admin/users/:id/restore', A, (ctx) => {
    const id = Number(ctx.params.id);
    const u = get("SELECT id, full_name FROM users WHERE id=? AND role<>'admin'", id);
    if (!u) fail(404, 'کاربر یافت نشد');
    if (userHasCol('archived_at')) {
      run('UPDATE users SET active=1, archived_at=NULL, archived_by=NULL WHERE id=?', id);
    } else {
      run('UPDATE users SET active=1 WHERE id=?', id);
    }
    logAudit(ctx, 'user.restore', 'user', id, `بازیابی کاربر از آرشیو: ${u.full_name}`);
    return { ok: true };
  });

  // خروجی CSV (سازگار با اکسل فارسی)
  r.get('/api/admin/users/export.csv', A, (ctx) => {
    const role = String(ctx.query.role || '').trim();
    const where = ["u.role <> 'parent'"];
    const params = [];
    if (role === 'counselor') where.push("(u.role='counselor' OR u.is_counselor=1)");
    else if (role && role !== 'all') { where.push('u.role=?'); params.push(role); }
    const rows = all(`
      SELECT u.id, u.role, u.full_name, u.username, u.national_code, u.mobile, u.active,
             s.grade, cl.name class_name, s.school, s.parent_phone
      FROM users u
      LEFT JOIN students s ON s.user_id=u.id
      LEFT JOIN classes cl ON cl.id=s.class_id
      WHERE ${where.join(' AND ')}
      ORDER BY u.role, u.full_name
    `, ...params);
    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['شناسه', 'نقش', 'نام و نام خانوادگی', 'نام کاربری', 'کد ملی', 'موبایل', 'وضعیت', 'پایه', 'کلاس', 'مدرسه', 'موبایل والدین'];
    const lines = [header.map(csvEsc).join(',')];
    for (const row of rows) {
      lines.push([row.id, row.role, row.full_name, row.username || '', row.national_code || '', row.mobile || '', row.active ? 'فعال' : 'غیرفعال', row.grade || '', row.class_name || '', row.school || '', row.parent_phone || ''].map(csvEsc).join(','));
    }
    const buf = Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
    ctx.handled = true;
    ctx.res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="roshd-users.csv"',
      'Content-Length': buf.length,
    });
    ctx.res.end(buf);
  });

  // ورود به پنل هر کاربر
  r.post('/api/admin/impersonate/:id', A, (ctx) => {
    const u = get('SELECT * FROM users WHERE id=? AND role<>?', Number(ctx.params.id), 'admin');
    if (!u) fail(404, 'کاربر یافت نشد');
    if (!u.active) fail(400, 'این کاربر غیرفعال است؛ ابتدا آن را فعال کنید');
    setSession(ctx, u, { imp: ctx.user.id });
    logAudit(ctx, 'user.impersonate', 'user', u.id, `ورود به پنل ${u.full_name} (${u.role})`);
    return { ok: true, role: u.role };
  });

  // ---------- مانیتورینگ زنده و لاگ ممیزی ----------
  r.get('/api/admin/monitor', A, () => {
    ensureAuditTable();
    const cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    let activity = null;
    try { activity = adminActivityStats(cid); } catch {}
    const mem = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const up = uploadStats();
    let disk = { total_gb: 0, used_gb: 0, free_gb: 0, pct: 0 };
    try {
      if (typeof fs.statfsSync === 'function') {
        const st = fs.statfsSync(DATA_DIR);
        const totalB = st.blocks * st.bsize;
        const freeB = st.bavail * st.bsize;
        const usedB = Math.max(0, totalB - freeB);
        disk = {
          total_gb: Number((totalB / 1073741824).toFixed(1)),
          used_gb: Number((usedB / 1073741824).toFixed(1)),
          free_gb: Number((freeB / 1073741824).toFixed(1)),
          pct: totalB ? Math.round((usedB / totalB) * 100) : 0,
        };
      }
    } catch {}
    const logs = all(`
      SELECT l.id, l.action, l.target_type, l.target_id, l.details, l.ip, l.created_at, u.full_name actor_name
      FROM admin_audit_logs l
      LEFT JOIN users u ON u.id=l.actor_id
      ORDER BY l.id DESC LIMIT 60
    `);
    return {
      server: {
        uptime_s: Math.round(process.uptime()),
        node_version: process.version,
        cpu_cores: os.cpus().length,
        load_1m: Number((os.loadavg()[0] || 0).toFixed(2)),
        ram_total_mb: Math.round(totalMem / 1048576),
        ram_used_mb: Math.round(usedMem / 1048576),
        ram_free_mb: Math.round(freeMem / 1048576),
        ram_pct: totalMem ? Math.round((usedMem / totalMem) * 100) : 0,
        rss_mb: Math.round(mem.rss / 1048576),
        heap_used_mb: Math.round(mem.heapUsed / 1048576),
        heap_total_mb: Math.round(mem.heapTotal / 1048576),
        disk_total_gb: disk.total_gb,
        disk_used_gb: disk.used_gb,
        disk_free_gb: disk.free_gb,
        disk_pct: disk.pct,
        db_size: fs.statSync(DB_PATH).size,
        uploads_size: up.size,
        uploads_count: up.count,
      },
      metrics: snapshot(),
      static_cache: staticCacheStats(),
      activity,
      logs,
    };
  });

  r.get('/api/admin/audit', A, () => {
    ensureAuditTable();
    return all(`
      SELECT l.id, l.action, l.target_type, l.target_id, l.details, l.ip, l.created_at, u.full_name actor_name
      FROM admin_audit_logs l
      LEFT JOIN users u ON u.id=l.actor_id
      ORDER BY l.id DESC LIMIT 100
    `);
  });

  // ---------- اعلان سراسری و نظارت پیامک ----------
  r.get('/api/admin/comms', A, () => {
    const cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    const announcements = all(`
      SELECT a.id, a.title, a.body, a.emoji, a.target_type, a.target_value, a.created_at, u.full_name author_name
      FROM announcements a
      LEFT JOIN users u ON u.id=a.author_id
      WHERE a.center_id=?
      ORDER BY a.id DESC LIMIT 40
    `, cid || 1);
    let sms = [];
    let smsStats = { total: 0, sent: 0, failed: 0, pending: 0 };
    try {
      sms = all(`
        SELECT s.id, s.recipient_phone, s.message_type, s.content, s.status, s.error_message, s.created_at, s.sent_at, u.full_name student_name
        FROM sms_outbox s
        LEFT JOIN users u ON u.id=s.student_id
        ORDER BY s.id DESC LIMIT 80
      `);
      const st = get(`
        SELECT COUNT(*) total,
               SUM(status='sent') sent,
               SUM(status='failed') failed,
               SUM(status='pending') pending
        FROM sms_outbox
      `);
      smsStats = { total: st.total || 0, sent: st.sent || 0, failed: st.failed || 0, pending: st.pending || 0 };
    } catch {}
    return { announcements, sms, smsStats };
  });

  r.post('/api/admin/announcements', A, (ctx) => {
    const cid = get('SELECT id FROM centers ORDER BY id LIMIT 1')?.id;
    if (!cid) fail(400, 'کانونی ثبت نشده است');
    const title = clampStr(ctx.body.title, 120);
    const body = clampStr(ctx.body.body, 2000);
    if (!title || !body) fail(400, 'عنوان و متن اعلان لازم است');
    const target_type = ['all', 'role', 'grade'].includes(ctx.body.target_type) ? ctx.body.target_type : 'all';
    const target_value = target_type === 'all' ? null : clampStr(String(ctx.body.target_value || ''), 40);
    const emoji = clampStr(ctx.body.emoji || '📢', 8) || '📢';
    const res = run(
      'INSERT INTO announcements (center_id, title, body, emoji, target_type, target_value, author_id) VALUES (?,?,?,?,?,?,?)',
      cid, title, body, emoji, target_type, target_value, ctx.user.id
    );
    logAudit(ctx, 'announcement.create', 'announcement', res.lastInsertRowid, `ارسال اعلان سراسری: ${title}`);
    return { ok: true, id: Number(res.lastInsertRowid) };
  });

  r.del('/api/admin/announcements/:id', A, (ctx) => {
    const id = Number(ctx.params.id);
    run('DELETE FROM announcements WHERE id=?', id);
    logAudit(ctx, 'announcement.delete', 'announcement', id, `حذف اعلان #${id}`);
    return { ok: true };
  });

  // ---------- تنظیمات سراسری کانون و سامانه ----------
  r.get('/api/admin/settings', A, () => {
    const c = get('SELECT * FROM centers ORDER BY id LIMIT 1');
    if (!c) fail(404, 'کانونی ثبت نشده است');
    return c;
  });

  r.put('/api/admin/settings', A, (ctx) => {
    const c = get('SELECT id FROM centers ORDER BY id LIMIT 1');
    if (!c) fail(404, 'کانونی ثبت نشده است');
    const b = ctx.body;
    const name = clampStr(b.name, 100);
    if (!name) fail(400, 'نام کانون لازم است');
    const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#0d9488';
    const cardNumber = toEnDigits(clampStr(b.card_number || '', 30)).replace(/[^0-9]/g, '').slice(0, 16);
    const minStudy = Math.max(0, Math.min(600, Number(b.min_daily_study || 0)));
    const sysFee = Math.max(0, Number(b.system_fee || 0));
    const sysFeeOn = b.system_fee_enabled ? 1 : 0;
    run(
      `UPDATE centers SET name=?, tagline=?, about=?, color=?, card_number=?, card_holder=?, min_daily_study=?, system_fee=?, system_fee_enabled=? WHERE id=?`,
      name,
      clampStr(b.tagline || '', 150),
      clampStr(b.about || '', 1000),
      color,
      cardNumber,
      clampStr(b.card_holder || '', 100),
      minStudy,
      sysFee,
      sysFeeOn,
      c.id
    );
    logAudit(ctx, 'settings.update', 'center', c.id, `به‌روزرسانی تنظیمات سامانه: ${name}`);
    return { ok: true };
  });

  // ---------- مدیریت فضای فایل‌های آپلودشده ----------
  r.get('/api/admin/uploads', A, () => {
    const up = uploadStats();
    const refs = collectReferencedUploads();
    const orphans = up.files.filter((f) => !refs.has(f.name));
    const largest = [...up.files].sort((a, b) => b.size - a.size).slice(0, 15);
    return {
      count: up.count,
      size: up.size,
      orphanCount: orphans.length,
      orphanSize: orphans.reduce((s, f) => s + f.size, 0),
      largest,
    };
  });

  r.post('/api/admin/uploads/cleanup', A, (ctx) => {
    const up = uploadStats();
    const refs = collectReferencedUploads();
    const cutoff = Date.now() - 7 * 86400_000;
    let removed = 0;
    let freed = 0;
    for (const f of up.files) {
      if (!refs.has(f.name) && f.mtime < cutoff) {
        try {
          fs.unlinkSync(path.join(UPLOAD_DIR, f.name));
          removed++;
          freed += f.size;
        } catch {}
      }
    }
    logAudit(ctx, 'uploads.cleanup', 'uploads', null, `پاک‌سازی ${removed} فایل بلااستفاده (${Math.round(freed / 1024)} KB)`);
    return { ok: true, removed, freed };
  });

  // ---------- کلاس‌های آنلاین (بومی داخل پنل رشد) ----------
  r.get('/api/admin/online-classes', A, () => {
    let classes = [];
    try {
      ensureOnlineTable();
      classes = listAllOnlineClasses();
    } catch {}
    const teachers = all("SELECT id, full_name, role, center_id FROM users WHERE role IN ('teacher','counselor','manager','admin') AND active=1 ORDER BY CASE role WHEN 'teacher' THEN 0 WHEN 'counselor' THEN 1 ELSE 2 END, full_name");
    const panel_classes = all('SELECT c.id, c.name, c.grade, c.center_id, cn.name center_name FROM classes c LEFT JOIN centers cn ON cn.id=c.center_id ORDER BY c.center_id, c.grade, c.name');
    return { enabled: true, classes, teachers, panel_classes };
  });

  r.post('/api/admin/online-classes', A, async (ctx) => {
    const b = ctx.body || {};
    const cls = get('SELECT id, center_id FROM classes WHERE id=?', Number(b.class_id));
    if (!cls) fail(400, 'کلاس انتخاب‌شده معتبر نیست');
    try {
      const res = await createOnlineClass(cls.center_id, {
        class_id: cls.id,
        teacher_id: Number(b.teacher_id) || ctx.user.id,
        subject: b.subject || 'MATH',
        title: b.title || '',
        duration_min: Number(b.duration_min) || 60,
        starts_at: b.starts_at || new Date().toISOString(),
      });
      logAudit(ctx, 'online.create', 'online_class', res.id, `ایجاد کلاس آنلاین: ${b.title || b.subject || ''}`);
      return res;
    } catch (e) {
      fail(400, e.message || 'خطا در ایجاد کلاس آنلاین');
    }
  });

  r.post('/api/admin/online-classes/:id/join', A, async (ctx) => {
    const raw = String(ctx.params.id || '');
    if (raw.startsWith('os-')) {
      const sid = Number(raw.slice(3));
      const row = get('SELECT id, title FROM online_sessions WHERE id=?', sid);
      if (!row) fail(404, 'جلسه آنلاین یافت نشد');
      logAudit(ctx, 'online.join', 'online_session', sid, `ورود مدیر کل به جلسه آنلاین: ${row.title || sid}`);
      return { url: `#/room/os-${row.id}` };
    }
    const id = Number(raw.replace(/^oc-/, ''));
    let row = null;
    try { row = get('SELECT * FROM online_classes WHERE id=? AND archived=0', id); } catch {}
    if (!row) fail(404, 'کلاس آنلاین یافت نشد');
    logAudit(ctx, 'online.join', 'online_class', id, `ورود مدیر کل به کلاس آنلاین: ${row.title || row.ext_id}`);
    return { url: `#/room/oc-${row.id}` };
  });

  r.del('/api/admin/online-classes/:id', A, async (ctx) => {
    const raw = String(ctx.params.id || '');
    if (raw.startsWith('os-')) {
      const sid = Number(raw.slice(3));
      run("UPDATE online_sessions SET ended_at=datetime('now') WHERE id=?", sid);
      logAudit(ctx, 'online.end', 'online_session', sid, `بستن جلسه آنلاین #${sid}`);
      return { ok: true };
    }
    const id = Number(raw.replace(/^oc-/, ''));
    try {
      const res = await archiveOnlineClass(null, id);
      logAudit(ctx, 'online.end', 'online_class', id, `حذف کلاس آنلاین #${id}`);
      return res;
    } catch (e) {
      fail(404, e.message || 'کلاس آنلاین یافت نشد');
    }
  });

  // ---------- پشتیبان‌گیری و بازیابی ----------
  r.post('/api/admin/backup', A, (ctx) => {
    const b = makeBackup('manual');
    pruneBackups();
    logAudit(ctx, 'backup.create', 'backup', null, b.name);
    return { ok: true, name: b.name };
  });
  r.get('/api/admin/metrics', A, () => ({ ...snapshot(), static_cache: staticCacheStats() }));
  r.get('/api/admin/backup/:name', A, (ctx) => {
    const name = path.basename(ctx.params.name);
    const file = path.join(BACKUP_DIR, name);
    if (!name.endsWith('.db') || !fs.existsSync(file)) fail(404, 'فایل پشتیبان یافت نشد');
    ctx.handled = true;
    ctx.res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(ctx.res);
  });
  r.post('/api/admin/restore', A, (ctx) => {
    let buf;
    if (ctx.body.name) {
      const file = path.join(BACKUP_DIR, path.basename(ctx.body.name));
      if (!fs.existsSync(file)) fail(404, 'فایل پشتیبان یافت نشد');
      buf = fs.readFileSync(file);
    } else if (ctx.body.file?.data) {
      buf = Buffer.from(String(ctx.body.file.data).split(',').pop(), 'base64');
    } else fail(400, 'فایل پشتیبان را انتخاب کنید');
    if (buf.subarray(0, 15).toString() !== 'SQLite format 3') fail(400, 'فایل انتخابی پایگاه داده معتبر نیست');
    const candidate = path.join(DATA_DIR, `.restore-${crypto.randomUUID()}.db`);
    let probe;
    try {
      fs.writeFileSync(candidate, buf, { mode: 0o600 });
      probe = new DatabaseSync(candidate);
      if (probe.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('integrity');
      const version = probe.prepare('PRAGMA user_version').get().user_version;
      if (version > migrations.length) throw Error('newer schema');
      probe.prepare('SELECT id,role,pass_hash FROM users LIMIT 1').all();
      probe.prepare('SELECT user_id,grade,class_id FROM students LIMIT 1').all();
      probe.prepare('SELECT id,name FROM centers LIMIT 1').all();
      probe.exec('PRAGMA foreign_keys=ON');
      migrate(probe);
      if (probe.prepare('PRAGMA foreign_key_check').all().length) throw Error('foreign keys');
      probe.close(); probe = null;
    } catch {
      if (probe) try { probe.close(); } catch {}
      for (const ext of ['', '-wal', '-shm']) fs.rmSync(candidate + ext, { force: true });
      fail(400, 'پشتیبان ناسالم، ناسازگار یا متعلق به سامانهٔ دیگری است؛ اطلاعات فعلی تغییر نکرد');
    }
    try {
      const safety = makeBackup('safety');
      closeDb();
      try {
        fs.copyFileSync(candidate, DB_PATH);
        openDb();
      } catch (error) {
        try { closeDb(); } catch {}
        fs.copyFileSync(safety.file, DB_PATH);
        openDb();
        throw error;
      }
    } finally { for (const ext of ['', '-wal', '-shm']) fs.rmSync(candidate + ext, { force: true }); }
    logAudit(ctx, 'backup.restore', 'backup', null, ctx.body.name || 'uploaded.db');
    return { ok: true };
  });

  // ---------- تغییر دستی امتیاز دانش‌آموز توسط مدیر سامانه ----------
  r.get('/api/admin/students/:id/points', A, (ctx) => {
    const id = Number(ctx.params.id);
    const stu = get("SELECT u.id, u.full_name, s.grade, cl.name class_name FROM users u LEFT JOIN students s ON s.user_id=u.id LEFT JOIN classes cl ON cl.id=s.class_id WHERE u.id=? AND u.role='student'", id);
    if (!stu) fail(404, 'دانش‌آموز یافت نشد');
    const rows = all('SELECT id, amount, category, reason, created_at FROM points WHERE student_id=? ORDER BY id DESC LIMIT 30', id);
    return { student: stu, total: totalPoints(id), rows };
  });

  r.post('/api/admin/students/:id/points', A, (ctx) => {
    const id = Number(ctx.params.id);
    const stu = get("SELECT id, full_name FROM users WHERE id=? AND role='student'", id);
    if (!stu) fail(404, 'دانش‌آموز یافت نشد');
    const raw = Number(ctx.body?.amount);
    if (!Number.isFinite(raw) || raw === 0) fail(400, 'مقدار امتیاز را وارد کنید (مثبت یا منفی)');
    const amount = Math.trunc(raw);
    if (Math.abs(amount) > 1000) fail(400, 'حداکثر ۱۰۰۰ امتیاز در هر ثبت مجاز است');
    const reason = clampStr(ctx.body?.reason, 160) || (amount > 0 ? 'امتیاز مثبت مدیر سامانه' : 'کسر امتیاز توسط مدیر سامانه');
    const category = amount > 0 ? 'امتیاز مثبت مدیر' : 'امتیاز منفی مدیر';
    addPoints(stu.id, amount, category, `${reason} — ${ctx.user.full_name || 'مدیر سامانه'}`, null);
    const total = totalPoints(stu.id);
    logAudit(ctx, 'student.points', 'user', stu.id, `${amount > 0 ? '+' : ''}${amount} (${reason})`);
    return { ok: true, student: stu.full_name, amount, total };
  });

  // ---------- پشتیبانی آنلاین (چت زنده و پیگیری تیکت‌های همه کاربران) ----------
  r.get('/api/admin/support/tickets', A, (ctx) => {
    const status = String(ctx.query?.status || '').trim();
    const validStatuses = ['open', 'in_progress', 'resolved'];
    const where = validStatuses.includes(status) ? 'WHERE st.status=?' : '';
    const params = validStatuses.includes(status) ? [status] : [];
    const items = all(
      `SELECT st.*, c.name AS center_name, u.username AS user_username,
              COALESCE(st.user_grade, stu.grade) AS resolved_grade,
              CASE WHEN st.user_class != '' THEN st.user_class ELSE COALESCE(cls.name, '') END AS resolved_class,
              (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = st.id) AS messages_count,
              (SELECT m.body FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_message,
              (SELECT m.is_staff FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_sender_is_staff
       FROM support_tickets st
       LEFT JOIN centers c ON c.id = st.center_id
       LEFT JOIN users u ON u.id = st.user_id
       LEFT JOIN students stu ON stu.user_id = st.user_id
       LEFT JOIN classes cls ON cls.id = stu.class_id
       ${where}
       ORDER BY CASE st.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, st.updated_at DESC, st.id DESC
       LIMIT 200`,
      ...params
    );
    const counts = get(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open_count,
        SUM(CASE WHEN status='in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
        SUM(CASE WHEN status='resolved' THEN 1 ELSE 0 END) AS resolved_count
       FROM support_tickets`
    ) || { total: 0, open_count: 0, in_progress_count: 0, resolved_count: 0 };
    return { items, counts };
  });

  r.get('/api/admin/support/tickets/:id/messages', A, (ctx) => {
    const id = Number(ctx.params.id);
    const ticket = get(
      `SELECT st.*, c.name AS center_name, u.username AS user_username,
              COALESCE(st.user_grade, stu.grade) AS resolved_grade,
              CASE WHEN st.user_class != '' THEN st.user_class ELSE COALESCE(cls.name, '') END AS resolved_class
       FROM support_tickets st
       LEFT JOIN centers c ON c.id = st.center_id
       LEFT JOIN users u ON u.id = st.user_id
       LEFT JOIN students stu ON stu.user_id = st.user_id
       LEFT JOIN classes cls ON cls.id = stu.class_id
       WHERE st.id=?`,
      id
    );
    if (!ticket) fail(404, 'تیکت پشتیبانی یافت نشد');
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

  r.post('/api/admin/support/tickets/:id/messages', A, (ctx) => {
    const id = Number(ctx.params.id);
    const ticket = get('SELECT * FROM support_tickets WHERE id=?', id);
    if (!ticket) fail(404, 'تیکت پشتیبانی یافت نشد');
    const body = String(ctx.body?.body || '').trim();
    let attachmentUrl = '';
    let attachmentName = '';
    if (ctx.body?.file?.data) {
      const saved = saveUpload(ctx.body.file, 8);
      if (saved) {
        attachmentUrl = `/uploads/${saved}`;
        attachmentName = String(ctx.body.file.name || 'image.png').slice(0, 120);
      }
    }
    if (!body && !attachmentUrl) fail(400, 'متن پاسخ یا تصویر را وارد کنید');
    const senderName = ctx.user.full_name || 'پشتیبانی سامانه';
    const res = run(
      `INSERT INTO support_messages (ticket_id, sender_id, sender_name, sender_role, is_staff, body, attachment_url, attachment_name)
       VALUES (?, ?, ?, 'admin', 1, ?, ?, ?)`,
      id, ctx.user.id, senderName, body.slice(0, 2000), attachmentUrl, attachmentName
    );
    const allowed = new Set(['open', 'in_progress', 'resolved']);
    const nextStatus = allowed.has(ctx.body?.status) ? ctx.body.status : (ticket.status === 'open' ? 'in_progress' : ticket.status);
    const resolvedBy = nextStatus === 'resolved' ? ctx.user.id : ticket.resolved_by;
    run(
      `UPDATE support_tickets SET status=?, admin_note=?, resolved_by=?, updated_at=datetime('now') WHERE id=?`,
      nextStatus, body.slice(0, 2000) || ticket.admin_note, resolvedBy, id
    );
    logAudit(ctx, 'support.reply', 'support_ticket', id, `${nextStatus}`);
    return { ok: true, message: get('SELECT * FROM support_messages WHERE id=?', res.lastInsertRowid) };
  });

  r.put('/api/admin/support/tickets/:id', A, (ctx) => {
    const id = Number(ctx.params.id);
    const existing = get('SELECT * FROM support_tickets WHERE id=?', id);
    if (!existing) fail(404, 'تیکت پشتیبانی یافت نشد');
    const allowed = new Set(['open', 'in_progress', 'resolved']);
    const status = allowed.has(ctx.body?.status) ? ctx.body.status : existing.status;
    const adminNote = ctx.body?.admin_note !== undefined ? String(ctx.body.admin_note || '').slice(0, 2000) : existing.admin_note;
    const resolvedBy = status === 'resolved' ? ctx.user.id : (status === 'open' ? null : existing.resolved_by);
    run(
      `UPDATE support_tickets SET status=?, admin_note=?, resolved_by=?, updated_at=datetime('now') WHERE id=?`,
      status, adminNote, resolvedBy, id
    );
    logAudit(ctx, 'support.update', 'support_ticket', id, `${status}`);
    return { ok: true, ticket: get('SELECT * FROM support_tickets WHERE id=?', id) };
  });

  // ---------- آمار بازدید اطلاعیه‌ها ----------
  r.get('/api/admin/announcements/stats', A, () => {
    const items = all(`
      SELECT a.id, a.title, a.emoji, a.target_type, a.created_at,
             COUNT(DISTINCT v.user_id) AS seen_count,
             COUNT(DISTINCT CASE WHEN u.role='student' THEN v.user_id END) AS student_seen_count
      FROM announcements a
      LEFT JOIN announcement_views v ON v.announcement_id = a.id
      LEFT JOIN users u ON u.id = v.user_id
      GROUP BY a.id
      ORDER BY a.id DESC
      LIMIT 30
    `);
    return { items };
  });

  // ---------- تنظیمات امتیازهای دانش‌آموزان و آزمون برپا (مدیر کل) ----------
  r.get('/api/admin/point-rules', A, (ctx) => {
    const centers = all('SELECT id, name, slug FROM centers ORDER BY id');
    const cid = Number(ctx.query.center_id) || centers[0]?.id || 1;
    return { ...getPointRulesMeta(cid), centers };
  });
  r.put('/api/admin/point-rules', A, (ctx) => {
    const centers = all('SELECT id, name, slug FROM centers ORDER BY id');
    const cid = Number(ctx.body?.center_id) || centers[0]?.id || 1;
    const rules = savePointRules(cid, ctx.body?.rules || ctx.body || {}, ctx.user.id);
    logAudit(ctx, 'point_rules.update', 'center', cid, `به‌روزرسانی جدول امتیازها (جریمه خودکار: ${rules.auto_penalties_enabled ? 'فعال' : 'غیرفعال'})`);
    return { ok: true, ...getPointRulesMeta(cid), rules, centers };
  });
  r.post('/api/admin/point-rules/sync-barpa', A, (ctx) => {
    const centers = all('SELECT id, name, slug FROM centers ORDER BY id');
    const cid = Number(ctx.body?.center_id) || centers[0]?.id || 1;
    const res = syncAllBarpaPoints(cid);
    logAudit(ctx, 'point_rules.sync_barpa', 'center', cid, `اعمال امتیاز برپا برای ${res.awarded_count} کارنامه (مجموع ${res.total_points} امتیاز)`);
    return { ok: true, ...res };
  });
}
