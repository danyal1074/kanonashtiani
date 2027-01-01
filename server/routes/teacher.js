import { examEditInfo, editExam } from '../exam-edit.js';
import {assignExamSections} from '../exam-scoring.js';
import registerExamAttachments, { resolveExamAttachments } from '../exam-attachments.js';
import { ACTIVE_STUDENT_SQL } from '../student-roster.js';
import { readAttendance, saveAttendance } from '../attendance.js';
import { getPointRules } from '../point-rules.js';
// پنل معلم
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { all, get, run, tx, UPLOAD_DIR } from '../db.js';
import { fail, ymd, addDays, weekStart, faWeekday, clampStr, saveUpload, hashPassword, isValidNationalCode, normalizeNationalCode, normalizeIranianMobile, parseBirthDate, toEnDigits } from '../util.js';
import { addPoints, totalPoints, studentLevel, gradeRanking, saveExamResult, ensureLearningPath, generateLearningPath, subjectScores, markExamAbsence, examPoints, announcementAudience } from '../logic.js';
import { studentResults, studyWeek } from './student.js';
import { syncStudentsLater } from '../classroom.js';
import { progressAnalysis } from '../progress.js';
import { ensureOnlineTable, listTeacherOnlineClasses, startOnlineClass, createOnlineClass, archiveOnlineClass } from '../online-classes.js';
import { sendSms, smsProvider } from '../sms.js';
import { generateExamQuestions, extractTextExamFromBookPages } from '../exam-ai.js';
import { buildInsights, filterInsights } from '../student-db.js';
import { getUserKnownPassword, saveUserPasswordVault } from '../credentials-vault.js';
import { counselorScope, withinCounselorScope } from '../counselor-access.js';

const T = { roles: ['teacher'] };
const STAFF = { roles: ['teacher', 'manager', 'admin'] };
const EXAM = { roles: ['teacher', 'manager', 'admin', 'counselor'] };

export const teacherClasses = (tid) => {
  const tcRows = all(`SELECT c.id, c.grade, c.name, tc.subject
    FROM teacher_classes tc JOIN classes c ON c.id=tc.class_id WHERE tc.teacher_id=?`, tid);
  const scRows = all(`SELECT c.id, c.grade, c.name, sc.subject
    FROM schedule sc JOIN classes c ON c.id=sc.class_id WHERE sc.teacher_id=?`, tid);
  const byId = new Map();
  for (const r of [...scRows, ...tcRows]) {
    if (!byId.has(r.id)) {
      byId.set(r.id, { id: r.id, grade: r.grade, name: r.name, subjectsSet: new Set() });
    }
    if (r.subject && r.subject.trim()) byId.get(r.id).subjectsSet.add(r.subject.trim());
  }
  return [...byId.values()].map((c) => ({
    id: c.id,
    grade: c.grade,
    name: c.name,
    subjects: [...c.subjectsSet].join('، '),
    students: get(`SELECT COUNT(*) n FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? AND ${ACTIVE_STUDENT_SQL}`, c.id)?.n || 0,
  })).sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'fa'));
};

function ownClass(tid, classId) {
  const c = get(`SELECT c.* FROM classes c WHERE c.id=? AND (
    EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.teacher_id=? AND tc.class_id=c.id)
    OR EXISTS (SELECT 1 FROM schedule sc WHERE sc.teacher_id=? AND sc.class_id=c.id)
  )`, Number(classId), tid, tid);
  if (!c) fail(403, 'این کلاس متعلق به شما نیست');
  return c;
}
function ownStudent(tid, sid) {
  const s = get(`SELECT u.id, u.full_name, u.national_code, s.grade, s.class_id, s.school, s.avatar, s.birth_date, c.name class_name, u.center_id
    FROM students s JOIN users u ON u.id=s.user_id JOIN classes c ON c.id=s.class_id
    WHERE u.id=? AND (
      s.class_id IN (SELECT class_id FROM teacher_classes WHERE teacher_id=?)
      OR s.class_id IN (SELECT class_id FROM schedule WHERE teacher_id=?)
    )`, Number(sid), tid, tid);
  if (!s) fail(403, 'این دانش‌آموز در کلاس‌های شما نیست');
  return s;
}
const classFilter = (tid, q) => {
  let cls = teacherClasses(tid);
  if (q.grade) cls = cls.filter((c) => c.grade === Number(q.grade));
  if (q.class_id) cls = cls.filter((c) => c.id === Number(q.class_id));
  return cls;
};

export function performanceList(centerId, classIds) {
  if (!classIds.length) return [];
  const ph = classIds.map(() => '?').join(',');
  const ws = weekStart(), from30 = addDays(ymd(), -30);
  const rows = all(`SELECT u.id, u.full_name, s.avatar, s.grade, s.class_id, c.name class_name,
    COALESCE((SELECT SUM(amount) FROM points WHERE student_id=u.id),0) points,
    (SELECT AVG(percent) FROM exam_results WHERE student_id=u.id) avg_percent,
    (SELECT COUNT(*) FROM attendance WHERE student_id=u.id AND status='absent' AND date>=?) absences,
    COALESCE((SELECT SUM(minutes) FROM pomodoros WHERE student_id=u.id AND date>=?),0) week_minutes
    FROM students s JOIN users u ON u.id=s.user_id JOIN classes c ON c.id=s.class_id WHERE s.class_id IN (${ph}) AND u.center_id=? AND c.center_id=u.center_id AND ${ACTIVE_STUDENT_SQL}`, from30, ws, ...classIds, centerId);
  const ranks = {};
  for (const g of [...new Set(rows.map((r) => r.grade))]) {
    const list = gradeRanking(centerId, g);
    for (const x of list) {
      const myTotal = Math.max(0, x.total);
      ranks[x.id] = list.filter((r) => Math.max(0, r.total) > myTotal).length + 1;
    }
  }
  return rows.map((r) => {
    const pts = Math.max(0, r.points);
    return {
      ...r,
      points: pts,
      rank: ranks[r.id] || 1,
      level: studentLevel(r.id, pts),
      avg_percent: r.avg_percent == null ? null : Math.round(r.avg_percent),
    };
  }).sort((a, b) => b.points - a.points || a.rank - b.rank || a.full_name.localeCompare(b.full_name, 'fa'));
}

export function studentDetail(s) {
  const lp = ensureLearningPath(s.id);
  const att = all(`SELECT status, COUNT(*) n FROM attendance WHERE student_id=? GROUP BY status`, s.id);
  const months = {};
  for (const r of subjectScores(s.id)) {
    const k = r.date.slice(0, 7);
    (months[k] ??= []).push(r.percent);
  }
  return {
    info: s, points: totalPoints(s.id), level: studentLevel(s.id),
    results: studentResults(s.id).slice(0, 10),
    attendance: Object.fromEntries(att.map((a) => [a.status, a.n])),
    week: studyWeek(s.id, s.class_id),
    path: lp, insights: generateLearningPath(s.id).insights,
    progress: Object.entries(months).sort().map(([m, arr]) => ({ month: m, avg: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) })),
    notes: all('SELECT n.id, n.body, n.created_at, u.full_name teacher FROM counsel_notes n LEFT JOIN users u ON u.id=n.teacher_id WHERE n.student_id=? ORDER BY n.id DESC', s.id),
  };
}

export function parseQuestions(raw, needText) {
  if (!Array.isArray(raw) || !raw.length) fail(400, 'حداقل یک سؤال لازم است');
  return raw.map((q, i) => {
    if (!q || typeof q !== 'object') fail(400, `سؤال ${i + 1} معتبر نیست`);
    const answer = q.answer == null || q.answer === '' ? NaN : Number(q.answer);
    if (!Number.isInteger(answer) || !(answer >= 0 && answer <= 3)) fail(400, `کلید پاسخ سؤال ${i + 1} مشخص نیست`);
    const out = { answer, subject: clampStr(q.subject, 40) || undefined };
    const img = typeof q.image === 'string' && /^\/(api\/exam-books|uploads)\//.test(q.image) ? q.image.slice(0, 300) : undefined;
    if (img) out.image = img;
    if (needText) {
      out.text = clampStr(q.text, 1000) || (img ? `سؤال تصویری شماره ${i + 1}` : '');
      out.options = (Array.isArray(q.options) ? q.options : []).map((o) => clampStr(o, 300));
      if (!out.text || out.options.length !== 4 || out.options.some((o) => !o)) fail(400, `متن سؤال ${i + 1} و هر چهار گزینه را کامل کنید`);
      if (new Set(out.options.map((o) => o.trim())).size < 4) fail(400, `گزینه‌های سؤال ${i + 1} نباید تکراری باشند`);
    }
    return out;
  });
}

export function examWithResults(e) {
  const students = all(`SELECT u.id, u.full_name, s.avatar, c.name class_name, s.grade FROM students s JOIN users u ON u.id=s.user_id LEFT JOIN classes c ON c.id=s.class_id
    WHERE u.center_id=? AND u.active=1 AND s.grade=? ${e.class_id ? 'AND s.class_id=?' : ''} ORDER BY u.full_name`, ...[e.center_id, e.grade, ...(e.class_id ? [e.class_id] : [])]);
  const results = all(`SELECT r.student_id, r.correct, r.wrong, r.blank, r.percent, r.points, r.answers, r.source, r.created_at, u.full_name, s.avatar, s.class_id, c.name class_name FROM exam_results r JOIN users u ON u.id=r.student_id
    JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id WHERE r.exam_id=? ORDER BY r.percent DESC, u.full_name`, e.id);
  let rank = 0, prev = null;
  results.forEach((r, i) => { if (r.percent !== prev) { rank = i + 1; prev = r.percent; } r.rank = rank; });
  const questions = JSON.parse(e.questions || '[]');
  const question_stats = questions.map((q, qi) => {
    let correct = 0, wrong = 0, blank = 0;
    const option_counts = [0, 0, 0, 0];
    for (const r of results) {
      let ansArr = [];
      try { ansArr = JSON.parse(r.answers || '[]'); } catch {}
      const given = ansArr[qi];
      if (given === null || given === undefined) blank++;
      else {
        if (given >= 0 && given <= 3) option_counts[given]++;
        if (Number(given) === Number(q.answer)) correct++;
        else wrong++;
      }
    }
    const total = results.length;
    return {
      index: qi,
      correct,
      wrong,
      blank,
      total,
      pct_correct: total ? Math.round((correct / total) * 100) : 0,
      option_counts,
      answer: Number(q.answer),
    };
  });
  // تحلیل هر دانش‌آموز: وضعیت تک‌تک سؤال‌ها، تفکیک درسی و نقاط قوت/ضعف
  for (const r of results) {
    if (Number(e.descriptive) === 1) { r.statuses = []; r.by_subject = []; r.strength = null; r.weakness = null; continue; }
    let ansArr = [];
    try { ansArr = JSON.parse(r.answers || '[]'); } catch { ansArr = []; }
    const statuses = questions.map((q, qi) => {
      const given = ansArr[qi];
      if (given === null || given === undefined) return 'blank';
      return Number(given) === Number(q.answer) ? 'correct' : 'wrong';
    });
    const bySub = {};
    questions.forEach((q, qi) => {
      const sub = q.subject || e.subject || 'عمومی';
      bySub[sub] = bySub[sub] || { correct: 0, total: 0 };
      bySub[sub].total++;
      if (statuses[qi] === 'correct') bySub[sub].correct++;
    });
    const subs = Object.entries(bySub).map(([name, v]) => ({ name, correct: v.correct, total: v.total, pct: v.total ? Math.round((v.correct / v.total) * 100) : 0 }));
    subs.sort((a, b) => b.pct - a.pct);
    r.statuses = statuses;
    r.by_subject = subs;
    r.strength = subs[0]?.name || null;
    r.weakness = subs.length > 1 ? subs[subs.length - 1].name : null;
    // سه سؤال ضعیف برای تمرین هدفمند
    r.weak_questions = statuses
      .map((st, qi) => ({ qi, st }))
      .filter((x) => x.st !== 'correct')
      .slice(0, 3)
      .map((x) => ({ index: x.qi, status: x.st, subject: questions[x.qi]?.subject || e.subject || 'عمومی', text: String(questions[x.qi]?.text || '').slice(0, 80) }));
  }

  // مقایسهٔ کلاسی: میانگین و رتبه در هر کلاس
  const byClass = new Map();
  for (const r of results) {
    if (!byClass.has(r.class_id)) byClass.set(r.class_id, []);
    byClass.get(r.class_id).push(r);
  }
  for (const [, list] of byClass) {
    const pcts = list.map((x) => Number(x.percent) || 0);
    const avg = pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null;
    for (const r of list) {
      r.class_avg = avg;
      r.class_rank = list.filter((x) => (Number(x.percent) || 0) > (Number(r.percent) || 0)).length + 1;
      r.class_of = list.length;
    }
  }

  // روند: پنج آزمون اخیر هر دانش‌آموز
  const ids = results.map((r) => r.student_id);
  if (ids.length) {
    const hist = all(`SELECT r.student_id, r.percent, x.subject, r.created_at FROM exam_results r JOIN exams x ON x.id=r.exam_id
      WHERE r.student_id IN (${ids.map(() => '?').join(',')}) AND r.percent IS NOT NULL
      ORDER BY r.created_at DESC, r.rowid DESC`, ...ids);
    const map = new Map();
    for (const h of hist) {
      if (!map.has(h.student_id)) map.set(h.student_id, []);
      const arr = map.get(h.student_id);
      if (arr.length < 6) arr.push({ percent: Math.round(Number(h.percent) * 10) / 10, subject: h.subject || '', at: h.created_at });
    }
    for (const r of results) {
      const arr = (map.get(r.student_id) || []).filter((x) => !(x.at === r.created_at && x.percent === Math.round((Number(r.percent) || 0) * 10) / 10));
      r.trend = arr.slice(0, 5).reverse().map((x) => x.percent);
      const last = arr.find((x) => (x.subject || '') === (e.subject || '') && x.at !== r.created_at);
      r.prev_same_subject = last ? last.percent : null;
      r.delta = last ? Math.round(((Number(r.percent) || 0) - last.percent) * 10) / 10 : null;
    }
  }
  const pdf_url = e.pdf_path ? (String(e.pdf_path).startsWith('/') ? e.pdf_path : `/uploads/${e.pdf_path}`) : null;
  const pdf_urls = (() => {
    try {
      const list = JSON.parse(e.pdf_paths || '[]');
      if (Array.isArray(list) && list.length) return list.map((p) => ({ name: p.name || 'دفترچه', type: p.type, url: String(p.path).startsWith('/') ? p.path : `/uploads/${p.path}` }));
    } catch { /* */ }
    return pdf_url ? [{ name: 'دفترچهٔ آزمون', url: pdf_url }] : [];
  })();
  const absences = all('SELECT student_id, created_at FROM exam_absences WHERE exam_id=?', e.id);
  // مقایسه با میانگین کانون (همان پایه، آزمون‌های آنلاین دیگر)
  const centerAvgRow = get(`SELECT AVG(r.percent) a FROM exam_results r JOIN exams x ON x.id=r.exam_id
    WHERE x.center_id=? AND x.grade=? AND x.kind='online' AND x.id<>?`, e.center_id, e.grade, e.id);
  const center_avg = centerAvgRow?.a == null ? null : Math.round(centerAvgRow.a);
  // رویدادهای نظارتی (خروج از تب و…)
  const events = all('SELECT student_id, kind, COUNT(*) n FROM exam_events WHERE exam_id=? GROUP BY student_id, kind', e.id);
  const text_answers = e.descriptive
    ? all('SELECT t.student_id, t.answers_json, t.score, t.feedback, t.graded_at, u.full_name FROM exam_text_answers t JOIN users u ON u.id=t.student_id WHERE t.exam_id=? ORDER BY u.full_name', e.id)
    : [];
  return { ...e, questions, question_stats, pdf_url, pdf_urls, students, absences, center_avg, events, text_answers,
    results: results.map(({ answers, ...rest }) => rest),
    avg: results.length ? Math.round(results.reduce((a, r) => a + r.percent, 0) / results.length) : null };
}

export default function register(r) {
  registerExamAttachments(r);
  // کلاس‌های آنلاینی که مدیر برای این معلم تعریف کرده (از سامانهٔ کلاس مجازی)
  // ارسال پیامک غیبت از سوی معلم برای کلاس خودش
  r.post('/api/teacher/attendance/sms', T, async (ctx) => {
    const c = ownClass(ctx.user.id, ctx.body?.class_id);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(ctx.body?.date || '') ? ctx.body.date : ymd();
    const rows = all(`SELECT a.id, a.student_id, a.date, u.full_name, s.parent_phone, c.name class_name FROM attendance a JOIN classes c ON c.id=a.class_id
      JOIN users u ON u.id=a.student_id JOIN students s ON s.user_id=u.id
      WHERE a.class_id=? AND a.date=? AND a.status='absent' AND a.sms_sent=0`, c.id, date);
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const result = { ok: true, sent: 0, failed: 0, total: rows.length, simulated: smsProvider() === 'simulated', errors: [] };
    for (let i = 0; i < rows.length; i += 5) {
      await Promise.all(rows.slice(i, i + 5).map(async (a) => {
        const text = `${center?.name || 'کانون'}: ${a.full_name} در کلاس ${a.class_name} در تاریخ ${a.date} غایب بود.`;
        const r = await sendSms(a.parent_phone, text, { center_id: ctx.user.center_id, student_id: a.student_id, message_type: 'absence' });
        if (r.ok) { run('UPDATE attendance SET sms_sent=1 WHERE id=?', a.id); result.sent++; } else { result.failed++; if (result.errors.length < 3) result.errors.push(r.error); }
      }));
    }
    return result;
  });
  // ---------- سامانهٔ پیامک معلم (کلاس‌به‌کلاس) ----------
  r.get('/api/teacher/sms-outbox', T, (ctx) => {
    const ids = all(`SELECT s.user_id id FROM students s JOIN classes c ON c.id=s.class_id JOIN teacher_classes tc ON tc.class_id=c.id WHERE tc.teacher_id=?`, ctx.user.id).map((x) => x.id);
    if (!ids.length) return [];
    return all(`SELECT m.id, m.recipient_phone, m.student_id, m.message_type, m.content, m.status, m.error_message, m.created_at, m.sent_at, u.full_name student_name
      FROM sms_outbox m LEFT JOIN users u ON u.id=m.student_id
      WHERE m.center_id=? AND m.student_id IN (${ids.map(() => '?').join(',')}) ORDER BY m.id DESC LIMIT 300`, ctx.user.center_id, ...ids);
  });
  r.post('/api/teacher/sms/send', T, async (ctx) => {
    const b = ctx.body || {};
    const text = clampStr(b.text || '', 500);
    if (!text) fail(400, 'متن پیامک را وارد کنید');
    const recipient = ['parent', 'student', 'both'].includes(b.recipient) ? b.recipient : 'parent';
    let students = [];
    if (b.target_type === 'student') {
      const st = ownStudent(ctx.user.id, Number(b.target_value));
      students = [get('SELECT u.id, u.full_name, u.mobile, s.parent_phone FROM users u JOIN students s ON s.user_id=u.id WHERE u.id=?', st.id)];
    } else {
      const c = ownClass(ctx.user.id, b.target_value);
      students = all('SELECT u.id, u.full_name, u.mobile, s.parent_phone FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id=? AND u.center_id=? AND u.role=? AND u.active=1', c.id, ctx.user.center_id, 'student');
    }
    if (!students.length) fail(400, 'مخاطبی برای ارسال پیامک در این کلاس یافت نشد');
    const queue = [];
    for (const st of students) {
      const txt = text.replace(/\{نام\}|\{name\}/gi, st.full_name);
      if ((recipient === 'parent' || recipient === 'both') && st.parent_phone) queue.push({ phone: st.parent_phone, student_id: st.id, text: txt });
      if ((recipient === 'student' || recipient === 'both') && st.mobile) queue.push({ phone: st.mobile, student_id: st.id, text: txt });
    }
    const seen = new Set(); const q = [];
    for (const it of queue) { const ph = String(it.phone).trim(); if (ph && !seen.has(ph)) { seen.add(ph); q.push({ ...it, phone: ph }); } }
    if (!q.length) fail(400, 'شماره موبایلی برای مخاطبان انتخاب‌شده ثبت نشده است');
    const result = { ok: true, total: q.length, sent: 0, failed: 0, simulated: smsProvider() === 'simulated', errors: [] };
    for (let i = 0; i < q.length; i += 5) {
      await Promise.all(q.slice(i, i + 5).map(async (it) => {
        const r = await sendSms(it.phone, it.text, { center_id: ctx.user.center_id, student_id: it.student_id, message_type: 'teacher_sms' });
        if (r.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(r.error); }
      }));
    }
    return result;
  });
  r.get('/api/teacher/online-classes', T, (ctx) => {
    ensureOnlineTable();
    return { classes: listTeacherOnlineClasses(ctx.user.id), my_classes: teacherClasses(ctx.user.id) };
  });
  r.post('/api/teacher/online-classes', T, async (ctx) => {
    const b = ctx.body || {};
    ownClass(ctx.user.id, b.class_id);
    try {
      return await createOnlineClass(ctx.user.center_id, {
        class_id: Number(b.class_id),
        teacher_id: ctx.user.id,
        subject: b.subject || 'MATH',
        title: b.title || '',
        duration_min: Number(b.duration_min) || 60,
        starts_at: b.starts_at || new Date().toISOString(),
      });
    } catch (e) {
      fail(400, e.message || 'خطا در ایجاد کلاس آنلاین');
    }
  });
  r.del('/api/teacher/online-classes/:id', T, async (ctx) => {
    const row = get('SELECT * FROM online_classes WHERE id=? AND center_id=? AND archived=0', Number(ctx.params.id), ctx.user.center_id);
    if (!row) fail(404, 'کلاس آنلاین پیدا نشد');
    if (row.teacher_id !== ctx.user.id) fail(403, 'این کلاس متعلق به شما نیست');
    return await archiveOnlineClass(ctx.user.center_id, row.id);
  });
  // شروع/ورود به کلاس آنلاین مستقیم داخل پنل رشد
  r.post('/api/teacher/online-classes/:id/start', T, async (ctx) => {
    const row = get('SELECT id FROM online_classes WHERE id=? AND center_id=? AND archived=0', Number(ctx.params.id), ctx.user.center_id);
    if (!row) fail(404, 'کلاس آنلاین پیدا نشد');
    return { url: `#/room/oc-${row.id}` };
  });
  r.get('/api/teacher/overview', EXAM, (ctx) => {
    const t = ctx.user, today = ymd();
    const classes = examClasses(t);
    const ids = classes.map((c) => c.id);
    const ph = ids.map(() => '?').join(',') || 'NULL';
    const subjects = [...new Set(classes.flatMap((c) => String(c.subjects || '').split('،').map((s) => s.trim())).filter(Boolean))];
    return {
      classes,
      subjects,
      all_classes: all('SELECT c.id, c.grade, c.name FROM classes c WHERE c.center_id=? ORDER BY c.grade, c.name', t.center_id),
      schools: all(`SELECT DISTINCT s.school FROM students s JOIN users u ON u.id=s.user_id WHERE u.center_id=? AND s.school<>'' ORDER BY s.school`, t.center_id).map((x) => x.school),
      today: all(`SELECT sc.start, sc.end, sc.subject, sc.room, c.name class_name, c.grade, c.id class_id FROM schedule sc JOIN classes c ON c.id=sc.class_id WHERE sc.teacher_id=? AND sc.weekday=? ORDER BY sc.start`, t.id, faWeekday(today)),
      stats: {
        students: classes.reduce((a, c) => a + c.students, 0),
        openAssignments: get(`SELECT COUNT(*) n FROM assignments WHERE teacher_id=? AND deadline>?`, t.id, new Date().toISOString()).n,
        newSubmissions: get(`SELECT COUNT(*) n FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id WHERE a.teacher_id=? AND sb.submitted_at>=?`, t.id, addDays(today, -2)).n,
        absentToday: get(`SELECT COUNT(*) n FROM attendance WHERE class_id IN (${ph}) AND date=? AND status='absent'`, ...ids, today).n,
      },
      top: performanceList(t.center_id, ids).slice(0, 5),
    };
  });

  // برنامه هفتگی معلم: همهٔ جلسات او در هفته
  r.get('/api/teacher/schedule', T, (ctx) => ({
    today: faWeekday(ymd()),
    colors: JSON.parse(get('SELECT config FROM schedule_colors WHERE center_id=?', ctx.user.center_id)?.config || '{}'),
    sessions: all(`SELECT sc.id, sc.weekday, sc.start, sc.end, sc.subject, sc.room, sc.kind, c.id class_id, c.grade, c.name class_name
      FROM schedule sc JOIN classes c ON c.id=sc.class_id WHERE sc.teacher_id=? ORDER BY sc.weekday, sc.start`, ctx.user.id),
  }));

  // ---------- تقسیم دانش‌آموزان بین دو کلاس هم‌پایه (همهٔ کارکنان کانون) ----------
  // این امکان برای همهٔ نقش‌های کادر (معلم، مدیر، ادمین) در محدودهٔ کانون باز است.
  r.get('/api/classes', STAFF, (ctx) => {
    const cid = ctx.user.center_id || 1;
    const classes = all(`SELECT c.id, c.name, c.grade,
      (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=c.id AND u.active=1) students
      FROM classes c WHERE c.center_id=? ORDER BY c.grade, c.name`, cid);
    return { classes };
  });

  r.get('/api/teacher/classes/:id/students', STAFF, (ctx) => {
    const cid = ctx.user.center_id || 1;
    const c = get('SELECT * FROM classes WHERE id=? AND center_id=?', Number(ctx.params.id), cid);
    if (!c) fail(404, 'کلاس پیدا نشد');
    const students = all(`SELECT u.id, u.full_name, s.avatar FROM students s JOIN users u ON u.id=s.user_id
      WHERE s.class_id=? AND u.active=1 ORDER BY u.full_name`, c.id);
    return { class_id: c.id, name: c.name, grade: c.grade, students };
  });

  r.post('/api/teacher/classes/:id/move-students', STAFF, (ctx) => {
    const cid = ctx.user.center_id || 1;
    const from = get('SELECT * FROM classes WHERE id=? AND center_id=?', Number(ctx.params.id), cid);
    if (!from) fail(404, 'کلاس مبدأ پیدا نشد');
    const to = get('SELECT * FROM classes WHERE id=? AND center_id=?', Number(ctx.body?.to_class_id), cid);
    if (!to) fail(400, 'کلاس مقصد را انتخاب کنید');
    if (to.id === from.id) fail(400, 'کلاس مبدأ و مقصد یکی است');
    if (Number(to.grade) !== Number(from.grade)) fail(400, 'فقط بین کلاس‌های هم‌پایه می‌توان جابه‌جا کرد');
    const ids = (Array.isArray(ctx.body?.student_ids) ? ctx.body.student_ids : []).map(Number).filter(Boolean);
    if (!ids.length) fail(400, 'حداقل یک دانش‌آموز انتخاب کنید');
    if (ids.length > 300) fail(400, 'تعداد انتخاب‌شده بیش از حد است');
    const valid = new Set(all('SELECT user_id FROM students WHERE class_id=?', from.id).map((x) => x.user_id));
    const move = ids.filter((id) => valid.has(id));
    if (!move.length) fail(400, 'هیچ‌یک از انتخاب‌شده‌ها در این کلاس نیستند');
    tx(() => { for (const id of move) run('UPDATE students SET class_id=? WHERE user_id=?', to.id, id); });
    return { ok: true, moved: move.length, to: { id: to.id, name: to.name, grade: to.grade } };
  });

  // ---------- حضور و غیاب ----------
  r.get('/api/teacher/attendance/month', T, (ctx) => {
    const c = ownClass(ctx.user.id, ctx.query.class_id);
    const to = ymd(), from = get("SELECT date(?, '-29 days') AS day", to).day;
    const rows = all(`SELECT a.date,u.full_name,a.status FROM attendance a
      JOIN users u ON u.id=a.student_id WHERE a.class_id=? AND u.center_id=? AND a.date BETWEEN ? AND ?
      ORDER BY a.date DESC,u.full_name,u.id`,c.id,ctx.user.center_id,from,to);
    return {name:c.name,from,to,rows};
  });
  r.get('/api/teacher/attendance', T, (ctx) => {
    const c=ownClass(ctx.user.id,ctx.query.class_id), d=readAttendance(ctx,c);
    const notices=all('SELECT DISTINCT student_id FROM absence_notices WHERE teacher_id=? AND class_id=? AND date=?',ctx.user.id,c.id,d.date);
    const ids=new Set(notices.map(n=>n.student_id));
    return {...d,students:d.students.map(s=>({...s,absence_notice:ids.has(s.id)}))};
  });
  r.post('/api/teacher/attendance', T, (ctx) => saveAttendance(ctx, ownClass(ctx.user.id, ctx.body.class_id)));

  // بایگانی دانش‌آموز توسط معلم (از فهرست فعال خارج می‌شود و در بایگانی قابل مشاهده/بازیابی است)
  r.post('/api/teacher/students/:id/unassign', T, (ctx) => {
    const st = ownStudent(ctx.user.id, Number(ctx.params.id));
    tx(() => { run("UPDATE users SET active=0, archived_at=datetime('now'), archived_by=? WHERE id=? AND center_id=?", ctx.user.id, st.id, ctx.user.center_id); });
    return { ok: true, student: st.full_name, class_name: st.class_name };
  });

  // ثبت امتیاز مثبت یا منفی توسط معلم (از صفحهٔ حضور و غیاب)
  r.post('/api/teacher/students/:id/points', T, (ctx) => {
    const st = ownStudent(ctx.user.id, Number(ctx.params.id));
    const raw = Number(ctx.body?.amount);
    if (!Number.isFinite(raw) || raw === 0) fail(400, 'مقدار امتیاز را وارد کنید (مثبت یا منفی)');
    const amount = Math.trunc(raw);
    if (Math.abs(amount) > 100) fail(400, 'حداکثر ۱۰۰ امتیاز در هر ثبت مجاز است');
    const reason = clampStr(ctx.body?.reason, 120) || (amount > 0 ? 'امتیاز مثبت معلم' : 'امتیاز منفی معلم');
    const category = amount > 0 ? 'امتیاز مثبت معلم' : 'امتیاز منفی معلم';
    const mult = getPointRules(ctx.user.center_id).teacher_multiplier;
    addPoints(st.id, amount * mult, category, `${reason} — ${ctx.user.full_name}${mult !== 1 ? ` (ضریب ${mult})` : ''}`, null);
    return { ok: true, student: st.full_name, amount, total: totalPoints(st.id) };
  });

  // آخرین امتیازهای ثبت‌شده برای یک دانش‌آموز
  r.get('/api/teacher/students/:id/points', T, (ctx) => {
    const st = ownStudent(ctx.user.id, Number(ctx.params.id));
    const rows = all('SELECT id, amount, category, reason, created_at FROM points WHERE student_id=? ORDER BY id DESC LIMIT 30', st.id);
    return { student: st.full_name, total: totalPoints(st.id), rows };
  });

  // ---------- کلاس آنلاین: ساخت و مدیریت جلسه توسط معلم ----------
  const meetBase = () => String(process.env.ROSHD_MEET_BASE || 'https://meet.jit.si').replace(/\/$/, '');
  const sessionRoom = (classId) => `${meetBase()}/roshd-${crypto.randomBytes(6).toString('hex')}-c${classId}`;

  r.get('/api/teacher/online-sessions', T, (ctx) => {
    const cls = teacherClasses(ctx.user.id).map((c) => c.id);
    if (!cls.length) return { sessions: [], classes: [] };
    const rows = all(`SELECT s.*, c.name class_name, c.grade,
      (SELECT COUNT(*) FROM online_attendance a WHERE a.session_id=s.id) attendees,
      (SELECT COUNT(*) FROM online_attendance a WHERE a.session_id=s.id AND a.left_at IS NULL) online_now
      FROM online_sessions s JOIN classes c ON c.id=s.class_id
      WHERE s.class_id IN (${cls.map(() => '?').join(',')}) AND s.starts_at >= date('now','-2 day') ORDER BY s.starts_at DESC LIMIT 60`, ...cls);
    return { sessions: rows, classes: teacherClasses(ctx.user.id) };
  });

  r.get('/api/teacher/online-sessions/:id', T, (ctx) => {
    const row = get('SELECT s.*, c.name class_name, c.grade FROM online_sessions s JOIN classes c ON c.id=s.class_id WHERE s.id=?', Number(ctx.params.id));
    if (!row || !teacherClasses(ctx.user.id).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    row.attendance = all(`SELECT u.full_name, a.joined_at, a.left_at FROM online_attendance a JOIN users u ON u.id=a.user_id WHERE a.session_id=? ORDER BY a.joined_at`, row.id);
    return row;
  });

  r.post('/api/teacher/online-sessions', T, (ctx) => {
    const c = ownClass(ctx.user.id, ctx.body?.class_id);
    const title = clampStr(ctx.body?.title, 120) || `کلاس آنلاین ${c.name}`;
    const startsAt = ctx.body?.starts_at ? String(ctx.body.starts_at).slice(0, 32) : new Date().toISOString();
    if (Number.isNaN(Date.parse(startsAt))) fail(400, 'زمان شروع معتبر نیست');
    const duration = Math.max(10, Math.min(240, Number(ctx.body?.duration_min) || 60));
    const room = sessionRoom(c.id);
    const passcode = String(Math.floor(10000 + Math.random() * 90000));
    const r = run('INSERT INTO online_sessions (center_id, class_id, teacher_id, title, room_url, starts_at, duration_min, passcode) VALUES (?,?,?,?,?,?,?,?)',
      ctx.user.center_id, c.id, ctx.user.id, title, room, startsAt, duration, passcode);
    return { ok: true, id: Number(r.lastInsertRowid), room_url: room, passcode, class_name: c.name };
  });

  r.post('/api/teacher/online-sessions/:id/end', T, (ctx) => {
    const row = get('SELECT * FROM online_sessions WHERE id=?', Number(ctx.params.id));
    if (!row || !teacherClasses(ctx.user.id).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    run("UPDATE online_sessions SET ended_at=datetime('now') WHERE id=?", row.id);
    run("UPDATE online_attendance SET left_at=datetime('now') WHERE session_id=? AND left_at IS NULL", row.id);
    return { ok: true };
  });

  r.del('/api/teacher/online-sessions/:id', T, (ctx) => {
    const row = get('SELECT * FROM online_sessions WHERE id=?', Number(ctx.params.id));
    if (!row || !teacherClasses(ctx.user.id).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    run('DELETE FROM online_sessions WHERE id=?', row.id);
    return { ok: true };
  });

  // ---------- اطلاعیه: ارسال کلاس‌به‌کلاس (یا پایه/همه) ----------
  r.get('/api/teacher/announcements', T, (ctx) => all('SELECT * FROM announcements WHERE center_id=? AND author_id=? ORDER BY id DESC LIMIT 100', ctx.user.center_id, ctx.user.id).map((a) => {
    const aud = announcementAudience(a);
    return { ...a, audience: aud.length, seen: aud.filter((x) => x.seen_at).length };
  }));
  r.get('/api/teacher/announcements/:id', T, (ctx) => {
    const a = get('SELECT * FROM announcements WHERE id=? AND center_id=? AND author_id=?', Number(ctx.params.id), ctx.user.center_id, ctx.user.id);
    if (!a) fail(404, 'اطلاعیه یافت نشد');
    return { ...a, people: announcementAudience(a) };
  });
  r.post('/api/teacher/announcements/:id/sms', T, async (ctx) => {
    const a = get('SELECT * FROM announcements WHERE id=? AND center_id=? AND author_id=?', Number(ctx.params.id), ctx.user.center_id, ctx.user.id);
    if (!a) fail(404, 'اطلاعیه یافت نشد');
    const audience = announcementAudience(a).filter((x) => x.role === 'student').map((x) => x.id);
    if (!audience.length) fail(400, 'این اطلاعیه مخاطب دانش‌آموزی ندارد');
    const phones = all(`SELECT u.mobile, s.parent_phone FROM students s JOIN users u ON u.id=s.user_id WHERE u.id IN (${audience.map(() => '?').join(',')})`, ...audience)
      .map((r) => String(r.mobile || r.parent_phone || '').trim()).filter(Boolean);
    const list = [...new Set(phones)];
    const provider = smsProvider();
    if (ctx.body?.confirm_send !== true) return { needs_confirm: true, audience: list.length, skipped: audience.length - list.length, simulated: provider === 'simulated', provider };
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const text = `${center?.name || 'کانون'}: ${a.title}\n${String(a.body || '').slice(0, 220)}`;
    const result = { ok: true, sent: 0, failed: 0, total: list.length, simulated: provider === 'simulated', errors: [] };
    for (let i = 0; i < list.length; i += 5) {
      await Promise.all(list.slice(i, i + 5).map(async (phone) => {
        const r = await sendSms(phone, text, { center_id: ctx.user.center_id, message_type: 'announcement' });
        if (r.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(r.error); }
      }));
    }
    return result;
  });

  r.post('/api/teacher/announcements', T, (ctx) => {
    const b = ctx.body;
    const title = clampStr(b.title, 150);
    const body = clampStr(b.body, 3000);
    if (!title || !body) fail(400, 'عنوان و متن اطلاعیه لازم است');
    const type = b.target_type === 'grade' ? 'grade' : b.target_type === 'all' ? 'all' : 'classes';
    let ids = [];
    if (type === 'classes') {
      ids = (Array.isArray(b.class_ids) ? b.class_ids : []).map(Number).filter(Boolean);
      if (!ids.length) fail(400, 'حداقل یک کلاس انتخاب کنید');
      for (const id of ids) ownClass(ctx.user.id, id);
    } else if (type === 'grade') {
      ids = (Array.isArray(b.grades) ? b.grades : []).map(Number).filter(Boolean);
      const mine = new Set(teacherClasses(ctx.user.id).map((c) => Number(c.grade)));
      if (!ids.length || ids.some((g) => !mine.has(g))) fail(400, 'پایهٔ انتخاب‌شده در محدودهٔ شما نیست');
    }
    const res = run('INSERT INTO announcements (center_id, title, body, emoji, target_type, target_value, author_id) VALUES (?,?,?,?,?,?,?)',
      ctx.user.center_id, title, body, clampStr(b.emoji, 8) || '📢', type, ids.length ? JSON.stringify(ids) : null, ctx.user.id);
    return { ok: true, id: Number(res.lastInsertRowid) };
  });

  // ---------- تکالیف ----------
  r.get('/api/teacher/assignments', T, (ctx) => {
    const cls = classFilter(ctx.user.id, ctx.query);
    if (!cls.length) return [];
    return all(`SELECT a.*, c.name class_name, c.grade,
      (SELECT COUNT(*) FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=a.class_id AND u.active=1) total,
      (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id) submitted,
      (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id AND sb.late=1) late,
      (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id AND sb.review_status='approved') approved,
      (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id AND sb.review_status='needs_revision') needs_revision,
      (SELECT COUNT(*) FROM submissions sb WHERE sb.assignment_id=a.id AND COALESCE(sb.review_status,'') NOT IN ('approved','needs_revision')) pending
      FROM assignments a JOIN classes c ON c.id=a.class_id WHERE a.class_id IN (${cls.map(() => '?').join(',')}) ORDER BY a.deadline DESC`, ...cls.map((c) => c.id));
  });
  r.post('/api/teacher/assignments', T, (ctx) => {
    const b = ctx.body;
    const classIds = (b.class_ids || []).map(Number);
    if (!classIds.length && !(Array.isArray(b.student_ids) && b.student_ids.length)) fail(400, 'حداقل یک کلاس یا دانش‌آموز انتخاب کنید');
    const title = clampStr(b.title, 150);
    if (!title) fail(400, 'عنوان تکلیف را وارد کنید');
    const deadline = new Date(b.deadline);
    if (isNaN(deadline)) fail(400, 'مهلت نامعتبر است');
    if (deadline < new Date()) fail(400, 'مهلت باید در آینده باشد');
    const reward = Math.max(0, Math.min(50, Number(b.reward_points) || 0));
    let attachmentPath = null, attachmentName = null;
    const fileData = typeof b.file === 'string' ? b.file : b.file?.data;
    if (fileData) {
      attachmentPath = saveUpload({ data: fileData }, 20);
      attachmentName = clampStr(b.file_name, 120) || 'پیوست تکلیف';
    }
    const targetIds = Array.isArray(b.student_ids) ? b.student_ids.map(Number).filter(Boolean) : [];
    if (targetIds.length) {
      const targets = all(`SELECT u.id, s.class_id FROM users u JOIN students s ON s.user_id=u.id WHERE u.id IN (${targetIds.map(() => '?').join(',')}) AND u.center_id=? AND u.active=1`, ...targetIds, ctx.user.center_id);
      if (!targets.length) fail(400, 'دانش‌آموز انتخابی در دسترس نیست');
      const byClass = new Map();
      for (const t of targets) { ownClass(ctx.user.id, t.class_id); if (!byClass.has(t.class_id)) byClass.set(t.class_id, []); byClass.get(t.class_id).push(t.id); }
      tx(() => {
        for (const [cid, ids] of byClass) {
          run('INSERT INTO assignments (center_id, class_id, teacher_id, subject, title, description, deadline, reward_points, attachment_path, attachment_name, target_students) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            ctx.user.center_id, cid, ctx.user.id, clampStr(b.subject, 40), title, clampStr(b.description, 3000), deadline.toISOString(), reward, attachmentPath, attachmentName, JSON.stringify(ids));
        }
      });
      return { ok: true, count: byClass.size, individual: targets.length };
    }
    tx(() => {
      for (const id of classIds) {
        ownClass(ctx.user.id, id);
        run('INSERT INTO assignments (center_id, class_id, teacher_id, subject, title, description, deadline, reward_points, attachment_path, attachment_name) VALUES (?,?,?,?,?,?,?,?,?,?)',
          ctx.user.center_id, id, ctx.user.id, clampStr(b.subject, 40), title, clampStr(b.description, 3000), deadline.toISOString(), reward, attachmentPath, attachmentName);
      }
    });
    return { ok: true, count: classIds.length };
  });
  r.del('/api/teacher/assignments/:id', T, (ctx) => {
    const a = get('SELECT * FROM assignments WHERE id=? AND teacher_id=?', Number(ctx.params.id), ctx.user.id);
    if (!a) fail(404, 'تکلیف یافت نشد');
    tx(() => {
      run(`DELETE FROM points WHERE ref IN (?, ?)`, `late:${a.id}`, `asg:${a.id}`);
      run('DELETE FROM assignments WHERE id=?', a.id);
    });
    return { ok: true };
  });
  r.get('/api/teacher/assignments/:id', T, (ctx) => {
    const a = get('SELECT a.*, c.name class_name, c.grade FROM assignments a JOIN classes c ON c.id=a.class_id WHERE a.id=?', Number(ctx.params.id));
    if (!a) fail(404, 'تکلیف یافت نشد');
    a.attachment_url = a.attachment_path ? (String(a.attachment_path).startsWith('/') ? a.attachment_path : `/uploads/${a.attachment_path}`) : null;
    ownClass(ctx.user.id, a.class_id);
    a.students = all(`SELECT u.id, u.full_name, s.avatar, sb.id sub_id, sb.note, sb.file_path, sb.file_name, sb.files_json, sb.submitted_at, sb.late,
      sb.review_status, sb.teacher_comment, sb.reviewed_at
      FROM students s JOIN users u ON u.id=s.user_id
      LEFT JOIN submissions sb ON sb.assignment_id=? AND sb.student_id=u.id WHERE s.class_id=? AND u.active=1 ORDER BY sb.submitted_at IS NULL, u.full_name`, a.id, a.class_id)
      .map((st) => {
        let files = [];
        try { if (st.files_json) files = JSON.parse(st.files_json); } catch {}
        if (!Array.isArray(files) || !files.length) {
          files = st.file_path ? [{ file_path: st.file_path, file_name: st.file_name || 'فایل', note: '' }] : [];
        }
        delete st.files_json;
        return { ...st, files };
      });
    return a;
  });
  r.post('/api/teacher/submissions/:id/review', T, (ctx) => {
    const sub = get(`SELECT sb.*, a.class_id, a.teacher_id FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id WHERE sb.id=?`, Number(ctx.params.id));
    if (!sub) fail(404, 'ارسال یافت نشد');
    ownClass(ctx.user.id, sub.class_id);
    const status = ctx.body.review_status === 'needs_revision' ? 'needs_revision' : 'approved';
    const comment = clampStr(ctx.body.teacher_comment, 1000) || null;
    run(`UPDATE submissions SET review_status=?, teacher_comment=?, reviewed_at=datetime('now'), reviewed_by=? WHERE id=?`,
      status, comment, ctx.user.id, sub.id);
    return { ok: true, ...get('SELECT review_status, teacher_comment, reviewed_at FROM submissions WHERE id=?', sub.id) };
  });
  r.get('/api/teacher/homework-uploads', T, (ctx) => {
    const rows = all(`SELECT h.*, u.full_name student_name, c.name class_name, c.grade
      FROM homework_uploads h
      JOIN users u ON u.id=h.student_id
      LEFT JOIN classes c ON c.id=h.class_id
      WHERE h.teacher_id=? AND h.center_id=?
      ORDER BY CASE h.review_status WHEN 'pending' THEN 0 WHEN 'needs_revision' THEN 1 ELSE 2 END, h.id DESC`,
    ctx.user.id, ctx.user.center_id);
    return { rows, pendingCount: rows.filter((x) => x.review_status === 'pending').length };
  });
  r.post('/api/teacher/homework-uploads/:id/review', T, (ctx) => {
    const h = get('SELECT * FROM homework_uploads WHERE id=? AND teacher_id=? AND center_id=?', Number(ctx.params.id), ctx.user.id, ctx.user.center_id);
    if (!h) fail(404, 'فایل تکلیف یافت نشد');
    const status = ctx.body.review_status === 'needs_revision' ? 'needs_revision' : 'approved';
    const comment = clampStr(ctx.body.teacher_comment, 1000) || null;
    run(`UPDATE homework_uploads SET review_status=?, teacher_comment=?, reviewed_at=datetime('now'), reviewed_by=? WHERE id=?`,
      status, comment, ctx.user.id, h.id);
    return { ok: true, review_status: status, teacher_comment: comment };
  });
  r.get('/api/teacher/assignments-report', T, (ctx) => {
    const cls = classFilter(ctx.user.id, ctx.query);
    const now = new Date().toISOString();
    const classes = cls.map((c) => {
      const asg = all('SELECT id, deadline FROM assignments WHERE class_id=?', c.id);
      const ids = asg.map((a) => a.id);
      const ph = ids.map(() => '?').join(',') || 'NULL';
      const onTime = get(`SELECT COUNT(*) n FROM submissions WHERE assignment_id IN (${ph}) AND late=0`, ...ids).n;
      const late = get(`SELECT COUNT(*) n FROM submissions WHERE assignment_id IN (${ph}) AND late=1`, ...ids).n;
      const expected = asg.length * c.students;
      const due = asg.filter((a) => a.deadline < now).length * c.students;
      return { ...c, assignments: asg.length, expected, onTime, late, missing: Math.max(0, due - onTime - late), rate: expected ? Math.round(((onTime + late) / expected) * 100) : 0 };
    });
    const ids = cls.map((c) => c.id);
    const students = ids.length ? all(`SELECT u.id, u.full_name, s.avatar, c.name class_name, c.grade,
      (SELECT COUNT(*) FROM assignments a WHERE a.class_id=s.class_id) total,
      (SELECT COUNT(*) FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id WHERE sb.student_id=u.id AND a.class_id=s.class_id AND sb.late=0) on_time,
      (SELECT COUNT(*) FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id WHERE sb.student_id=u.id AND a.class_id=s.class_id AND sb.late=1) late
      FROM students s JOIN users u ON u.id=s.user_id JOIN classes c ON c.id=s.class_id WHERE s.class_id IN (${ids.map(() => '?').join(',')}) AND u.active=1
      ORDER BY c.grade, c.name, u.full_name`, ...ids) : [];
    return { classes, students: students.map((s) => ({ ...s, rate: s.total ? Math.round(((s.on_time + s.late) / s.total) * 100) : 0 })) };
  });


  // تحلیل توصیفی جامع پیشرفت (معلم)
  r.get('/api/teacher/students/:id/progress', T, (ctx) => {
    const st = ownStudent(ctx.user.id, ctx.params.id);
    const out = progressAnalysis(ctx.user.center_id, st.id);
    if (!out) fail(404, 'تحلیل برای این دانش‌آموز در دسترس نیست');
    return out;
  });

  // ویرایش تکلیف (عنوان، توضیح، مهلت، امتیاز و پیوست)
  r.put('/api/teacher/assignments/:id', T, (ctx) => {
    const a = get('SELECT * FROM assignments WHERE id=?', Number(ctx.params.id));
    if (!a) fail(404, 'تکلیف یافت نشد');
    ownClass(ctx.user.id, a.class_id);
    const b = ctx.body || {};
    const title = clampStr(b.title, 150) || a.title;
    const description = b.description === undefined ? a.description : clampStr(b.description, 3000);
    const deadline = b.deadline ? new Date(b.deadline) : new Date(a.deadline);
    if (Number.isNaN(deadline.getTime())) fail(400, 'مهلت نامعتبر است');
    const reward = b.reward_points === undefined ? a.reward_points : Math.max(0, Math.min(50, Number(b.reward_points) || 0));
    let attachmentPath = a.attachment_path, attachmentName = a.attachment_name;
    const fileData = typeof b.file === 'string' ? b.file : b.file?.data;
    if (fileData) {
      attachmentPath = saveUpload({ data: fileData }, 20);
      attachmentName = clampStr(b.file_name, 120) || 'پیوست تکلیف';
    }
    run('UPDATE assignments SET title=?, description=?, deadline=?, reward_points=?, attachment_path=?, attachment_name=? WHERE id=?',
      title, description, deadline.toISOString(), reward, attachmentPath, attachmentName, a.id);
    return { ok: true };
  });

  // یادآوری پیامکی تکلیف برای دانش‌آموزانی که ارسال نکرده‌اند
  r.post('/api/teacher/assignments/:id/remind', T, async (ctx) => {
    const a = get('SELECT * FROM assignments WHERE id=?', Number(ctx.params.id));
    if (!a) fail(404, 'تکلیف یافت نشد');
    const c = ownClass(ctx.user.id, a.class_id);
    const rows = all(`SELECT u.id, u.full_name, u.mobile, s.parent_phone FROM students s JOIN users u ON u.id=s.user_id
      WHERE s.class_id=? AND u.active=1 AND NOT EXISTS (SELECT 1 FROM submissions sb WHERE sb.assignment_id=? AND sb.student_id=u.id)`, c.id, a.id);
    const list = rows.map((r) => ({ ...r, phone: String(r.mobile || r.parent_phone || '').trim() })).filter((r) => r.phone);
    if (!list.length) fail(400, 'شماره‌ای برای ارسال ثبت نشده یا همه ارسال کرده‌اند');
    const provider = smsProvider();
    if (provider !== 'simulated' && ctx.body?.confirm_send !== true) return { needs_confirm: true, audience: list.length, simulated: false };
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const when = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date(a.deadline));
    const text = `${center?.name || 'کانون'}: یادآوری تکلیف «${a.title}» — مهلت ${when}. لطفاً تا قبل از مهلت ارسال کنید.`;
    const result = { ok: true, sent: 0, failed: 0, total: list.length, simulated: provider === 'simulated', errors: [] };
    for (let i = 0; i < list.length; i += 5) {
      await Promise.all(list.slice(i, i + 5).map(async (r) => {
        const res = await sendSms(r.phone, text, { center_id: ctx.user.center_id, student_id: r.id, message_type: 'assignment' });
        if (res.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(res.error); }
      }));
    }
    return result;
  });

  // یادآوری پیامکی کلاس آنلاین
  r.post('/api/teacher/online-sessions/:id/remind', T, async (ctx) => {
    const row = get('SELECT * FROM online_sessions WHERE id=?', Number(ctx.params.id));
    if (!row || !teacherClasses(ctx.user.id).some((c) => c.id === row.class_id)) fail(404, 'جلسه پیدا نشد');
    const rows = all(`SELECT u.id, u.full_name, u.mobile, s.parent_phone FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? AND u.active=1`, row.class_id);
    const list = rows.map((r) => ({ ...r, phone: String(r.mobile || r.parent_phone || '').trim() })).filter((r) => r.phone);
    if (!list.length) fail(400, 'شماره‌ای برای ارسال ثبت نشده است');
    const provider = smsProvider();
    if (provider !== 'simulated' && ctx.body?.confirm_send !== true) return { needs_confirm: true, audience: list.length, simulated: false };
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const when = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date(row.starts_at));
    const text = `${center?.name || 'کانون'}: یادآوری کلاس آنلاین «${row.title}» — ${when}. لینک ورود: ${row.room_url}`;
    const result = { ok: true, sent: 0, failed: 0, total: list.length, simulated: provider === 'simulated', errors: [] };
    for (let i = 0; i < list.length; i += 5) {
      await Promise.all(list.slice(i, i + 5).map(async (r) => {
        const res = await sendSms(r.phone, text, { center_id: ctx.user.center_id, student_id: r.id, message_type: 'online' });
        if (res.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(res.error); }
      }));
    }
    return result;
  });

  // حذف یک ثبت امتیاز دستی (اصلاح اشتباه)
  r.del('/api/teacher/points/:pid', T, (ctx) => {
    const p = get('SELECT * FROM points WHERE id=?', Number(ctx.params.pid));
    if (!p) fail(404, 'ثبت امتیاز پیدا نشد');
    ownStudent(ctx.user.id, p.student_id);
    run('DELETE FROM points WHERE id=?', p.id);
    return { ok: true, total: totalPoints(p.student_id) };
  });

  // صف کار معلم: تکالیف تصحیح‌نشده، تشریحی در انتظار، حضور ثبت‌نشده امروز
  r.get('/api/teacher/workload', T, (ctx) => {
    const classes = teacherClasses(ctx.user.id);
    const ids = classes.map((c) => c.id);
    const ph = ids.map(() => '?').join(',') || 'NULL';
    return {
      submissions: get(`SELECT COUNT(*) n FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id WHERE a.class_id IN (${ph}) AND COALESCE(sb.review_status,'') NOT IN ('approved','needs_revision')`, ...ids).n,
      essays: get(`SELECT COUNT(*) n FROM exam_text_answers t JOIN exams e ON e.id=t.exam_id WHERE e.created_by=? AND t.graded_at IS NULL`, ctx.user.id).n,
      attendance: get(`SELECT COUNT(*) n FROM classes c WHERE c.id IN (${ph}) AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.class_id=c.id AND a.date=?)`, ...ids, ymd()).n,
    };
  });

  // جست‌وجوی سراسری معلم
  r.get('/api/teacher/search', T, (ctx) => {
    const q = clampStr(ctx.query.q, 60);
    if (!q || q.length < 2) return { q, students: [], assignments: [], exams: [], materials: [] };
    const like = `%${q}%`;
    const ids = teacherClasses(ctx.user.id).map((c) => c.id);
    const ph = ids.map(() => '?').join(',') || 'NULL';
    return {
      q,
      students: all(`SELECT u.id, u.full_name, s.grade, c.name class_name FROM students s JOIN users u ON u.id=s.user_id JOIN classes c ON c.id=s.class_id
        WHERE s.class_id IN (${ph}) AND u.active=1 AND u.full_name LIKE ? ORDER BY u.full_name LIMIT 10`, ...ids, like),
      assignments: all(`SELECT id, title, deadline FROM assignments WHERE class_id IN (${ph}) AND title LIKE ? ORDER BY id DESC LIMIT 8`, ...ids, like),
      exams: all(`SELECT id, title FROM exams WHERE created_by=? AND title LIKE ? ORDER BY id DESC LIMIT 8`, ctx.user.id, like),
      materials: all(`SELECT id, title, kind FROM materials WHERE center_id=? AND title LIKE ? ORDER BY id DESC LIMIT 8`, ctx.user.center_id, like),
    };
  });

  // ---------- توجیه غیبت: بررسی توسط معلم ----------
  r.get('/api/teacher/excuses', T, (ctx) => {
    const ids = teacherClasses(ctx.user.id).map((c) => c.id);
    if (!ids.length) return [];
    const status = ['pending', 'approved', 'rejected'].includes(ctx.query.status) ? ctx.query.status : 'pending';
    return all(`SELECT x.*, u.full_name, c.name class_name FROM attendance_excuses x JOIN users u ON u.id=x.student_id
      LEFT JOIN classes c ON c.id=x.class_id WHERE x.class_id IN (${ids.map(() => '?').join(',')}) AND x.status=?
      ORDER BY x.id DESC LIMIT 100`, ...ids, status);
  });
  r.post('/api/teacher/excuses/:id/review', T, (ctx) => {
    const x = get('SELECT * FROM attendance_excuses WHERE id=?', Number(ctx.params.id));
    if (!x || !teacherClasses(ctx.user.id).some((c) => c.id === x.class_id)) fail(404, 'درخواست پیدا نشد');
    const status = ['approved', 'rejected'].includes(ctx.body?.status) ? ctx.body.status : null;
    if (!status) fail(400, 'وضعیت معتبر نیست');
    run("UPDATE attendance_excuses SET status=?, teacher_comment=?, reviewed_by=?, reviewed_at=datetime('now') WHERE id=?", status, clampStr(ctx.body?.comment, 500), ctx.user.id, x.id);
    return { ok: true };
  });

  // ---------- آزمون ----------
  r.get('/api/teacher/exams', EXAM, (ctx) => {
    const staff = ['manager', 'admin'].includes(ctx.user.role);
    const sql = `SELECT e.id, e.title, e.kind, e.subject, e.grade, e.duration_min, e.deadline, e.created_at, c.name class_name,
      json_array_length(e.questions) qcount, (SELECT COUNT(*) FROM exam_results r WHERE r.exam_id=e.id) results, (SELECT AVG(percent) FROM exam_results r WHERE r.exam_id=e.id) avg
      FROM exams e LEFT JOIN classes c ON c.id=e.class_id WHERE `;
    return staff
      ? all(sql + 'e.center_id=? ORDER BY e.id DESC', ctx.user.center_id || 1)
      : all(sql + 'e.created_by=? ORDER BY e.id DESC', ctx.user.id);
  });
  r.post('/api/teacher/exams', EXAM, (ctx) => {
    const b = ctx.body || {};
    const title = clampStr(b.title,150), subject=clampStr(b.subject,40);
    if(!title)fail(400,'عنوان آزمون را وارد کنید');
    if(!['online','pdf','paper','descriptive'].includes(b.kind||'online'))fail(400,'نوع آزمون معتبر نیست');
    const descriptive=b.kind==='descriptive'||b.descriptive===true||b.descriptive===1;
    const isPdf=b.kind==='pdf';
    const kind=b.kind==='paper'&&!descriptive?'paper':'online';
    const duration=Number(b.duration_min??15),late=Number(b.late_entry_min??0);
    if(!Number.isInteger(duration)||duration<1||duration>180)fail(400,'مدت آزمون باید بین ۱ تا ۱۸۰ دقیقه باشد');
    if(!Number.isInteger(late)||late<0||late>180)fail(400,'مهلت ورود معتبر نیست');
    const parseDate=(value)=>{
      if(value==null||value==='')return null;
      if(typeof value!=='string'||value.length>40||!Number.isFinite(Date.parse(value)))fail(400,'تاریخ آزمون معتبر نیست');
      return new Date(value).toISOString();
    };
    const starts=parseDate(b.starts_at),deadline=parseDate(b.deadline);
    if(starts&&deadline&&Date.parse(deadline)<=Date.parse(starts))fail(400,'مهلت آزمون باید پس از زمان شروع باشد');
    const reportMode=['full','score','after_deadline'].includes(b.report_mode)?b.report_mode:'full';
    if(reportMode==='after_deadline'&&!deadline)fail(400,'برای نمایش پاسخ‌نامه پس از مهلت، زمان پایان را مشخص کنید');
    const raw=Array.isArray(b.questions)?b.questions:[];
    if(!raw.length)fail(400,'حداقل یک سؤال لازم است');
    let qs=descriptive?raw.map((q,i)=>{
      const text=clampStr(q?.text,1000);if(!text)fail(400,`متن سؤال تشریحی ${i+1} خالی است`);
      return {text,subject:clampStr(q.subject,40)||subject};
    }):parseQuestions(raw,kind==='online'&&!isPdf);
    if(isPdf&&!descriptive)qs=qs.map((q,i)=>({...q,text:clampStr(raw[i].text,1000)||`سؤال ${i+1} مطابق دفترچهٔ پیوست`,options:['گزینه ۱','گزینه ۲','گزینه ۳','گزینه ۴']}));
    if(b.sections!=null){if(descriptive)fail(400,'ضرایب آزمون جامع برای آزمون تستی است');qs=assignExamSections(qs,b.sections);}
    const idsOf=(value,label)=>{
      if(value==null)return [];
      if(!Array.isArray(value)||value.some(x=>!Number.isSafeInteger(Number(x))||Number(x)<1))fail(400,label+' معتبر نیست');
      return [...new Set(value.map(Number))];
    };
    const classIds=idsOf(b.class_ids,'فهرست کلاس‌ها');
    const targetIds=idsOf(b.student_ids,'فهرست دانش‌آموزان');
    const targets=[];
    if(targetIds.length){
      const byClass=new Map();
      for(const sid of targetIds){
        const st=get("SELECT s.*,u.center_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND u.active=1 AND u.role='student' AND u.center_id=?",sid,ctx.user.center_id);
        if(!st)fail(400,'یکی از دانش‌آموزان انتخابی در دسترس نیست');
        const cls=classForStaff(ctx.user,st.class_id);
        if(!byClass.has(cls.id))byClass.set(cls.id,{id:cls.id,grade:cls.grade,students:[]});
        byClass.get(cls.id).students.push(sid);
      }
      targets.push(...byClass.values());
    }else if(classIds.length){targets.push(...classIds.map(id=>classForStaff(ctx.user,id)));}
    else if(b.class_id){targets.push(classForStaff(ctx.user,b.class_id));}
    else{
      const grade=Number(b.grade),classes=examClasses(ctx.user).filter(c=>c.grade===grade);
      if(!classes.length)fail(403,'این پایه در محدودهٔ شما نیست');
      // Publish one record per authorized class, never to other teachers' classes of the grade.
      targets.push(...classes);
    }
    let files=resolveExamAttachments(ctx.user,b.file_upload_ids);
    const legacy=Array.isArray(b.pdf_files)&&b.pdf_files.length?b.pdf_files:(b.pdf_file?[b.pdf_file]:[]);
    if(legacy.length+files.length>8)fail(400,'برای هر آزمون حداکثر ۸ فایل انتخاب کنید');
    for(const f of legacy){
      const input=typeof f==='string'?{data:f}:f;
      const saved=saveUpload(input,50);if(!saved)fail(400,'فایل پیوست معتبر نیست');
      files.push({path:saved,name:clampStr(input.name,120)||'دفترچه',type:String(input.data).match(/^data:([^;]+)/)?.[1]||'application/octet-stream'});
    }
    if(isPdf&&!files.length)fail(400,'فایل دفترچهٔ آزمون را انتخاب کنید');
    const ids=tx(()=>targets.map(target=>Number(run(
      `INSERT INTO exams (center_id,title,kind,subject,grade,class_id,duration_min,starts_at,deadline,pdf_path,pdf_paths,shuffle_questions,questions,created_by,negative_marking,single_attempt,resume_allowed,late_entry_min,descriptive,report_mode,makeup_students)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ctx.user.center_id,title,kind,b.sections?'جامع':subject,target.grade,target.id,duration,starts,deadline,files[0]?.path||null,JSON.stringify(files),
      kind==='online'&&!isPdf&&!descriptive&&!b.sections&&b.shuffle_questions?1:0,JSON.stringify(qs),ctx.user.id,
      !descriptive&&b.negative_marking?1:0,b.single_attempt?1:0,b.resume_allowed===false||Number(b.resume_allowed)===0?0:1,late,
      descriptive?1:0,reportMode,targetIds.length?JSON.stringify(target.students):null
    ).lastInsertRowid)));
    return {ok:true,id:ids[0],ids,...(targetIds.length?{individual:targetIds.length}:{})};
  });
  // انتخاب سؤال از بانک سؤال (برای سازندهٔ آزمون)
  r.get('/api/teacher/exam-bank/questions', EXAM, (ctx) => {
    const diff = Number(ctx.query.difficulty);
    const term = clampStr(ctx.query.q, 60);
    const limit = Math.min(50, Math.max(1, Number(ctx.query.limit) || 20));
    const hasDiff = Number.isInteger(diff) && diff >= 1 && diff <= 5;
    const grade=Number(ctx.query.grade);
    const allowedGrades=examClasses(ctx.user).map(c=>c.grade);
    if(grade&&!allowedGrades.includes(grade))fail(403,'پایه در محدودهٔ شما نیست');
    const selectedGrade=grade||allowedGrades[0]||0;
    const rows = all(`SELECT q.id, q.stem, q.options_json, q.answer_json, q.difficulty, q.topic, b.title book_title
      FROM questions q JOIN textbooks b ON b.id=q.book_id
      WHERE q.type='single_choice' AND q.status='published' AND b.grade=? AND (q.center_id IS NULL OR q.center_id=?)
      ${hasDiff ? 'AND q.difficulty=?' : ''}
      ${term ? 'AND (q.stem LIKE ? OR q.topic LIKE ?)' : ''}
      ORDER BY q.id DESC LIMIT ${limit}`,
      ...[selectedGrade, ctx.user.center_id, ...(hasDiff ? [diff] : []), ...(term ? [`%${term}%`, `%${term}%`] : [])]);
    return rows.map((r) => {
      let opts = [];
      try { opts = JSON.parse(r.options_json || '[]'); } catch { opts = []; }
      const texts = Array.isArray(opts) ? opts.map((o) => (typeof o === 'string' ? o : (o && o.text) || '')).filter(Boolean) : [];
      let answer = null;
      try { const a = JSON.parse(r.answer_json); answer = Array.isArray(a?.correct_option_ids) ? opts.findIndex(o=>o.id===a.correct_option_ids[0]) : (a==null?null:Number(Array.isArray(a)?a[0]:a)); } catch { answer = null; }
      return { id: r.id, text: r.stem, options: texts.slice(0, 4), answer: Number.isInteger(answer) && answer >= 0 && answer <= 3 ? answer : null, difficulty: r.difficulty, topic: r.topic || '', book: r.book_title };
    }).filter((x) => x.text && x.options.length === 4 && x.answer !== null);
  });

  r.post('/api/teacher/exams/ai-generate', EXAM, async (ctx) => {
    const b = ctx.body;
    const subject = clampStr(b.subject, 40) || 'ریاضی';
    const grade = Number(b.grade) || 6;
    const topic = clampStr(b.topic, 120);
    const count = Math.max(1, Math.min(20, Number(b.count) || 5));
    const difficulty = ['easy', 'medium', 'hard'].includes(b.difficulty) ? b.difficulty : 'medium';
    try {
      const questions = await generateExamQuestions({ subject, grade, topic, count, difficulty });
      return { ok: true, questions };
    } catch (e) {
      fail(400, e.message);
    }
  });
  r.post('/api/teacher/exams/extract-hoosh', EXAM, async (ctx) => {
    const b = ctx.body;
    const bookId = String(b.book_id || '').trim();
    const pages = Array.isArray(b.pages) ? b.pages : [];
    const subject = clampStr(b.subject, 40) || 'هوش و استعداد';
    const maxQuestions = Math.max(1, Math.min(25, Number(b.count) || 15));
    try {
      const res = await extractTextExamFromBookPages({ bookId, pages, subject, maxQuestions });
      return { ok: true, ...res };
    } catch (e) {
      fail(400, e.message);
    }
  });
  const examClasses = (u) => {
    if (['manager', 'admin'].includes(u.role)) return all('SELECT id, grade, name FROM classes WHERE center_id=? ORDER BY grade, name', u.center_id || 1).map((c) => ({ ...c, subjects: '', students: get('SELECT COUNT(*) n FROM students s JOIN users u2 ON u2.id=s.user_id WHERE s.class_id=? AND u2.active=1', c.id)?.n || 0 }));
    if (u.role === 'counselor') {
      const scope = counselorScope(u);
      return all('SELECT id, grade, name FROM classes WHERE center_id=? ORDER BY grade, name', u.center_id)
        .filter((c) => (!scope.grades.length || scope.grades.includes(c.grade)) && (scope.classes === null || scope.classes.includes(c.id)))
        .map((c) => ({ ...c, subjects: '', students: get('SELECT COUNT(*) n FROM students s JOIN users u2 ON u2.id=s.user_id WHERE s.class_id=? AND u2.active=1', c.id)?.n || 0 }));
    }
    return teacherClasses(u.id);
  };
  const examStudent = (u, sid) => {
    if (u.role !== 'counselor') return ownStudent(u.id, sid);
    const st = get('SELECT u.id, u.full_name, u.national_code, s.grade, s.class_id, s.school, s.avatar, s.birth_date, c.name class_name, u.center_id FROM students s JOIN users u ON u.id=s.user_id LEFT JOIN classes c ON c.id=s.class_id WHERE u.id=? AND u.center_id=? AND u.role=? AND u.active=1', Number(sid), u.center_id, 'student');
    if (!st) fail(404, 'دانش‌آموز یافت نشد');
    if (!withinCounselorScope(counselorScope(u), st)) fail(403, 'این دانش‌آموز در محدودهٔ نظارت شما نیست');
    return st;
  };
  const classForStaff = (u, id) => (['manager', 'admin'].includes(u.role)
    ? (get('SELECT * FROM classes WHERE id=? AND center_id=?', Number(id), u.center_id || 1) || fail(403, 'این کلاس در کانون شما نیست'))
    : u.role === 'counselor'
      ? (examClasses(u).find((c) => c.id === Number(id)) || fail(403, 'این کلاس در محدودهٔ نظارت شما نیست'))
      : ownClass(u.id, id));

  const ownExam = (ctx) => {
    const staff = ['manager', 'admin'].includes(ctx.user.role);
    const e = staff
      ? get('SELECT * FROM exams WHERE id=?', Number(ctx.params.id))
      : get('SELECT * FROM exams WHERE id=? AND created_by=?', Number(ctx.params.id), ctx.user.id);
    if (!e) fail(404, 'آزمون یافت نشد');
    if (staff && ctx.user.role !== 'admin' && Number(e.center_id) !== Number(ctx.user.center_id || 1)) fail(404, 'آزمون یافت نشد');
    return e;
  };
  r.get('/api/teacher/exams/:id', EXAM, (ctx) => {
    const e=ownExam(ctx);
    return {...examWithResults(e),edit_info:examEditInfo(e),editable_classes:examClasses(ctx.user).map(c=>({id:c.id,name:c.name,grade:c.grade}))};
  });
  r.put('/api/teacher/exams/:id', EXAM, (ctx) => editExam(ownExam(ctx),ctx.user,ctx.body||{},classForStaff,parseQuestions));
  // لینک اختصاصی آزمون (برای پوستر اطلاع‌رسانی)
  r.post('/api/teacher/exams/:id/share', STAFF, (ctx) => {
    const e = ownExam(ctx);
    let token = e.share_token;
    if (!token) {
      token = crypto.randomBytes(9).toString('base64url');
      run('UPDATE exams SET share_token=? WHERE id=?', token, e.id);
    }
    return { ok: true, token };
  });

  r.del('/api/teacher/exams/:id', EXAM, (ctx) => {
    const e = ownExam(ctx);
    tx(() => {
      run('DELETE FROM points WHERE ref=?', `exam:${e.id}`);
      run('DELETE FROM points WHERE ref=?', `exam_absent:${e.id}`);
      run('DELETE FROM exams WHERE id=?', e.id);
    });
    return { ok: true };
  });
  // ثبت غیبت دانش‌آموز در آزمون (امتیاز منفی)
  r.post('/api/teacher/exams/:id/absence', STAFF, (ctx) => {
    const e = ownExam(ctx);
    const st = ownStudent(ctx.user.id, ctx.body.student_id);
    if (st.grade !== e.grade || (e.class_id && st.class_id !== e.class_id)) fail(400, 'این دانش‌آموز در جامعه این آزمون نیست');
    return markExamAbsence(e.id, st.id, Boolean(ctx.body.absent), ctx.user.id);
  });
  r.post('/api/teacher/exams/:id/result', STAFF, (ctx) => {
    const e = ownExam(ctx);
    const st = ownStudent(ctx.user.id, ctx.body.student_id);
    if (st.grade !== e.grade || (e.class_id && st.class_id !== e.class_id)) fail(400, 'این دانش‌آموز در جامعه این آزمون نیست');
    const n = JSON.parse(e.questions).length;
    const answers = Array.from({ length: n }, (_, i) => { const v = ctx.body.answers?.[i]; return Number.isInteger(v) && v >= 0 && v <= 3 ? v : null; });
    return saveExamResult(e, st.id, answers, 'scan');
  });

  // ساخت آزمون جبرانی برای غایبان/بدون‌نتیجه‌ها
  r.post('/api/teacher/exams/:id/makeup', T, (ctx) => {
    const e = ownExam(ctx);
    const roster = all(`SELECT u.id FROM students s JOIN users u ON u.id=s.user_id
      WHERE u.active=1 AND s.grade=? ${e.class_id ? 'AND s.class_id=?' : ''}`, ...[e.grade, ...(e.class_id ? [e.class_id] : [])]).map((r) => r.id);
    const done = new Set(all('SELECT student_id FROM exam_results WHERE exam_id=?', e.id).map((r) => r.student_id));
    const absent = new Set(all('SELECT student_id FROM exam_absences WHERE exam_id=?', e.id).map((r) => r.student_id));
    const targets = roster.filter((id) => absent.has(id) || !done.has(id));
    if (!targets.length) fail(400, 'همهٔ دانش‌آموزان این آزمون نتیجه دارند؛ کسی برای آزمون جبرانی نیست');
    const r2 = run(`INSERT INTO exams (center_id, title, kind, subject, grade, class_id, duration_min, starts_at, deadline, pdf_path, pdf_paths, shuffle_questions, questions, created_by, negative_marking, single_attempt, resume_allowed, late_entry_min, descriptive, report_mode, makeup_students)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ctx.user.center_id, `${e.title} (جبرانی)`, e.kind, e.subject, e.grade, e.class_id, e.duration_min, new Date().toISOString(),
      new Date(Date.now() + 7 * 864e5).toISOString(), e.pdf_path, e.pdf_paths || '[]', e.shuffle_questions,
      e.questions, ctx.user.id, e.negative_marking, e.single_attempt, e.resume_allowed, e.late_entry_min, e.descriptive, e.report_mode,
      JSON.stringify(targets));
    return { ok: true, id: Number(r2.lastInsertRowid), students: targets.length };
  });

  // نمره‌دهی دستی آزمون تشریحی
  r.post('/api/teacher/exams/:id/grade', STAFF, (ctx) => {
    const e = ownExam(ctx);
    if (!e.descriptive) fail(400, 'این آزمون تشریحی نیست');
    const sid = Number(ctx.body?.student_id);
    const row = get('SELECT * FROM exam_text_answers WHERE exam_id=? AND student_id=?', e.id, sid);
    if (!row) fail(404, 'پاسخ این دانش‌آموز ثبت نشده است');
    const score = Number(ctx.body?.score);
    if (!Number.isFinite(score) || score < 0 || score > 20) fail(400, 'نمره باید بین ۰ تا ۲۰ باشد');
    const percent = Math.round(score * 50) / 10;
    const feedback = clampStr(ctx.body?.feedback, 1000) || null;
    const already = get('SELECT 1 FROM exam_results WHERE exam_id=? AND student_id=?', e.id, sid);
    tx(() => {
      run("UPDATE exam_text_answers SET score=?, feedback=?, graded_by=?, graded_at=datetime('now') WHERE exam_id=? AND student_id=?", score, feedback, ctx.user.id, e.id, sid);
      const pts = examPoints(percent);
      if (already) {
        run("UPDATE exam_results SET percent=?, correct=?, wrong=?, blank=?, points=?, created_at=datetime('now') WHERE exam_id=? AND student_id=?", percent, 0, 0, 0, pts, e.id, sid);
      } else {
        run('INSERT INTO exam_results (exam_id, student_id, answers, correct, wrong, blank, percent, points, source) VALUES (?,?,?,?,?,?,?,?,?)', e.id, sid, row.answers_json, 0, 0, 0, percent, pts, 'descriptive');
      }
      run('DELETE FROM points WHERE student_id=? AND ref=?', sid, `exam:${e.id}`);
      if (pts > 0) addPoints(sid, pts, 'آزمون', `نتیجه آزمون تشریحی «${e.title}» (${percent}٪)`, `exam:${e.id}`);
    });
    return { ok: true, percent };
  });

  // یادآوری پیامکی آزمون به دانش‌آموزان
  r.post('/api/teacher/exams/:id/remind', STAFF, async (ctx) => {
    const e = ownExam(ctx);
    const center = get('SELECT name FROM centers WHERE id=?', ctx.user.center_id);
    const rows = all(`SELECT u.id, u.full_name, u.mobile, s.parent_phone FROM students s JOIN users u ON u.id=s.user_id
      WHERE u.active=1 AND u.center_id=? AND s.grade=? ${e.class_id ? 'AND s.class_id=?' : ''}`,
      ...[ctx.user.center_id, e.grade, ...(e.class_id ? [e.class_id] : [])]);
    const provider = smsProvider();
    if (provider !== 'simulated' && ctx.body?.confirm_send !== true) {
      return { ok: false, needs_confirm: true, provider, total: rows.length };
    }
    const list = rows.map((r) => ({ ...r, phone: String(r.mobile || r.parent_phone || '').trim() })).filter((r) => r.phone);
    if (!list.length) fail(400, 'برای دانش‌آموزان این آزمون شماره‌ای ثبت نشده است');
    const when = e.starts_at
      ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(new Date(e.starts_at))
      : 'به‌زودی';
    const text = `${center?.name || 'کانون'}: یادآوری آزمون «${e.title}» — ${when}، ${e.duration_min} دقیقه. ورود از پنل رشد نخبه`;
    const result = { ok: true, total: rows.length, sent: 0, failed: 0, skipped: rows.length - list.length, simulated: smsProvider() === 'simulated', errors: [] };
    for (let i = 0; i < list.length; i += 5) {
      await Promise.all(list.slice(i, i + 5).map(async (r) => {
        const res = await sendSms(r.phone, text, { center_id: ctx.user.center_id, student_id: r.id, message_type: 'exam' });
        if (res.ok) result.sent++; else { result.failed++; if (result.errors.length < 3) result.errors.push(res.error); }
      }));
    }
    return result;
  });

  // ---------- دانش‌آموزان و مسیر یادگیری ----------
  // ---------- بانک دانش‌آموزان، تحلیل سه‌گانه و بایگانی (معلم) ----------
  const teacherClassIds = (uid) => teacherClasses(uid).map((c) => c.id);
  const teacherInsights = (ctx) => {
    const ids = teacherClassIds(ctx.user.id);
    const d = buildInsights(ctx.user.center_id);
    return {
      ...d,
      students: d.students.filter((s) => ids.includes(Number(s.class_id))),
      classes: d.classes.filter((c) => ids.includes(Number(c.id))),
    };
  };
  r.get('/api/teacher/insights', T, (ctx) => {
    const data = teacherInsights(ctx);
    return { ...data, counts: { decline: data.students.filter((s) => s.tier === 'decline').length, followup: data.students.filter((s) => s.tier === 'followup').length, onTrack: data.students.filter((s) => s.tier === 'onTrack').length } };
  });
  r.put('/api/teacher/students-db/:id/credentials', T, async (ctx) => {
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

  r.get('/api/teacher/students-db', T, (ctx) => {
    const data = teacherInsights(ctx);
    const rows = filterInsights(data, ctx.query);
    const limit = Math.min(100, Math.max(1, Number(ctx.query.limit) || 50));
    const offset = Math.max(0, Number(ctx.query.offset) || 0);
    const paged = rows.slice(offset, offset + limit).map((x) => ({ ...x, known_password: getUserKnownPassword(x.id) || '' }));
    return { total: rows.length, rows: paged, classes: data.classes, schools: [...new Set(data.students.map((x) => x.school).filter(Boolean))].sort(), counts: {
      decline: data.students.filter((s) => s.tier === 'decline').length,
      followup: data.students.filter((s) => s.tier === 'followup').length,
      onTrack: data.students.filter((s) => s.tier === 'onTrack').length,
    } };
  });
  r.get('/api/teacher/archive/students', T, (ctx) => {
    const ids = teacherClassIds(ctx.user.id);
    if (!ids.length) return [];
    return all(`SELECT u.id, u.full_name, u.national_code, u.gender, u.archived_at, a.full_name archived_by_name, s.grade, s.school, s.class_id, c.name class_name, s.parent_phone
      FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id LEFT JOIN users a ON a.id=u.archived_by
      WHERE u.center_id=? AND u.role='student' AND u.archived_at IS NOT NULL AND s.class_id IN (${ids.map(() => '?').join(',')})
      ORDER BY u.archived_at DESC`, ctx.user.center_id, ...ids);
  });

  r.get('/api/teacher/last-seen', T, (ctx) => {
    const ids = teacherClassIds(ctx.user.id);
    if (!ids.length) return [];
    return all(`SELECT u.id, u.full_name, u.username, s.grade, s.class_id, c.name class_name, s.avatar, u.last_seen_at
      FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
      WHERE u.center_id=? AND u.role='student' AND u.active=1 AND s.class_id IN (${ids.map(() => '?').join(',')})
      ORDER BY (u.last_seen_at IS NULL), u.last_seen_at DESC, u.full_name`, ctx.user.center_id, ...ids);
  });
  r.get('/api/teacher/students', T, (ctx) => performanceList(ctx.user.center_id, classFilter(ctx.user.id, ctx.query).map((c) => c.id)));
  r.post('/api/teacher/students', T, (ctx) => {
    const b = ctx.body;
    const full_name = clampStr(b.full_name, 80);
    if (!full_name) fail(400, 'نام و نام خانوادگی را وارد کنید');
    const national_code = String(b.national_code ?? '').trim() ? normalizeNationalCode(b.national_code) : null;
    if (national_code !== null && !isValidNationalCode(national_code)) fail(400, 'کد ملی ۱۰ رقمی معتبر نیست');

    const cls = ownClass(ctx.user.id, b.class_id);

    // ۱. بررسی تکراری نبودن کد ملی در کل کانون
    const dupNc = get(`SELECT u.id, u.full_name, c.name class_name FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id WHERE u.role='student' AND u.national_code=?`, national_code);
    if (dupNc) fail(400, `دانش‌آموزی با این کد ملی قبلاً با نام «${dupNc.full_name}» ${dupNc.class_name ? `در کلاس «${dupNc.class_name}»` : ''} ثبت شده است`);

    // ۲. بررسی تکراری نبودن نام و نام خانوادگی در همان کلاس
    const dupName = get(`SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.role='student' AND u.full_name=? AND s.class_id=?`, ctx.user.center_id, full_name, cls.id);
    if (dupName) fail(400, `دانش‌آموزی با نام «${full_name}» قبلاً در این کلاس ثبت شده است`);

    const hasPhone = !!String(b.parent_phone ?? '').trim();
    const parent_phone = hasPhone ? normalizeIranianMobile(b.parent_phone) : null;
    if (hasPhone && !parent_phone) fail(400, 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود');

    let birth_date = null;
    if (b.birth_date && String(b.birth_date).trim()) {
      try { birth_date = parseBirthDate(b.birth_date); } catch (e) { fail(400, e.message); }
    }
    const school = clampStr(b.school, 100);
    const gender = b.gender === 'f' ? 'f' : 'm';
    const customUser = toEnDigits(clampStr(b.username || '', 40)).trim().toLowerCase() || national_code;
    const customPass = String(b.password || '');
    if (!customUser || !/^[a-zA-Z0-9_.-]{3,40}$/.test(customUser)) fail(400, 'نام کاربری باید ۳ تا ۴۰ حرف انگلیسی/عدد باشد');
    if ((!national_code && !customPass) || (customPass && customPass.length < 4)) fail(400, 'رمز عبور باید حداقل ۴ کاراکتر باشد');
    const dupUser = get("SELECT id FROM users WHERE role='student' AND (username=? OR national_code=?) AND id<>?", customUser, customUser, -1);
    if (dupUser) fail(400, 'این نام کاربری قبلاً برای دانش‌آموز دیگری استفاده شده است');

    const id = tx(() => {
      const res = run(`INSERT INTO users (center_id, role, national_code, username, pass_hash, full_name, gender, must_change_password) VALUES (?,?,?,?,?,?,?,?)`,
        ctx.user.center_id, 'student', national_code, customUser, hashPassword(customPass || national_code), full_name, gender, customPass ? 0 : 1);
      const uid = Number(res.lastInsertRowid);
      run('INSERT INTO students (user_id, school, grade, class_id, birth_date, parent_phone, address, avatar, profile_done) VALUES (?,?,?,?,?,?,?,?,?)',
        uid, school, cls.grade, cls.id, birth_date, parent_phone, '', 'sprout', 0);
      return uid;
    });

    syncStudentsLater([id]);
    return { ok: true, id, credentials: { student: `نام کاربری: ${customUser} — رمز عبور: ${customPass || national_code}` } };
  });

  r.post('/api/teacher/students/:id/move', T, (ctx) => {
    const s = ownStudent(ctx.user.id, ctx.params.id);
    const targetClsId = Number(ctx.body.class_id);
    if (!targetClsId) fail(400, 'کلاس مقصد انتخاب نشده است');
    const targetCls = get('SELECT * FROM classes WHERE id=? AND center_id=?', targetClsId, ctx.user.center_id);
    if (!targetCls) fail(404, 'کلاس مقصد یافت نشد');
    if (s.class_id === targetCls.id) fail(400, 'دانش‌آموز در حال حاضر در همین کلاس قرار دارد');

    // جلوگیری از نام تکراری در کلاس مقصد
    const dupInTarget = get(`SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE u.center_id=? AND u.role='student' AND u.full_name=? AND s.class_id=? AND u.id!=?`,
      ctx.user.center_id, s.full_name, targetCls.id, s.id);
    if (dupInTarget) fail(400, `دانش‌آموزی با نام «${s.full_name}» در کلاس مقصد از قبل وجود دارد`);

    run('UPDATE students SET class_id=?, grade=? WHERE user_id=?', targetCls.id, targetCls.grade, s.id);
    syncStudentsLater([s.id]);
    return { ok: true, moved: true, class_name: targetCls.name, grade: targetCls.grade };
  });

  r.get('/api/teacher/students/:id', EXAM, (ctx) => studentDetail(examStudent(ctx.user, ctx.params.id)));
  r.put('/api/teacher/students/:id/path', T, (ctx) => {
    const s = ownStudent(ctx.user.id, ctx.params.id);
    const steps = (ctx.body.steps || []).slice(0, 20).map((x, i) => ({
      id: i + 1, title: clampStr(x.title, 120), detail: clampStr(x.detail, 500), subject: clampStr(x.subject, 40) || undefined,
      kind: ['review', 'practice', 'challenge', 'habit'].includes(x.kind) ? x.kind : 'practice', done: !!x.done,
    })).filter((x) => x.title);
    if (!steps.length) fail(400, 'حداقل یک گام لازم است');
    run(`INSERT INTO learning_paths (student_id, steps, summary, updated_by, updated_at) VALUES (?,?,?,?,datetime('now'))
      ON CONFLICT(student_id) DO UPDATE SET steps=excluded.steps, summary=excluded.summary, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    s.id, JSON.stringify(steps), clampStr(ctx.body.summary, 500), ctx.user.id);
    return { ok: true };
  });
  r.post('/api/teacher/students/:id/path/regenerate', T, (ctx) => {
    const s = ownStudent(ctx.user.id, ctx.params.id);
    const g = generateLearningPath(s.id);
    return { steps: g.steps, summary: g.summary };
  });
  r.post('/api/teacher/students/:id/notes', T, (ctx) => {
    const s = ownStudent(ctx.user.id, ctx.params.id);
    const body = clampStr(ctx.body.body, 2000);
    if (!body) fail(400, 'متن یادداشت خالی است');
    run('INSERT INTO counsel_notes (student_id, teacher_id, body) VALUES (?,?,?)', s.id, ctx.user.id, body);
    return { ok: true };
  });
  r.post('/api/teacher/students/:id/points', T, (ctx) => {
    const s = ownStudent(ctx.user.id, ctx.params.id);
    const amount = Math.round(Number(ctx.body.amount));
    if (!amount || Math.abs(amount) > 20) fail(400, 'امتیاز باید بین ۲۰- و ۲۰ باشد');
    const mult = getPointRules(ctx.user.center_id).teacher_multiplier;
    addPoints(s.id, amount * mult, 'فعالیت', clampStr(ctx.body.reason, 200) || (amount > 0 ? 'فعالیت کلاسی' : 'تذکر کلاسی'));
    return { ok: true };
  });

  // ---------- برنامه پومودوروی هفتگی/ماهانه ----------
  const planMonthEnd = (key) => { const [y, m] = key.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
  r.get('/api/teacher/study-plans', T, (ctx) => {
    const c = ownClass(ctx.user.id, ctx.query.class_id);
    const period = ctx.query.period === 'month' ? 'month' : 'week';
    let ws = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.week || '') ? ctx.query.week : (period === 'month' ? ymd().slice(0, 8) + '01' : weekStart());
    if (period === 'month') ws = ws.slice(0, 8) + '01';
    const end = period === 'month' ? planMonthEnd(ws) : addDays(ws, 7);
    const plan = all('SELECT subject, target FROM study_plans WHERE class_id=? AND week_start=? ORDER BY subject', c.id, ws);
    const students = all(`SELECT u.id, u.full_name, s.avatar FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? AND u.active=1 ORDER BY u.full_name`, c.id).map((s) => {
      const done = Object.fromEntries(all('SELECT subject, COUNT(*) n FROM pomodoros WHERE student_id=? AND date>=? AND date<? GROUP BY subject', s.id, ws, end).map((x) => [x.subject, x.n]));
      const target = plan.reduce((a, p) => a + p.target, 0);
      const got = plan.reduce((a, p) => a + Math.min(done[p.subject] || 0, p.target), 0);
      return { ...s, done, got, target, rate: target ? Math.round((got / target) * 100) : 0 };
    });
    const subjects = all('SELECT DISTINCT subject FROM schedule WHERE class_id=? UNION SELECT DISTINCT subject FROM teacher_classes WHERE class_id=?', c.id, c.id).map((x) => x.subject);
    return { class: c, period, week_start: ws, plan, students, subjects };
  });
  r.post('/api/teacher/study-plans', T, (ctx) => {
    const c = ownClass(ctx.user.id, ctx.body.class_id);
    const period = ctx.body.period === 'month' ? 'month' : 'week';
    let ws = /^\d{4}-\d{2}-\d{2}$/.test(ctx.body.week || '') ? ctx.body.week : (period === 'month' ? ymd().slice(0, 8) + '01' : ymd());
    if (period === 'month') ws = ws.slice(0, 8) + '01'; else ws = weekStart(ws);
    const items = (ctx.body.items || []).filter((x) => clampStr(x.subject, 40) && Number(x.target) > 0).slice(0, 12);
    tx(() => {
      run('DELETE FROM study_plans WHERE class_id=? AND week_start=?', c.id, ws);
      for (const it of items) run('INSERT INTO study_plans (class_id, week_start, subject, target, teacher_id) VALUES (?,?,?,?,?)', c.id, ws, clampStr(it.subject, 40), Math.min(30, Number(it.target)), ctx.user.id);
    });
    return { ok: true, period, week_start: ws };
  });

  // ---------- ویدیو و جزوه ----------
  const ALLOWED_MAT_EXT = new Set(['.pdf', '.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.jpg', '.jpeg', '.png', '.webp', '.zip', '.rar', '.7z', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.mp3', '.wav', '.m4a']);

  const materialFileName = (url) => {
    if (!url?.startsWith('/uploads/')) return null;
    const name = url.slice('/uploads/'.length);
    if (!name || name === '.' || name === '..' || /[\\/%\0]/.test(name)) fail(400, 'مسیر فایل معتبر نیست');
    return name;
  };
  r.get('/api/teacher/materials', T, (ctx) => all('SELECT * FROM materials WHERE center_id=? ORDER BY id DESC', ctx.user.center_id));
  r.post('/api/teacher/materials', T, (ctx) => {
    const b = ctx.body;
    const title = clampStr(b.title, 150);
    if (!title) fail(400, 'عنوان را وارد کنید');
    const kind = ['video', 'pdf', 'file'].includes(b.kind) ? b.kind : 'file';
    let url = clampStr(b.url, 500);
    let size = null;
    if (b.file) { const name = saveUpload(b.file, 50); url = `/uploads/${name}`; size = Math.round(Buffer.byteLength(b.file.data) * 0.75 / 1024); }
    if (!url || !/^(https?:\/\/|\/uploads\/)/.test(url)) fail(400, 'فایل یا لینک معتبر لازم است');
    materialFileName(url);
    const classId = b.class_id ? ownClass(ctx.user.id, b.class_id).id : null;
    const grade = classId ? get('SELECT grade FROM classes WHERE id=?', classId).grade : (Number(b.grade) || null);
    const res = run('INSERT INTO materials (center_id, grade, class_id, subject, title, kind, url, size_kb) VALUES (?,?,?,?,?,?,?,?)', ctx.user.center_id, grade, classId, clampStr(b.subject, 40), title, kind, url, size);
    return { ok: true, id: Number(res.lastInsertRowid) };
  });
  // ---------- بارگذاری تکه‌ای ویدیو (چند اتصال موازی، قابل ادامه پس از قطعی) ----------
  const CHUNK_SIZE = 4 * 1024 * 1024;
  const MAX_UPLOAD = 1024 * 1024 * 1024;
  const UPLOAD_ID_RE = /^[a-f0-9]{24}$/;
  const partsRoot = path.join(UPLOAD_DIR, '.parts');
  const readMetaFile = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch { return null; } };
  const receivedParts = (dir) => {
    try { return new Set(fs.readdirSync(dir).map((n) => /^(\d+)\.part$/.exec(n)).filter(Boolean).map((m) => Number(m[1]))); } catch { return new Set(); }
  };
  const parseMeta = (ctx) => {
    const title = clampStr(ctx.body?.title || '', 150);
    if (!title) fail(400, 'عنوان را وارد کنید');
    const kind = ['video', 'pdf', 'file'].includes(ctx.body?.kind) ? ctx.body.kind : 'file';
    const name = String(ctx.body?.filename || 'file.bin');
    let decoded; try { decoded = decodeURIComponent(name); } catch { fail(400, 'نام فایل معتبر نیست'); }
    const ext = path.extname(decoded).toLowerCase();
    if (!ALLOWED_MAT_EXT.has(ext)) fail(400, 'پسوند فایل مجاز نیست');
    const size = Number(ctx.body?.size) || 0;
    if (size <= 0 || size > MAX_UPLOAD) fail(400, 'حجم فایل باید کمتر از ۱ گیگابایت باشد');
    const upClassId = ctx.body?.class_id ? ownClass(ctx.user.id, Number(ctx.body.class_id)).id : null;
    const upGrade = upClassId ? get('SELECT grade FROM classes WHERE id=?', upClassId).grade : (Number(ctx.body?.grade) || null);
    return { title, kind, decoded, ext, size, upClassId, upGrade, subject: clampStr(ctx.body?.subject || '', 40) };
  };
  r.post('/api/teacher/materials/upload/init', { roles: ['teacher', 'manager', 'admin'] }, (ctx) => {
    const meta = parseMeta(ctx);
    const id = crypto.randomBytes(12).toString('hex');
    const dir = path.join(partsRoot, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, owner: ctx.user.id, centerId: ctx.user.center_id, total: Math.ceil(meta.size / CHUNK_SIZE), createdAt: Date.now() }));
    // پاک‌سازی نشست‌های نیمه‌کارهٔ قدیمی (بیش از ۲۴ ساعت)
    try {
      for (const n of fs.readdirSync(partsRoot)) {
        if (!UPLOAD_ID_RE.test(n)) continue;
        const p = path.join(partsRoot, n);
        const st = fs.statSync(p);
        if (Date.now() - st.mtimeMs > 24 * 3600 * 1000) { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} }
      }
    } catch {}
    return { ok: true, uploadId: id, chunkSize: CHUNK_SIZE, total: Math.ceil(meta.size / CHUNK_SIZE) };
  });
  r.get('/api/teacher/materials/upload/status', { roles: ['teacher', 'manager', 'admin'] }, (ctx) => {
    const id = String(ctx.query.uploadId || '');
    if (!UPLOAD_ID_RE.test(id)) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const dir = path.join(partsRoot, id);
    const meta = readMetaFile(dir);
    if (!meta || meta.owner !== ctx.user.id || meta.centerId !== ctx.user.center_id) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const got = receivedParts(dir);
    let bytes = 0; for (const i of got) { try { bytes += fs.statSync(path.join(dir, `${i}.part`)).size; } catch {} }
    return { ok: true, uploadId: id, chunkSize: CHUNK_SIZE, total: meta.total, size: meta.size, received: [...got].sort((a, b) => a - b), bytes };
  });
  r.post('/api/teacher/materials/upload/chunk', { roles: ['teacher', 'manager', 'admin'], rawBody: true }, async (ctx) => {
    const id = String(ctx.query.uploadId || '');
    if (!UPLOAD_ID_RE.test(id)) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const dir = path.join(partsRoot, id);
    const meta = readMetaFile(dir);
    if (!meta || meta.owner !== ctx.user.id || meta.centerId !== ctx.user.center_id) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const index = Number(ctx.query.index);
    if (!Number.isInteger(index) || index < 0 || index >= meta.total) fail(400, 'شمارهٔ تکه نامعتبر است');
    const part = path.join(dir, `${index}.part`);
    const tmp = `${part}.tmp`;
    let bytes = 0;
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(tmp);
      let settled = false;
      const abort = (err) => { if (settled) return; settled = true; ctx.req.unpipe(ws); ws.destroy(); ctx.req.resume(); try { fs.unlinkSync(tmp); } catch {} reject(err); };
      ctx.req.on('data', (c) => { bytes += c.length; if (bytes > CHUNK_SIZE + 1024 * 512) abort(new Error('تکهٔ فایل بیش از حد مجاز است')); });
      ctx.req.on('error', abort);
      ws.on('error', abort);
      ws.on('finish', () => { if (settled) return; settled = true; resolve(); });
      ctx.req.pipe(ws);
    });
    try { fs.renameSync(tmp, part); } catch { try { fs.unlinkSync(tmp); } catch {} }
    return { ok: true, index, bytes };
  });
  r.post('/api/teacher/materials/upload/complete', { roles: ['teacher', 'manager', 'admin'] }, async (ctx) => {
    const id = String(ctx.body?.uploadId || '');
    if (!UPLOAD_ID_RE.test(id)) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const dir = path.join(partsRoot, id);
    const up = readMetaFile(dir);
    if (!up || up.owner !== ctx.user.id || up.centerId !== ctx.user.center_id) fail(404, 'جلسهٔ بارگذاری پیدا نشد');
    const got = receivedParts(dir);
    let bytes = 0; for (const i of got) { try { bytes += fs.statSync(path.join(dir, `${i}.part`)).size; } catch {} }
    if (got.size !== up.total) fail(400, 'همهٔ تکه‌های فایل هنوز دریافت نشده‌اند');
    if (bytes !== up.size) fail(400, 'حجم فایل با تکه‌های دریافت‌شده یکسان نیست');
    const outName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${up.ext}`;
    const outPath = path.join(UPLOAD_DIR, outName);
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(outPath);
      let i = 0;
      const next = () => {
        if (i >= up.total) { ws.end(); return; }
        const rs = fs.createReadStream(path.join(dir, `${i}.part`));
        rs.on('error', reject);
        rs.on('end', () => { i++; next(); });
        rs.pipe(ws, { end: false });
      };
      ws.on('error', reject);
      ws.on('finish', resolve);
      next();
    });
    const sizeKb = Math.max(1, Math.round(up.size / 1024));
    const url = `/uploads/${outName}`;
    const res = run('INSERT INTO materials (center_id, grade, class_id, subject, title, kind, url, size_kb) VALUES (?,?,?,?,?,?,?,?)',
      up.centerId, up.upGrade, up.upClassId, up.subject, up.title, up.kind, url, sizeKb);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    return { ok: true, id: Number(res.lastInsertRowid), url, size_kb: sizeKb };
  });

  r.post('/api/teacher/materials/upload', { roles: ['teacher', 'manager', 'admin'], rawBody: true }, async (ctx) => {
    const title = clampStr(ctx.query.title || '', 150);
    if (!title) fail(400, 'عنوان را وارد کنید');
    const kind = ['video', 'pdf', 'file'].includes(ctx.query.kind) ? ctx.query.kind : 'file';
    const rawName = String(ctx.query.filename || ctx.req.headers['x-file-name'] || 'file.bin');
    let decodedName;
    try { decodedName=decodeURIComponent(rawName); } catch { fail(400,'نام فایل معتبر نیست'); }
    const ext = path.extname(decodedName).toLowerCase();
    if (!ALLOWED_MAT_EXT.has(ext)) fail(400, 'پسوند فایل مجاز نیست');
    const mime = String(ctx.req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (mime === 'text/plain' && ext !== '.txt') fail(415, 'نوع محتوای فایل معتبر نیست');
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const outName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const outPath = path.join(UPLOAD_DIR, outName);
    let bytes = 0;
    const maxBytes = 1024 * 1024 * 1024;
    if (Number(ctx.req.headers['content-length'] || 0) > maxBytes) { ctx.req.resume(); fail(413,'حجم فایل حداکثر ۱ گیگابایت است'); }
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(outPath);
      let settled=false;
      const abort=err=>{if(settled)return;settled=true;ctx.req.unpipe(ws);ws.destroy();ctx.req.resume();ws.once('close',()=>{try{fs.unlinkSync(outPath);}catch{}});reject(err);};
      ctx.req.on('data', (chunk) => { bytes += chunk.length;if(bytes>maxBytes){try{fail(413,'حجم فایل حداکثر ۱ گیگابایت است');}catch(err){abort(err);}} });
      ctx.req.on('error', abort);
      ctx.req.on('aborted',()=>{try{fail(400,'بارگذاری فایل قطع شد');}catch(err){abort(err);}});
      ws.on('error', abort);
      ws.on('finish',()=>{if(settled)return;settled=true;resolve();});
      ctx.req.pipe(ws);
    });
    if (!bytes) { try { fs.unlinkSync(outPath); } catch {} fail(400, 'فایل خالی است'); }
    const sizeKb = Math.max(1, Math.round(bytes / 1024));
    const url = `/uploads/${outName}`;
    const upClassId = ctx.query.class_id ? ownClass(ctx.user.id, Number(ctx.query.class_id)).id : null;
    const upGrade = upClassId ? get('SELECT grade FROM classes WHERE id=?', upClassId).grade : (Number(ctx.query.grade) || null);
    const res = run('INSERT INTO materials (center_id, grade, class_id, subject, title, kind, url, size_kb) VALUES (?,?,?,?,?,?,?,?)',
      ctx.user.center_id, upGrade, upClassId, clampStr(ctx.query.subject || '', 40), title, kind, url, sizeKb);
    return { ok: true, id: Number(res.lastInsertRowid), url, size_kb: sizeKb };
  });
  r.del('/api/teacher/materials/:id', T, (ctx) => {
    const m = get('SELECT * FROM materials WHERE id=? AND center_id=?', Number(ctx.params.id), ctx.user.center_id);
    if (!m) fail(404, 'فایل یافت نشد');
    const fileName = materialFileName(m.url);
    run('DELETE FROM materials WHERE id=?', m.id);
    if (fileName && !get('SELECT 1 FROM materials WHERE url=?', m.url)) {
      try { fs.unlinkSync(path.join(UPLOAD_DIR, fileName)); } catch {}
    }
    return { ok: true };
  });

  // ---------- لاگ تغییرات حضور و غیاب (Option 7) ----------
  r.get('/api/teacher/attendance/changes', T, (ctx) => {
    const classIds = classFilter(ctx.user.id, ctx.query).map((c) => c.id);
    if (!classIds.length) return [];
    return all(`
      SELECT ch.*, u.full_name student_name, actor.full_name actor_name, c.name class_name
      FROM attendance_changes ch
      JOIN users u ON u.id=ch.student_id
      JOIN users actor ON actor.id=ch.actor_id
      LEFT JOIN classes c ON c.id=ch.session_id
      WHERE ch.session_id IN (${classIds.map(() => '?').join(',')})
      ORDER BY ch.id DESC LIMIT 100
    `, ...classIds);
  });

  // ---------- ثبت نمرات مستمر دستی کلاسی (Option 8) ----------
  r.get('/api/teacher/manual-scores', T, (ctx) => {
    const classIds = classFilter(ctx.user.id, ctx.query).map((c) => c.id);
    if (!classIds.length) return [];
    const subject = ctx.query.subject ? clampStr(ctx.query.subject, 50) : null;
    let sql = `
      SELECT m.*, u.full_name student_name, c.name class_name
      FROM manual_scores m
      JOIN users u ON u.id=m.student_id
      LEFT JOIN classes c ON c.id=m.class_id
      WHERE m.class_id IN (${classIds.map(() => '?').join(',')})
    `;
    const params = [...classIds];
    if (subject) {
      sql += ' AND m.subject = ?';
      params.push(subject);
    }
    sql += ' ORDER BY m.id DESC LIMIT 300';
    return all(sql, ...params);
  });

  r.post('/api/teacher/manual-scores', T, (ctx) => {
    const b = ctx.body;
    const c = ownClass(ctx.user.id, b.class_id);
    const subject = clampStr(b.subject, 50);
    const title = clampStr(b.title, 100);
    if (!subject || !title) fail(400, 'نام درس و عنوان نمره مستمر الزامی است');

    const records = Array.isArray(b.records) ? b.records : (b.student_id != null ? [{ student_id: b.student_id, score: b.score }] : []);
    if (!records.length) fail(400, 'حداقل یک نمره ارسال کنید');

    const validStudents = new Set(all('SELECT user_id FROM students WHERE class_id=?', c.id).map((s) => s.user_id));
    const insertedIds = [];

    tx(() => {
      for (const rec of records) {
        const sid = Number(rec.student_id);
        if (!validStudents.has(sid)) continue;
        const score = Number(rec.score);
        if (isNaN(score) || score < 0 || score > 20) fail(400, 'نمره باید عددی بین ۰ تا ۲۰ باشد');
        const res = run(`
          INSERT INTO manual_scores (center_id, student_id, teacher_id, class_id, subject, title, score)
          VALUES (?,?,?,?,?,?,?)
        `, ctx.user.center_id, sid, ctx.user.id, c.id, subject, title, score);
        insertedIds.push(res.lastInsertRowid);
      }
    });

    return { ok: true, count: insertedIds.length, ids: insertedIds };
  });

  r.del('/api/teacher/manual-scores/:id', T, (ctx) => {
    const score = get('SELECT * FROM manual_scores WHERE id=?', Number(ctx.params.id));
    if (!score) fail(404, 'نمره یافت نشد');
    if (score.teacher_id !== ctx.user.id) {
      fail(403, 'شما دسترسی حذف این نمره را ندارید');
    }
    run('DELETE FROM manual_scores WHERE id=?', score.id);
    return { ok: true };
  });
}
