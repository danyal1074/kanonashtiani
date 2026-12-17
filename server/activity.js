// ردیابی حضور آنلاین و آمار بازدید روزانه، هفتگی و ماهانه دانش‌آموزان کانون
import { all, get, run } from './db.js';
import { JMONTHS, j2g, jMonthOf, weekStart, ymd } from './util.js';

const PAGE_LABELS = [
  ['/home', 'صفحه اصلی'],
  ['/lessons', 'درس‌ها و برنامه'],
  ['/subjects', 'درس‌ها'],
  ['/assignments', 'تکالیف'],
  ['/exams', 'آزمون‌ها'],
  ['/self-exam', 'آزمون خودارزیابی'],
  ['/barpa', 'کارنامه برپا'],
  ['/pomodoro', 'پومودورو و مطالعه'],
  ['/study', 'گزارش مطالعه'],
  ['/messages', 'پیام‌رسان کانون'],
  ['/groups', 'پیام‌رسان کانون'],
  ['/pv', 'پیام‌رسان کانون'],
  ['/textbooks', 'کتاب‌های درسی'],
  ['/exercises', 'تمرین‌های کتاب'],
  ['/hoosh', 'استودیوی هوش'],
  ['/online', 'کلاس آنلاین'],
  ['/timetable', 'برنامه هفتگی'],
  ['/shop', 'فروشگاه'],
  ['/counselor', 'مشاوره'],
  ['/announcements', 'اطلاعیه‌ها'],
  ['/records', 'کارنامه و فاکتور'],
  ['/payment', 'حق عضویت'],
  ['/account', 'حساب کاربری'],
  ['/profile', 'پروفایل'],
];

export function describeActivityPage(rawPath = '') {
  const p = String(rawPath || '').toLowerCase();
  for (const [prefix, label] of PAGE_LABELS) {
    if (p.includes(prefix)) return label;
  }
  return 'پنل دانش‌آموز';
}

let tablesReady = false;
function ensureActivityTables() {
  if (tablesReady) return;
  run(`
    CREATE TABLE IF NOT EXISTS student_presence (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_page TEXT NOT NULL DEFAULT '',
      last_seen_date TEXT NOT NULL DEFAULT ''
    )
  `);
  run('CREATE INDEX IF NOT EXISTS ix_sp_center_seen ON student_presence(center_id, last_seen_at)');
  run(`
    CREATE TABLE IF NOT EXISTS student_daily_visits (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      center_id INTEGER NOT NULL REFERENCES centers(id) ON DELETE CASCADE,
      visit_date TEXT NOT NULL,
      hits INTEGER NOT NULL DEFAULT 1,
      first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, visit_date)
    )
  `);
  run('CREATE INDEX IF NOT EXISTS ix_sdv_center_date ON student_daily_visits(center_id, visit_date)');
  tablesReady = true;
}

// کش سبک در حافظه برای جلوگیری از نوشتن تکراری روی هر درخواست متوالی (هر ۳۰ ثانیه یا تغییر صفحه)
const lastWrite = new Map();

export function recordStudentActivity(user, rawPage = '', { force = false } = {}) {
  if (!user || user.role !== 'student' || !user.center_id) return;
  ensureActivityTables();
  const page = describeActivityPage(rawPage);
  const today = ymd();
  const nowMs = Date.now();
  const prev = lastWrite.get(user.id);
  if (!force && prev && prev.date === today && prev.page === page && nowMs - prev.ts < 30_000) {
    return;
  }
  lastWrite.set(user.id, { ts: nowMs, page, date: today });

  try {
    run(`
      INSERT INTO student_presence (user_id, center_id, last_seen_at, last_page, last_seen_date)
      VALUES (?, ?, datetime('now'), ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        center_id = excluded.center_id,
        last_seen_at = datetime('now'),
        last_page = CASE WHEN excluded.last_page <> '' THEN excluded.last_page ELSE student_presence.last_page END,
        last_seen_date = excluded.last_seen_date
    `, user.id, user.center_id, page, today);

    run(`
      INSERT INTO student_daily_visits (user_id, center_id, visit_date, hits, first_seen_at, last_seen_at)
      VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
      ON CONFLICT(user_id, visit_date) DO UPDATE SET
        hits = hits + 1,
        last_seen_at = datetime('now')
    `, user.id, user.center_id, today);
  } catch {
    /* در تست‌های موقت پیش از ایجاد جدول خطا متوقف نکند */
  }
}

export function managerActivityStats(centerId) {
  ensureActivityTables();
  const today = ymd();
  const wStart = weekStart(today);
  const [jy, jm] = jMonthOf(today);
  const [mg, mm, md] = j2g(jy, jm, 1);
  const mStart = `${mg}-${String(mm).padStart(2, '0')}-${String(md).padStart(2, '0')}`;
  const monthName = JMONTHS[jm - 1] || 'این ماه';

  const totalStudents = get(
    `SELECT COUNT(*) n FROM users WHERE center_id = ? AND role = 'student' AND active = 1`,
    centerId,
  ).n;

  const onlineRow = get(
    `SELECT COUNT(*) n
     FROM student_presence sp
     JOIN users u ON u.id = sp.user_id
     WHERE sp.center_id = ? AND u.role = 'student' AND u.active = 1
       AND sp.last_seen_at >= datetime('now', '-5 minutes')`,
    centerId,
  );

  const todayRow = get(
    `SELECT COUNT(DISTINCT sdv.user_id) unique_users, COALESCE(SUM(sdv.hits), 0) hits
     FROM student_daily_visits sdv
     JOIN users u ON u.id = sdv.user_id
     WHERE sdv.center_id = ? AND u.role = 'student' AND u.active = 1 AND sdv.visit_date = ?`,
    centerId, today,
  );

  const weekRow = get(
    `SELECT COUNT(DISTINCT sdv.user_id) unique_users, COALESCE(SUM(sdv.hits), 0) hits
     FROM student_daily_visits sdv
     JOIN users u ON u.id = sdv.user_id
     WHERE sdv.center_id = ? AND u.role = 'student' AND u.active = 1
       AND sdv.visit_date >= ? AND sdv.visit_date <= ?`,
    centerId, wStart, today,
  );

  const monthRow = get(
    `SELECT COUNT(DISTINCT sdv.user_id) unique_users, COALESCE(SUM(sdv.hits), 0) hits
     FROM student_daily_visits sdv
     JOIN users u ON u.id = sdv.user_id
     WHERE sdv.center_id = ? AND u.role = 'student' AND u.active = 1
       AND sdv.visit_date >= ? AND sdv.visit_date <= ?`,
    centerId, mStart, today,
  );

  const onlineStudents = all(
    `SELECT u.id, u.full_name, s.grade, c.name AS class_name, sp.last_page, sp.last_seen_at
     FROM student_presence sp
     JOIN users u ON u.id = sp.user_id
     LEFT JOIN students s ON s.user_id = u.id
     LEFT JOIN classes c ON c.id = s.class_id
     WHERE sp.center_id = ? AND u.role = 'student' AND u.active = 1
       AND sp.last_seen_at >= datetime('now', '-5 minutes')
     ORDER BY sp.last_seen_at DESC
     LIMIT 60`,
    centerId,
  );

  const todayStudents = all(
    `SELECT u.id, u.full_name, s.grade, c.name AS class_name, sdv.hits, sdv.last_seen_at,
            COALESCE(sp.last_page, 'پنل دانش‌آموز') AS last_page
     FROM student_daily_visits sdv
     JOIN users u ON u.id = sdv.user_id
     LEFT JOIN students s ON s.user_id = u.id
     LEFT JOIN classes c ON c.id = s.class_id
     LEFT JOIN student_presence sp ON sp.user_id = u.id
     WHERE sdv.center_id = ? AND u.role = 'student' AND u.active = 1 AND sdv.visit_date = ?
     ORDER BY sdv.last_seen_at DESC
     LIMIT 60`,
    centerId, today,
  );

  return {
    total_students: totalStudents,
    online_now: Number(onlineRow?.n || 0),
    today: { unique: Number(todayRow?.unique_users || 0), hits: Number(todayRow?.hits || 0) },
    week: { unique: Number(weekRow?.unique_users || 0), hits: Number(weekRow?.hits || 0), from: wStart },
    month: { unique: Number(monthRow?.unique_users || 0), hits: Number(monthRow?.hits || 0), label: monthName },
    online_students: onlineStudents,
    today_students: todayStudents,
  };
}
