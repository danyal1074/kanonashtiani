// شمارندهٔ نشان (بج) منو برای همهٔ موضوعات پنل‌ها.
// دو دسته کلید داریم:
//  - کارهای باقی‌مانده (pending): تا وقتی انجام نشوند نشان می‌مانند (تکلیف ارسال‌نشده، رسید بررسی‌نشده، بدهی و…)
//  - محتوای تازه (new): با باز کردن همان بخش «دیده‌شده» می‌شوند (تکالیف ارسال‌شده برای معلم، گزارش‌های مطالعه)
import { all, get, run } from './db.js';
import { announcementsFor, jalaliMonthContext, feeStatus } from './logic.js';

export const NOTIF_KEYS = ['messages', 'announcements', 'assignments', 'submissions', 'exams', 'receipts', 'fees', 'reports', 'sessions'];
// کلیدهایی که با بازدید «دیده‌شده» می‌شوند
export const SEEN_KEYS = new Set(['submissions', 'reports', 'sessions']);

export function notifSeenAt(userId, key) {
  return get('SELECT seen_at FROM notif_seen WHERE user_id=? AND key=?', userId, key)?.seen_at || null;
}

export function markNotifSeen(userId, key) {
  if (!SEEN_KEYS.has(key)) return false;
  run(`INSERT INTO notif_seen (user_id, key, seen_at) VALUES (?,?,datetime('now'))
    ON CONFLICT(user_id, key) DO UPDATE SET seen_at=datetime('now')`, userId, key);
  return true;
}

const num = (row) => Number(row?.n || 0);

export function notificationCounts(u) {
  const out = { messages: 0, announcements: 0, assignments: 0, submissions: 0, exams: 0, receipts: 0, fees: 0, reports: 0, sessions: 0 };

  out.messages = num(get('SELECT COUNT(*) n FROM messages WHERE to_id=? AND read_at IS NULL', u.id));
  try { out.announcements = announcementsFor(u).filter((a) => !a.seen_at).length; } catch { out.announcements = 0; }

  if (u.role === 'student') {
    const s = get('SELECT grade, class_id FROM students WHERE user_id=?', u.id);
    if (s) {
      out.assignments = num(get(`SELECT COUNT(*) n FROM assignments a
        WHERE a.class_id=? AND a.deadline >= datetime('now')
        AND NOT EXISTS (SELECT 1 FROM submissions sub WHERE sub.assignment_id=a.id AND sub.student_id=?)`, s.class_id, u.id));
      out.exams = num(get(`SELECT COUNT(*) n FROM exams e
        WHERE e.kind='online' AND e.center_id=? AND e.grade=? AND (e.class_id IS NULL OR e.class_id=?)
        AND NOT EXISTS (SELECT 1 FROM exam_results r WHERE r.exam_id=e.id AND r.student_id=?)`, u.center_id, s.grade, s.class_id, u.id));
      try {
        const f = feeStatus(u.id);
        out.fees = f && Number(f.amount) > 0 && ['unpaid', 'rejected'].includes(f.status) ? 1 : 0;
      } catch { out.fees = 0; }
    }
  }

  if (u.role === 'teacher') {
    const since = notifSeenAt(u.id, 'submissions');
    out.submissions = num(get(`SELECT COUNT(*) n FROM submissions sub JOIN assignments a ON a.id=sub.assignment_id
      WHERE a.teacher_id=? AND sub.submitted_at > COALESCE(?, datetime('now','-7 days')) AND sub.submitted_at <= datetime('now')`, u.id, since));
  }

  if (u.role === 'teacher' || u.role === 'counselor') {
    const sinceR = notifSeenAt(u.id, 'reports');
    out.reports = num(get("SELECT COUNT(*) n FROM study_reports WHERE center_id=? AND updated_at > COALESCE(?, datetime('now','-7 days')) AND updated_at <= datetime('now')", u.center_id, sinceR));
  }

  if (u.role === 'manager' || u.role === 'admin') {
    out.receipts = num(get(`SELECT COUNT(*) n FROM payments p JOIN users us ON us.id=p.student_id
      WHERE us.center_id=? AND p.status='pending'`, u.center_id));
    // بدهکاران ماه قبل (همان مبنای بورد واریزی‌ها)
    try {
      const ctx = jalaliMonthContext();
      out.fees = num(get(`SELECT COUNT(*) n FROM users u JOIN students s ON s.user_id=u.id
        WHERE u.center_id=? AND u.active=1 AND u.role='student' AND date(u.created_at) < ?
        AND COALESCE((SELECT amount FROM fee_settings fs WHERE fs.center_id=u.center_id AND fs.grade=s.grade), 0) > 0
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.student_id=u.id AND p.status='approved' AND p.invoice_id IS NULL
          AND ((p.period IS NOT NULL AND (p.period LIKE ? OR p.period LIKE '%کل سال%'))
            OR (p.period IS NULL AND date(p.created_at) >= ? AND date(p.created_at) < ?)))`,
      u.center_id, ctx.curStart, `%${ctx.prevName}%`, ctx.prevStart, ctx.curStart));
    } catch { out.fees = 0; }
  }

  return out;
}
