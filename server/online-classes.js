// کلاس‌های آنلاین تعریف‌شده توسط مدیر کانون → ارسال به سامانهٔ کلاس مجازی
// منبع حقیقت: پنل رشد. هر رکورد = (کلاس پنل × درس × معلم × زمان)
import { db, all, get, run } from './db.js';
import { classroomCall, ClassroomError } from './classroom.js';
import { livekitEnabled } from './livekit.js';

const DDL = `CREATE TABLE IF NOT EXISTS online_classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  center_id INTEGER NOT NULL,
  class_id INTEGER NOT NULL,
  subject TEXT NOT NULL DEFAULT 'MATH',
  teacher_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  starts_at TEXT,
  duration_min INTEGER NOT NULL DEFAULT 45,
  ext_id TEXT NOT NULL UNIQUE,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
)`;

export function ensureOnlineTable() {
  try {
    if (!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='online_classes'")) db.exec(DDL);
  } catch (e) {
    console.warn('[online-classes] ensure:', e.message);
  }
}

const SUBJECTS = { MATH: 'ریاضی', SCIENCE: 'علوم', IQ: 'هوش و استعداد', ENGLISH: 'زبان انگلیسی', PERSIAN: 'فارسی و نگارش' };
// نام درس فارسی پنل → شناسهٔ درس در سامانهٔ کلاس مجازی
const SUBJECT_IDS = { 'ریاضی': 'MATH', 'علوم': 'SCIENCE', 'هوش و استعداد': 'IQ', 'زبان انگلیسی': 'ENGLISH', 'فارسی': 'PERSIAN', 'فارسی و نگارش': 'PERSIAN' };
const SUBJECT_ID_SET = new Set(['MATH','SCIENCE','IQ','ENGLISH','PERSIAN']);
const toSubjectId = (s) => { const v = String(s || '').trim(); return SUBJECT_IDS[v] || (SUBJECT_ID_SET.has(v) ? v : 'MATH'); };
const gradeOf = (g) => (Number.isInteger(g) ? g : null);
const genderOf = (name) => (/دختر/.test(name) ? 'f' : /پسر/.test(name) ? 'm' : null);

// فهرست برای مدیر
export function listOnlineClasses(centerId) {
  ensureOnlineTable();
  return all(`SELECT o.*, c.name class_name, c.grade, t.full_name teacher_name,
                     (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=o.class_id AND u.active=1) AS students
              FROM online_classes o
              JOIN classes c ON c.id = o.class_id
              JOIN users t ON t.id = o.teacher_id
              WHERE o.center_id = ? AND o.archived = 0
              ORDER BY o.id DESC`, centerId);
}

// فهرست کامل برای مدیر سامانه (همه کانون‌ها + جلسات آنلاین معلمان)
export function listAllOnlineClasses() {
  ensureOnlineTable();
  const oc = all(`SELECT o.id, ('oc-' || o.id) room_key, o.center_id, o.class_id, o.subject, o.teacher_id, o.title, o.starts_at, o.duration_min, o.created_at,
                         c.name class_name, c.grade, t.full_name teacher_name, cn.name center_name,
                         (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=o.class_id AND u.active=1) AS students,
                         'class' AS kind
                  FROM online_classes o
                  JOIN classes c ON c.id = o.class_id
                  LEFT JOIN users t ON t.id = o.teacher_id
                  LEFT JOIN centers cn ON cn.id = o.center_id
                  WHERE o.archived = 0
                  ORDER BY o.id DESC`);
  const os = all(`SELECT s.id, ('os-' || s.id) room_key, s.center_id, s.class_id, 'MATH' AS subject, s.teacher_id, s.title, s.starts_at, s.duration_min, s.starts_at AS created_at,
                         c.name class_name, c.grade, t.full_name teacher_name, cn.name center_name,
                         (SELECT COUNT(*) FROM students st JOIN users u ON u.id=st.user_id WHERE st.class_id=s.class_id AND u.active=1) AS students,
                         'session' AS kind
                  FROM online_sessions s
                  JOIN classes c ON c.id = s.class_id
                  LEFT JOIN users t ON t.id = s.teacher_id
                  LEFT JOIN centers cn ON cn.id = s.center_id
                  WHERE s.ended_at IS NULL
                  ORDER BY s.id DESC LIMIT 50`);
  return [...oc, ...os];
}

export function listTeacherOnlineClasses(teacherId) {
  ensureOnlineTable();
  return all(`SELECT o.*, c.name class_name, c.grade,
                     (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=o.class_id AND u.active=1) AS students
              FROM online_classes o JOIN classes c ON c.id=o.class_id
              WHERE (o.teacher_id = ? OR c.center_id = (SELECT center_id FROM users WHERE id = ?)) AND o.archived = 0 ORDER BY o.id DESC`, teacherId, teacherId);
}

// ارسال یک کلاس به سامانهٔ کلاس مجازی (امضاشده)
export async function pushOnlineClass(row) {
  const cls = get('SELECT id, name, grade FROM classes WHERE id=?', row.class_id);
  if (!cls) throw new Error('کلاس پنل پیدا نشد');
  const members = all(`SELECT u.id FROM students s JOIN users u ON u.id=s.user_id
                       WHERE s.class_id=? AND u.active=1`, row.class_id).map((x) => String(x.id));
  const payload = {
    classes: [{
      externalId: row.ext_id,
      title: row.title || `${cls.name} — پایه ${cls.grade} · ${SUBJECTS[row.subject] || row.subject}`,
      teacherExternalId: String(row.teacher_id),
      grade: gradeOf(cls.grade),
      gender: genderOf(cls.name),
      subject: toSubjectId(row.subject),
      scheduledAt: row.starts_at || null,
      durationMinutes: row.duration_min || 45,
      memberExternalIds: members,
    }],
  };
  return classroomCall('POST', '/integrations/kanoon/panel/classes/sync', payload);
}

export async function createOnlineClass(centerId, body) {
  ensureOnlineTable();
  const classId = Number(body.class_id), teacherId = Number(body.teacher_id);
  const cls = get('SELECT id, center_id FROM classes WHERE id=?', classId);
  if (!cls || (centerId && cls.center_id !== centerId)) throw new Error('کلاس معتبر نیست');
  const resolvedCenter = cls.center_id;
  if (!get("SELECT 1 FROM users WHERE id=? AND active=1 AND role IN ('teacher','counselor','manager','admin')", teacherId)) throw new Error('معلم یا مدرس معتبر نیست');
  const subject = toSubjectId(body.subject);
  const duration = Math.max(10, Math.min(240, Number(body.duration_min) || 45));
  const startsAt = body.starts_at ? String(body.starts_at).slice(0, 32) : null;
  const title = String(body.title || '').trim().slice(0, 120);
  const r = run(`INSERT INTO online_classes (center_id,class_id,subject,teacher_id,title,starts_at,duration_min,ext_id)
                 VALUES (?,?,?,?,?,?,?,?)`, resolvedCenter, classId, subject, teacherId, title, startsAt, duration, 'pending');
  const id = Number(r.lastInsertRowid);
  run('UPDATE online_classes SET ext_id=? WHERE id=?', `roshd-online-${id}`, id);
  if (livekitEnabled()) return { ok: true, id, room_key: `oc-${id}`, pushed: true };
  const row = get('SELECT * FROM online_classes WHERE id=?', id);
  try {
    await pushOnlineClass(row);
    return { ok: true, id, room_key: `oc-${id}`, pushed: true };
  } catch (e) {
    console.warn('[online-classes] push:', e.message);
    return { ok: true, id, room_key: `oc-${id}`, pushed: false, push_error: e instanceof ClassroomError ? e.message : String(e.message) };
  }
}

export async function updateOnlineClass(centerId, id, body) {
  ensureOnlineTable();
  const row = get('SELECT * FROM online_classes WHERE id=? AND center_id=? AND archived=0', Number(id), centerId);
  if (!row) throw new Error('کلاس آنلاین پیدا نشد');
  const subject = toSubjectId(body.subject ?? row.subject);
  const duration = Math.max(10, Math.min(240, Number(body.duration_min) || row.duration_min));
  const startsAt = body.starts_at === undefined ? row.starts_at : (body.starts_at ? String(body.starts_at).slice(0, 32) : null);
  const title = body.title === undefined ? row.title : String(body.title).trim().slice(0, 120);
  const teacherId = body.teacher_id ? Number(body.teacher_id) : row.teacher_id;
  if (!get("SELECT 1 FROM users WHERE id=? AND role='teacher' AND center_id=?", teacherId, centerId)) throw new Error('معلم معتبر نیست');
  run('UPDATE online_classes SET subject=?, teacher_id=?, title=?, starts_at=?, duration_min=? WHERE id=?',
    subject, teacherId, title, startsAt, duration, row.id);
  const updated = get('SELECT * FROM online_classes WHERE id=?', row.id);
  try { await pushOnlineClass(updated); return { ok: true, pushed: true }; }
  catch (e) { console.warn('[online-classes] push:', e.message); return { ok: true, pushed: false, push_error: String(e.message) }; }
}

// شروع کلاس از داخل پنل رشد و گرفتن لینک ورود معلم (SSO یک‌بارمصرف)
export async function startOnlineClass(centerId, id, teacherId) {
  ensureOnlineTable();
  const row = get('SELECT * FROM online_classes WHERE id=? AND center_id=? AND archived=0', Number(id), centerId);
  if (!row) throw new Error('کلاس آنلاین پیدا نشد');
  if (row.teacher_id !== teacherId) throw new Error('این کلاس متعلق به شما نیست');
  const start = (ext) => classroomCall('POST', '/integrations/kanoon/panel/classes/start', { externalId: ext });
  try {
    return await start(row.ext_id);
  } catch (e) {
    // اگر کلاس در سامانهٔ کلاس مجازی نبود (مثلاً ارسال اولیه ناموفق بوده) یک‌بار بساز و دوباره تلاش کن
    if (e instanceof ClassroomError && e.status === 404) {
      await pushOnlineClass(row);
      return start(row.ext_id);
    }
    throw e;
  }
}

export async function archiveOnlineClass(centerId, id) {
  ensureOnlineTable();
  const row = centerId
    ? get('SELECT * FROM online_classes WHERE id=? AND center_id=? AND archived=0', Number(id), centerId)
    : get('SELECT * FROM online_classes WHERE id=? AND archived=0', Number(id));
  if (!row) throw new Error('کلاس آنلاین پیدا نشد');
  run('UPDATE online_classes SET archived=1 WHERE id=?', row.id);
  if (!livekitEnabled()) {
    try { await classroomCall('POST', '/integrations/kanoon/panel/classes/remove', { externalId: row.ext_id }); }
    catch (e) { console.warn('[online-classes] remove:', e.message); }
  }
  return { ok: true };
}
