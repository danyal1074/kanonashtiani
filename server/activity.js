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

// ---------- ردیابی زنده فعالیت همه نقش‌ها (دانش‌آموز، معلم، مشاور، مدیر) برای پنل مدیر کل ----------
let liveTablesReady = false;
function ensureLiveTables() {
  if (liveTablesReady) return;
  run(`
    CREATE TABLE IF NOT EXISTS user_live_activity (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      center_id INTEGER,
      role TEXT NOT NULL,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_page TEXT NOT NULL DEFAULT '',
      last_action TEXT NOT NULL DEFAULT '',
      last_method TEXT NOT NULL DEFAULT 'GET',
      last_path TEXT NOT NULL DEFAULT '',
      hits_today INTEGER NOT NULL DEFAULT 1,
      hits_date TEXT NOT NULL DEFAULT ''
    )
  `);
  run('CREATE INDEX IF NOT EXISTS ix_ula_seen ON user_live_activity(last_seen_at)');
  run(`
    CREATE TABLE IF NOT EXISTS user_activity_events (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      action_label TEXT NOT NULL,
      page_label TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'GET',
      path TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  run('CREATE INDEX IF NOT EXISTS ix_uae_created ON user_activity_events(id DESC)');
  liveTablesReady = true;
}

const ACTION_RULES = [
  ['/attendance', 'POST', 'ثبت حضور و غیاب'],
  ['/attendance', 'GET', 'مشاهده حضور و غیاب'],
  ['/exams', 'POST', 'ثبت یا ارسال آزمون'],
  ['/exams', 'GET', 'مشاهده آزمون‌ها'],
  ['/assignments', 'POST', 'ارسال یا ثبت تکلیف'],
  ['/assignments', 'GET', 'مشاهده تکالیف'],
  ['/homework', 'POST', 'بارگذاری تکلیف'],
  ['/groups', 'POST', 'ارسال پیام در گروه'],
  ['/groups', 'GET', 'مطالعه پیام‌رسان گروهی'],
  ['/pv', 'POST', 'ارسال پیام خصوصی'],
  ['/pv', 'GET', 'مشاهده چت خصوصی'],
  ['/messages', 'POST', 'ارسال پیام'],
  ['/messages', 'GET', 'مشاهده پیام‌ها'],
  ['/payment', 'POST', 'ثبت رسید شهریه'],
  ['/receipts', 'POST', 'بررسی رسید شهریه'],
  ['/receipts', 'GET', 'مشاهده رسیدهای شهریه'],
  ['/fees', 'GET', 'بررسی وضعیت شهریه'],
  ['/accounting', 'GET', 'مشاهده حسابداری'],
  ['/study', 'POST', 'ثبت گزارش مطالعه / پومودورو'],
  ['/study', 'GET', 'مشاهده مطالعه و پومودورو'],
  ['/pomodoro', 'POST', 'ثبت پومودورو'],
  ['/textbook', 'GET', 'مطالعه کتاب درسی / تمرین'],
  ['/hoosh', 'GET', 'استفاده از استودیوی هوش'],
  ['/hoosh', 'POST', 'آزمون در استودیوی هوش'],
  ['/barpa', 'GET', 'مشاهده کارنامه برپا'],
  ['/materials', 'POST', 'بارگذاری جزوه / فایل آموزشی'],
  ['/materials', 'GET', 'مشاهده فایل‌های آموزشی'],
  ['/profile', 'GET', 'مشاهده پروفایل'],
  ['/info', 'PUT', 'ویرایش اطلاعات پروفایل'],
  ['/students', 'POST', 'ثبت یا مدیریت دانش‌آموز'],
  ['/students', 'GET', 'مشاهده لیست دانش‌آموزان'],
  ['/schedule', 'GET', 'مشاهده برنامه هفتگی'],
  ['/announcements', 'POST', 'ارسال اطلاعیه'],
  ['/announcements', 'GET', 'مشاهده اطلاعیه‌ها'],
  ['/plans', 'POST', 'تنظیم برنامه مشاوره‌ای'],
  ['/plans', 'GET', 'مشاهده برنامه مشاوره‌ای'],
  ['/sessions', 'GET', 'مشاهده جلسات'],
  ['/online', 'GET', 'ورود به کلاس آنلاین'],
  ['/qb/', 'GET', 'کار با بانک سوال'],
  ['/qb/', 'POST', 'ثبت سوال / آزمون بانک سوال'],
  ['/shop', 'GET', 'مشاهده فروشگاه کانون'],
  ['/dashboard', 'GET', 'مشاهده داشبورد'],
  ['/overview', 'GET', 'مشاهده داشبورد'],
];

export function describeUserAction(rawPath = '', method = 'GET') {
  const p = String(rawPath || '').toLowerCase();
  const m = String(method || 'GET').toUpperCase();
  for (const [sub, ruleMethod, label] of ACTION_RULES) {
    if (p.includes(sub) && (ruleMethod === m || (ruleMethod === 'POST' && (m === 'PUT' || m === 'PATCH')))) {
      return label;
    }
  }
  const page = describeActivityPage(p);
  if (m === 'POST' || m === 'PUT' || m === 'PATCH') return `ثبت/ویرایش در ${page}`;
  if (m === 'DELETE') return `حذف مورد در ${page}`;
  return `مشاهده ${page}`;
}

const lastLiveWrite = new Map();
let eventCounter = 0;

export function recordUserActivity(user, rawPath = '', method = 'GET') {
  if (!user || !user.id) return;
  if (user.role === 'student') recordStudentActivity(user, rawPath);
  if (user.role === 'admin') return;
  const p = String(rawPath || '');
  if (p === '/api/me' || p === '/api/me/ping' || p === '/api/notifications' || p.startsWith('/api/public')) return;

  ensureLiveTables();
  const today = ymd();
  const m = String(method || 'GET').toUpperCase();
  const actionLabel = describeUserAction(p, m);
  const pageLabel = describeActivityPage(p);
  const nowMs = Date.now();
  const prev = lastLiveWrite.get(user.id);
  const isWrite = m !== 'GET';
  if (!isWrite && prev && prev.action === actionLabel && nowMs - prev.ts < 20_000) return;
  lastLiveWrite.set(user.id, { ts: nowMs, action: actionLabel });

  try {
    run(`
      INSERT INTO user_live_activity (user_id, center_id, role, last_seen_at, last_page, last_action, last_method, last_path, hits_today, hits_date)
      VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        center_id = excluded.center_id,
        role = excluded.role,
        last_seen_at = datetime('now'),
        last_page = excluded.last_page,
        last_action = excluded.last_action,
        last_method = excluded.last_method,
        last_path = excluded.last_path,
        hits_today = CASE WHEN user_live_activity.hits_date = excluded.hits_date THEN user_live_activity.hits_today + 1 ELSE 1 END,
        hits_date = excluded.hits_date
    `, user.id, user.center_id || null, user.role, pageLabel, actionLabel, m, p.slice(0, 120), today);

    run(
      'INSERT INTO user_activity_events (user_id, role, action_label, page_label, method, path) VALUES (?,?,?,?,?,?)',
      user.id, user.role, actionLabel, pageLabel, m, p.slice(0, 120)
    );
    eventCounter++;
    if (eventCounter % 100 === 0) {
      run('DELETE FROM user_activity_events WHERE id NOT IN (SELECT id FROM user_activity_events ORDER BY id DESC LIMIT 500)');
    }
  } catch { /* خطای ردیابی نباید درخواست اصلی را متوقف کند */ }
}

export function adminActivityStats(centerId) {
  ensureActivityTables();
  ensureLiveTables();
  const st = centerId ? managerActivityStats(centerId) : {
    total_students: 0, online_now: 0,
    today: { unique: 0, hits: 0 }, week: { unique: 0, hits: 0 }, month: { unique: 0, hits: 0, label: '' },
    online_students: [], today_students: [],
  };
  const today = ymd();

  const onlineAll = all(`
    SELECT u.id, u.full_name, u.role, u.is_counselor, s.grade, c.name AS class_name,
           a.last_page, a.last_action, a.last_method, a.last_seen_at, a.hits_today
    FROM user_live_activity a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE u.active = 1 AND a.last_seen_at >= datetime('now', '-5 minutes')
    ORDER BY a.last_seen_at DESC
    LIMIT 100
  `);

  const todayAll = all(`
    SELECT u.id, u.full_name, u.role, u.is_counselor, s.grade, c.name AS class_name,
           a.last_page, a.last_action, a.last_seen_at, a.hits_today
    FROM user_live_activity a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE u.active = 1 AND a.hits_date = ?
    ORDER BY a.last_seen_at DESC
    LIMIT 100
  `, today);

  const recentEvents = all(`
    SELECT e.id, e.user_id, u.full_name, e.role, u.is_counselor, s.grade, c.name AS class_name,
           e.action_label, e.page_label, e.method, e.created_at
    FROM user_activity_events e
    JOIN users u ON u.id = e.user_id
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN classes c ON c.id = s.class_id
    ORDER BY e.id DESC
    LIMIT 60
  `);

  const byRole = { student: 0, teacher: 0, counselor: 0, manager: 0 };
  for (const x of onlineAll) {
    if (x.role === 'teacher' && x.is_counselor) byRole.counselor++;
    else if (byRole[x.role] !== undefined) byRole[x.role]++;
  }

  return {
    online_now: Math.max(st.online_now, onlineAll.length),
    online_by_role: byRole,
    today_unique: Math.max(st.today.unique, todayAll.length),
    today_hits: st.today.hits + todayAll.filter((x) => x.role !== 'student').reduce((a, x) => a + (x.hits_today || 0), 0),
    week_unique: Math.max(st.week.unique, todayAll.length),
    week_hits: Math.max(st.week.hits, st.today.hits + todayAll.filter((x) => x.role !== 'student').reduce((a, x) => a + (x.hits_today || 0), 0)),
    month_unique: Math.max(st.month.unique, todayAll.length),
    month_hits: st.month.hits,
    month_label: st.month.label,
    online_users: onlineAll.length ? onlineAll : st.online_students.map((x) => ({ ...x, role: 'student', last_action: `مشاهده ${x.last_page || 'پنل'}` })),
    today_users: todayAll.length ? todayAll : st.today_students.map((x) => ({ ...x, role: 'student', last_action: `مشاهده ${x.last_page || 'پنل'}`, hits_today: x.hits })),
    recent_events: recentEvents,
  };
}
