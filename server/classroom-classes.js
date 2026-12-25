// آینهٔ «کلاس‌های کلاس مجازی» در پنل رشد نخبه.
// کلاس‌هایی که در پنل کلاس مجازی (class.<domain>) تعریف می‌شوند — با معلم و پایه — به‌صورت فقط-خواندنی
// از پایگاه‌دادهٔ همان سامانه خوانده و در پنل آینه می‌شوند تا مدیر و دانش‌آموز آن‌ها را ببینند.
// هیچ نوشتنی در سامانهٔ کلاس انجام نمی‌شود؛ فقط SELECT با دسترسی محدود.
//
// متغیرهای محیطی:
//   CLASSROOM_DB_CONTAINER   نام کانتینر Postgres کلاس مجازی (نبودنش = قابلیت خاموش)
//   CLASSROOM_DB_USER        پیش‌فرض: classroom
//   CLASSROOM_DB_NAME        پیش‌فرض: english_classroom
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { all, get, run, tx } from './db.js';

const exec = promisify(execFile);

const CONTAINER = String(process.env.CLASSROOM_DB_CONTAINER || '').trim();
const DB_USER = String(process.env.CLASSROOM_DB_USER || 'classroom').trim();
const DB_NAME = String(process.env.CLASSROOM_DB_NAME || 'english_classroom').trim();

export const mirrorEnabled = () => !!CONTAINER;

// فقط کلاس‌های واقعی: آرشیونشده نه، دمویی نه، و بدون پایه نه (کلاس‌های تست معمولاً پایه ندارند).
const SQL = `
SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json) FROM (
  SELECT c.id::text AS ext_id,
         c.title,
         c.grade,
         c.subject::text AS subject,
         c.mode::text    AS mode,
         u."displayName" AS teacher,
         c."scheduledAt"::text AS scheduled_at,
         c."durationMinutes"   AS duration_min,
         COALESCE((
           SELECT json_agg(i."externalUserId")
           FROM class_members cm
           JOIN identities i ON i."userId" = cm."studentId" AND i.provider = 'KANOON'
           WHERE cm."classId" = c.id
         ), '[]'::json) AS members
  FROM classes c
  JOIN users u ON u.id = c."teacherId"
  WHERE c."archivedAt" IS NULL
    AND c."isDemo" = false
    AND c.grade IS NOT NULL
) t;`;

// خواندن فقط-خواندنی. docker exec psql با تایم‌اوت؛ خروجی یک ستون JSON است.
export async function fetchRemoteClasses({ timeout = 20000 } = {}) {
  if (!mirrorEnabled()) throw new Error('mirror-not-configured');
  const { stdout } = await exec(
    'docker',
    ['exec', CONTAINER, 'psql', '-U', DB_USER, '-d', DB_NAME, '-tA', '-c', SQL],
    { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );
  const text = String(stdout || '').trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [];
}

const str = (v, max) => (v == null ? null : String(v).trim().slice(0, max) || null);
const intOrNull = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 ? Number(v) : null);

// اگر مهاجرت روی این نصب اجرا نشده باشد (مثلاً user_version ناسازگار)، جداول را می‌سازیم.
function ensureTables() {
  if (get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='classroom_classes'")) return;
  run(`CREATE TABLE IF NOT EXISTS classroom_classes (
    ext_id TEXT PRIMARY KEY, title TEXT NOT NULL, grade INTEGER, subject TEXT, mode TEXT,
    teacher_name TEXT, scheduled_at TEXT, duration_min INTEGER,
    archived INTEGER NOT NULL DEFAULT 0, synced_at TEXT NOT NULL)`);
  run(`CREATE TABLE IF NOT EXISTS classroom_class_members (
    ext_id TEXT NOT NULL, student_id INTEGER NOT NULL, PRIMARY KEY (ext_id, student_id))`);
  run('CREATE INDEX IF NOT EXISTS ix_ccm_student ON classroom_class_members(student_id)');
}

// همگام‌سازی کامل: درج/به‌روزرسانی کلاس‌ها و عضویت‌ها؛ کلاس‌های حذف/آرشیوشده غیرفعال می‌شوند.
export async function syncClasses() {
  ensureTables();
  const rows = await fetchRemoteClasses();
  const now = new Date().toISOString();
  const seen = new Set();
  let added = 0, updated = 0, members = 0;

  tx(() => {
    for (const r of rows) {
      const ext = str(r.ext_id, 64);
      if (!ext) continue;
      const title = str(r.title, 80) || 'کلاس بدون نام';
      seen.add(ext);
      const existed = !!get('SELECT 1 FROM classroom_classes WHERE ext_id=?', ext);
      run(
        `INSERT INTO classroom_classes (ext_id,title,grade,subject,mode,teacher_name,scheduled_at,duration_min,archived,synced_at)
         VALUES (?,?,?,?,?,?,?,?,0,?)
         ON CONFLICT(ext_id) DO UPDATE SET
           title=excluded.title, grade=excluded.grade, subject=excluded.subject, mode=excluded.mode,
           teacher_name=excluded.teacher_name, scheduled_at=excluded.scheduled_at,
           duration_min=excluded.duration_min, archived=0, synced_at=excluded.synced_at`,
        ext, title, intOrNull(r.grade), str(r.subject, 24), str(r.mode, 16),
        str(r.teacher, 80), str(r.scheduled_at, 32), intOrNull(r.duration_min), now,
      );
      existed ? updated++ : added++;

      run('DELETE FROM classroom_class_members WHERE ext_id=?', ext);
      const list = Array.isArray(r.members) ? r.members : [];
      for (const raw of list) {
        const sid = Number(raw);
        if (!Number.isInteger(sid) || sid <= 0) continue;
        if (!get('SELECT 1 FROM users WHERE id=?', sid)) continue; // دانش‌آموزی که در پنل نیست
        run('INSERT OR IGNORE INTO classroom_class_members (ext_id, student_id) VALUES (?,?)', ext, sid);
        members++;
      }
    }
    // کلاس‌هایی که دیگر در کلاس مجازی نیستند یا آرشیو شده‌اند
    for (const k of all('SELECT ext_id FROM classroom_classes WHERE archived=0')) {
      if (!seen.has(k.ext_id)) run('UPDATE classroom_classes SET archived=1, synced_at=? WHERE ext_id=?', now, k.ext_id);
    }
  });

  return { total: rows.length, added, updated, members };
}

// فهرست برای پنل مدیر
export function listMirroredClasses(centerId) {
  try {
    return all(`SELECT c.ext_id, c.title, c.grade, c.subject, c.mode, c.teacher_name,
                     c.scheduled_at, c.duration_min, c.synced_at,
                     (SELECT COUNT(*) FROM classroom_class_members m JOIN users u ON u.id=m.student_id WHERE m.ext_id=c.ext_id AND u.center_id=?) AS members
              FROM classroom_classes c
              WHERE c.archived = 0 AND EXISTS (SELECT 1 FROM classroom_class_members m JOIN users u ON u.id=m.student_id WHERE m.ext_id=c.ext_id AND u.center_id=?)
              ORDER BY c.grade, c.title`, centerId, centerId);
  } catch { return []; } // جدول هنوز ساخته نشده (مثلاً مهاجرت اجرا نشده)
}

// کلاس‌های یک دانش‌آموز از آینه (برای صفحه «کلاس آنلاین» وقتی اتصال زندهٔ کلاس برقرار نیست)
export function mirroredClassesForStudent(studentId) {
  return all(`SELECT c.ext_id, c.title, c.subject, c.grade, c.teacher_name, c.scheduled_at, c.duration_min
              FROM classroom_classes c
              JOIN classroom_class_members m ON m.ext_id = c.ext_id
              WHERE m.student_id = ? AND c.archived = 0
              ORDER BY c.scheduled_at`, studentId);
}

// وضعیت برای نمایش در پنل
export function mirrorStatus() {
  try {
    const row = get('SELECT COUNT(*) n, MAX(synced_at) last FROM classroom_classes WHERE archived=0') || {};
    return { enabled: mirrorEnabled(), classes: row.n || 0, last_sync: row.last || null };
  } catch {
    return { enabled: mirrorEnabled(), classes: 0, last_sync: null };
  }
}
