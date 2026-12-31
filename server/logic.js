import {scoreExam} from './exam-scoring.js';
// منطق دامنه: امتیاز، سطح، رتبه، قفل پنل، اطلاعیه‌ها، مسیر یادگیری، جریمه‌های خودکار
import { all, get, run, tx } from './db.js';
import { ymd, addDays, weekStart, faWeekday, nowIso, jMonthOf, JMONTHS, j2g } from './util.js';
import { counselorCanSee } from './counselor-access.js';
import { getPointRules } from './point-rules.js';

export const LEVELS = [
  { min: 0, name: 'جوانه', icon: '🌱' },
  { min: 100, name: 'نهال', icon: '🌿' },
  { min: 250, name: 'شکوفه', icon: '🌸' },
  { min: 450, name: 'درخت', icon: '🌳' },
  { min: 700, name: 'ستاره', icon: '⭐' },
  { min: 1000, name: 'شهاب', icon: '☄️' },
  { min: 1400, name: 'کهکشان', icon: '🌌' },
  { min: 6000, min_active_days: 90, name: 'نخبه', icon: '🏆' },
];

export function levelOf(total, activeDays = 0) {
  total = Math.max(0, Number(total) || 0);
  activeDays = Math.max(0, Math.floor(Number(activeDays) || 0));
  let i = 0;
  while (i + 1 < LEVELS.length && total >= LEVELS[i + 1].min && activeDays >= (LEVELS[i + 1].min_active_days || 0)) i++;
  const cur = LEVELS[i], next = LEVELS[i + 1];
  const pointsProgress = next ? Math.min(100, Math.round(((total - cur.min) / (next.min - cur.min)) * 100)) : 100;
  const daysProgress = next?.min_active_days ? Math.min(100, Math.floor(activeDays / next.min_active_days * 100)) : 100;
  const elite = LEVELS[LEVELS.length - 1];
  return { index: i + 1, ...cur, active_days: activeDays,
    elite: { min_points: elite.min, required_days: elite.min_active_days, days_remaining: Math.max(0, elite.min_active_days - activeDays), points_remaining: Math.max(0, elite.min - total) },
    next: next ? { ...next, need: Math.max(0, next.min - total), days_remaining: Math.max(0, (next.min_active_days || 0) - activeDays) } : null,
    progress: Math.max(0, Math.min(pointsProgress, daysProgress)) };
}

// Count actual award dates, not editable study-report dates. Several awards on
// one day count once; penalties, redemptions and future-dated rows add no days.
export function studentLevel(studentId, total = totalPoints(studentId)) {
  const days = get(`SELECT COUNT(DISTINCT date(created_at)) n FROM points
    WHERE student_id=? AND amount>0 AND date(created_at)<=?`, studentId, ymd()).n;
  return levelOf(total, days);
}

export function addPoints(studentId, amount, category, reason, ref = null) {
  // Hoosh Studio is practice-only; prevent accidental reintroduction of its awards.
  if (category === 'استودیوی هوش' || category === 'استودیو هوش' || String(ref ?? '').startsWith('hoosh:')) return false;
  if (ref) {
    const r = run('INSERT OR IGNORE INTO points (student_id, amount, category, reason, ref) VALUES (?,?,?,?,?)', studentId, amount, category, reason, ref);
    return r.changes > 0;
  }
  run('INSERT INTO points (student_id, amount, category, reason) VALUES (?,?,?,?)', studentId, amount, category, reason);
  return true;
}

export const totalPoints = (sid) => Math.max(0, get('SELECT COALESCE(SUM(amount),0) t FROM points WHERE student_id=?', sid).t);

// ---------- مبناهای امتیاز: حضور والدین در همایش (+) و غیبت در آزمون (−) ----------
export const SEMINAR_ATTENDANCE_POINTS = 10;
export const EXAM_ABSENCE_POINTS = -10;

export function markSeminarAttendance(seminarId, studentId, status, markedBy = null) {
  const seminar = get('SELECT * FROM seminars WHERE id=?', seminarId);
  if (!seminar) return { ok: false, error: 'seminar_not_found' };
  const next = ['present', 'absent', 'excused'].includes(status) ? status : null;
  const ref = `seminar:${seminarId}`;
  tx(() => {
    if (next) {
      run(`INSERT INTO seminar_attendance (seminar_id, student_id, status, marked_by) VALUES (?,?,?,?)
        ON CONFLICT(seminar_id, student_id) DO UPDATE SET status=excluded.status, marked_by=excluded.marked_by`,
      seminarId, studentId, next, markedBy);
    } else {
      run('DELETE FROM seminar_attendance WHERE seminar_id=? AND student_id=?', seminarId, studentId);
    }
    // امتیاز همیشه از نو نوشته می‌شود تا تغییر وضعیت، امتیاز قبلی را پاک کند
    run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, ref);
    if (next === 'present') {
      const defSem = getPointRules(seminar.center_id).seminar_attendance;
      const pts = Number(seminar.points) > 0 ? Number(seminar.points) : defSem;
      addPoints(studentId, pts, 'همایش والدین', `حضور والدین در همایش «${seminar.title}»`, ref);
    }
  });
  return { ok: true, status: next };
}

export function markExamAbsence(examId, studentId, absent, markedBy = null) {
  const exam = get('SELECT id, title, center_id FROM exams WHERE id=?', examId);
  if (!exam) return { ok: false, error: 'exam_not_found' };
  const ref = `exam_absent:${examId}`;
  const absPts = getPointRules(exam.center_id).exam_absence;
  tx(() => {
    if (absent) {
      run('INSERT OR IGNORE INTO exam_absences (exam_id, student_id, marked_by) VALUES (?,?,?)', examId, studentId, markedBy);
      run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, ref);
      if (absPts < 0) addPoints(studentId, absPts, 'غیبت در آزمون', `غیبت در آزمون «${exam.title}»`, ref);
    } else {
      run('DELETE FROM exam_absences WHERE exam_id=? AND student_id=?', examId, studentId);
      run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, ref);
    }
  });
  return { ok: true, absent: Boolean(absent) };
}

export function gradeRanking(centerId, grade) {
  return all(`SELECT u.id, u.full_name, s.avatar, s.class_id, COALESCE(SUM(p.amount),0) total
    FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN points p ON p.student_id=u.id
    WHERE u.center_id=? AND s.grade=? AND u.active=1 GROUP BY u.id ORDER BY total DESC, u.full_name`, centerId, grade);
}

export function rankOf(centerId, grade, sid) {
  const list = gradeRanking(centerId, grade);
  const self = list.find((r) => r.id === sid);
  const myTotal = Math.max(0, self?.total || 0);
  const rank = list.filter((r) => Math.max(0, r.total) > myTotal).length + 1;
  return { rank, of: list.length };
}

// Class and center standings follow the same points ordering (ties share rank; all 0 points => rank 1).
export function studentRankings(centerId, classId, studentId) {
  const students = all(`SELECT u.id, s.class_id, COALESCE(SUM(p.amount), 0) total
    FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN points p ON p.student_id=u.id
    WHERE u.center_id=? AND u.active=1 GROUP BY u.id ORDER BY total DESC, u.full_name, u.id`, centerId);
  const standing = rows => {
    const self = rows.find(row => row.id === studentId);
    if (!self) return { rank: null, of: rows.length };
    const myTotal = Math.max(0, self.total);
    return { rank: rows.filter(row => Math.max(0, row.total) > myTotal).length + 1, of: rows.length };
  };
  return {
    class: standing(classId == null ? [] : students.filter(row => row.class_id === classId)),
    center: standing(students),
  };
}

// ---------- حق عضویت و قفل ----------
export function jalaliMonthContext(todayStr = ymd()) {
  const [y, m] = jMonthOf(todayStr);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const curName = JMONTHS[m - 1];
  const prevName = JMONTHS[pm - 1];
  // j2g آرایه [سال، ماه، روز] میلادی برمی‌گرداند؛ برای مقایسه و SQL باید رشته ISO باشد
  const iso = (a) => `${a[0]}-${String(a[1]).padStart(2, '0')}-${String(a[2]).padStart(2, '0')}`;
  return {
    y, m, curName, curLabel: `${curName} ${y}`, curStart: iso(j2g(y, m, 1)),
    py, pm, prevName, prevLabel: `${prevName} ${py}`, prevStart: iso(j2g(py, pm, 1)),
  };
}

// فهرست N ماه شمسی اخیر با بازهٔ میلادی — برای تیک زدن واریزی چند ماه
export function recentJalaliMonths(count = 6, todayStr = ymd()) {
  const iso = (a) => `${a[0]}-${String(a[1]).padStart(2, '0')}-${String(a[2]).padStart(2, '0')}`;
  const [cy, cm] = jMonthOf(todayStr);
  const out = [];
  for (let i = 0; i < count; i++) {
    let y = cy, m = cm - i;
    while (m < 1) { m += 12; y -= 1; }
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    out.push({ y, m, label: `${JMONTHS[m - 1]} ${y}`, start: iso(j2g(y, m, 1)), end: iso(j2g(ny, nm, 1)) });
  }
  return out;
}

export function isPaymentForPeriod(p, monthName, monthStart, nextMonthStart = null) {
  if (p.period && String(p.period).trim()) {
    const per = String(p.period);
    return per.includes(monthName) || per.includes('کل سال');
  }
  const d = String(p.created_at || '').slice(0, 10);
  if (!d) return false;
  if (nextMonthStart) return d >= monthStart && d < nextMonthStart;
  return d >= monthStart;
}

export function feeStatus(sid) {
  const st = get('SELECT s.grade, u.center_id, u.created_at FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=?', sid);
  if (!st) return null;
  const ctx = jalaliMonthContext();
  const fee = get('SELECT amount, lock_date FROM fee_settings WHERE center_id=? AND grade=?', st.center_id, st.grade) || { amount: 0, lock_date: null };
  const cen = get('SELECT system_fee, system_fee_enabled FROM centers WHERE id=?', st.center_id);
  const sysFee = fee.amount && cen?.system_fee_enabled ? (cen.system_fee ?? 0) : 0;
  const pays = all('SELECT id, amount, system_fee, status, reject_reason, receipt_path, created_at, reviewed_at, period, manual, reversed_at FROM payments WHERE student_id=? AND invoice_id IS NULL ORDER BY id DESC', sid);
  const activePays = pays.filter((p) => p.status !== 'reversed');
  const curPays = activePays.filter((p) => isPaymentForPeriod(p, ctx.curName, ctx.curStart));

  let status = 'unpaid';
  if (curPays.some((p) => p.status === 'approved')) status = 'paid';
  else if (curPays.some((p) => p.status === 'pending')) status = 'pending';
  else if (curPays.length && curPays[0].status === 'rejected') status = 'rejected';
  if (!fee.amount) status = status === 'unpaid' || status === 'rejected' ? 'free' : status;

  const prevPaid = activePays.some((p) => p.status === 'approved' && isPaymentForPeriod(p, ctx.prevName, ctx.prevStart, ctx.curStart));
  const stCreated = String(st.created_at || '').slice(0, 10);
  const prevUnpaid = !!fee.amount && !!stCreated && stCreated < ctx.curStart && !prevPaid;

  const deadlinePassed = !!fee.lock_date && ymd() > fee.lock_date;
  const azarPeriod = 'آذر 1405';
  const azarEnd = recentJalaliMonths(1, '2026-12-01')[0].end;
  const labelOf = (p) => String(p.period || '').trim().replace(/\s+/g, ' ');
  const confirmedOrUnclear = activePays.some((p) => {
    if (p.reversed_at) return false;
    const label = labelOf(p);
    if (p.status === 'pending') return !label;
    if (p.status !== 'approved' || !(p.amount > 0)) return false;
    const parts = label.split(' ');
    return label === azarPeriod || parts.length !== 2 || !JMONTHS.includes(parts[0]) || !/^[0-9]{4}$/.test(parts[1]);
  });
  const debt_period = st.center_id === 1 && Number(sid) !== 405 && fee.amount > 0 && stCreated
    && stCreated < azarEnd && ymd() >= azarEnd && !confirmedOrUnclear ? azarPeriod : null;
  const pending_debt_receipt = !!debt_period && activePays.some((p) => !p.reversed_at && p.status === 'pending' && labelOf(p) === debt_period);
  const lock_message = debt_period ? 'به علت بدهی واریزی آذر ماه پنل شما بسته شده' : null;
  const locked = !!debt_period || (deadlinePassed && !['paid', 'free'].includes(status));
  return {
    grade: st.grade, amount: fee.amount, system_fee_enabled: !!cen?.system_fee_enabled,
    period: curPays.find((p) => p.status === 'approved')?.period || null,
    current_period: ctx.curLabel, prev_period: ctx.prevLabel, prev_unpaid: prevUnpaid,
    system_fee: sysFee, total: fee.amount + sysFee, lock_date: fee.lock_date, status, locked, debt_period, lock_message, pending_debt_receipt, payments: pays,
  };
}

export function recalcInvoice(invoiceId) {
  if (!invoiceId) return null;
  const inv = get('SELECT id, amount FROM fee_invoices WHERE id=?', invoiceId);
  if (!inv) return null;
  const approvedSum = get("SELECT COALESCE(SUM(amount), 0) s FROM payments WHERE invoice_id=? AND status='approved'", invoiceId)?.s || 0;
  const status = approvedSum >= inv.amount ? 'paid' : (approvedSum > 0 ? 'partial' : 'issued');
  run('UPDATE fee_invoices SET paid=?, status=? WHERE id=?', approvedSum, status, inv.id);
  return { id: inv.id, paid: approvedSum, status, remaining: Math.max(0, inv.amount - approvedSum) };
}

// ---------- اطلاعیه‌ها ----------
// Older system-admin announcements stored a single grade (e.g. 7) instead
// of an array. Never let an invalid audience break /api/me or widen access.
export function parseTarget(a) {
  if (!['grade', 'classes', 'students'].includes(a.target_type)) return [];
  let raw;
  try { raw = JSON.parse(a.target_value || '[]'); } catch { return []; }
  const list = Array.isArray(raw) ? raw : [raw];
  return [...new Set(list.filter(v => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))).map(Number)
    .filter(v => Number.isSafeInteger(v) && v > 0 && (a.target_type !== 'grade' || (v >= 4 && v <= 9))))];
}
export function audienceMatcher(user) {
  if (user.role === 'student') {
    const s = get('SELECT grade, class_id FROM students WHERE user_id=?', user.id);
    const hasBarpa = !!get('SELECT 1 ok FROM comprehensive_exam_reports WHERE center_id=? AND student_id=? LIMIT 1', user.center_id, user.id);
    return (a) => a.target_type === 'all' || (a.target_type === 'barpa' && hasBarpa) || (a.target_type === 'students' && parseTarget(a).includes(user.id)) || (a.target_type === 'grade' && parseTarget(a).includes(s?.grade)) || (a.target_type === 'classes' && parseTarget(a).includes(s?.class_id));
  }
  if (user.role === 'parent') {
    const kids = all('SELECT s.user_id, s.grade, s.class_id FROM parent_children pc JOIN students s ON s.user_id=pc.student_id WHERE pc.parent_id=?', user.id);
    const hasBarpaKid = kids.some((k) => !!get('SELECT 1 ok FROM comprehensive_exam_reports WHERE center_id=? AND student_id=? LIMIT 1', user.center_id, k.user_id));
    return (a) => a.target_type === 'all' || (a.target_type === 'barpa' && hasBarpaKid) || kids.some((k) => (a.target_type === 'students' && parseTarget(a).includes(k.user_id)) || (a.target_type === 'grade' && parseTarget(a).includes(k.grade)) || (a.target_type === 'classes' && parseTarget(a).includes(k.class_id)));
  }
  if (user.role === 'teacher') {
    const cls = all('SELECT DISTINCT c.id, c.grade FROM teacher_classes tc JOIN classes c ON c.id=tc.class_id WHERE tc.teacher_id=?', user.id);
    return (a) => a.target_type === 'all' || cls.some((c) => (a.target_type === 'grade' && parseTarget(a).includes(c.grade)) || (a.target_type === 'classes' && parseTarget(a).includes(c.id)));
  }
  return (a) => user.role === 'manager' || (user.role === 'counselor' && a.target_type === 'all');
}
export function announcementsFor(user) {
  const list = all(`SELECT a.*, v.seen_at FROM announcements a LEFT JOIN announcement_views v ON v.announcement_id=a.id AND v.user_id=?
    WHERE a.center_id=? ORDER BY a.id DESC`, user.id, user.center_id);
  const match = audienceMatcher(user);
  return list.filter(match);
}
// مخاطبان یک اطلاعیه: دانش‌آموزان هدف + والدینشان (+ معلمان در حالت کل کانون)
export function announcementAudience(a) {
  const t = parseTarget(a);
  if (!['all', 'barpa'].includes(a.target_type) && !t.length) return [];
  let students;
  if (a.target_type === 'all') students = all(`SELECT u.id FROM users u WHERE u.center_id=? AND u.role='student' AND u.active=1`, a.center_id);
  else if (a.target_type === 'barpa') students = all(`SELECT DISTINCT u.id FROM users u JOIN comprehensive_exam_reports r ON r.student_id=u.id WHERE u.center_id=? AND r.center_id=? AND u.role='student' AND u.active=1`, a.center_id, a.center_id);
  else if (a.target_type === 'students') students = all(`SELECT u.id FROM users u WHERE u.center_id=? AND u.role='student' AND u.active=1 AND u.id IN (${t.map(() => '?').join(',') || 'NULL'})`, a.center_id, ...t);
  else if (a.target_type === 'grade') students = all(`SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.active=1 AND s.grade IN (${t.map(() => '?').join(',') || 'NULL'})`, a.center_id, ...t);
  else students = all(`SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.active=1 AND s.class_id IN (${t.map(() => '?').join(',') || 'NULL'})`, a.center_id, ...t);
  const ids = students.map((s) => s.id);
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const rows = all(`SELECT u.id, u.full_name, u.role, s.grade, c.name class_name, v.seen_at
    FROM users u LEFT JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
    LEFT JOIN announcement_views v ON v.announcement_id=? AND v.user_id=u.id WHERE u.id IN (${ph})`, a.id, ...ids);
  const parents = all(`SELECT DISTINCT u.id, u.full_name, u.role, v.seen_at, (SELECT GROUP_CONCAT(su.full_name,'، ') FROM parent_children p2 JOIN users su ON su.id=p2.student_id WHERE p2.parent_id=u.id) children
    FROM parent_children pc JOIN users u ON u.id=pc.parent_id LEFT JOIN announcement_views v ON v.announcement_id=? AND v.user_id=u.id
    WHERE pc.student_id IN (${ph})`, a.id, ...ids);
  let teachers = [];
  if (a.target_type === 'all') teachers = all(`SELECT u.id, u.full_name, u.role, v.seen_at FROM users u LEFT JOIN announcement_views v ON v.announcement_id=? AND v.user_id=u.id WHERE u.center_id=? AND u.role='teacher' AND u.active=1`, a.id, a.center_id);
  return [...rows, ...parents, ...teachers];
}

// ---------- آزمون ----------
export function gradeExam(questions, answers, options) {
  return scoreExam(questions, answers, options);
}
export const examPoints = (percent, centerId = 1) => {
  const r = getPointRules(centerId);
  const maxPct = Number(r.exam_max_percent_points ?? 10);
  const perf = Number(r.exam_perfect_bonus ?? 5);
  return Math.round((percent / 100) * maxPct) + (percent >= 100 ? perf : 0);
};

export function saveExamResult(exam, studentId, answers, source) {
  const questions = JSON.parse(exam.questions);
  const g = gradeExam(questions, answers, {negativeMarking:!!exam.negative_marking});
  const percent = g.percent;
  const pts = examPoints(percent, exam.center_id);
  tx(() => {
    run(`INSERT INTO exam_results (exam_id, student_id, answers, correct, wrong, blank, percent, points, source) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(exam_id, student_id) DO UPDATE SET answers=excluded.answers, correct=excluded.correct, wrong=excluded.wrong, blank=excluded.blank, percent=excluded.percent, points=excluded.points, source=excluded.source, created_at=datetime('now')`,
    exam.id, studentId, JSON.stringify(answers), g.correct, g.wrong, g.blank, percent, pts, source);
    run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, `exam:${exam.id}`);
    // اگر قبلاً غیبت ثبت شده بود، با شرکت در آزمون پاک می‌شود
    run('DELETE FROM exam_absences WHERE exam_id=? AND student_id=?', exam.id, studentId);
    run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, `exam_absent:${exam.id}`);
    if (pts > 0) addPoints(studentId, pts, 'آزمون', `نتیجه آزمون «${exam.title}» (${percent}٪)`, `exam:${exam.id}`);
  });
  const rank = get('SELECT COUNT(*)+1 r FROM exam_results WHERE exam_id=? AND percent>?', exam.id, percent).r;
  const of = get('SELECT COUNT(*) n FROM exam_results WHERE exam_id=?', exam.id).n;
  return { ...g, percent, points: pts, rank, of };
}

// نمره هر درس (از ۲۰) به تفکیک ماه برای کارنامه و نمودار پیشرفت
export function subjectScores(sid, sinceDate = null) {
  const rows = all(`SELECT r.answers, r.created_at, e.questions, e.subject FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? ${sinceDate ? 'AND r.created_at>=?' : ''} ORDER BY r.created_at`, ...(sinceDate ? [sid, sinceDate] : [sid]));
  return rows.map((r) => {
    const qs = JSON.parse(r.questions).map((q) => ({ ...q, subject: q.subject || r.subject || 'عمومی' }));
    return { date: r.created_at.slice(0, 10), ...gradeExam(qs, JSON.parse(r.answers)) };
  });
}

// ---------- مسیر یادگیری هوشمند (موتور پیشنهاد قاعده‌محور) ----------
export function generateLearningPath(sid) {
  const since = addDays(ymd(), -60);
  const perf = {};
  for (const r of subjectScores(sid, since)) for (const [s, v] of Object.entries(r.bySubject)) {
    perf[s] ??= { total: 0, correct: 0 };
    perf[s].total += v.total; perf[s].correct += v.correct;
  }
  const study = Object.fromEntries(all(`SELECT subject, SUM(minutes) m FROM pomodoros WHERE student_id=? AND date>=? GROUP BY subject`, sid, addDays(ymd(), -14)).map((r) => [r.subject, r.m]));
  const absences = get(`SELECT COUNT(*) n FROM attendance WHERE student_id=? AND status='absent' AND date>=?`, sid, addDays(ymd(), -30)).n;
  const late = get(`SELECT COUNT(*) n FROM points WHERE student_id=? AND ref LIKE 'late:%' AND created_at>=?`, sid, addDays(ymd(), -30)).n;

  const subjects = Object.entries(perf).map(([s, v]) => ({ s, pct: Math.round((v.correct / v.total) * 100), study: study[s] || 0 }))
    .sort((a, b) => a.pct - b.pct);
  const steps = [];
  let n = 1;
  const push = (o) => steps.push({ id: n++, done: false, ...o });
  const weak = subjects.filter((x) => x.pct < 70).slice(0, 3);
  const strong = subjects.filter((x) => x.pct >= 85).slice(-1);
  for (const w of weak) {
    push({ kind: 'review', subject: w.s, title: `مرور مفهومی ${w.s}`, detail: `تسلط فعلی ${w.pct}٪ است. ${w.pct < 50 ? '۴' : '۳'} پومودوروی ۲۵ دقیقه‌ای روی درسنامه و مثال‌های حل‌شده ${w.s} بگذار.` });
    push({ kind: 'practice', subject: w.s, title: `تمرین هدفمند ${w.s}`, detail: `۱۵ تست سطح متوسط از مبحثی که در آزمون آخر اشتباه زدی حل کن و پاسخ‌های غلط را در دفتر خطا بنویس.` });
  }
  if (!weak.length && subjects.length) push({ kind: 'practice', subject: subjects[0].s, title: `تثبیت ${subjects[0].s}`, detail: `عملکردت خوب است (${subjects[0].pct}٪). با ۱۰ تست ترکیبی آن را تثبیت کن.` });
  for (const s of strong) push({ kind: 'challenge', subject: s.s, title: `چالش المپیادی ${s.s}`, detail: `در ${s.s} می‌درخشی (${s.pct}٪)! هفته‌ای ۲ مسئله چالشی سطح المپیاد حل کن.` });
  const neglected = subjects.filter((x) => x.study < 50).slice(0, 1);
  for (const x of neglected) push({ kind: 'habit', subject: x.s, title: `زمان مطالعه ${x.s} را بیشتر کن`, detail: `در دو هفته اخیر فقط ${x.study} دقیقه ${x.s} خوانده‌ای. روزی یک پومودورو کافی است.` });
  if (late > 0) push({ kind: 'habit', title: 'برنامه‌ریزی تکالیف', detail: `${late} تکلیف دیر ارسال شده. هر شب ۵ دقیقه فهرست تکالیف را چک کن و کار نزدیک‌ترین مهلت را اول انجام بده.` });
  if (absences > 1) push({ kind: 'habit', title: 'حضور منظم در کلاس', detail: `${absences} غیبت در ماه اخیر داشتی. جبران جلسات جا مانده را با دیدن ویدیوی همان جلسه شروع کن.` });
  if (!steps.length) push({ kind: 'practice', title: 'شروع مسیر', detail: 'در اولین آزمون آنلاین شرکت کن تا مسیر یادگیری شخصی‌ات ساخته شود.' });
  push({ kind: 'challenge', title: 'آزمونک پایان هفته', detail: 'آخر هفته در آزمون آنلاین شرکت کن تا پیشرفتت سنجیده و مسیر به‌روز شود.' });

  const summary = subjects.length
    ? `نقاط قوت: ${subjects.filter((x) => x.pct >= 75).map((x) => x.s).join('، ') || '—'} | نیاز به تمرین: ${weak.map((x) => x.s).join('، ') || '—'}`
    : 'هنوز داده آزمونی کافی وجود ندارد.';
  return { steps, summary, insights: subjects };
}

export function ensureLearningPath(sid) {
  let lp = get('SELECT * FROM learning_paths WHERE student_id=?', sid);
  if (!lp) {
    const g = generateLearningPath(sid);
    run('INSERT INTO learning_paths (student_id, steps, summary) VALUES (?,?,?)', sid, JSON.stringify(g.steps), g.summary);
    lp = get('SELECT * FROM learning_paths WHERE student_id=?', sid);
  }
  return { ...lp, steps: JSON.parse(lp.steps) };
}

// ---------- پیام‌رسان: مخاطبان مجاز (بدون نمایش شماره تلفن) ----------
function rawContactsOf(user) {
  const counselors = all(`SELECT id, full_name name, 'counselor' role, 'مشاور تحصیلی' sub FROM users WHERE center_id=? AND role='counselor' AND active=1 AND id<>? ORDER BY full_name`, user.center_id, user.id);
  if (user.role === 'counselor') return all(`SELECT u.id,u.full_name name,u.role,s.avatar,CASE u.role WHEN 'student' THEN 'دانش‌آموز' WHEN 'teacher' THEN 'دبیر' WHEN 'manager' THEN 'مدیر کانون' WHEN 'counselor' THEN 'مشاور تحصیلی' ELSE 'ولی دانش‌آموز' END sub FROM users u LEFT JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.active=1 AND u.id<>? AND u.role IN ('student','teacher','manager','parent','counselor') ORDER BY u.full_name`, user.center_id, user.id);
  if (user.role === 'student') {
    const s = get('SELECT class_id FROM students WHERE user_id=?', user.id);
    const teachers = all(`SELECT DISTINCT u.id, u.full_name name, 'teacher' role, GROUP_CONCAT(DISTINCT tc.subject) sub FROM teacher_classes tc JOIN users u ON u.id=tc.teacher_id WHERE tc.class_id=? GROUP BY u.id`, s?.class_id ?? -1);
    const mates = all(`SELECT u.id, u.full_name name, 'student' role, st.avatar, 'هم‌کلاسی' sub FROM students st JOIN users u ON u.id=st.user_id WHERE st.class_id=? AND u.id<>? AND u.active=1 ORDER BY u.full_name`, s?.class_id ?? -1, user.id);
    const managers = all(`SELECT id, full_name name, 'manager' role, 'مدیر کانون' sub FROM users WHERE center_id=? AND role='manager' AND active=1`, user.center_id);
    return [...counselors, ...managers, ...teachers.map((t) => ({ ...t, sub: `دبیر ${t.sub}` })), ...mates];
  }
  if (user.role === 'parent') {
    const managers = all(`SELECT id, full_name name, 'manager' role, 'مدیر کانون' sub FROM users WHERE center_id=? AND role='manager' AND active=1`, user.center_id);
    const teachers = all(`SELECT DISTINCT u.id, u.full_name name, 'teacher' role, 'دبیر ' || GROUP_CONCAT(DISTINCT tc.subject) sub FROM parent_children pc JOIN students s ON s.user_id=pc.student_id
      JOIN teacher_classes tc ON tc.class_id=s.class_id JOIN users u ON u.id=tc.teacher_id WHERE pc.parent_id=? GROUP BY u.id`, user.id);
    return [...counselors, ...managers, ...teachers];
  }
  if (user.role === 'teacher') {
    const students = all(`SELECT DISTINCT u.id, u.full_name name, 'student' role, st.avatar, 'کلاس ' || c.name || ' - پایه ' || c.grade sub FROM teacher_classes tc JOIN students st ON st.class_id=tc.class_id
      JOIN users u ON u.id=st.user_id JOIN classes c ON c.id=st.class_id WHERE tc.teacher_id=? AND u.active=1 ORDER BY c.grade, u.full_name`, user.id);
    const parents = all(`SELECT DISTINCT p.id, p.full_name name, 'parent' role, 'ولیِ ' || u.full_name sub FROM teacher_classes tc JOIN students st ON st.class_id=tc.class_id
      JOIN users u ON u.id=st.user_id JOIN parent_children pc ON pc.student_id=u.id JOIN users p ON p.id=pc.parent_id WHERE tc.teacher_id=? ORDER BY p.full_name`, user.id);
    const managers = all(`SELECT id, full_name name, 'manager' role, 'مدیر کانون' sub FROM users WHERE center_id=? AND role='manager'`, user.center_id);
    return [...counselors, ...managers, ...students, ...parents];
  }
  if (user.role === 'manager') {
    const teachers = all(`SELECT id, full_name name, 'teacher' role, 'دبیر' sub FROM users WHERE center_id=? AND role='teacher' AND active=1 ORDER BY full_name`, user.center_id);
    const messagedUsers = all(`
      SELECT DISTINCT u.id, u.full_name name, u.role,
             CASE WHEN u.role='student' THEN st.avatar ELSE NULL END avatar,
             CASE WHEN u.role='student' THEN 'دانش‌آموز' ELSE 'ولی دانش‌آموز' END sub
      FROM users u
      LEFT JOIN students st ON st.user_id=u.id
      WHERE u.center_id=? AND u.role IN ('student', 'parent') AND u.active=1
        AND (
          u.id IN (SELECT to_id FROM messages WHERE from_id=?)
          OR u.id IN (SELECT from_id FROM messages WHERE to_id=?)
        )
      ORDER BY u.full_name
    `, user.center_id, user.id, user.id);
    return [...counselors, ...teachers, ...messagedUsers];
  }
  return [];
}

export function contactsOf(user) {
  let contacts=rawContactsOf(user);
  if (user.role === 'teacher') {
    // Scheduling a teacher is also an assignment; the messenger must agree with attendance.
    const candidates=all(`SELECT u.id,u.full_name name,u.role,u.center_id,s.grade,s.class_id,s.avatar,'دانش‌آموز' sub FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.active=1`,user.center_id);
    contacts.push(...candidates.filter(s=>get('SELECT 1 FROM schedule WHERE teacher_id=? AND class_id=?',user.id,s.class_id) || counselorCanSee(user,s)));
  }
  if (user.role === 'counselor') contacts=contacts.filter(c=>c.role!=='student'||counselorCanSee(user,get('SELECT s.grade,s.class_id,u.center_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=?',c.id)));
  if (user.role === 'student') {
    const student=get('SELECT s.*,u.center_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=?',user.id);
    contacts=contacts.filter(c=>c.role!=='counselor'||counselorCanSee(get('SELECT * FROM users WHERE id=?',c.id),student));
    contacts.push(...all(`SELECT DISTINCT u.id,u.full_name name,'teacher' role,'دبیر' sub FROM schedule sc JOIN users u ON u.id=sc.teacher_id WHERE sc.class_id=? AND u.active=1`,student?.class_id ?? -1));
  }
  return [...new Map(contacts.map(c=>[c.id,c])).values()];
}

// ---------- کار زمان‌بندی‌شده: جریمه‌های خودکار (تکرارناپذیر با ref) ----------
export function runPenaltyJob() {
  const centers = all('SELECT id FROM centers');
  const rulesByCenter = new Map(centers.map((c) => [c.id, getPointRules(c.id)]));
  const anyEnabled = [...rulesByCenter.values()].some((r) => r.auto_penalties_enabled);
  if (!anyEnabled) return 0;
  const today = ymd();
  const now = nowIso();
  let applied = 0;
  tx(() => {
    // ۱) تکالیف دیرشده
    const overdue = all(`SELECT a.id, a.title, a.class_id, a.center_id FROM assignments a WHERE a.deadline < ? AND a.deadline > ?`, now, addDays(today, -30) + 'T00:00:00Z');
    for (const a of overdue) {
      const rl = rulesByCenter.get(a.center_id);
      if (!rl?.auto_penalties_enabled || rl.penalty_late_assignment >= 0) continue;
      const missing = all(`SELECT st.user_id id FROM students st JOIN users u ON u.id=st.user_id WHERE st.class_id=? AND u.active=1 AND u.created_at < (SELECT deadline FROM assignments WHERE id=?)
        AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id=? AND s.student_id=st.user_id AND s.late=0)`, a.class_id, a.id, a.id);
      for (const m of missing) if (addPoints(m.id, rl.penalty_late_assignment, 'تکلیف دیرشده', `ارسال‌نکردن به‌موقع تکلیف «${a.title}»`, `late:${a.id}`)) applied++;
    }
    // ۲) مطالعه کمتر از حداقل (سه روز گذشته، به‌جز جمعه)
    for (let back = 1; back <= 3; back++) {
      const d = addDays(today, -back);
      if (faWeekday(d) === 6) continue;
      const low = all(`SELECT u.id, u.center_id, c.min_daily_study mn, COALESCE((SELECT SUM(minutes) FROM pomodoros p WHERE p.student_id=u.id AND p.date=?),0) m
        FROM users u JOIN centers c ON c.id=u.center_id WHERE u.role='student' AND u.active=1 AND date(u.created_at) < ?`, d, d);
      for (const r of low) {
        const rl = rulesByCenter.get(r.center_id);
        if (!rl?.auto_penalties_enabled || rl.penalty_low_study >= 0) continue;
        if (r.m < r.mn && addPoints(r.id, rl.penalty_low_study, 'مطالعه کم', `مطالعه ${r.m} دقیقه‌ای در ${d} (کمتر از حداقل ${r.mn} دقیقه)`, `lowstudy:${d}`)) applied++;
      }
    }
    // ۳) اجرا نکردن برنامه مطالعه هفته گذشته
    const lastWeek = addDays(weekStart(today), -7);
    const plans = all(`SELECT p.class_id, p.subject, p.target, c.center_id FROM study_plans p JOIN classes c ON c.id=p.class_id WHERE p.week_start=?`, lastWeek);
    const byClass = {};
    for (const p of plans) (byClass[p.class_id] ??= { center_id: p.center_id, rows: [] }).rows.push(p);
    for (const [cid, info] of Object.entries(byClass)) {
      const rl = rulesByCenter.get(info.center_id);
      if (!rl?.auto_penalties_enabled || rl.penalty_missed_plan >= 0) continue;
      const ps = info.rows;
      const students = all(`SELECT user_id id FROM students st JOIN users u ON u.id=st.user_id WHERE class_id=? AND u.active=1 AND date(u.created_at) < ?`, cid, lastWeek);
      for (const s of students) {
        const done = Object.fromEntries(all(`SELECT subject, COUNT(*) n FROM pomodoros WHERE student_id=? AND date>=? AND date<? GROUP BY subject`, s.id, lastWeek, addDays(lastWeek, 7)).map((r) => [r.subject, r.n]));
        const target = ps.reduce((x, p) => x + p.target, 0);
        const got = ps.reduce((x, p) => x + Math.min(done[p.subject] || 0, p.target), 0);
        if (got < target && addPoints(s.id, rl.penalty_missed_plan, 'برنامه مطالعه', `اجرای ${got} از ${target} پومودوروی برنامه هفتگی`, `plan:${lastWeek}`)) applied++;
      }
    }
    // ۴) پرداخت نشدن حق عضویت پس از مهلت
    const fees = all(`SELECT center_id, grade, lock_date FROM fee_settings WHERE lock_date IS NOT NULL AND lock_date < ? AND amount>0`, today);
    for (const f of fees) {
      const rl = rulesByCenter.get(f.center_id);
      if (!rl?.auto_penalties_enabled || rl.penalty_unpaid_fee >= 0) continue;
      const unpaid = all(`SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND s.grade=? AND u.active=1 AND date(u.created_at) <= ?
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.student_id=u.id AND p.invoice_id IS NULL AND p.status='approved')`, f.center_id, f.grade, f.lock_date);
      for (const u of unpaid) if (addPoints(u.id, rl.penalty_unpaid_fee, 'حق عضویت', 'پرداخت نشدن حق عضویت پس از پایان مهلت', `fee:${f.lock_date}`)) applied++;
    }
  });
  return applied;
}

// ================= ثبت دستی/گروهی «حق عضویت پرداخت شد» =================
export const periodLabel = () => { const [y, m] = jMonthOf(ymd()); return `${JMONTHS[m - 1]} ${y}`; };

// علامت‌گذاری پرداخت‌شده توسط مدیر (یا ثبت‌نام گروهی). اگر مبلغ حق عضویت هنوز تعیین نشده باشد، پرداخت با مبلغ صفر ثبت می‌شود
// و وقتی مبلغ تعیین شد، مبلغ و سند حسابداری آن کامل می‌شود (backfillZeroPayments).
export function markFeePaid(centerId, sid, { period, amount: customAmount } = {}) {
  const fs = feeStatus(sid);
  if (!fs) return null;
  const label = period || periodLabel();
  const alreadyForLabel = (fs.payments || []).some((p) => p.status === 'approved' && (
    (p.period && (p.period === label || label.includes(p.period) || p.period.includes(label.split(' ')[0]))) ||
    (!p.period && !period && fs.status === 'paid')
  ));
  if (alreadyForLabel) return { result: 'already' };
  const hasCustom = customAmount !== undefined && customAmount !== null && customAmount !== '' && Number.isFinite(Number(customAmount)) && Number(customAmount) >= 0;
  const name = get('SELECT full_name FROM users WHERE id=?', sid)?.full_name || '';
  const pending = get("SELECT id, amount FROM payments WHERE student_id=? AND invoice_id IS NULL AND status='pending' ORDER BY id DESC", sid);
  let pid, amount;
  if (pending) {
    pid = pending.id;
    amount = hasCustom ? Math.round(Number(customAmount)) : pending.amount;
    run("UPDATE payments SET status='approved', amount=?, reviewed_at=datetime('now'), period=? WHERE id=?", amount, label, pid);
  } else {
    amount = hasCustom ? Math.round(Number(customAmount)) : (fs.total || 0);
    pid = Number(run("INSERT INTO payments (student_id, amount, system_fee, status, fee_type, reviewed_at, period, manual) VALUES (?,?,?,'approved','tuition',datetime('now'),?,1)", sid, amount, fs.system_fee || 0, label).lastInsertRowid);
  }
  if (amount > 0) run('INSERT INTO transactions (center_id, type, amount, title, category, date, ref) VALUES (?,?,?,?,?,?,?)', centerId, 'income', amount, `حق عضویت ${label} - ${name}`, 'حق عضویت', ymd(), `pay:${pid}`);
  run("DELETE FROM points WHERE student_id=? AND ref LIKE 'fee:%'", sid);
  return { result: amount > 0 ? 'paid' : 'unset', id: pid };
}

// برگشت پرداخت تأییدشدهٔ حق عضویت با سند اصلاحی
export function unmarkFeePaid(centerId, sid, reason = 'لغو علامت پرداخت توسط مدیر', actorId = null) {
  const name = get('SELECT full_name FROM users WHERE id=?', sid)?.full_name || '';
  const pays = all("SELECT id, amount FROM payments WHERE student_id=? AND invoice_id IS NULL AND status='approved' AND reversed_at IS NULL", sid);
  for (const p of pays) {
    run("UPDATE payments SET status='reversed', reversed_at=datetime('now'), reversed_by=?, reverse_reason=?, reject_reason=? WHERE id=?", actorId, reason, `برگشت: ${reason}`, p.id);
    if (p.amount > 0) run('INSERT INTO transactions (center_id, type, amount, title, category, date, ref) VALUES (?,?,?,?,?,?,?)', centerId, 'expense', p.amount, `سند اصلاحی برگشت حق عضویت - ${name}`, 'اصلاحیه', ymd(), `reversal:${p.id}`);
  }
  return pays.length;
}

// پرداخت‌های ثبت‌شده با مبلغ صفر (پیش از تعیین مبلغ) پس از تعیین مبلغ کامل می‌شوند و در حسابداری ثبت می‌شوند
export function backfillZeroPayments(centerId) {
  const rows = all("SELECT p.id, p.student_id, p.period, u.full_name FROM payments p JOIN users u ON u.id=p.student_id WHERE u.center_id=? AND p.status='approved' AND p.amount=0 AND p.invoice_id IS NULL AND p.manual=1", centerId);
  let n = 0;
  for (const p of rows) {
    const fs = feeStatus(p.student_id);
    if (!fs?.total) continue;
    run('UPDATE payments SET amount=?, system_fee=? WHERE id=?', fs.total, fs.system_fee || 0, p.id);
    run('INSERT INTO transactions (center_id, type, amount, title, category, date, ref) VALUES (?,?,?,?,?,?,?)', centerId, 'income', fs.total, `حق عضویت ${p.period || periodLabel()} - ${p.full_name}`, 'حق عضویت', ymd(), `pay:${p.id}`);
    n++;
  }
  return n;
}
