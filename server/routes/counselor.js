import { readAttendance, saveAttendance } from '../attendance.js';
// Independent counselor panel. Every read/write is scoped to an active student
// in the signed-in counselor's center; meetings and private notes also to their author.
import { all, get, run, tx } from '../db.js';
import { buildInsights, filterInsights, scopeMeta } from '../student-db.js';
import { getUserKnownPassword, saveUserPasswordVault } from '../credentials-vault.js';
import { fail, clampStr, toEnDigits, normalizeIranianMobile, hashPasswordAsync, ymd, addDays, weekStart, saveUpload } from '../util.js';
import { sendSms, smsProvider } from '../sms.js';
import { topicsFor } from '../topics.js';
import { progressAnalysis } from '../progress.js';
import { counselorScope, withinCounselorScope, validateCounselorClasses, saveCounselorClasses, validateCounselorGrades } from '../counselor-access.js';

const C = { roles: ['counselor', 'teacher'] };
const M = { roles: ['manager', 'admin'] };
function ensureCounselor(ctx) {
  if (ctx.user.role === 'teacher' && !ctx.user.is_counselor) fail(403, 'دسترسی مشاور برای شما فعال نشده است');
}
function counselorGrades(user) {
  const sec = user?.counselor_section || '';
  if (sec === 'elementary') return [4, 5, 6];
  if (sec === 'middle') return [7, 8, 9];
  try {
    const arr = JSON.parse(user.counselor_grades_json || '[]');
    return Array.isArray(arr) ? arr.map(Number).filter((g) => g >= 4 && g <= 9) : [];
  } catch { return []; }
}
const avg = (values) => values.length ? Math.round(values.reduce((n, x) => n + x, 0) / values.length * 10) / 10 : null;
const count = (rows) => rows.length;
const safeJson = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };
function daysOf(q) {
  const days = Number(q.days ?? ({ today: 1, week: 7, month: 30 }[q.range]) ?? 7);
  if (![1, 7, 30, 90].includes(days)) fail(400, 'بازه زمانی نامعتبر است');
  return days;
}
function ownStudent(ctx, id) {
  ensureCounselor(ctx);
  const student = get(`SELECT u.id,u.full_name,u.mobile,s.grade,s.class_id,s.avatar,s.school,c.name class_name
    FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
    WHERE u.id=? AND u.center_id=? AND u.role='student' AND u.active=1`, Number(id), ctx.user.center_id);
  if (!student) fail(404, 'دانش‌آموز یافت نشد');
  const grades = counselorGrades(ctx.user);
  if (grades.length && !grades.includes(student.grade)) fail(403, 'این پایه در محدوده نظارت شما نیست');
  if (!withinCounselorScope(counselorScope(ctx.user), student)) fail(403, 'این کلاس در محدوده نظارت شما نیست');
  return student;
}
function dateOnly(value, label = 'تاریخ') {
  const s = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) fail(400, `${label} معتبر نیست`);
  return s;
}
export function counselorSessionStart(value) {
  const s = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) || !Number.isFinite(Date.parse(s))) fail(400, 'تاریخ و ساعت جلسه معتبر نیست');
  dateOnly(s.slice(0,10));
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(s)) fail(400, 'منطقه زمانی جلسه را مشخص کنید');
  return new Date(s).toISOString();
}
function examRows(ctx, grades = []) {
  const cid = ctx.user.center_id, scope = counselorScope(ctx.user);
  const rows = all(`SELECT er.id,er.student_id,e.id exam_id,e.title,e.kind,COALESCE(e.subject,'عمومی') subject,er.percent,COALESCE(e.exam_date,er.created_at) date,'native' source,s.grade,s.class_id
    FROM exam_results er JOIN exams e ON e.id=er.exam_id JOIN users u ON u.id=er.student_id JOIN students s ON s.user_id=u.id
    WHERE u.center_id=? AND e.center_id=? AND u.role='student' AND u.active=1
    UNION ALL
    SELECT -r.id,r.student_id,r.exam_id,r.exam_title,'comprehensive','جامع',r.overall_percentage,r.created_at,'barpa',s.grade,s.class_id
    FROM comprehensive_exam_reports r JOIN users u ON u.id=r.student_id JOIN students s ON s.user_id=u.id
    WHERE u.center_id=? AND r.center_id=? AND u.role='student' AND u.active=1 ORDER BY date`, cid, cid, cid, cid);
  return rows.filter(r => withinCounselorScope(scope,r) && (!grades.length || grades.includes(r.grade)));
}
function aggregateExams(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.source}:${row.kind}:${row.exam_id}`;
    if (!groups.has(key)) groups.set(key, { id: row.exam_id, source: row.source, title: row.title, kind: row.kind, subject: row.subject, date: row.date, results: [] });
    groups.get(key).results.push(row);
  }
  return [...groups.values()].map(({ results, ...exam }) => ({ ...exam, average: avg(results.filter((r) => r.percent != null).map((r) => r.percent)), participants: new Set(results.map((r) => r.student_id)).size }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
function studentRows(ctx) {
  const scope = counselorScope(ctx.user);
  const students = all(`SELECT u.id,u.full_name,s.grade,s.class_id,s.avatar,c.name class_name FROM users u
    JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
    WHERE u.center_id=? AND u.role='student' AND u.active=1 ORDER BY s.grade,u.full_name`, ctx.user.center_id).filter(s=>withinCounselorScope(scope,s));
  const study = new Map(all(`SELECT p.student_id,COUNT(*) pomodoros FROM pomodoros p JOIN users u ON u.id=p.student_id WHERE u.center_id=? AND u.active=1 GROUP BY p.student_id`, ctx.user.center_id).map((x) => [x.student_id, x.pomodoros]));
  const results = examRows(ctx);
  const resultsByStudent = new Map();
  for (const row of results) { if (!resultsByStudent.has(row.student_id)) resultsByStudent.set(row.student_id,[]); if (row.percent != null) resultsByStudent.get(row.student_id).push(row); }
  return students.map((student) => {
    const exams = resultsByStudent.get(student.id) || [];
    const trend = exams.map((e) => e.percent).slice(-7), last = trend.at(-1), previous = trend.at(-2);
    const exam_average = avg(exams.map((e) => e.percent));
    const status = last == null ? 'attention' : last < 50 ? 'risk' : last < 70 || (previous != null && last - previous < -10) ? 'attention' : last >= 85 ? 'excellent' : 'good';
    return { ...student, pomodoros: study.get(student.id) || 0, exam_average, progress: last ?? null, status, trend, exam_change: last != null && previous != null ? Math.round((last - previous) * 10) / 10 : null };
  });
}
function studyData(ctx) {
  ensureCounselor(ctx);
  const grades = counselorGrades(ctx.user);
  const days = daysOf(ctx.query), end = ymd(), start = addDays(end, 1 - days);
  let where = "u.center_id=? AND u.role='student' AND u.active=1 AND p.date>=? AND p.date<=?", params = [ctx.user.center_id, start, end];
  if (grades.length) { where += ` AND s.grade IN (${grades.map(() => '?').join(',')})`; params.push(...grades); }
  const scope = counselorScope(ctx.user);
  if (scope.classes !== null) { where += ` AND s.class_id IN (${scope.classes.map(() => '?').join(',') || 'NULL'})`; params.push(...scope.classes); }
  if (ctx.query.student_id) { ownStudent(ctx, ctx.query.student_id); where += ' AND p.student_id=?'; params.push(Number(ctx.query.student_id)); }
  const rows = all(`SELECT p.* FROM pomodoros p JOIN users u ON u.id=p.student_id JOIN students s ON s.user_id=u.id WHERE ${where} ORDER BY p.date,p.id`, ...params);
  const trend = Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i), daily = rows.filter((p) => p.date === date);
    return { date, pomodoros: count(daily), minutes: daily.reduce((sum, p) => sum + p.minutes, 0) };
  });
  const subjects = [...new Set(rows.map((p) => p.subject))].map((subject) => {
    const data = rows.filter((p) => p.subject === subject);
    return { subject, pomodoros: count(data), minutes: data.reduce((sum, p) => sum + p.minutes, 0) };
  });
  const minutes = rows.reduce((sum, p) => sum + p.minutes, 0);
  return { stats: { pomodoros: count(rows), minutes, daily_average: Math.round(minutes / days), active_days: new Set(rows.map((p) => p.date)).size }, trend, subjects, start, end, days };
}
function overallStats(students, study) {
  return { students: students.length, pomodoros: study.stats.pomodoros, minutes: study.stats.minutes, exam_average: avg(students.filter((s) => s.exam_average != null).map((s) => s.exam_average)), progress: avg(students.filter((s) => s.progress != null).map((s) => s.progress)) };
}
function sessionRows(ctx) {
  ensureCounselor(ctx);
  const scope = counselorScope(ctx.user);
  return all(`SELECT cs.*,u.full_name,s.grade,s.class_id,s.avatar FROM counselor_sessions cs JOIN users u ON u.id=cs.student_id JOIN students s ON s.user_id=u.id
    WHERE cs.counselor_id=? AND u.center_id=? AND u.role='student' AND u.active=1 ORDER BY cs.starts_at`, ctx.user.id, ctx.user.center_id).filter(s=>withinCounselorScope(scope,s));
}
function managementCenter(ctx) {
  const cid = ctx.user.role === 'admin' ? Number(ctx.body.center_id || ctx.query.center_id) : ctx.user.center_id;
  if (!get('SELECT id FROM centers WHERE id=?', cid || -1)) fail(400, 'کانون را انتخاب کنید');
  return cid;
}

export default function register(r) {
  const attendanceClasses = (ctx) => {
    ensureCounselor(ctx);
    const scope = counselorScope(ctx.user);
    return all('SELECT id,grade,name FROM classes WHERE center_id=? ORDER BY grade,name', ctx.user.center_id)
      .filter((c) => withinCounselorScope(scope, { grade: c.grade, class_id: c.id }));
  };
  const attendanceClass = (ctx, id) => {
    const c = attendanceClasses(ctx).find((item) => item.id === Number(id));
    if (!c) fail(403, 'این کلاس در محدوده نظارت شما نیست');
    return c;
  };
  r.get('/api/counselor/attendance/classes', C, (ctx) => attendanceClasses(ctx));
  r.get('/api/counselor/attendance', C, (ctx) => readAttendance(ctx, attendanceClass(ctx, ctx.query.class_id)));
  r.post('/api/counselor/attendance', C, (ctx) => saveAttendance(ctx, attendanceClass(ctx, ctx.body.class_id), { sms: false }));

  r.get('/api/counselor/students', C, (ctx) => {
    ensureCounselor(ctx);
    const grades = counselorGrades(ctx.user);
    let students = studentRows(ctx);
    if (grades.length) students = students.filter((s) => grades.includes(s.grade));
    if (ctx.query.q) { const q = clampStr(ctx.query.q, 100); students = students.filter((s) => s.full_name.includes(q) || s.class_name?.includes(q)); }
    if (ctx.query.grade) students = students.filter((s) => s.grade === Number(ctx.query.grade));
    if (ctx.query.status && ctx.query.status !== 'all') students = students.filter((s) => s.status === ctx.query.status);
    return students;
  });
  r.get('/api/counselor/dashboard', C, (ctx) => {
    ensureCounselor(ctx);
    const grades = counselorGrades(ctx.user);
    const rawStudents = studentRows(ctx);
    const students = grades.length ? rawStudents.filter((s) => grades.includes(s.grade)) : rawStudents;
    const study = studyData(ctx);
    return { stats: overallStats(students, study), students, trend: study.trend, recent_exams: aggregateExams(examRows(ctx, grades)).slice(0, 5), attention: students.filter((s) => ['attention','risk'].includes(s.status)), sessions: sessionRows(ctx).filter((s) => s.status === 'scheduled').slice(0, 5) };
  });
  r.get('/api/counselor/study', C, studyData);
  r.get('/api/counselor/pomodoros', C, studyData);
  r.get('/api/counselor/study-reports', C, (ctx) => {
    ensureCounselor(ctx);
    const students = studentRows(ctx);
    const stuMap = new Map(students.map((s) => [s.id, s]));
    const allowedIds = [...stuMap.keys()];
    if (!allowedIds.length) return [];
    const days = Math.max(1, Math.min(90, Number(ctx.query.days) || 30));
    const end = ymd(), start = addDays(end, -(days - 1));
    const filterSid = Number(ctx.query.student_id || 0);
    if (filterSid && !stuMap.has(filterSid)) return [];
    const targetIds = filterSid ? [filterSid] : allowedIds;
    const rows = all(
      `SELECT id, student_id, report_date, items_json, total_minutes, note, updated_at
       FROM study_reports
       WHERE center_id=? AND student_id IN (${targetIds.map(() => '?').join(',')}) AND report_date>=? AND report_date<=?
       ORDER BY report_date DESC, id DESC LIMIT 100`,
      ctx.user.center_id, ...targetIds, start, end
    );
    return rows.map((r) => {
      const stu = stuMap.get(r.student_id);
      let items = [];
      try { items = JSON.parse(r.items_json || '[]'); } catch {}
      return {
        id: r.id, student_id: r.student_id, student_name: stu?.full_name || '', grade: stu?.grade || null,
        class_name: stu?.class_name || '', report_date: r.report_date,
        items: Array.isArray(items) ? items : [], total_minutes: r.total_minutes, note: r.note || '', updated_at: r.updated_at,
      };
    });
  });
  r.get('/api/counselor/students/:id', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id), summarized = studentRows(ctx).find((s) => s.id === student.id);
    const exams = examRows(ctx).filter((e) => e.student_id === student.id);
    const pomodoros = all('SELECT id,subject,minutes,date FROM pomodoros WHERE student_id=? ORDER BY date DESC,id DESC', student.id);
    const active_days = new Set(pomodoros.map((p) => p.date)).size;
    const subjects = [...new Set(exams.map((e) => e.subject))].map((subject) => ({ subject, average: avg(exams.filter((e) => e.subject === subject && e.percent != null).map((e) => e.percent)) }));
    const ranked = studentRows(ctx).filter((s) => s.grade === student.grade && s.exam_average != null).sort((a, b) => b.exam_average - a.exam_average);
    return { student: { ...student, ...summarized }, stats: { pomodoros: count(pomodoros), daily_average: active_days ? Math.round(pomodoros.reduce((n,p) => n+p.minutes,0) / active_days) : 0, active_days, exam_average: summarized.exam_average, progress: summarized.progress, rank: summarized.exam_average == null ? null : ranked.findIndex((s) => s.id === student.id) + 1 },
      trend: exams.filter((e) => e.percent != null).slice(-12).map((e) => ({ date: e.date, percent: e.percent })), subjects, exams: exams.reverse(), pomodoros,
      manual_reports: all('SELECT id, report_date, items_json, total_minutes, note, updated_at FROM study_reports WHERE student_id=? ORDER BY report_date DESC, id DESC LIMIT 20', student.id).map((r) => {
        let items = []; try { items = JSON.parse(r.items_json || '[]'); } catch {}
        return { id: r.id, report_date: r.report_date, items: Array.isArray(items) ? items : [], total_minutes: r.total_minutes, note: r.note || '', updated_at: r.updated_at };
      }),
      submissions: all(`SELECT sb.id, sb.assignment_id, sb.note, sb.file_name, sb.late, sb.submitted_at, a.title, COALESCE(a.subject,'عمومی') subject
        FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id
        WHERE sb.student_id=? AND a.center_id=? ORDER BY sb.submitted_at DESC LIMIT 30`, student.id, ctx.user.center_id),
      qb_attempts: all(`SELECT qba.id, qba.percent, qba.submitted_at, qbe.title, qbe.mode, t.title book_title
        FROM qb_exam_attempts qba JOIN qb_exams qbe ON qbe.id=qba.exam_id LEFT JOIN textbooks t ON t.id=qbe.book_id
        WHERE qba.student_id=? AND qba.status IN ('submitted','graded') ORDER BY qba.id DESC LIMIT 30`, student.id),
      notes: (ctx.user.counselor_section ? all(`SELECT n.id,n.body,n.created_at,u.full_name author FROM counselor_notes n LEFT JOIN users u ON u.id=n.counselor_id WHERE n.student_id=? ORDER BY n.id DESC`, student.id) : all(`SELECT n.id,n.body,n.created_at,u.full_name author FROM counselor_notes n LEFT JOIN users u ON u.id=n.counselor_id WHERE n.student_id=? AND n.counselor_id=? ORDER BY n.id DESC`, student.id, ctx.user.id)) };
  });

  // گزارش‌های یکپارچه ارسالی دانش‌آموزان به معلم و مشاور (برای مسئولان مقطع و مشاوران)
  r.get('/api/counselor/student-submissions', C, (ctx) => {
    ensureCounselor(ctx);
    const students = studentRows(ctx);
    const stuMap = new Map(students.map((s) => [s.id, s]));
    const allowedIds = [...stuMap.keys()];
    if (!allowedIds.length) return { study_reports: [], assignments: [], qb_exams: [] };
    const filterSid = Number(ctx.query.student_id || 0);
    if (filterSid && !stuMap.has(filterSid)) return { study_reports: [], assignments: [], qb_exams: [] };
    const targetIds = filterSid ? [filterSid] : allowedIds;
    const ph = targetIds.map(() => '?').join(',');
    const days = Math.max(1, Math.min(90, Number(ctx.query.days) || 30));
    const end = ymd(), start = addDays(end, -(days - 1));

    const study_reports = all(
      `SELECT id, student_id, report_date, items_json, total_minutes, note, updated_at
       FROM study_reports WHERE center_id=? AND student_id IN (${ph}) AND report_date>=? AND report_date<=?
       ORDER BY report_date DESC, id DESC LIMIT 100`,
      ctx.user.center_id, ...targetIds, start, end
    ).map((r) => {
      const stu = stuMap.get(r.student_id);
      let items = []; try { items = JSON.parse(r.items_json || '[]'); } catch {}
      return { ...r, student_name: stu?.full_name || '', grade: stu?.grade, class_name: stu?.class_name || '', items: Array.isArray(items) ? items : [] };
    });

    const assignments = all(
      `SELECT sb.id, sb.student_id, sb.assignment_id, sb.note, sb.file_name, sb.late, sb.submitted_at, a.title, COALESCE(a.subject,'عمومی') subject
       FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id
       WHERE a.center_id=? AND sb.student_id IN (${ph}) ORDER BY sb.submitted_at DESC LIMIT 100`,
      ctx.user.center_id, ...targetIds
    ).map((r) => {
      const stu = stuMap.get(r.student_id);
      return { ...r, student_name: stu?.full_name || '', grade: stu?.grade, class_name: stu?.class_name || '' };
    });

    const qb_exams = all(
      `SELECT qba.id, qba.student_id, qba.percent, qba.submitted_at, qbe.title, qbe.mode, t.title book_title
       FROM qb_exam_attempts qba JOIN qb_exams qbe ON qbe.id=qba.exam_id LEFT JOIN textbooks t ON t.id=qbe.book_id
       WHERE qba.student_id IN (${ph}) AND qba.status IN ('submitted','graded') ORDER BY qba.id DESC LIMIT 100`,
      ...targetIds
    ).map((r) => {
      const stu = stuMap.get(r.student_id);
      return { ...r, student_name: stu?.full_name || '', grade: stu?.grade, class_name: stu?.class_name || '' };
    });

    return { study_reports, assignments, qb_exams };
  });
  r.post('/api/counselor/students/:id/notes', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id), body = clampStr(ctx.body.body, 3000);
    if (!body) fail(400, 'متن یادداشت را وارد کنید');
    const result = run('INSERT INTO counselor_notes (student_id,counselor_id,body) VALUES (?,?,?)', student.id, ctx.user.id, body);
    return { ok: true, id: Number(result.lastInsertRowid) };
  });
  r.get('/api/counselor/exams', C, (ctx) => {
    ensureCounselor(ctx);
    const grades = counselorGrades(ctx.user);
    let exams = aggregateExams(examRows(ctx, grades));
    if (ctx.query.kind && ctx.query.kind !== 'all') exams = exams.filter((e) => e.kind === ctx.query.kind);
    return exams;
  });
  r.get('/api/counselor/reports', C, (ctx) => {
    ensureCounselor(ctx);
    const allowedGrades = counselorGrades(ctx.user);
    const rawStudents = studentRows(ctx);
    const students = allowedGrades.length ? rawStudents.filter((s) => allowedGrades.includes(s.grade)) : rawStudents;
    const study = studyData(ctx);
    const allowedIds = new Set(students.map(s=>s.id));
    const studyByGrade = new Map();
    for (const row of all(`SELECT s.grade,p.student_id,COUNT(*) pomodoros FROM pomodoros p JOIN users u ON u.id=p.student_id JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.role='student' AND u.active=1 AND p.date>=? AND p.date<=? GROUP BY s.grade,p.student_id`, ctx.user.center_id,study.start,study.end)) {
      if (allowedIds.has(row.student_id)) studyByGrade.set(row.grade,(studyByGrade.get(row.grade)||0)+row.pomodoros);
    }
    const grades = [...new Set(students.map((s) => s.grade))].map((grade) => {
      const rows = students.filter((s) => s.grade === grade);
      return { grade, students: rows.length, pomodoros: studyByGrade.get(grade) || 0, average: avg(rows.filter((s) => s.exam_average != null).map((s) => s.exam_average)), progress: avg(rows.filter((s) => s.progress != null).map((s) => s.progress)) };
    });
    return { stats: overallStats(students, study), grades, students, trend: study.trend };
  });
  r.get('/api/counselor/plans', C, (ctx) => {
    ensureCounselor(ctx);
    const allowedGrades = counselorGrades(ctx.user);
    const params = [ctx.user.center_id], filters = ["u.center_id=?", "u.active=1", "u.role='student'"];
    if (allowedGrades.length) { filters.push(`s.grade IN (${allowedGrades.map(() => '?').join(',')})`); params.push(...allowedGrades); }
    const scope = counselorScope(ctx.user);
    if (scope.classes !== null) { filters.push(`s.class_id IN (${scope.classes.map(() => '?').join(',') || 'NULL'})`); params.push(...scope.classes); }
    if (ctx.query.student_id) { ownStudent(ctx, ctx.query.student_id); filters.push('p.student_id=?'); params.push(Number(ctx.query.student_id)); }
    if (ctx.query.week_start) { filters.push('p.week_start=?'); params.push(dateOnly(ctx.query.week_start)); }
    return all(`SELECT p.*,u.full_name,s.grade FROM counselor_plans p JOIN users u ON u.id=p.student_id JOIN students s ON s.user_id=u.id WHERE ${filters.join(' AND ')} ORDER BY p.week_start DESC,u.full_name`, ...params)
      .map(({ tasks_json, ...plan }) => ({ ...plan, tasks: safeJson(tasks_json) }));
  });
  r.put('/api/counselor/plans/:student_id', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.student_id), week = dateOnly(ctx.body.week_start, 'شروع هفته');
    if (!Array.isArray(ctx.body.tasks) || ctx.body.tasks.length > 100) fail(400, 'برنامه حداکثر صد فعالیت دارد');
    const tasks = ctx.body.tasks.map((task) => {
      if (!task || !Number.isInteger(task.weekday) || task.weekday < 0 || task.weekday > 6) fail(400, 'روز فعالیت نامعتبر است');
      const title = clampStr(task.title, 200), subject = clampStr(task.subject, 80), target = Number(task.target ?? 1);
      if (!title || !subject || !Number.isInteger(target) || target < 1 || target > 100) fail(400, 'عنوان، درس و هدف صحیح برای فعالیت لازم است');
      if (task.done !== undefined && typeof task.done !== 'boolean') fail(400, 'وضعیت فعالیت نامعتبر است');
      return { weekday: task.weekday, subject, title, target, done: task.done === true };
    });
    run(`INSERT INTO counselor_plans (student_id,counselor_id,week_start,tasks_json) VALUES (?,?,?,?)
      ON CONFLICT(student_id,week_start) DO UPDATE SET counselor_id=excluded.counselor_id,tasks_json=excluded.tasks_json,updated_at=datetime('now')`, student.id, ctx.user.id, week, JSON.stringify(tasks));
    return { ok: true };
  });
  r.get('/api/counselor/sessions', C, (ctx) => { ensureCounselor(ctx); return sessionRows(ctx); });
  r.post('/api/counselor/sessions', C, (ctx) => {
    const student = ownStudent(ctx, ctx.body.student_id), title = clampStr(ctx.body.title, 200), start = counselorSessionStart(ctx.body.starts_at);
    if (!title) fail(400, 'عنوان جلسه را وارد کنید');
    const kind = ['in_person', 'phone', 'online'].includes(ctx.body.kind) ? ctx.body.kind : 'in_person';
    const attendee = ['student', 'parent', 'both'].includes(ctx.body.attendee) ? ctx.body.attendee : 'student';
    const duration = Math.max(10, Math.min(180, Number(ctx.body.duration_min) || 30));
    const nextAt = ctx.body.next_action_at ? counselorSessionStart(ctx.body.next_action_at) : null;
    assertNoConflict(ctx, start, duration);
    const result = run(`INSERT INTO counselor_sessions (student_id,counselor_id,title,starts_at,notes,kind,duration_min,attendee,next_action,next_action_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, student.id, ctx.user.id, title, start, clampStr(ctx.body.notes, 3000), kind, duration, attendee,
      clampStr(ctx.body.next_action, 500) || null, nextAt);
    return { ok: true, id: Number(result.lastInsertRowid) };
  });
  r.put('/api/counselor/sessions/:id', C, (ctx) => {
    const session = sessionRows(ctx).find((s) => s.id === Number(ctx.params.id));
    if (!session) fail(404, 'جلسه یافت نشد');
    const b = ctx.body, status = b.status ?? session.status, title = b.title == null ? session.title : clampStr(b.title, 200);
    const start = b.starts_at == null ? session.starts_at : counselorSessionStart(b.starts_at);
    if (!['requested', 'scheduled', 'completed', 'cancelled'].includes(status) || !title) fail(400, 'وضعیت یا عنوان جلسه معتبر نیست');
    const kind = ['in_person', 'phone', 'online'].includes(b.kind) ? b.kind : (session.kind || 'in_person');
    const attendee = ['student', 'parent', 'both'].includes(b.attendee) ? b.attendee : (session.attendee || 'student');
    const duration = b.duration_min == null ? (session.duration_min || 30) : Math.max(10, Math.min(180, Number(b.duration_min) || 30));
    const nextAt = b.next_action_at === null ? null : (b.next_action_at == null ? session.next_action_at : counselorSessionStart(b.next_action_at));
    assertNoConflict(ctx, start, duration, session.id);
    run(`UPDATE counselor_sessions SET status=?,title=?,starts_at=?,notes=?,kind=?,duration_min=?,attendee=?,outcome=?,next_action=?,next_action_at=? WHERE id=? AND counselor_id=?`,
      status, title, start, b.notes == null ? session.notes : clampStr(b.notes, 3000), kind, duration, attendee,
      b.outcome == null ? session.outcome : clampStr(b.outcome, 1000), b.next_action == null ? session.next_action : clampStr(b.next_action, 500), nextAt,
      session.id, ctx.user.id);
    return { ok: true };
  });
  r.del('/api/counselor/sessions/:id', C, (ctx) => {
    if (!sessionRows(ctx).some((s) => s.id === Number(ctx.params.id))) fail(404, 'جلسه یافت نشد');
    run('DELETE FROM counselor_sessions WHERE id=? AND counselor_id=?', Number(ctx.params.id), ctx.user.id);
    return { ok: true };
  });

  // یادآوری پیامکی جلسه
  r.post('/api/counselor/sessions/:id/remind', C, async (ctx) => {
    const session = sessionRows(ctx).find((s) => s.id === Number(ctx.params.id));
    if (!session) fail(404, 'جلسه یافت نشد');
    const stu = get(`SELECT u.mobile, s.parent_phone FROM students s JOIN users u ON u.id=s.user_id WHERE u.id=?`, session.student_id);
    const phones = [];
    if (session.attendee !== 'parent' && stu?.mobile) phones.push(String(stu.mobile));
    if (session.attendee !== 'student' && stu?.parent_phone) phones.push(String(stu.parent_phone));
    const list = [...new Set(phones.map((p) => p.trim()).filter(Boolean))];
    if (!list.length) fail(400, 'شماره‌ای برای دانش‌آموز یا ولی ثبت نشده است');
    const provider = smsProvider();
    if (ctx.body?.confirm_send !== true) return { needs_confirm: true, audience: list.length, simulated: provider === 'simulated' };
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const when = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date(session.starts_at));
    const text = `${center?.name || 'کانون'}: یادآوری جلسهٔ مشاوره «${session.title}» — ${when}. لطفاً در زمان مقرر حاضر باشید.`;
    const result = { ok: true, sent: 0, failed: 0, total: list.length, simulated: provider === 'simulated', errors: [] };
    for (const phone of list) {
      const res = await sendSms(phone, text, { center_id: ctx.user.center_id, student_id: session.student_id, message_type: 'counseling' });
      if (res.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(res.error); }
    }
    run("UPDATE counselor_sessions SET reminded_at=datetime('now') WHERE id=?", session.id);
    return result;
  });

  // صف کار مشاور
  r.get('/api/counselor/workload', C, (ctx) => {
    ensureCounselor(ctx);
    const sessions = sessionRows(ctx);
    const today = ymd(), week = weekStart();
    const planRows = all(`SELECT student_id FROM counselor_plans WHERE counselor_id=? AND week_start=?`, ctx.user.id, week);
    const planned = new Set(planRows.map((r) => r.student_id));
    const students = studentRows(ctx);
    const todays = sessions.filter((s) => s.status === 'scheduled' && String(s.starts_at).slice(0, 10) === today);
    const overdue = sessions.filter((s) => s.next_action_at && String(s.next_action_at).slice(0, 10) < today && s.status !== 'completed');
    const noPlan = students.filter((s) => !planned.has(s.id));
    return {
      sessions_today: todays.length,
      sessions_week: sessions.filter((s) => s.status === 'scheduled' && String(s.starts_at).slice(0, 10) >= today && String(s.starts_at).slice(0, 10) <= addDays(today, 7)).length,
      requested: sessions.filter((s) => s.status === 'requested').length,
      overdue_followups: overdue.length,
      students_without_plan: noPlan.length,
      list_sessions_today: todays.slice(0, 8).map((s) => ({ id: s.id, title: s.title, student_id: s.student_id, full_name: s.full_name, starts_at: s.starts_at })),
      list_overdue: overdue.slice(0, 8).map((s) => ({ id: s.id, title: s.title, student_id: s.student_id, full_name: s.full_name, next_action: s.next_action, next_action_at: s.next_action_at })),
      list_without_plan: noPlan.slice(0, 8).map((s) => ({ id: s.id, full_name: s.full_name, grade: s.grade, class_name: s.class_name })),
    };
  });

  // جست‌وجوی سراسری مشاور
  r.get('/api/counselor/search', C, (ctx) => {
    ensureCounselor(ctx);
    const q = clampStr(ctx.query.q, 60);
    if (!q || q.length < 2) return { q, students: [], sessions: [] };
    const like = (v) => String(v || '').includes(q);
    const students = studentRows(ctx).filter((s) => like(s.full_name) || like(s.class_name) || like(s.school)).slice(0, 12);
    const sessions = sessionRows(ctx).filter((s) => like(s.title) || like(s.full_name) || like(s.notes)).slice(0, 10);
    return { q, students, sessions };
  });

  // پیام گروهی/اطلاعیه برای کلاس‌های تحت پوشش مشاور
  r.get('/api/counselor/announcements', C, (ctx) => {
    ensureCounselor(ctx);
    return all('SELECT * FROM announcements WHERE center_id=? AND author_id=? ORDER BY id DESC LIMIT 100', ctx.user.center_id, ctx.user.id);
  });
  r.post('/api/counselor/announcements', C, (ctx) => {
    ensureCounselor(ctx);
    const title = clampStr(ctx.body?.title, 150), body = clampStr(ctx.body?.body, 2000);
    if (!title || !body) fail(400, 'عنوان و متن اطلاعیه لازم است');
    const type = ['all', 'grade', 'classes'].includes(ctx.body?.target_type) ? ctx.body.target_type : 'all';
    const scope = counselorScope(ctx.user);
    let value = null;
    if (type === 'grade') {
      const grade = Number(ctx.body?.target_value);
      const allowed = counselorGrades(ctx.user);
      if (!Number.isInteger(grade) || !(allowed.length ? allowed.includes(grade) : true)) fail(400, 'پایهٔ انتخابی در محدودهٔ شما نیست');
      value = String(grade);
    } else if (type === 'classes') {
      const ids = Array.isArray(ctx.body?.class_ids) ? [...new Set(ctx.body.class_ids.map(Number).filter(Number.isInteger))] : [];
      if (!ids.length) fail(400, 'دست‌کم یک کلاس انتخاب کنید');
      if (scope.classes !== null && ids.some((id) => !scope.classes.includes(id))) fail(403, 'کلاس انتخابی در محدودهٔ شما نیست');
      value = JSON.stringify(ids);
    } else if (scope.classes !== null && scope.classes.length === 0) fail(403, 'محدودهٔ کلاسی برای شما تعیین نشده است');
    const r2 = run('INSERT INTO announcements (center_id, title, body, target_type, target_value, author_id) VALUES (?,?,?,?,?,?)',
      ctx.user.center_id, title, body, type, value, ctx.user.id);
    return { ok: true, id: Number(r2.lastInsertRowid) };
  });

  // بررسی تداخل زمانی جلسات
  const assertNoConflict = (ctx, startsAt, duration, excludeId = 0) => {
    const start = new Date(startsAt).getTime(), end = start + Math.max(10, Number(duration) || 30) * 60000;
    const clash = sessionRows(ctx).find((s) => s.id !== excludeId && s.status !== 'cancelled'
      && start < new Date(s.starts_at).getTime() + (Number(s.duration_min) || 30) * 60000
      && new Date(s.starts_at).getTime() < end);
    if (clash) fail(400, `این زمان با جلسهٔ «${clash.title}» (${clash.full_name}) تداخل دارد`);
  };

  // هشدار ریسک با دلیل
  r.get('/api/counselor/risk', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = scopedClasses(ctx).map((c) => c.id);
    return scopeMeta(buildInsights(ctx.user.center_id), { classIds: ids }).students
      .filter((s) => s.tier !== 'onTrack').slice(0, 40)
      .map((s) => ({ id: s.id, full_name: s.full_name, grade: s.grade, class_name: s.class_name, avatar: s.avatar, status: s.status, tier: s.tier, reasons: s.reasons }));
  });

  // قالب‌های آمادهٔ برنامهٔ هفتگی
  const PLAN_TEMPLATES = {
    review: { title: 'هفتهٔ مرور و تست', tasks: [
      { weekday: 0, subject: 'ریاضی', title: 'مرور فصل و ۲۰ تست', target: 2 },
      { weekday: 1, subject: 'علوم', title: 'مرور درس و خلاصه‌نویسی', target: 2 },
      { weekday: 2, subject: 'ریاضی', title: 'حل تمرین‌های سخت', target: 2 },
      { weekday: 3, subject: 'ادبیات', title: 'قرابت و آرایه', target: 1 },
      { weekday: 4, subject: 'علوم', title: 'تست و رفع اشکال', target: 2 },
      { weekday: 5, subject: 'مرور کل', title: 'جمع‌بندی هفته', target: 1 },
    ] },
    recover: { title: 'هفتهٔ جبران عقب‌افتادگی', tasks: [
      { weekday: 0, subject: 'ریاضی', title: 'جبران مباحث جامانده', target: 3 },
      { weekday: 1, subject: 'علوم', title: 'جبران مباحث جامانده', target: 3 },
      { weekday: 2, subject: 'ریاضی', title: 'تمرین هدفمند', target: 2 },
      { weekday: 3, subject: 'ادبیات', title: 'مطالعهٔ عمیق', target: 2 },
      { weekday: 4, subject: 'علوم', title: 'آزمون کوچک', target: 2 },
    ] },
    exam: { title: 'آمادگی آزمون', tasks: [
      { weekday: 0, subject: 'ریاضی', title: 'حل آزمون شبیه‌ساز', target: 3 },
      { weekday: 1, subject: 'علوم', title: 'مرور نکات کلیدی', target: 2 },
      { weekday: 2, subject: 'ریاضی', title: 'تحلیل غلط‌ها', target: 2 },
      { weekday: 3, subject: 'ادبیات', title: 'مرور سریع', target: 1 },
      { weekday: 4, subject: 'مرور کل', title: 'جمع‌بندی نهایی', target: 2 },
    ] },
  };
  r.get('/api/counselor/plan-templates', C, (ctx) => { ensureCounselor(ctx); return PLAN_TEMPLATES; });

  // کپی برنامهٔ هفتهٔ قبل (یا قالب آماده) برای یک دانش‌آموز
  r.post('/api/counselor/plans/:student_id/copy', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.student_id);
    const week = dateOnly(ctx.body?.week_start, 'شروع هفته');
    let tasks = null;
    if (ctx.body?.template && PLAN_TEMPLATES[ctx.body.template]) tasks = PLAN_TEMPLATES[ctx.body.template].tasks;
    if (!tasks) {
      const from = dateOnly(ctx.body?.from_week, 'هفتهٔ مبدأ');
      const prev = get('SELECT tasks_json FROM counselor_plans WHERE student_id=? AND week_start=?', student.id, from);
      if (!prev) fail(404, 'برنامه‌ای برای هفتهٔ مبدأ پیدا نشد');
      tasks = safeJson(prev.tasks_json).map((t) => ({ ...t, done: false }));
    }
    run(`INSERT INTO counselor_plans (student_id,counselor_id,week_start,tasks_json) VALUES (?,?,?,?)
      ON CONFLICT(student_id,week_start) DO UPDATE SET counselor_id=excluded.counselor_id,tasks_json=excluded.tasks_json,updated_at=datetime('now')`,
      student.id, ctx.user.id, week, JSON.stringify(tasks));
    return { ok: true, count: tasks.length };
  });

  // درخواست‌های توجیه غیبت در محدودهٔ مشاور
  r.get('/api/counselor/excuses', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = new Set(studentRows(ctx).map((s) => s.id));
    return all(`SELECT x.*, u.full_name, s.grade, c.name class_name FROM attendance_excuses x
      JOIN users u ON u.id=x.student_id JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
      ORDER BY x.id DESC LIMIT 200`).filter((x) => ids.has(x.student_id));
  });


  // تحلیل توصیفی جامع پیشرفت
  r.get('/api/counselor/students/:id/progress', C, (ctx) => {
    const st = ownStudent(ctx, ctx.params.id);
    ensureCounselor(ctx);
    const out = progressAnalysis(ctx.user.center_id, st.id);
    if (!out) fail(404, 'تحلیل برای این دانش‌آموز در دسترس نیست');
    return out;
  });

  // بانک مباحث
  r.get('/api/counselor/topics', C, (ctx) => {
    ensureCounselor(ctx);
    const grade = Number(ctx.query.grade);
    return { grade: Number.isInteger(grade) ? grade : null, subjects: topicsFor(grade) };
  });

  // ردیاب اجرای برنامه در برابر پومودورو
  r.get('/api/counselor/plans/execution', C, (ctx) => {
    const student = ownStudent(ctx, ctx.query.student_id);
    const week = dateOnly(ctx.query.week_start, 'شروع هفته');
    const plan = get('SELECT * FROM counselor_plans WHERE student_id=? AND week_start=?', student.id, week);
    const tasks = plan ? safeJson(plan.tasks_json) : [];
    const from = week, to = addDays(week, 6);
    const pomos = all('SELECT date, subject, SUM(minutes) minutes FROM pomodoros WHERE student_id=? AND date>=? AND date<=? GROUP BY date, subject', student.id, from, to);
    const byDay = {};
    for (let i = 0; i < 7; i++) byDay[addDays(week, i)] = { planned: 0, actual: 0, done: 0, missed: 0, pending: 0, outside: 0, subjects: {} };
    for (const p of pomos) {
      const day = byDay[String(p.date).slice(0, 10)];
      if (!day) continue;
      day.actual += Number(p.minutes) || 0;
      day.subjects[p.subject] = (day.subjects[p.subject] || 0) + (Number(p.minutes) || 0);
    }
    const today = ymd();
    const rows = tasks.map((t, index) => {
      const date = addDays(week, t.weekday);
      const day = byDay[date];
      const planned = Math.max(1, Number(t.target) || 1) * 25;
      if (day) day.planned += planned;
      const status = t.done ? 'done' : (date < today ? 'missed' : 'pending');
      if (day) day[status]++;
      return { index, date, weekday: t.weekday, subject: t.subject, title: t.title, target: t.target, planned_minutes: planned, done: !!t.done, status };
    });
    const learnedSubjects = new Set(tasks.map((t) => t.subject));
    for (const [date, day] of Object.entries(byDay)) {
      for (const [subject, minutes] of Object.entries(day.subjects)) if (!learnedSubjects.has(subject)) day.outside += minutes;
      day.actual_pct = day.planned ? Math.min(100, Math.round((day.actual / day.planned) * 100)) : (day.actual ? 100 : 0);
    }
    return { week_start: week, tasks: rows, days: byDay, totals: { planned: rows.reduce((a, r) => a + r.planned_minutes, 0), done: rows.filter((r) => r.status === 'done').length, missed: rows.filter((r) => r.status === 'missed').length, pending: rows.filter((r) => r.status === 'pending').length } };
  });

  // تحلیل آزمون: ضعف مبحثی + مقایسه با هدف + پیشنهاد اقدام
  r.get('/api/counselor/students/:id/analysis', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id);
    const goal = get('SELECT target_percent FROM counselor_goals WHERE student_id=?', student.id);
    const target = Number(goal?.target_percent) || 65;
    const results = all(`SELECT e.id, e.title, e.subject, e.questions, r.answers, r.percent, r.created_at
      FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? ORDER BY r.created_at DESC LIMIT 5`, student.id);
    const subjects = {};
    const weak = [];
    for (const r of results) {
      let questions = [], answers = [];
      try { questions = JSON.parse(r.questions || '[]'); } catch { questions = []; }
      try { answers = JSON.parse(r.answers || '[]'); } catch { answers = []; }
      questions.forEach((q, i) => {
        const s = q.subject || r.subject || 'عمومی';
        const entry = subjects[s] || (subjects[s] = { subject: s, total: 0, correct: 0 });
        entry.total++;
        const right = Number(answers[i]) === Number(q.answer);
        if (right) entry.correct++;
        else weak.push({ subject: s, text: String(q.text || '').slice(0, 120), exam: r.title, date: r.created_at });
      });
    }
    const subjectRows = Object.values(subjects).map((s) => ({ ...s, pct: s.total ? Math.round((s.correct / s.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct);
    const avg = results.length ? Math.round((results.reduce((a, r) => a + Number(r.percent || 0), 0) / results.length) * 10) / 10 : null;
    const suggestions = [];
    for (const s of subjectRows.filter((x) => x.pct < 60).slice(0, 3)) suggestions.push(`تمرین هدفمند ${s.subject} با تمرکز بر مباحث ضعیف (${s.pct}٪)`);
    if (results.length && avg != null && avg < target) suggestions.push(`فاصله با هدف: ${Math.round(target - avg)} واحد — افزایش ساعت مطالعه و مرور آزمون‌های قبل`);
    if (!results.length) suggestions.push('هنوز نتیجهٔ آزمونی ثبت نشده؛ با یک آزمون تشخیصی شروع کنید');
    return { exams: results.length, avg, target, gap: avg == null ? null : Math.round((avg - target) * 10) / 10, subjects: subjectRows, weak: weak.slice(0, 8), suggestions };
  });
  r.put('/api/counselor/students/:id/goal', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id);
    const target = Math.max(0, Math.min(100, Number(ctx.body?.target_percent) || 0));
    if (!target) fail(400, 'هدف درصدی معتبر نیست');
    run(`INSERT INTO counselor_goals (student_id, target_percent, note, updated_at) VALUES (?,?,?,datetime('now'))
      ON CONFLICT(student_id) DO UPDATE SET target_percent=excluded.target_percent, note=excluded.note, updated_at=datetime('now')`, student.id, target, clampStr(ctx.body?.note, 300));
    return { ok: true, target };
  });

  // دستیار هوشمند تحلیل و پیشنهاد برنامه (قاعده‌محور؛ بدون ارسال دادهٔ دانش‌آموز به بیرون)
  r.get('/api/counselor/students/:id/ai-insight', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id);
    const analysis = (() => {
      const results = all(`SELECT e.subject, e.questions, r.answers, r.percent FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? ORDER BY r.created_at DESC LIMIT 5`, student.id);
      const subjects = {};
      for (const r of results) {
        let qs = [], ans = [];
        try { qs = JSON.parse(r.questions || '[]'); } catch { qs = []; }
        try { ans = JSON.parse(r.answers || '[]'); } catch { ans = []; }
        qs.forEach((q, i) => { const s = q.subject || r.subject || 'عمومی'; const e = subjects[s] || (subjects[s] = { total: 0, correct: 0 }); e.total++; if (Number(ans[i]) === Number(q.answer)) e.correct++; });
      }
      return Object.entries(subjects).map(([s, v]) => ({ subject: s, pct: v.total ? Math.round((v.correct / v.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct);
    })();
    const study = get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date>=?', student.id, addDays(ymd(), -7)).m;
    const bullets = [];
    if (analysis.length) bullets.push(`ضعیف‌ترین درس: ${analysis[0].subject} (${analysis[0].pct}٪)`);
    bullets.push(study < 120 ? `مطالعهٔ هفتهٔ گذشته ${Math.round(study)} دقیقه است؛ کمتر از حد انتظار` : `مطالعهٔ هفتهٔ گذشته ${Math.round(study)} دقیقه است`);
    bullets.push('پیشنهاد: ۳ جلسه تمرین هدفمند برای درس ضعیف + یک مرور آزمون قبلی در برنامهٔ هفته');
    const order = analysis.slice(0, 2).map((a) => a.subject);
    const pool = order.length ? order : ['ریاضی', 'علوم'];
    const tasks = Array.from({ length: 4 }, (_, i) => ({ weekday: (i + 1) % 7, subject: pool[i % pool.length], title: `تمرین هدفمند ${pool[i % pool.length]}`, target: 2, done: false }));
    return { source: 'rules', generated_at: new Date().toISOString(), bullets, suggested_tasks: tasks, subjects: analysis, study_minutes_week: Math.round(study) };
  });
  r.post('/api/counselor/students/:id/ai-plan', C, (ctx) => {
    const student = ownStudent(ctx, ctx.params.id);
    if (ctx.body?.confirm !== true) fail(400, 'تأیید مشاور لازم است');
    const week = dateOnly(ctx.body?.week_start, 'شروع هفته');
    const raw = Array.isArray(ctx.body?.tasks) ? ctx.body.tasks : [];
    if (!raw.length || raw.length > 50) fail(400, 'فهرست فعالیت معتبر نیست');
    const tasks = raw.map((t) => {
      const weekday = Number(t.weekday), target = Number(t.target) || 1;
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) fail(400, 'روز فعالیت نامعتبر است');
      return { weekday, subject: clampStr(t.subject, 80) || 'مرور', title: clampStr(t.title, 120) || 'تمرین', target: Math.max(1, Math.min(20, target)), done: false };
    });
    run(`INSERT INTO counselor_plans (student_id,counselor_id,week_start,tasks_json) VALUES (?,?,?,?)
      ON CONFLICT(student_id,week_start) DO UPDATE SET counselor_id=excluded.counselor_id,tasks_json=excluded.tasks_json,updated_at=datetime('now')`,
      student.id, ctx.user.id, week, JSON.stringify(tasks));
    return { ok: true, count: tasks.length };
  });

  // ---------- کارنامه‌های برپا (محدودهٔ مشاور) ----------
  r.get('/api/counselor/barpa', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = studentRows(ctx).map((s) => s.id);
    if (!ids.length) return [];
    const cols = 'r.id, r.exam_id, r.exam_title, r.grade, r.student_id, r.candidate_code, r.school_name, r.total_attendees, r.overall_traz, r.overall_rank_all, r.overall_rank_center, r.overall_percentage, r.overall_correct, r.overall_wrong, r.overall_unanswered, r.total_questions, r.subjects_json, r.categories_json, r.created_at, u.full_name student_name';
    return all(`SELECT ${cols} FROM comprehensive_exam_reports r JOIN users u ON u.id=r.student_id
      WHERE r.student_id IN (${ids.map(() => '?').join(',')}) ORDER BY r.id DESC LIMIT 200`, ...ids)
      .map((r) => ({
        ...r,
        subjects: (() => { try { return JSON.parse(r.subjects_json || '[]'); } catch { return []; } })(),
        categories: (() => { try { return JSON.parse(r.categories_json || '[]'); } catch { return []; } })(),
      }));
  });
  r.get('/api/counselor/barpa/:id', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = new Set(studentRows(ctx).map((s) => s.id));
    const row = get('SELECT * FROM comprehensive_exam_reports WHERE id=?', Number(ctx.params.id));
    if (!row || !ids.has(row.student_id)) fail(404, 'کارنامه پیدا نشد');
    const subjects = (() => { try { return JSON.parse(row.subjects_json || '[]'); } catch { return []; } })();
    const categories = (() => { try { return JSON.parse(row.categories_json || '[]'); } catch { return []; } })();
    const peers = all(`SELECT overall_percentage, subjects_json FROM comprehensive_exam_reports WHERE exam_id=? AND student_id IN (${[...ids].map(() => '?').join(',')})`, row.exam_id, ...ids)
      .map((p) => ({ pct: Number(p.overall_percentage) || 0, subjects: (() => { try { return JSON.parse(p.subjects_json || '[]'); } catch { return []; } })() }));
    const peerAvg = peers.length ? Math.round((peers.reduce((a, p) => a + p.pct, 0) / peers.length) * 10) / 10 : null;
    const subjectAvg = {};
    for (const p of peers) for (const s of p.subjects) {
      const k = s.name || s.subject;
      if (!k) continue;
      const e = subjectAvg[k] || (subjectAvg[k] = { total: 0, n: 0 });
      e.total += Number(s.percentage ?? s.percent ?? 0); e.n++;
    }
    for (const k of Object.keys(subjectAvg)) subjectAvg[k] = Math.round((subjectAvg[k].total / subjectAvg[k].n) * 10) / 10;
    const gaps = subjects.map((s) => ({ name: s.name || s.subject, pct: Number(s.percentage ?? s.percent ?? 0), avg: subjectAvg[s.name || s.subject] ?? null }))
      .map((s) => ({ ...s, gap: s.avg == null ? null : Math.round((s.pct - s.avg) * 10) / 10 }))
      .sort((a, b) => a.pct - b.pct);
    const suggestions = [];
    const weakest = gaps.filter((g) => g.pct < 50).slice(0, 2);
    for (const w of weakest) suggestions.push(`تمرین هدفمند ${w.name} با تمرکز بر مباحث ضعیف`);
    if (row.overall_percentage != null && peerAvg != null && Number(row.overall_percentage) < peerAvg) suggestions.push('فاصله با میانگین گروه: تمرین زمان‌دار و مرور آزمون قبلی');
    if (Number(row.overall_unanswered) > Number(row.total_questions) * 0.2) suggestions.push('نسبت بی‌پاسخ بالا: تمرین مدیریت زمان و تکنیک حذف گزینه');
    return {
      ...row, subjects, categories, subject_avg: subjectAvg, peer_avg: peerAvg, peer_count: peers.length,
      strongest: gaps.slice().reverse().filter((g) => g.pct >= 50).slice(0, 2), weakest, suggestions,
    };
  });

  // ---------- تحلیل چندآزمونی کارنامهٔ برپا + آزمون‌های معلم ----------
  r.get('/api/counselor/students/:id/barpa-compare', C, (ctx) => {
    ensureCounselor(ctx);
    const st = ownStudent(ctx, ctx.params.id);
    const barpaRows = all('SELECT * FROM comprehensive_exam_reports WHERE student_id=? ORDER BY id', st.id);
    const parse = (v) => { try { return JSON.parse(v || '[]'); } catch { return []; } };
    const barpa = barpaRows.map((r) => {
      const subjects = parse(r.subjects_json), categories = parse(r.categories_json);
      return {
        source: 'barpa', id: r.id, title: r.exam_title, date: r.created_at,
        pct: Number(r.overall_percentage ?? 0), traz: r.overall_traz, rank_center: r.overall_rank_center,
        subjects: Object.fromEntries(subjects.map((s) => [s.name || s.subject, Number(s.percentage ?? s.percent ?? 0)])),
        categories: Object.fromEntries(categories.map((c) => [c.label || c.name, Number(c.percentage ?? 0)])),
        rawSubjects: subjects,
      };
    });
    const examRows = all(`SELECT r.exam_id, r.percent, r.created_at, e.title, e.subject, e.kind FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? ORDER BY r.created_at, r.id`, st.id);
    const exams = examRows.map((r) => ({
      source: 'exam', id: r.exam_id, title: r.title, date: r.created_at,
      pct: Number(r.percent ?? 0), traz: null, rank_center: null,
      subjects: r.subject ? { [r.subject]: Number(r.percent ?? 0) } : {},
      categories: {}, rawSubjects: [],
    }));
    const items = [...barpa, ...exams].sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id);
    const subjectNames = [...new Set([...items.flatMap((x) => Object.keys(x.subjects)), ...(barpa[0]?.rawSubjects || []).map((s) => s.name || s.subject)])].filter(Boolean);
    const categoryNames = [...new Set(items.flatMap((x) => Object.keys(x.categories)))].filter(Boolean);
    items.forEach((x) => { x.pcts = subjectNames.map((n) => x.subjects[n] ?? null); x.catPcts = categoryNames.map((n) => x.categories[n] ?? null); });
    const withPct = items.filter((x) => x.pct != null);
    const first = withPct[0] || null, last = withPct[withPct.length - 1] || null;
    const delta = first && last ? Math.round((last.pct - first.pct) * 10) / 10 : null;
    const subjectStats = subjectNames.map((name) => {
      const vals = items.map((x) => x.subjects[name]).filter((v) => v != null && !Number.isNaN(v));
      const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
      const lastV = vals.length ? vals[vals.length - 1] : null;
      const firstV = vals.length ? vals[0] : null;
      return { name, avg, delta: firstV != null && lastV != null ? Math.round((lastV - firstV) * 10) / 10 : null, count: vals.length };
    }).sort((a, b) => (a.avg ?? 999) - (b.avg ?? 999));
    const weakest = subjectStats.filter((s) => s.avg != null).slice(0, 2);
    const suggestions = [];
    if (delta != null && delta < -5) suggestions.push('روند کلی نزولی است؛ مرور آزمون آخر و تمرکز روی مباحث غلط');
    if (delta != null && delta > 5) suggestions.push('روند صعودی است؛ حفظ برنامهٔ فعلی و تثبیت درس‌های قوی');
    for (const w of weakest) suggestions.push(`تمرین هدفمند ${w.name} (میانگین ${Math.round(w.avg)}٪)`);
    if (items.length < 2) suggestions.push('برای تحلیل روند، پس از آزمون بعدی دوباره مقایسه کنید');
    return {
      student: { id: st.id, full_name: st.full_name, grade: st.grade, class_name: st.class_name },
      subject_names: subjectNames, category_names: categoryNames,
      items: items.map((x) => ({ source: x.source, id: x.id, title: x.title, date: x.date, pct: x.pct, traz: x.traz, rank_center: x.rank_center, pcts: x.pcts, catPcts: x.catPcts })),
      subject_stats: subjectStats, summary: { count: items.length, first_pct: first?.pct ?? null, last_pct: last?.pct ?? null, delta, avg: withPct.length ? Math.round((withPct.reduce((a, b) => a + b.pct, 0) / withPct.length) * 10) / 10 : null },
      suggestions,
    };
  });

  // ---------- کارنامه و تحلیل آزمون‌های معلم ----------
  r.get('/api/counselor/exams/:id/report', C, (ctx) => {
    ensureCounselor(ctx);
    const e = get(`SELECT * FROM exams WHERE id=? AND center_id=?`, Number(ctx.params.id), ctx.user.center_id);
    if (!e) fail(404, 'آزمون پیدا نشد');
    const students = studentRows(ctx).filter((s) => s.grade === e.grade && (!e.class_id || s.class_id === e.class_id));
    const ids = new Set(students.map((s) => s.id));
    let questions = [];
    try { questions = JSON.parse(e.questions || '[]'); } catch { questions = []; }
    const results = all(`SELECT r.student_id, r.answers, r.percent, r.correct, r.wrong, r.blank FROM exam_results r WHERE r.exam_id=?`, e.id)
      .filter((r) => ids.has(r.student_id));
    const byId = new Map(students.map((s) => [s.id, s]));
    const rows = results.map((r) => ({ ...r, full_name: byId.get(r.student_id)?.full_name, class_name: byId.get(r.student_id)?.class_name }))
      .sort((a, b) => Number(b.percent) - Number(a.percent));
    const pcts = rows.map((r) => Number(r.percent) || 0).sort((a, b) => a - b);
    const avg = pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null;
    const median = pcts.length ? (pcts.length % 2 ? pcts[(pcts.length - 1) / 2] : Math.round(((pcts[pcts.length / 2 - 1] + pcts[pcts.length / 2]) / 2) * 10) / 10) : null;
    const subjects = {}, qStats = [];
    for (const r of results) {
      let answers = [];
      try { answers = JSON.parse(r.answers || '[]'); } catch { answers = []; }
      questions.forEach((q, i) => {
        const s = q.subject || e.subject || 'عمومی';
        const se = subjects[s] || (subjects[s] = { subject: s, total: 0, correct: 0 });
        se.total++;
        const right = Number(answers[i]) === Number(q.answer);
        if (right) se.correct++;
        qStats[i] = qStats[i] || { index: i, subject: s, total: 0, correct: 0, text: String(q.text || '').slice(0, 100) };
        qStats[i].total++;
        if (right) qStats[i].correct++;
      });
    }
    const subjectRows = Object.values(subjects).map((s) => ({ ...s, pct: s.total ? Math.round((s.correct / s.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct);
    const questionRows = qStats.filter(Boolean).map((q) => ({ ...q, pct: q.total ? Math.round((q.correct / q.total) * 100) : 0 })).sort((a, b) => a.pct - b.pct);
    const weakStudents = rows.filter((r) => Number(r.percent) < 50).map((r) => ({ id: r.student_id, full_name: r.full_name, percent: r.percent }));
    const suggestions = [];
    if (subjectRows.length && subjectRows[0].pct < 60) suggestions.push(`درس ${subjectRows[0].subject} ضعیف‌ترین است (${subjectRows[0].pct}٪) — تمرین هدفمند در برنامهٔ هفته`);
    if (questionRows.length && questionRows[0].pct < 40) suggestions.push(`سؤال‌های سخت (${questionRows[0].pct}٪ پاسخ صحیح) — مرور مبحث مرتبط`);
    if (weakStudents.length) suggestions.push(`${weakStudents.length} دانش‌آموز زیر ۵۰٪ — جلسهٔ پیگیری`);
    return {
      exam: { id: e.id, title: e.title, subject: e.subject, grade: e.grade, kind: e.kind, created_at: e.created_at },
      participants: rows.length, avg, median, max: pcts.length ? pcts[pcts.length - 1] : null, min: pcts.length ? pcts[0] : null,
      rows, subjects: subjectRows, questions: questionRows, weak_students: weakStudents, suggestions,
    };
  });

  // ---------- کلاس‌های محدودهٔ مشاور (برای آزمون و تکلیف) ----------
  const scopedClasses = (ctx) => {
    const map = new Map();
    for (const s of studentRows(ctx)) if (s.class_id && !map.has(s.class_id)) map.set(s.class_id, { id: s.class_id, name: s.class_name, grade: s.grade });
    return [...map.values()].sort((a, b) => a.grade - b.grade || String(a.name).localeCompare(String(b.name)));
  };
  const scopedClass = (ctx, id) => {
    const c = scopedClasses(ctx).find((x) => x.id === Number(id));
    if (!c) fail(403, 'این کلاس در محدودهٔ نظارت شما نیست');
    return c;
  };
  r.get('/api/counselor/classes', C, (ctx) => { ensureCounselor(ctx); return scopedClasses(ctx); });

  // ---------- طراحی آزمون توسط مشاور ----------
  r.get('/api/counselor/exams/created', C, (ctx) => {
    ensureCounselor(ctx);
    return all(`SELECT e.id, e.title, e.subject, e.grade, e.class_id, e.duration_min, e.deadline, e.created_at, c.name class_name,
        json_array_length(e.questions) qcount,
        (SELECT COUNT(*) FROM exam_results r WHERE r.exam_id=e.id) results,
        (SELECT AVG(percent) FROM exam_results r WHERE r.exam_id=e.id) avg
      FROM exams e LEFT JOIN classes c ON c.id=e.class_id
      WHERE e.created_by=? AND e.center_id=? ORDER BY e.id DESC LIMIT 100`, ctx.user.id, ctx.user.center_id);
  });
  r.post('/api/counselor/exams', C, (ctx) => {
    ensureCounselor(ctx);
    const b = ctx.body || {};
    const title = clampStr(b.title, 150);
    if (!title) fail(400, 'عنوان آزمون را وارد کنید');
    const earlyTids = Array.isArray(b.student_ids) ? b.student_ids.map(Number).filter(Boolean) : [];
    const cls = earlyTids.length ? null : scopedClass(ctx, b.class_id);
    const subject = clampStr(b.subject, 40) || 'عمومی';
    const duration = Math.max(1, Math.min(180, Number(b.duration_min) || 15));
    const raw = Array.isArray(b.questions) ? b.questions : [];
    if (!raw.length || raw.length > 100) fail(400, 'آزمون باید بین ۱ تا ۱۰۰ سؤال داشته باشد');
    const questions = raw.map((q, i) => {
      const text = clampStr(q.text, 1000);
      if (!text) fail(400, `متن سؤال ${i + 1} خالی است`);
      const options = (Array.isArray(q.options) ? q.options : []).map((o) => clampStr(o, 300));
      if (options.length !== 4 || options.some((o) => !o)) fail(400, `گزینه‌های سؤال ${i + 1} کامل نیست`);
      const answer = Number(q.answer);
      if (!Number.isInteger(answer) || answer < 0 || answer > 3) fail(400, `پاسخ سؤال ${i + 1} معتبر نیست`);
      return { text, options, answer, subject: clampStr(q.subject, 40) || subject };
    });
    const deadline = b.deadline ? String(b.deadline).trim().slice(0, 32) : null;
    const targetIds = Array.isArray(b.student_ids) ? b.student_ids.map(Number).filter(Boolean) : [];
    if (targetIds.length) {
      const byClass = new Map();
      for (const id of targetIds) { const st = ownStudent(ctx, id); const cls2 = scopedClass(ctx, st.class_id); if (!byClass.has(cls2.id)) byClass.set(cls2.id, { grade: cls2.grade, ids: [] }); byClass.get(cls2.id).ids.push(st.id); }
      const ids = [];
      tx(() => {
        for (const [cid, grp] of byClass) {
          const res = run(`INSERT INTO exams (center_id, title, kind, subject, grade, class_id, duration_min, starts_at, deadline, pdf_path, pdf_paths, shuffle_questions, questions, created_by, negative_marking, single_attempt, resume_allowed, late_entry_min, descriptive, report_mode, makeup_students) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ctx.user.center_id, title, 'online', subject, grp.grade, cid, duration, new Date().toISOString(), deadline, null, '[]', 0, JSON.stringify(questions), ctx.user.id, 0, 0, 1, 0, 0, 'full', JSON.stringify(grp.ids));
          ids.push(Number(res.lastInsertRowid));
        }
      });
      return { ok: true, id: ids[0], ids, individual: targetIds.length };
    }
    const r = run(`INSERT INTO exams (center_id, title, kind, subject, grade, class_id, duration_min, starts_at, deadline, pdf_path, pdf_paths, shuffle_questions, questions, created_by, negative_marking, single_attempt, resume_allowed, late_entry_min, descriptive, report_mode)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ctx.user.center_id, title, 'online', subject, cls.grade, cls.id, duration, new Date().toISOString(), deadline,
      null, '[]', 0, JSON.stringify(questions), ctx.user.id, 0, 0, 1, 0, 0, 'full');
    return { ok: true, id: Number(r.lastInsertRowid), count: questions.length };
  });

  // ---------- ارسال تکلیف توسط مشاور ----------
  r.get('/api/counselor/assignments', C, (ctx) => {
    ensureCounselor(ctx);
    return all(`SELECT a.*, c.name class_name, c.grade,
        (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=a.class_id AND u.active=1) total,
        (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id) submitted
      FROM assignments a JOIN classes c ON c.id=a.class_id WHERE a.teacher_id=? AND a.center_id=? ORDER BY a.id DESC LIMIT 100`, ctx.user.id, ctx.user.center_id);
  });
  r.post('/api/counselor/assignments', C, (ctx) => {
    ensureCounselor(ctx);
    const b = ctx.body || {};
    const classIds = Array.isArray(b.class_ids) && b.class_ids.length ? [...new Set(b.class_ids.map(Number).filter(Number.isInteger))] : [Number(b.class_id)].filter(Boolean);
    if (!classIds.length && !(Array.isArray(b.student_ids) && b.student_ids.length)) fail(400, 'حداقل یک کلاس یا دانش‌آموز انتخاب کنید');
    const title = clampStr(b.title, 150);
    if (!title) fail(400, 'عنوان تکلیف را وارد کنید');
    const deadline = new Date(b.deadline);
    if (Number.isNaN(deadline.getTime())) fail(400, 'مهلت نامعتبر است');
    if (deadline < new Date()) fail(400, 'مهلت باید در آینده باشد');
    const reward = Math.max(0, Math.min(50, Number(b.reward_points) || 0));
    let attachmentPath = null, attachmentName = null;
    const fileData = typeof b.file === 'string' ? b.file : b.file?.data;
    if (fileData) { attachmentPath = saveUpload({ data: fileData }, 20); attachmentName = clampStr(b.file_name, 120) || 'پیوست تکلیف'; }
    const targetIds = Array.isArray(b.student_ids) ? b.student_ids.map(Number).filter(Boolean) : [];
    if (targetIds.length) {
      const byClass = new Map();
      for (const id of targetIds) { const st = ownStudent(ctx, id); const cls2 = scopedClass(ctx, st.class_id); if (!byClass.has(cls2.id)) byClass.set(cls2.id, []); byClass.get(cls2.id).push(st.id); }
      tx(() => {
        for (const [cid, ids] of byClass) {
          run('INSERT INTO assignments (center_id, class_id, teacher_id, subject, title, description, deadline, reward_points, attachment_path, attachment_name, target_students) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            ctx.user.center_id, cid, ctx.user.id, clampStr(b.subject, 40), title, clampStr(b.description, 3000), deadline.toISOString(), reward, attachmentPath, attachmentName, JSON.stringify(ids));
        }
      });
      return { ok: true, count: byClass.size, individual: targetIds.length };
    }
    tx(() => {
      for (const id of classIds) {
        scopedClass(ctx, id);
        run('INSERT INTO assignments (center_id, class_id, teacher_id, subject, title, description, deadline, reward_points, attachment_path, attachment_name) VALUES (?,?,?,?,?,?,?,?,?,?)',
          ctx.user.center_id, id, ctx.user.id, clampStr(b.subject, 40), title, clampStr(b.description, 3000), deadline.toISOString(), reward, attachmentPath, attachmentName);
      }
    });
    return { ok: true, count: classIds.length };
  });

  // ---------- برنامهٔ جبرانی بر اساس نقاط ضعف ----------
  r.get('/api/counselor/students/:id/plan-suggestion', C, (ctx) => {
    const st = ownStudent(ctx, ctx.params.id);
    ensureCounselor(ctx);
    const out = progressAnalysis(ctx.user.center_id, st.id);
    if (!out) fail(404, 'تحلیل در دسترس نیست');
    const subjects = (out.metrics.subjects || []).filter((s) => s.pct < 60).slice(-3).reverse();
    const chosen = subjects.length ? subjects : (out.metrics.subjects || []).slice(-1);
    const tasks = [];
    let i = 0;
    for (const s of chosen) {
      for (let n = 0; n < 2; n++) {
        tasks.push({ weekday: (i + n) % 7, subject: s.name, title: `تمرین هدفمند ${s.name}`, target: 2, done: false });
      }
      i += 2;
    }
    return { subjects: chosen.map((s) => ({ name: s.name, pct: s.pct })), tasks, week_start: weekStart() };
  });
  r.post('/api/counselor/students/:id/plan-from-weakness', C, (ctx) => {
    const st = ownStudent(ctx, ctx.params.id);
    ensureCounselor(ctx);
    const out = progressAnalysis(ctx.user.center_id, st.id);
    const subjects = (out?.metrics.subjects || []).filter((s) => s.pct < 60).slice(-3).reverse();
    const chosen = subjects.length ? subjects : (out?.metrics.subjects || []).slice(-1);
    if (!chosen.length) fail(400, 'برای ساخت برنامه، حداقل یک درس در تحلیل لازم است');
    const week = weekStart();
    const existing = get('SELECT tasks_json FROM counselor_plans WHERE student_id=? AND week_start=?', st.id, week);
    let tasks = [];
    try { tasks = existing ? JSON.parse(existing.tasks_json || '[]') : []; } catch { tasks = []; }
    const seen = new Set(tasks.map((t) => `${t.weekday}|${t.subject}|${t.title}`));
    let added = 0, i = 0;
    for (const s of chosen) {
      for (let n = 0; n < 2; n++) {
        const task = { weekday: (i + n) % 7, subject: s.name, title: `تمرین هدفمند ${s.name}`, target: 2, done: false };
        const key = `${task.weekday}|${task.subject}|${task.title}`;
        if (!seen.has(key)) { tasks.push(task); seen.add(key); added++; }
      }
      i += 2;
    }
    run(`INSERT INTO counselor_plans (student_id,counselor_id,week_start,tasks_json) VALUES (?,?,?,?)
      ON CONFLICT(student_id,week_start) DO UPDATE SET counselor_id=excluded.counselor_id, tasks_json=excluded.tasks_json, updated_at=datetime('now')`,
      st.id, ctx.user.id, week, JSON.stringify(tasks));
    return { ok: true, added, subjects: chosen.map((s) => s.name) };
  });

  r.get('/api/counselor/insights', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = scopedClasses(ctx).map((x) => x.id);
    const d = scopeMeta(buildInsights(ctx.user.center_id), { classIds: ids });
    return { ...d, counts: { decline: d.students.filter((s) => s.tier === 'decline').length, followup: d.students.filter((s) => s.tier === 'followup').length, onTrack: d.students.filter((s) => s.tier === 'onTrack').length } };
  });
  r.put('/api/counselor/students-db/:id/credentials', C, async (ctx) => {
    ensureCounselor(ctx);
    const sid = Number(ctx.params.id);
    const stu = get("SELECT id, center_id, national_code FROM users WHERE id=? AND role='student'", sid);
    if (!stu || stu.center_id !== ctx.user.center_id) fail(404, 'دانش‌آموز یافت نشد');
    if (ctx.body?.national_code !== undefined) {
      const nc = toEnDigits(String(ctx.body.national_code || '')).replace(/\s+/g, '');
      if (nc && !/^\d{10}$/.test(nc)) fail(400, 'کد ملی باید ۱۰ رقم باشد');
      if (nc) {
        const dup = get('SELECT id FROM users WHERE national_code=? AND id!=?', nc, sid);
        if (dup) fail(400, 'این کد ملی قبلاً برای کاربر دیگری ثبت شده است');
      }
      run('UPDATE users SET national_code=? WHERE id=?', nc || null, sid);
    }
    const pw = String(ctx.body?.password || '').trim();
    if (pw) {
      if (pw.length < 4) fail(400, 'رمز عبور باید حداقل ۴ کاراکتر باشد');
      const hash = await hashPasswordAsync(pw);
      run('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?', hash, sid);
      saveUserPasswordVault(sid, pw);
    }
    return { ok: true, known_password: getUserKnownPassword(sid) || '' };
  });

  r.get('/api/counselor/students-db', C, (ctx) => {
    ensureCounselor(ctx);
    const ids = scopedClasses(ctx).map((x) => x.id);
    const d = scopeMeta(buildInsights(ctx.user.center_id), { classIds: ids });
    const rows = filterInsights(d, ctx.query);
    const limit = Math.min(100, Math.max(1, Number(ctx.query.limit) || 50));
    const offset = Math.max(0, Number(ctx.query.offset) || 0);
    const paged = rows.slice(offset, offset + limit).map((x) => ({ ...x, known_password: getUserKnownPassword(x.id) || '' }));
    return { total: rows.length, rows: paged, classes: d.classes, schools: [...new Set(d.students.map((x) => x.school).filter(Boolean))].sort(), counts: {
      decline: d.students.filter((s) => s.tier === 'decline').length,
      followup: d.students.filter((s) => s.tier === 'followup').length,
      onTrack: d.students.filter((s) => s.tier === 'onTrack').length,
    } };
  });

  // ---------- جلسهٔ آنلاین مشاور ----------
  const meetBase = () => String(process.env.ROSHD_MEET_BASE || 'https://meet.jit.si').replace(/\/$/, '');
  const sessionRoom = (classId) => `${meetBase()}/roshd-${Math.random().toString(36).slice(2, 10)}-c${classId}`;
  r.get('/api/counselor/online-sessions', C, (ctx) => {
    ensureCounselor(ctx);
    const cls = scopedClasses(ctx);
    const ids = cls.map((c) => c.id);
    const sessions = ids.length ? all(`SELECT s.*, c.name class_name, c.grade,
        (SELECT COUNT(*) FROM online_attendance a WHERE a.session_id=s.id) attendees,
        (SELECT COUNT(*) FROM online_attendance a WHERE a.session_id=s.id AND a.left_at IS NULL) online_now
      FROM online_sessions s JOIN classes c ON c.id=s.class_id
      WHERE s.class_id IN (${ids.map(() => '?').join(',')}) AND s.starts_at >= date('now','-2 day') ORDER BY s.starts_at DESC LIMIT 60`, ...ids) : [];
    return { sessions, classes: cls };
  });
  r.post('/api/counselor/online-sessions', C, (ctx) => {
    ensureCounselor(ctx);
    const targetIds = Array.isArray(ctx.body?.student_ids) ? ctx.body.student_ids.map(Number).filter(Boolean) : [];
    if (targetIds.length) {
      const byClass = new Map();
      for (const sid of targetIds) { const st = ownStudent(ctx, sid); if (!byClass.has(st.class_id)) byClass.set(st.class_id, []); byClass.get(st.class_id).push(st); }
      const ids = [];
      for (const [cid, studentsOf] of byClass) {
        const c = scopedClass(ctx, cid);
        const title = clampStr(ctx.body?.title, 120) || `جلسهٔ آنلاین ${studentsOf[0].full_name}`;
        const duration = Math.max(10, Math.min(240, Number(ctx.body?.duration_min) || 60));
        const room = sessionRoom(cid);
        const passcode = String(Math.floor(10000 + Math.random() * 90000));
        const r = run('INSERT INTO online_sessions (center_id, class_id, teacher_id, title, room_url, starts_at, duration_min, passcode, target_students) VALUES (?,?,?,?,?,?,?,?,?)',
          ctx.user.center_id, cid, ctx.user.id, title, room, new Date().toISOString(), duration, passcode, JSON.stringify(studentsOf.map((x) => x.id)));
        ids.push(Number(r.lastInsertRowid));
      }
      return { ok: true, id: ids[0], ids, count: ids.length };
    }
    const c = scopedClass(ctx, ctx.body?.class_id);
    const title = clampStr(ctx.body?.title, 120) || `جلسهٔ آنلاین ${c.name}`;
    const startsAt = ctx.body?.starts_at ? String(ctx.body.starts_at).slice(0, 32) : new Date().toISOString();
    if (Number.isNaN(Date.parse(startsAt))) fail(400, 'زمان شروع معتبر نیست');
    const duration = Math.max(10, Math.min(240, Number(ctx.body?.duration_min) || 60));
    const room = sessionRoom(c.id);
    const passcode = String(Math.floor(10000 + Math.random() * 90000));
    const r = run('INSERT INTO online_sessions (center_id, class_id, teacher_id, title, room_url, starts_at, duration_min, passcode) VALUES (?,?,?,?,?,?,?,?)',
      ctx.user.center_id, c.id, ctx.user.id, title, room, startsAt, duration, passcode);
    return { ok: true, id: Number(r.lastInsertRowid), room_url: room, passcode, class_name: c.name };
  });
  r.post('/api/counselor/online-sessions/:id/end', C, (ctx) => {
    ensureCounselor(ctx);
    const row = get('SELECT * FROM online_sessions WHERE id=?', Number(ctx.params.id));
    if (!row || !scopedClasses(ctx).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    run("UPDATE online_sessions SET ended_at=datetime('now') WHERE id=?", row.id);
    run("UPDATE online_attendance SET left_at=datetime('now') WHERE session_id=? AND left_at IS NULL", row.id);
    return { ok: true };
  });
  r.del('/api/counselor/online-sessions/:id', C, (ctx) => {
    ensureCounselor(ctx);
    const row = get('SELECT * FROM online_sessions WHERE id=?', Number(ctx.params.id));
    if (!row || !scopedClasses(ctx).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    run('DELETE FROM online_sessions WHERE id=?', row.id);
    return { ok: true };
  });

  // Managers can provision counselors & section leads in their own center. Admins must select one.
  const normalizeSection = (v) => (['elementary', 'middle'].includes(v) ? v : '');
  r.get('/api/manager/counselors', M, (ctx) => all(`SELECT id,full_name,username,mobile,active,counselor_grades_json,counselor_section,created_at FROM users WHERE center_id=? AND role='counselor' ORDER BY full_name`, managementCenter(ctx)).map((c) => {
    const sec = normalizeSection(c.counselor_section);
    const grades = sec === 'elementary' ? [4, 5, 6] : sec === 'middle' ? [7, 8, 9] : safeJson(c.counselor_grades_json);
    return { ...c, counselor_section: sec, grades, class_ids: sec ? null : counselorScope(c).classes };
  }));
  r.post('/api/manager/counselors', M, async (ctx) => {
    const cid = managementCenter(ctx), b = ctx.body, username = toEnDigits(clampStr(b.username, 40)).toLowerCase(), name = clampStr(b.full_name, 80);
    if (!name || !/^[a-z0-9_.]{3,40}$/.test(username)) fail(400, 'نام و نام کاربری لاتین (حداقل سه حرف) لازم است');
    if (String(b.password || '').length < 6) fail(400, 'رمز عبور حداقل شش کاراکتر است');
    if (get("SELECT id FROM users WHERE role='counselor' AND username=?", username)) fail(400, 'نام کاربری مشاور تکراری است');
    const mobile = b.mobile ? normalizeIranianMobile(b.mobile) : null;
    if (b.mobile && !mobile) fail(400, 'شماره موبایل معتبر نیست');
    if (b.active !== undefined && ![true,false,0,1].includes(b.active)) fail(400, 'وضعیت حساب معتبر نیست');
    const section = normalizeSection(b.counselor_section);
    const grades = section === 'elementary' ? [4, 5, 6] : section === 'middle' ? [7, 8, 9] : validateCounselorGrades(b.grades ?? []);
    const gradesJson = JSON.stringify(grades);
    const classIds = section ? null : validateCounselorClasses(cid, b.class_ids);
    const hash = await hashPasswordAsync(b.password);
    if (get("SELECT id FROM users WHERE role='counselor' AND username=?", username)) fail(400, 'نام کاربری مشاور تکراری است');
    return tx(() => {
      const result = run("INSERT INTO users(center_id,role,username,full_name,mobile,pass_hash,active,counselor_grades_json,counselor_section) VALUES (?,'counselor',?,?,?,?,?,?,?)", cid, username, name, mobile, hash, b.active == null ? 1 : Number(b.active), gradesJson, section);
      const id = Number(result.lastInsertRowid);
      saveCounselorClasses(id, classIds);
      return { ok: true, id };
    });
  });
  r.put('/api/manager/counselors/:id', M, async (ctx) => {
    const cid = managementCenter(ctx), id = Number(ctx.params.id), existing = get("SELECT * FROM users WHERE id=? AND center_id=? AND role='counselor'", id, cid);
    if (!existing) fail(404, 'مشاور یافت نشد');
    const b = ctx.body, name = b.full_name == null ? existing.full_name : clampStr(b.full_name, 80), username = b.username == null ? existing.username : toEnDigits(clampStr(b.username, 40)).toLowerCase();
    if (!name || !/^[a-z0-9_.]{3,40}$/.test(username)) fail(400, 'نام و نام کاربری معتبر لازم است');
    if (get("SELECT id FROM users WHERE role='counselor' AND username=? AND id<>?", username, id)) fail(400, 'نام کاربری مشاور تکراری است');
    const mobile = b.mobile == null ? existing.mobile : b.mobile ? normalizeIranianMobile(b.mobile) : null;
    if (b.mobile && !mobile) fail(400, 'شماره موبایل معتبر نیست');
    if (b.active !== undefined && ![true,false,0,1].includes(b.active)) fail(400, 'وضعیت حساب معتبر نیست');
    if (b.password != null && String(b.password).length < 6) fail(400, 'رمز عبور حداقل شش کاراکتر است');
    const section = b.counselor_section !== undefined ? normalizeSection(b.counselor_section) : normalizeSection(existing.counselor_section);
    const gradesJson = section === 'elementary' ? '[4,5,6]' : section === 'middle' ? '[7,8,9]' : (b.grades !== undefined ? JSON.stringify(validateCounselorGrades(b.grades)) : (existing.counselor_grades_json || '[]'));
    const classIds = section ? null : validateCounselorClasses(cid, b.class_ids);
    const hash = b.password == null ? existing.pass_hash : await hashPasswordAsync(b.password);
    tx(() => {
      if (get("SELECT id FROM users WHERE role='counselor' AND username=? AND id<>?", username, id)) fail(400, 'نام کاربری مشاور تکراری است');
      run('UPDATE users SET full_name=?,username=?,mobile=?,active=?,pass_hash=?,counselor_grades_json=?,counselor_section=? WHERE id=? AND center_id=?', name, username, mobile, b.active == null ? existing.active : Number(b.active), hash, gradesJson, section, id, cid);
      saveCounselorClasses(id, classIds);
    });
    return { ok: true };
  });
}
