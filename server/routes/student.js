import registerAssignmentResume from '../assignment-resume.js';
import { syncStudyPoints } from '../study-points.js';
import { getPointRules } from '../point-rules.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { counselorSessionStart } from './counselor.js';
import { buildSelfExamQuestions, sanitizeQuestionsForStudent, evaluateSelfExam } from '../self_exam.js';
import { LEVELS } from '../logic.js';
import { studySubjectsForGrade } from '../study-subjects.js';
// پنل دانش‌آموز
import { all, get, run, tx, UPLOAD_DIR } from '../db.js';
import { fail, saveUpload, ymd, addDays, weekStart, faWeekday, nowIso, clampStr, parseBirthDate, normalizeIranianMobile, isValidNationalCode, normalizeNationalCode, toEnDigits } from '../util.js';
import { recordStudentCredentials } from '../student-credentials.js';
import { counselorCanSee } from '../counselor-access.js';
import { totalPoints, studentLevel, rankOf, studentRankings, addPoints, feeStatus, ensureLearningPath, saveExamResult, gradeExam } from '../logic.js';
import { studentInfo, centerOf } from './common.js';
import { classroomEnabled, listClasses, joinTicket, ClassroomError } from '../classroom.js';
import { loadHooshTopics, buildHooshPdfForPages, generateHooshQuestions } from '../hoosh-studio.js';
import { resolveBookPage } from '../book-pages.js';
import { serveFile } from '../http.js';
import { progressAnalysis } from '../progress.js';
import { readAssignmentUpload } from '../assignment-upload.js';

const S = { roles: ['student'] };

function topStudiers(centerId, grade, from, to) {
  return all(`SELECT u.id, u.full_name, s.avatar, SUM(p.minutes) minutes FROM pomodoros p JOIN users u ON u.id=p.student_id JOIN students s ON s.user_id=u.id
    WHERE u.center_id=? AND s.grade=? AND p.date>=? AND p.date<=? GROUP BY u.id ORDER BY minutes DESC LIMIT 3`, centerId, grade, from, to);
}

function weeklyTopByGrade(centerId, today) {
  const ws = weekStart(today);
  const grades = all(`SELECT DISTINCT s.grade FROM students s JOIN users u ON u.id=s.user_id WHERE u.center_id=? AND u.active=1 ORDER BY s.grade`, centerId).map((r) => r.grade);
  const mapRow = (r, i) => ({
    id: r.id,
    full_name: r.full_name,
    gender: r.gender || '',
    class_name: r.class_name || '',
    weekly_points: Math.max(0, r.weekly_points),
    total_points: Math.max(0, r.total_points),
    rank: i + 1,
  });
  return grades.map((grade) => {
    const base = all(`SELECT u.id, u.full_name, u.gender, c.name class_name,
      COALESCE(SUM(CASE WHEN date(p.created_at) >= ? THEN p.amount ELSE 0 END), 0) weekly_points,
      COALESCE(SUM(p.amount), 0) total_points
      FROM users u
      JOIN students s ON s.user_id=u.id
      LEFT JOIN classes c ON c.id=s.class_id
      LEFT JOIN points p ON p.student_id=u.id
      WHERE u.center_id=? AND s.grade=? AND u.active=1
      GROUP BY u.id
      ORDER BY weekly_points DESC, total_points DESC, u.full_name`, ws, centerId, grade);
    return {
      grade,
      week_start: ws,
      students: base.slice(0, 10).map(mapRow),
      boys: base.filter((r) => r.gender === 'm').slice(0, 10).map(mapRow),
      girls: base.filter((r) => r.gender === 'f').slice(0, 10).map(mapRow),
    };
  });
}
export function classAssignments(classId, sid) {
  return all(`SELECT a.id, a.title, a.description, a.subject, a.deadline, a.reward_points, a.created_at, a.attachment_path, a.attachment_name, a.class_id, a.target_students, u.full_name teacher,
    sb.id sub_id, sb.submitted_at, sb.late, sb.note, sb.file_path, sb.file_name,
    sb.review_status, sb.teacher_comment, sb.reviewed_at
    FROM assignments a LEFT JOIN users u ON u.id=a.teacher_id LEFT JOIN submissions sb ON sb.assignment_id=a.id AND sb.student_id=?
    WHERE a.class_id=? ORDER BY a.deadline DESC`, sid, classId).filter((a) => { if (!a.target_students) return true; try { return JSON.parse(a.target_students).includes(sid); } catch { return false; } });
}

export function studyWeek(sid, classId) {
  const ws = weekStart();
  const plan = all('SELECT subject, target FROM study_plans WHERE class_id=? AND week_start=?', classId, ws);
  const done = Object.fromEntries(all('SELECT subject, COUNT(*) n FROM pomodoros WHERE student_id=? AND date>=? GROUP BY subject', sid, ws).map((r) => [r.subject, r.n]));
  const monthKey = ws.slice(0, 8) + '01';
  const monthPlan = all('SELECT subject, target FROM study_plans WHERE class_id=? AND week_start=? ORDER BY subject', classId, monthKey);
  const doneMonth = Object.fromEntries(all('SELECT subject, COUNT(*) n FROM pomodoros WHERE student_id=? AND date>=? GROUP BY subject', sid, monthKey).map((r) => [r.subject, r.n]));
  return { week_start: ws, plan: plan.map((p) => ({ ...p, done: done[p.subject] || 0 })), month_start: monthKey, month_plan: monthPlan.map((p) => ({ ...p, done: doneMonth[p.subject] || 0 })) };
}

export function studentResults(sid) {
  return all(`SELECT e.id, e.title, e.kind, e.subject, r.correct, r.wrong, r.blank, r.percent, r.points, r.created_at,
    (SELECT COUNT(*)+1 FROM exam_results r2 WHERE r2.exam_id=e.id AND r2.percent>r.percent) rank,
    (SELECT COUNT(*) FROM exam_results r3 WHERE r3.exam_id=e.id) of
    FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.student_id=? ORDER BY r.created_at DESC`, sid);
}

// پیام فارسی مناسب برای خطاهای سامانهٔ کلاس آنلاین (جزئیات فنی فقط در لاگ سرور می‌ماند)
function classroomFail(e) {
  if (!(e instanceof ClassroomError)) throw e;
  if (e.kind === 'http' && e.status === 409 && e.code === 'CLASS_NOT_LIVE') fail(409, 'این کلاس هنوز شروع نشده است؛ وقتی معلم کلاس را شروع کند می‌توانی وارد شوی');
  if (e.kind === 'http' && e.status === 404) fail(404, 'این کلاس پیدا نشد یا برای تو تعریف نشده است');
  console.warn('[classroom]', e.kind, e.status, e.code || '', e.message);
  if (e.kind === 'not_configured') fail(503, 'کلاس آنلاین هنوز فعال نشده است');
  fail(502, 'ارتباط با سامانهٔ کلاس آنلاین برقرار نشد؛ چند دقیقه بعد دوباره تلاش کن');
}
const ONLINE_URL_OK = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };

export default function register(r) {
  const ensureAbsenceNotices = () => run('CREATE TABLE IF NOT EXISTS absence_notices (student_id INTEGER, slot INTEGER, date TEXT, teacher_id INTEGER, class_id INTEGER, note TEXT DEFAULT \'\', PRIMARY KEY (student_id, slot, date))');
  r.get('/api/student/point-history',S,ctx=>{
    const before=Number(ctx.query.before)||Number.MAX_SAFE_INTEGER;
    return all('SELECT id,amount,category,reason,created_at FROM points WHERE student_id=? AND id<? AND amount<>0 ORDER BY id DESC LIMIT 51',ctx.user.id,before);
  });
  function upcoming(ctx) {
    const today=ymd(), clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'}).format(new Date());
    const slots=all(`SELECT DISTINCT sc.id,sc.class_id,u.id teacher_id,sc.subject,sc.start,sc.weekday,u.full_name teacher FROM schedule sc JOIN students s ON s.class_id=sc.class_id LEFT JOIN teacher_classes tc ON sc.teacher_id IS NULL AND tc.class_id=sc.class_id AND (trim(tc.subject)=trim(sc.subject) OR NOT EXISTS (SELECT 1 FROM teacher_classes exact WHERE exact.class_id=sc.class_id AND trim(exact.subject)=trim(sc.subject))) JOIN users u ON u.id=COALESCE(sc.teacher_id,tc.teacher_id) AND u.active=1 WHERE s.user_id=? ORDER BY sc.start`,ctx.user.id);
    const notices=all('SELECT slot,date,note,teacher_id FROM absence_notices WHERE student_id=? AND date>=?',ctx.user.id,today);
    const result=[];
    for(let i=0;i<7;i++){
      const date=addDays(today,i);
      for(const slot of slots) if(slot.weekday===faWeekday(date) && (i>0 || slot.start.padStart(5,'0')>clock)){
        const notice=notices.find(x=>x.slot===slot.id && x.date===date);
        if(notice && notice.teacher_id!==slot.teacher_id) continue;
        result.push({...slot,date,sent:!!notice,note:notice?.note||''});
      }
    }
    return result;
  }
  ensureAbsenceNotices();
  r.get('/api/student/absence-notices',S,upcoming);
  r.post('/api/student/absence-notices',S,ctx=>tx(()=>{
    const b=ctx.body, slot=upcoming(ctx).find(s=>s.id===Number(b.slot)&&s.teacher_id===Number(b.teacher_id)&&s.date===b.date);
    if(!slot) fail(400,'این جلسه دیگر برای اطلاع‌رسانی در دسترس نیست');
    const cancel=b.cancel===true,note=clampStr(b.note,300)||'';
    if(cancel===!slot.sent) return {ok:true};
    if(cancel) run('DELETE FROM absence_notices WHERE student_id=? AND slot=? AND date=?',ctx.user.id,slot.id,slot.date);
    else run('INSERT INTO absence_notices(student_id,slot,date,teacher_id,class_id,note) VALUES(?,?,?,?,?,?)',ctx.user.id,slot.id,slot.date,slot.teacher_id,slot.class_id,note);
    const day=new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeZone:'Asia/Tehran'}).format(new Date(slot.date+'T12:00:00Z'));
    run('INSERT INTO chat_pv_messages(center_id,from_id,to_id,body) VALUES(?,?,?,?)',ctx.user.center_id,ctx.user.id,slot.teacher_id,(cancel?'لغو اطلاع غیبت':'اطلاع غیبت')+' — '+slot.subject+'، '+day+' ساعت '+slot.start+(!cancel&&note?' — '+note:''));
    return {ok:true};
  }));

  // کلاس‌های آنلاین من: شناسهٔ دانش‌آموز فقط از نشست سرور گرفته می‌شود، نه از ورودی کلاینت
  r.get('/api/student/online-classes', S, async (ctx) => {
    const info = studentInfo(ctx.user.id);
    const local = info.class_id ? all(`SELECT s.id, s.title, s.room_url, s.starts_at, s.duration_min, s.target_students, c.name class_name
      FROM online_sessions s JOIN classes c ON c.id=s.class_id
      WHERE s.class_id=? AND s.ended_at IS NULL AND datetime(s.starts_at) <= datetime('now','+2 hours')
      ORDER BY s.starts_at DESC LIMIT 20`, info.class_id).filter((x) => { if (!x.target_students) return true; try { return JSON.parse(x.target_students).includes(ctx.user.id); } catch { return false; } }).map((x) => {
      const start = Date.parse(x.starts_at);
      const end = start + (Number(x.duration_min) || 60) * 60e3;
      return {
        title: x.title, classId: 'os-' + x.id, joinUrl: '#/room/os-' + x.id,
        scheduledAt: x.starts_at, durationMinutes: Number(x.duration_min) || 60,
        subject: '', topic: x.class_name, grade: '',
        live: Date.now() >= start - 10 * 60e3 && Date.now() <= end,
        local: true,
      };
    }) : [];
    const nativeClasses = info.class_id ? all(`SELECT o.id, o.title, o.subject, o.starts_at, o.duration_min, c.name class_name, c.grade, t.full_name teacher_name
      FROM online_classes o
      JOIN classes c ON c.id=o.class_id
      JOIN users t ON t.id=o.teacher_id
      WHERE o.class_id=? AND o.archived=0
      ORDER BY o.id DESC LIMIT 30`, info.class_id).map((o) => {
      const start = o.starts_at ? Date.parse(o.starts_at) : NaN;
      const dur = (Number(o.duration_min) || 60) * 60e3;
      const live = Number.isNaN(start) ? true : (Date.now() >= start - 15 * 60e3 && Date.now() <= start + dur + 30 * 60e3);
      return {
        title: o.title || `${o.class_name} — ${o.subject}`,
        classId: 'oc-' + o.id,
        joinUrl: '#/room/oc-' + o.id,
        scheduledAt: o.starts_at,
        durationMinutes: Number(o.duration_min) || 60,
        subject: o.subject,
        topic: o.class_name,
        grade: o.grade,
        teacherName: o.teacher_name,
        live,
        local: true,
      };
    }) : [];
    return { enabled: true, classes: [...local, ...nativeClasses] };
  });
  
  // تحلیل توصیفی جامع پیشرفت (دانش‌آموز)
  r.get('/api/student/progress', S, (ctx) => {
    const out = progressAnalysis(ctx.user.center_id, ctx.user.id);
    if (!out) fail(404, 'تحلیل در دسترس نیست');
    return out;
  });

  // ---------- برنامهٔ هفتگی مشاور ----------
  r.get('/api/student/plan', S, (ctx) => {
    const week = weekStart();
    const plan = get('SELECT tasks_json FROM counselor_plans WHERE student_id=? AND week_start=?', ctx.user.id, week);
    let tasks = [];
    try { tasks = plan ? JSON.parse(plan.tasks_json || '[]') : []; } catch { tasks = []; }
    return { week_start: week, tasks: tasks.map((t, index) => ({ index, weekday: t.weekday, subject: t.subject, title: t.title, target: t.target, done: !!t.done })) };
  });
  r.post('/api/student/plan/task', S, (ctx) => {
    const week = weekStart();
    const plan = get('SELECT tasks_json FROM counselor_plans WHERE student_id=? AND week_start=?', ctx.user.id, week);
    if (!plan) fail(404, 'برنامه‌ای برای این هفته ثبت نشده است');
    let tasks = [];
    try { tasks = JSON.parse(plan.tasks_json || '[]'); } catch { tasks = []; }
    const index = Number(ctx.body?.index);
    if (!Number.isInteger(index) || !tasks[index]) fail(400, 'فعالیت پیدا نشد');
    tasks[index] = { ...tasks[index], done: ctx.body?.done !== false };
    run("UPDATE counselor_plans SET tasks_json=?, updated_at=datetime('now') WHERE student_id=? AND week_start=?", JSON.stringify(tasks), ctx.user.id, week);
    return { ok: true, done: tasks[index].done };
  });

  // ---------- درخواست توجیه غیبت ----------
  r.get('/api/student/excuses', S, (ctx) => all(`SELECT e.*, c.name class_name FROM attendance_excuses e LEFT JOIN classes c ON c.id=e.class_id
    WHERE e.student_id=? ORDER BY e.id DESC LIMIT 50`, ctx.user.id));
  r.post('/api/student/excuses', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(ctx.body?.date || '') ? ctx.body.date : ymd();
    const reason = clampStr(ctx.body?.reason, 500);
    if (!reason) fail(400, 'علت غیبت را بنویسید');
    if (date > ymd()) fail(400, 'تاریخ آینده مجاز نیست');
    let filePath = null;
    if (ctx.body?.file?.data) filePath = saveUpload(ctx.body.file, 10);
    const r = run('INSERT INTO attendance_excuses (student_id, class_id, date, reason, file_path) VALUES (?,?,?,?,?)', ctx.user.id, s.class_id, date, reason, filePath);
    return { ok: true, id: Number(r.lastInsertRowid) };
  });

  // ---------- ذخیرهٔ خودکار پاسخ‌های آزمون ----------
  r.post('/api/student/exams/:id/draft', S, (ctx) => {
    const e = examFor(ctx);
    if (get('SELECT 1 FROM exam_results WHERE exam_id=? AND student_id=?', e.id, ctx.user.id)) fail(400, 'این آزمون ثبت نهایی شده است');
    const count=JSON.parse(e.questions).length;
    const answers=Array.from({length:count},(_,i)=>{const value=ctx.body?.answers?.[i];return Number.isInteger(value)&&value>=0&&value<=3?value:null;});
    run(`INSERT INTO exam_drafts (exam_id, student_id, answers_json, updated_at) VALUES (?,?,?,datetime('now'))
      ON CONFLICT(exam_id, student_id) DO UPDATE SET answers_json=excluded.answers_json, updated_at=datetime('now')`, e.id, ctx.user.id, JSON.stringify(answers));
    return { ok: true };
  });

  // ---------- جست‌وجوی سراسری دانش‌آموز ----------
  r.get('/api/student/search', S, (ctx) => {
    const q = clampStr(ctx.query.q, 60);
    const s = studentInfo(ctx.user.id);
    if (!q || q.length < 2) return { q, exams: [], assignments: [], materials: [], textbooks: [] };
    const like = `%${q}%`;
    return {
      q,
      exams: all(`SELECT e.id, e.title, r.percent FROM exams e LEFT JOIN exam_results r ON r.exam_id=e.id AND r.student_id=? WHERE e.kind='online' AND e.center_id=? AND e.grade=? AND (e.class_id IS NULL OR e.class_id=?) AND e.title LIKE ? ORDER BY e.id DESC LIMIT 8`, ctx.user.id, ctx.user.center_id, s.grade, s.class_id || 0, like),
      assignments: all(`SELECT id, title, deadline FROM assignments WHERE class_id=? AND title LIKE ? ORDER BY id DESC LIMIT 8`, s.class_id || 0, like),
      materials: all(`SELECT id, title, kind FROM materials WHERE center_id=? AND (grade IS NULL OR grade=?) AND (class_id IS NULL OR class_id=?) AND title LIKE ? ORDER BY id DESC LIMIT 8`, ctx.user.center_id, s.grade, s.class_id || 0, like),
      textbooks: all(`SELECT id, title FROM exam_books WHERE (center_id=? OR center_id IS NULL) AND title LIKE ? LIMIT 6`, ctx.user.center_id, like),
    };
  });

  // ---------- تقویم یکپارچهٔ هفت روز آینده ----------
  r.get('/api/student/agenda', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const from = ymd();
    const items = [];
    for (const a of all(`SELECT id, title, deadline, subject FROM assignments WHERE class_id=? AND deadline >= datetime('now','-1 day') ORDER BY deadline LIMIT 20`, s.class_id || 0)) {
      items.push({ kind: 'assignment', title: a.title, at: a.deadline, subject: a.subject, href: '#/assignments' });
    }
    for (const e of all(`SELECT id, title, deadline, starts_at, subject FROM exams WHERE kind='online' AND class_id=? AND (deadline IS NULL OR deadline >= datetime('now','-1 day')) ORDER BY COALESCE(deadline, starts_at) LIMIT 20`, s.class_id || 0)) {
      items.push({ kind: 'exam', title: e.title, at: e.deadline || e.starts_at, subject: e.subject, href: '#/exam/' + e.id });
    }
    for (const o of all(`SELECT s.id, s.title, s.starts_at FROM online_sessions s WHERE s.class_id=? AND s.ended_at IS NULL AND s.starts_at >= datetime('now','-1 day') ORDER BY s.starts_at LIMIT 10`, s.class_id || 0)) {
      items.push({ kind: 'online', title: o.title, at: o.starts_at, subject: '', href: '#/classes' });
    }
    return { today: from, items: items.filter((x) => x.at).sort((a, b) => String(a.at).localeCompare(String(b.at))) };
  });

  // ---------- گزارش هفتگی پیشرفت ----------
  r.get('/api/student/weekly-report', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const week = Math.floor(Date.now() / (7 * 864e5));
    const exams = all(`SELECT percent FROM exam_results WHERE student_id=? AND created_at >= datetime('now','-7 day') AND percent IS NOT NULL`, ctx.user.id);
    const asg = get(`SELECT COUNT(*) total, SUM(CASE WHEN sb.id IS NOT NULL THEN 1 ELSE 0 END) done FROM assignments a
      LEFT JOIN submissions sb ON sb.assignment_id=a.id AND sb.student_id=? WHERE a.class_id=? AND a.deadline >= datetime('now','-7 day')`, ctx.user.id, s.class_id || 0);
    const att = get(`SELECT SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) present, COUNT(*) total FROM attendance WHERE student_id=? AND date >= date('now','-7 day')`, ctx.user.id);
    const study = get(`SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date >= date('now','-7 day')`, ctx.user.id);
    return {
      week_start: addDays(ymd(), -7),
      avg_exam: exams.length ? Math.round((exams.reduce((a, x) => a + Number(x.percent), 0) / exams.length) * 10) / 10 : null,
      exams: exams.length,
      assignments: { total: asg.total || 0, done: asg.done || 0 },
      attendance: { present: att.present || 0, total: att.total || 0 },
      study_minutes: study.m || 0,
      points: totalPoints(ctx.user.id),
    };
  });

  // ---------- پاداش امتیازی ----------
  const getRewardsForCenter = (centerId) => {
    const rl = getPointRules(centerId);
    return {
      discount10: { points: rl.reward_discount10, percent: 10, title: 'کد تخفیف ۱۰٪' },
      discount15: { points: rl.reward_discount15, percent: 15, title: 'کد تخفیف ۱۵٪' },
      discount20: { points: rl.reward_discount20, percent: 20, title: 'کد تخفیف ۲۰٪' },
    };
  };
  r.get('/api/student/rewards', S, (ctx) => ({ points: totalPoints(ctx.user.id), items: Object.entries(getRewardsForCenter(ctx.user.center_id)).map(([key, r]) => ({ key, ...r })) }));
  r.post('/api/student/rewards/redeem', S, (ctx) => {
    const key = String(ctx.body?.key || '');
    const rw = getRewardsForCenter(ctx.user.center_id)[key];
    if (!rw) fail(400, 'پاداش نامعتبر است');
    const total = totalPoints(ctx.user.id);
    if (total < rw.points) fail(400, 'امتیاز کافی ندارید');
    const code = 'RWD-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    tx(() => {
      addPoints(ctx.user.id, -rw.points, 'پاداش امتیازی', `تبدیل ${rw.points} امتیاز به ${rw.title}`, `reward:${code}`);
      run('INSERT INTO discount_codes (code, center_id, percent, active) VALUES (?,?,?,1) ON CONFLICT(center_id, code) DO UPDATE SET percent=?, active=1', code, ctx.user.center_id, rw.percent, rw.percent);
    });
    return { ok: true, code, percent: rw.percent, remaining: totalPoints(ctx.user.id) };
  });

  // اتاق کلاس آنلاین معلم: ورود رمزدار + ثبت حضور
  r.get('/api/student/online-sessions/:id', S, (ctx) => {
    const info = studentInfo(ctx.user.id);
    const row = get(`SELECT s.*, c.name class_name FROM online_sessions s JOIN classes c ON c.id=s.class_id
      WHERE s.id=? AND s.class_id=? AND s.ended_at IS NULL`, Number(ctx.params.id), info.class_id || 0);
    if (!row) fail(404, 'جلسه پیدا نشد یا پایان یافته است');
    if (row.target_students) { let ids = []; try { ids = JSON.parse(row.target_students); } catch { ids = []; } if (!ids.includes(ctx.user.id)) fail(404, 'جلسه پیدا نشد یا پایان یافته است'); }
    return { id: row.id, title: row.title, class_name: row.class_name, starts_at: row.starts_at, duration_min: row.duration_min, has_passcode: !!row.passcode };
  });
  r.post('/api/student/online-sessions/:id/join', S, (ctx) => {
    const info = studentInfo(ctx.user.id);
    const row = get(`SELECT s.* FROM online_sessions s WHERE s.id=? AND s.class_id=? AND s.ended_at IS NULL`, Number(ctx.params.id), info.class_id || 0);
    if (!row) fail(404, 'جلسه پیدا نشد یا پایان یافته است');
    if (row.target_students) { let ids = []; try { ids = JSON.parse(row.target_students); } catch { ids = []; } if (!ids.includes(ctx.user.id)) fail(404, 'جلسه پیدا نشد یا پایان یافته است'); }
    if (row.passcode && String(ctx.body?.passcode || '').trim() !== String(row.passcode)) fail(403, 'رمز جلسه درست نیست');
    const open = get('SELECT id FROM online_attendance WHERE session_id=? AND user_id=? AND left_at IS NULL', row.id, ctx.user.id);
    if (!open) run('INSERT INTO online_attendance (session_id, user_id) VALUES (?,?)', row.id, ctx.user.id);
    return { room_url: row.room_url, title: row.title };
  });
  r.post('/api/student/online-sessions/:id/leave', S, (ctx) => {
    run("UPDATE online_attendance SET left_at=datetime('now') WHERE session_id=? AND user_id=? AND left_at IS NULL", Number(ctx.params.id), ctx.user.id);
    return { ok: true };
  });
  // «ورود به کلاس»: ورود مستقیم به اتاق کلاس آنلاین داخل پنل رشد
  r.post('/api/student/online-classes/:classId/join', S, async (ctx) => {
    const raw = String(ctx.params.classId || '');
    if (/^(oc|os)-\d+$/.test(raw)) return { url: `#/room/${raw}` };
    if (/^\d+$/.test(raw)) return { url: `#/room/oc-${raw}` };
    if (!/^[0-9a-fA-F-]{36}$/.test(raw)) fail(404, 'این کلاس پیدا نشد');
    try {
      const out = await joinTicket(ctx.user.id, raw);
      if (!ONLINE_URL_OK(out?.url)) fail(502, 'پاسخ نامعتبر از سامانهٔ کلاس آنلاین');
      return { url: out.url };
    } catch (e) { classroomFail(e); }
  });
  r.get('/api/student/counselor-sessions', S, (ctx) => all(`
    SELECT cs.id,cs.title,cs.starts_at,cs.status,u.full_name counselor
    FROM counselor_sessions cs JOIN users u ON u.id=cs.counselor_id
    WHERE cs.student_id=? AND u.center_id=? AND (u.role='counselor' OR (u.role='teacher' AND u.is_counselor=1)) ORDER BY cs.starts_at DESC`,ctx.user.id,ctx.user.center_id));
  r.post('/api/student/counselor-sessions', S, (ctx) => {
    const title=clampStr(ctx.body.title,200), start=counselorSessionStart(ctx.body.starts_at);
    if (!title) fail(400,'موضوع درخواست جلسه را وارد کنید');
    const st = studentInfo(ctx.user.id);
    let counselor = ctx.body.counselor_id == null
      ? null
      : get("SELECT id,center_id,role,is_counselor,counselor_grades_json FROM users WHERE id=? AND center_id=? AND (role='counselor' OR (role='teacher' AND is_counselor=1)) AND active=1",Number(ctx.body.counselor_id),ctx.user.center_id);
    if (ctx.body.counselor_id == null) {
      const candidates = all("SELECT id,center_id,role,is_counselor,counselor_grades_json FROM users WHERE center_id=? AND (role='counselor' OR (role='teacher' AND is_counselor=1)) AND active=1 ORDER BY CASE WHEN role='counselor' THEN 0 ELSE 1 END, id", ctx.user.center_id);
      counselor = candidates.find(c => counselorCanSee(c,{...st,center_id:ctx.user.center_id})) || null;
    }
    if (!counselor) fail(404,'مشاور فعال در کانون یافت نشد');
    if (!counselorCanSee(counselor,{...st,center_id:ctx.user.center_id})) fail(403,'این مشاور به کلاس شما اختصاص ندارد');
    const result=run("INSERT INTO counselor_sessions(student_id,counselor_id,title,starts_at,status,notes) VALUES (?,?,?,?,'requested','')",ctx.user.id,counselor.id,title,start);
    return {ok:true,id:Number(result.lastInsertRowid)};
  });
  // Personal plans from the counselor, separate from class-wide study targets.
  r.get('/api/student/counselor-plans', S, (ctx) => {
    return all(`SELECT p.id,p.week_start,p.tasks_json,p.updated_at,u.full_name counselor FROM counselor_plans p JOIN users u ON u.id=p.counselor_id WHERE p.student_id=? AND u.center_id=? AND (u.role='counselor' OR (u.role='teacher' AND u.is_counselor=1)) ORDER BY p.week_start DESC`, ctx.user.id,ctx.user.center_id)
      .map(({tasks_json,...plan}) => ({...plan,tasks:JSON.parse(tasks_json)}));
  });
  r.put('/api/student/counselor-plans/:id/tasks/:index', S, (ctx) => {
    const plan=get(`SELECT p.* FROM counselor_plans p JOIN users u ON u.id=p.counselor_id WHERE p.id=? AND p.student_id=? AND u.center_id=? AND (u.role='counselor' OR (u.role='teacher' AND u.is_counselor=1))`, Number(ctx.params.id),ctx.user.id,ctx.user.center_id);
    if (!plan) fail(404,'برنامه یافت نشد');
    const tasks=JSON.parse(plan.tasks_json), index=Number(ctx.params.index);
    if (!Number.isInteger(index) || index<0 || index>=tasks.length || typeof ctx.body.done!=='boolean') fail(400,'فعالیت یا وضعیت معتبر نیست');
    tasks[index].done=ctx.body.done;
    run("UPDATE counselor_plans SET tasks_json=?,updated_at=datetime('now') WHERE id=? AND student_id=?",JSON.stringify(tasks),plan.id,ctx.user.id);
    return {ok:true};
  });
  r.get('/api/student/dashboard', S, (ctx) => {
    const u = ctx.user, s = studentInfo(u.id), today = ymd();
    const total = totalPoints(u.id);
    const center = centerOf(u.center_id);
    const upcoming = all(`SELECT a.id, a.title, a.subject, a.deadline, a.reward_points FROM assignments a
      WHERE a.class_id=? AND NOT EXISTS (SELECT 1 FROM submissions sb WHERE sb.assignment_id=a.id AND sb.student_id=?) AND a.deadline > ?
      ORDER BY a.deadline LIMIT 4`, s.class_id, u.id, addDays(today, -7) + 'T00:00:00Z');
    const todayClasses = all(`SELECT sc.start, sc.end, sc.subject, sc.room, t.full_name teacher FROM schedule sc LEFT JOIN users t ON t.id=sc.teacher_id
      WHERE sc.class_id=? AND sc.weekday=? ORDER BY sc.start`, s.class_id, faWeekday(today));
    const studyToday = get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date=?', u.id, today).m;
    const lp = ensureLearningPath(u.id);
    return {
      points: total, level: studentLevel(u.id, total), rank: rankOf(u.center_id, s.grade, u.id), rankings: studentRankings(u.center_id, s.class_id, u.id), grade: s.grade,
      upcoming, todayClasses,
      top: { today: topStudiers(u.center_id, s.grade, today, today), week: topStudiers(u.center_id, s.grade, weekStart(today), today) },
      weeklyTopGrades: weeklyTopByGrade(u.center_id, today),
      study: { today: studyToday, goal: center.min_daily_study },
      week: studyWeek(u.id, s.class_id),
      path: { summary: lp.summary, total: lp.steps.length, done: lp.steps.filter((x) => x.done).length, next: lp.steps.find((x) => !x.done) || null },
      recentPoints: all('SELECT amount, category, reason, created_at FROM points WHERE student_id=? ORDER BY id DESC LIMIT 5', u.id),
      games: get(`SELECT COUNT(*) n FROM game_scores WHERE student_id=?`, u.id).n,
    };
  });

  // Every record is scoped to the signed-in student; caller-supplied student IDs are ignored.
  r.get('/api/student/attendance', S, (ctx) => {
    const from = addDays(ymd(), -90);
    const rows = all(`SELECT a.date, a.status, c.name class_name FROM attendance a
      JOIN classes c ON c.id=a.class_id WHERE a.student_id=? AND a.date>=? ORDER BY a.date DESC, a.id DESC`, ctx.user.id, from);
    const counts = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const row of rows) counts[row.status]++;
    return { ...counts, total: rows.length, from, rows };
  });

  // ---------- تکالیف ----------
  r.get('/api/student/assignments', S, (ctx) => {
    const list = classAssignments(studentInfo(ctx.user.id).class_id, ctx.user.id);
    return list.map((a) => ({
      ...a,
      attachment_url: a.attachment_path ? (String(a.attachment_path).startsWith('/') ? a.attachment_path : `/uploads/${a.attachment_path}`) : null,
    }));
  });
  async function submitAssignment(ctx, streamFiles = false) {
    const s = studentInfo(ctx.user.id);
    const a = get('SELECT * FROM assignments WHERE id=? AND class_id=?', Number(ctx.params.id), s.class_id);
    if (a?.target_students) { let ids = []; try { ids = JSON.parse(a.target_students); } catch { ids = []; } if (!ids.includes(ctx.user.id)) fail(404, 'تکلیف یافت نشد'); }
    if (!a) fail(404, 'تکلیف یافت نشد');
    const late = nowIso() > a.deadline ? 1 : 0;
    const previousSubmission = () => {
      const prev = get('SELECT * FROM submissions WHERE assignment_id=? AND student_id=?', a.id, ctx.user.id);
      if (prev && prev.late === 0 && late) fail(400, 'مهلت ویرایش این تکلیف تمام شده است');
      return prev;
    };
    previousSubmission();
    const savedFiles = [];
    try {
      let note;
      if (streamFiles) {
        note = await readAssignmentUpload(ctx.req, savedFiles);
      } else {
        note = clampStr(ctx.body.note, 2000);
        const files = Array.isArray(ctx.body.files) && ctx.body.files.length ? ctx.body.files : (ctx.body.file ? [ctx.body.file] : []);
        if (files.length > 10) fail(400, 'حداکثر ۱۰ فایل برای هر تکلیف مجاز است');
        for (const file of files) {
          if (typeof file?.data !== 'string' || !file.data) fail(400, 'فرمت فایل نامعتبر است');
          const fileName = clampStr(file.name, 120) || 'فایل';
          savedFiles.push({ file_path: saveUpload(file), file_name: fileName, note: '' });
        }
      }
      if (!note && !savedFiles.length) fail(400, 'یادداشت یا فایل تکلیف را وارد کنید');
      const prev = previousSubmission();
      let prevFiles = [];
      try { if (prev?.files_json) prevFiles = JSON.parse(prev.files_json); } catch {}
      const finalFiles = savedFiles.length ? savedFiles : prevFiles;
      const file = savedFiles[0]?.file_path ?? prev?.file_path ?? null;
      const fileName = savedFiles[0]?.file_name ?? prev?.file_name ?? null;
      const filesJson = finalFiles?.length ? JSON.stringify(finalFiles) : null;
      tx(() => {
        run(`INSERT INTO submissions (assignment_id, student_id, note, file_path, file_name, files_json, late) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT(assignment_id, student_id) DO UPDATE SET note=excluded.note, file_path=excluded.file_path, file_name=excluded.file_name, files_json=excluded.files_json, late=excluded.late, submitted_at=datetime('now'), review_status='pending', teacher_comment=NULL, reviewed_at=NULL, reviewed_by=NULL`,
        a.id, ctx.user.id, note, file, fileName, filesJson, late);
        if (!late && a.reward_points > 0) addPoints(ctx.user.id, a.reward_points, 'تکلیف', `ارسال به‌موقع تکلیف «${a.title}»`, `asg:${a.id}`);
      });
    } catch (error) {
      for (const file of savedFiles) {
        try { fs.unlinkSync(path.join(UPLOAD_DIR, file.file_path)); } catch (cleanupError) { console.error(cleanupError); }
      }
      throw error;
    }
    return { ok: true, late: !!late, reward: late ? 0 : a.reward_points };
  }
  registerAssignmentResume(r, submitAssignment);
  r.post('/api/student/assignments/:id/submit', S, (ctx) => submitAssignment(ctx));
  r.post('/api/student/assignments/:id/submit-files', { ...S, rawBody: true }, (ctx) => submitAssignment(ctx, true));

  r.get('/api/student/homework-uploads', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const uploads = all(`SELECT h.*, u.full_name teacher_name
      FROM homework_uploads h LEFT JOIN users u ON u.id=h.teacher_id
      WHERE h.student_id=? ORDER BY h.id DESC`, ctx.user.id);
    const teachers = all(`SELECT u.id, u.full_name,
      COALESCE(GROUP_CONCAT(DISTINCT COALESCE(NULLIF(tc.subject,''), NULLIF(sc.subject,''))), '') subjects
      FROM users u
      LEFT JOIN teacher_classes tc ON tc.teacher_id=u.id AND tc.class_id=?
      LEFT JOIN schedule sc ON sc.teacher_id=u.id AND sc.class_id=?
      WHERE u.center_id=? AND u.role='teacher' AND u.active=1
        AND (tc.teacher_id IS NOT NULL OR sc.teacher_id IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM teacher_classes tc2 WHERE tc2.class_id=?
        ))
      GROUP BY u.id
      ORDER BY u.full_name`, s?.class_id || 0, s?.class_id || 0, ctx.user.center_id, s?.class_id || 0);
    return { uploads, teachers };
  });

  r.post('/api/student/homework-uploads', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const teacherId = Number(ctx.body.teacher_id);
    const teacher = get(`SELECT id, full_name FROM users WHERE id=? AND center_id=? AND role='teacher' AND active=1`, teacherId, ctx.user.center_id);
    if (!teacher) fail(400, 'معلم انتخاب‌شده معتبر نیست');
    if (!ctx.body.file || !ctx.body.file.data) fail(400, 'لطفاً عکس یا فایل تکلیف را انتخاب کنید');
    const title = clampStr(ctx.body.title, 120) || 'تکلیف ارسالی';
    const subject = clampStr(ctx.body.subject, 60) || '';
    const note = clampStr(ctx.body.note, 2000) || '';
    const filePath = saveUpload(ctx.body.file);
    const fileName = clampStr(ctx.body.file.name, 120) || 'homework';
    const info = run(`INSERT INTO homework_uploads (center_id, student_id, teacher_id, class_id, subject, title, note, file_path, file_name)
      VALUES (?,?,?,?,?,?,?,?,?)`,
    ctx.user.center_id, ctx.user.id, teacher.id, s?.class_id || null, subject, title, note, filePath, fileName);
    return { ok: true, id: Number(info.lastInsertRowid), file_path: filePath, file_name: fileName };
  });

  // ---------- آزمون آنلاین ----------
  r.get('/api/student/exams', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    return all(`SELECT e.id, e.title, e.subject, e.duration_min, e.starts_at, e.deadline, e.created_at, e.makeup_students, json_array_length(e.questions) qcount, t.full_name teacher,
      r.percent, r.points, at.started_at FROM exams e LEFT JOIN users t ON t.id=e.created_by
      LEFT JOIN exam_results r ON r.exam_id=e.id AND r.student_id=? LEFT JOIN exam_attempts at ON at.exam_id=e.id AND at.student_id=?
      WHERE e.kind='online' AND e.center_id=? AND e.grade=? AND (e.class_id IS NULL OR e.class_id=?) ORDER BY e.id DESC`,
    ctx.user.id, ctx.user.id, ctx.user.center_id, s.grade, s.class_id).filter((e) => { if (!e.makeup_students) return true; try { return JSON.parse(e.makeup_students).includes(ctx.user.id); } catch { return false; } });
  });
  function examFor(ctx) {
    const s = studentInfo(ctx.user.id);
    const e = get(`SELECT * FROM exams WHERE id=? AND kind='online' AND center_id=? AND grade=? AND (class_id IS NULL OR class_id=?)`, Number(ctx.params.id), ctx.user.center_id, s.grade, s.class_id);
    if (!e) fail(404, 'آزمون یافت نشد');
    if (e.makeup_students) { let ids = []; try { ids = JSON.parse(e.makeup_students); } catch { ids = []; } if (!ids.includes(ctx.user.id)) fail(404, 'آزمون یافت نشد'); }
    return e;
  }
  const releasedQuestions = (exam,qs) => exam.deadline && Date.now()<Date.parse(exam.deadline)
    ? qs.map(({text,options,subject,image,coefficient})=>({text,options,subject,...(coefficient?{coefficient}:{}),...(image?{image}:{})})) : qs;
  r.post('/api/student/exams/:id/start', S, (ctx) => {
    const e = examFor(ctx);
    if (get('SELECT 1 FROM exam_results WHERE exam_id=? AND student_id=?', e.id, ctx.user.id)) fail(400, 'این آزمون را قبلاً داده‌ای');
    if (Number(e.descriptive) === 1 && get('SELECT 1 FROM exam_text_answers WHERE exam_id=? AND student_id=?', e.id, ctx.user.id)) {
      return { id: e.id, title: e.title, descriptive: true, already: true, questions: JSON.parse(e.questions) };
    }
    if (e.starts_at && Date.now() < new Date(e.starts_at).getTime()) fail(400, 'زمان شروع این آزمون هنوز نرسیده است');
    if (e.deadline && Date.now() > new Date(e.deadline).getTime()) fail(400, 'مهلت شرکت در این آزمون به پایان رسیده است');
    const priorAttempt = get('SELECT started_at FROM exam_attempts WHERE exam_id=? AND student_id=?', e.id, ctx.user.id);
    if (priorAttempt && Number(e.resume_allowed) === 0) fail(400, 'این آزمون یک‌بار آغاز شده و ادامهٔ آن مجاز نیست');
    if (e.starts_at && Number(e.late_entry_min) > 0 && Date.now() > new Date(e.starts_at).getTime() + Number(e.late_entry_min) * 60000) {
      fail(400, 'مهلت ورود به این آزمون گذشته است');
    }
    run('INSERT OR IGNORE INTO exam_attempts (exam_id, student_id, started_at) VALUES (?,?,?)', e.id, ctx.user.id, nowIso());
    const at = get('SELECT started_at FROM exam_attempts WHERE exam_id=? AND student_id=?', e.id, ctx.user.id);
    const rawQs = JSON.parse(e.questions).map((q, idx) => ({ idx, text: q.text, options: q.options, subject: q.subject, ...(q.coefficient?{coefficient:q.coefficient}:{}), ...(q.image ? { image: q.image } : {}) }));
    let order = rawQs.map((q) => q.idx);
    if (e.shuffle_questions && !e.pdf_path && rawQs.length > 1) {
      let seed = (e.id * 9301 + ctx.user.id * 49297) % 233280;
      for (let i = order.length - 1; i > 0; i--) {
        seed = (seed * 9301 + 49297) % 233280;
        const j = seed % (i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    const qs = order.map((idx) => { const { idx: _, ...safe } = rawQs[idx]; return safe; });
    const pdf_url = e.pdf_path ? (String(e.pdf_path).startsWith('/') ? e.pdf_path : `/uploads/${e.pdf_path}`) : null;
    const pdf_urls = (() => {
      try {
        const list = JSON.parse(e.pdf_paths || '[]');
        if (Array.isArray(list) && list.length) return list.map((p) => ({ name: p.name || 'دفترچه', type: p.type, url: String(p.path).startsWith('/') ? p.path : `/uploads/${p.path}` }));
      } catch { /* */ }
      return pdf_url ? [{ name: 'دفترچهٔ آزمون', url: pdf_url }] : [];
    })();
    const draftRow = get('SELECT answers_json FROM exam_drafts WHERE exam_id=? AND student_id=?', e.id, ctx.user.id);
    const draft = draftRow ? (() => { try { return JSON.parse(draftRow.answers_json); } catch { return null; } })() : null;
    return { id: e.id, draft, title: e.title, duration_min: e.duration_min, started_at: at.started_at, server_now: nowIso(), pdf_url, pdf_urls, order, questions: qs, negative_marking: !!e.negative_marking, single_attempt: !!e.single_attempt, resume_allowed: Number(e.resume_allowed) !== 0, late_entry_min: Number(e.late_entry_min) || 0, descriptive: Number(e.descriptive) === 1 };
  });
  // ثبت پاسخ آزمون تشریحی (تصحیح دستی توسط معلم)
  r.post('/api/student/exams/:id/text-submit', S, (ctx) => {
    const e = examFor(ctx);
    if (!e.descriptive) fail(400, 'این آزمون تشریحی نیست');
    if (get('SELECT 1 FROM exam_text_answers WHERE exam_id=? AND student_id=?', e.id, ctx.user.id)) fail(400, 'پاسخ این آزمون قبلاً ثبت شده است');
    const qs = JSON.parse(e.questions);
    const texts = qs.map((_, i) => clampStr(ctx.body?.texts?.[i], 4000) || '');
    if (texts.every((t) => !t)) fail(400, 'پاسخ‌ها خالی هستند');
    run('INSERT INTO exam_text_answers (exam_id, student_id, answers_json) VALUES (?,?,?)', e.id, ctx.user.id, JSON.stringify(texts));
    run('INSERT OR IGNORE INTO exam_attempts (exam_id, student_id, started_at) VALUES (?,?,?)', e.id, ctx.user.id, nowIso());
    run('DELETE FROM exam_absences WHERE exam_id=? AND student_id=?', e.id, ctx.user.id);
    return { ok: true, pending: true, title: e.title, questions: qs.length };
  });

  r.post('/api/student/exams/:id/submit', S, (ctx) => {
    const e = examFor(ctx);
    const at = get('SELECT started_at FROM exam_attempts WHERE exam_id=? AND student_id=?', e.id, ctx.user.id);
    if (!at) fail(400, 'آزمون شروع نشده است');
    if (get('SELECT 1 FROM exam_results WHERE exam_id=? AND student_id=?', e.id, ctx.user.id)) fail(400, 'پاسخ این آزمون قبلاً ثبت شده');
    const startedMs = new Date(at.started_at.includes('T') ? at.started_at : at.started_at.replace(' ', 'T') + 'Z').getTime();
    const expired = Date.now() - startedMs > (e.duration_min * 60 + 30) * 1000;
    if (expired) {
      fail(400, 'مهلت پاسخ‌دهی به آزمون به پایان رسیده است');
    }
    const qs = JSON.parse(e.questions);
    const order = Array.isArray(ctx.body.order) && ctx.body.order.length === qs.length ? ctx.body.order : null;
    const answers = Array(qs.length).fill(null);
    qs.forEach((_, i) => {
      const v = ctx.body.answers?.[i];
      const origIdx = order ? Number(order[i]) : i;
      if (Number.isInteger(origIdx) && origIdx >= 0 && origIdx < qs.length) {
        answers[origIdx] = Number.isInteger(v) && v >= 0 && v <= 3 ? v : null;
      }
    });
    const res = saveExamResult(e, ctx.user.id, answers, 'online');
    return { ...res, expired: false, title: e.title, questions: releasedQuestions(e,qs), answers };
  });
  // ثبت رویداد نظارتی (خروج از تب، چسباندن، …) برای گزارش معلم
  r.post('/api/student/exams/:id/event', S, (ctx) => {
    const e = examFor(ctx);
    const kind = ['blur', 'focus', 'paste', 'copy', 'fullscreen_exit'].includes(ctx.body?.kind) ? ctx.body.kind : null;
    if (!kind) fail(400, 'نوع رویداد نامعتبر است');
    const n = get('SELECT COUNT(*) n FROM exam_events WHERE exam_id=? AND student_id=?', e.id, ctx.user.id).n;
    if (n < 100) run('INSERT INTO exam_events (exam_id, student_id, kind, detail) VALUES (?,?,?,?)', e.id, ctx.user.id, kind, clampStr(ctx.body?.detail, 200) || null);
    return { ok: true, total: Math.min(100, n + 1) };
  });

  r.get('/api/student/results', S, (ctx) => studentResults(ctx.user.id));
  r.get('/api/student/results/:id', S, (ctx) => {
    const row = get('SELECT r.*, e.title, e.kind, e.questions, e.subject, e.deadline, e.report_mode, e.descriptive, e.negative_marking FROM exam_results r JOIN exams e ON e.id=r.exam_id WHERE r.exam_id=? AND r.student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!row) fail(404, 'کارنامه یافت نشد');
    const qs = JSON.parse(row.questions).map((q) => ({ ...q, subject: q.subject || row.subject || 'عمومی' }));
    const answers = JSON.parse(row.answers);
    const rank = get('SELECT COUNT(*)+1 r FROM exam_results WHERE exam_id=? AND percent>?', row.exam_id, row.percent).r;
    const of = get('SELECT COUNT(*) n FROM exam_results WHERE exam_id=?', row.exam_id).n;
    const avg = get('SELECT AVG(percent) a FROM exam_results WHERE exam_id=?', row.exam_id).a;
    const myClass = get('SELECT class_id FROM students WHERE user_id=?', ctx.user.id)?.class_id;
    const classRows = myClass ? all('SELECT r.percent FROM exam_results r JOIN students s ON s.user_id=r.student_id WHERE r.exam_id=? AND s.class_id=?', row.exam_id, myClass) : [];
    const class_avg = classRows.length ? Math.round((classRows.reduce((a, x) => a + (Number(x.percent) || 0), 0) / classRows.length) * 10) / 10 : null;
    const class_rank = classRows.length ? classRows.filter((x) => (Number(x.percent) || 0) > (Number(row.percent) || 0)).length + 1 : null;
    const trend = all('SELECT percent FROM exam_results WHERE student_id=? AND percent IS NOT NULL ORDER BY created_at DESC, rowid DESC LIMIT 6', ctx.user.id).map((x) => Math.round(Number(x.percent) * 10) / 10).reverse();
    return { id: row.exam_id, title: row.title, kind: row.kind, percent: row.percent, correct: row.correct, wrong: row.wrong, blank: row.blank, points: row.points, created_at: row.created_at,
      descriptive: Number(row.descriptive) === 1, negative_marking:!!row.negative_marking,
      rank, of, avg: Math.round(avg * 10) / 10, class_avg, class_rank, class_of: classRows.length, trend, bySubject: Number(row.descriptive) === 1 ? {} : gradeExam(qs, answers,{negativeMarking:!!row.negative_marking}).bySubject, comprehensive:qs.some(q=>q.coefficient!=null), questions: releasedQuestions(row,qs), answers,
      hide_detail: (() => {
        const mode = row.report_mode || 'full';
        if (row.percent == null) return true;
        if (mode === 'score') return true;
        if (mode === 'after_deadline') return !!row.deadline && Date.now() < new Date(row.deadline).getTime();
        return false;
      })() };
  });

  const pomodoroTests = (value) => {
    if (value == null || (typeof value === 'string' && !value.trim())) return null;
    if (!['number', 'string'].includes(typeof value)) fail(400, 'تعداد تست باید عدد صحیح نامنفی باشد');
    const tests = Number(toEnDigits(String(value)));
    if (!Number.isSafeInteger(tests) || tests < 0) fail(400, 'تعداد تست باید عدد صحیح نامنفی باشد');
    return tests;
  };

  // ---------- مطالعه و پومودورو ----------
  r.get('/api/student/study', S, (ctx) => {
    const u = ctx.user, s = studentInfo(u.id), today = ymd();
    const center = centerOf(u.center_id);
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      days.push({ date: d, minutes: get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date=?', u.id, d).m });
    }
    const classSubjects = all('SELECT DISTINCT subject FROM teacher_classes WHERE class_id=? UNION SELECT DISTINCT subject FROM schedule WHERE class_id=?', s.class_id, s.class_id).map((x) => x.subject);
    const subjects = studySubjectsForGrade(s.grade, classSubjects);
    return {
      goal: center.min_daily_study, today: days[6].minutes, days,
      sessions: all('SELECT id, subject, minutes, tests, created_at FROM pomodoros WHERE student_id=? AND date=? ORDER BY id DESC', u.id, today),
      week: studyWeek(u.id, s.class_id), subjects,
    };
  });
  r.post('/api/student/pomodoro', S, (ctx) => {
    const reqMin = ctx.body.minutes == null ? 25 : Math.round(Number(ctx.body.minutes));
    const tests = pomodoroTests(ctx.body.tests);
    const subject = clampStr(ctx.body.subject, 40);
    if (!subject) fail(400, 'درس را انتخاب کن');
    if (reqMin !== 25) fail(400, 'مدت هر پومودورو باید دقیقاً ۲۵ دقیقه باشد');
    const minutes = 25;
    const sessionKey = ctx.body.session_key;
    if (sessionKey != null && (typeof sessionKey !== 'string' || !/^[a-f0-9-]{36}$/.test(sessionKey))) fail(400, 'شناسه پومودورو نامعتبر است');
    const ref = sessionKey ? `pomodoro:${sessionKey}` : null;
    const existing = ref && get('SELECT 1 FROM points WHERE student_id=? AND ref=?', ctx.user.id, ref);
    if (existing) return { ok: true, duplicate: true, today: get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date=?', ctx.user.id, ymd()).m, points: totalPoints(ctx.user.id), points_awarded: 0 };
    const last = get('SELECT created_at FROM pomodoros WHERE student_id=? ORDER BY id DESC LIMIT 1', ctx.user.id);
    if (last && Date.now() - new Date(last.created_at.replace(' ', 'T') + 'Z').getTime() < (minutes - 1) * 60e3) fail(429, 'پومودوروی قبلی تازه ثبت شده است');
    const today = ymd();
    let pointsAwarded = 0;
    tx(() => {
      const before = get('SELECT COALESCE(SUM(amount),0) n FROM points WHERE student_id=?', ctx.user.id).n;
      run('INSERT INTO pomodoros (student_id, subject, minutes, tests, date) VALUES (?,?,?,?,?)', ctx.user.id, subject, minutes, tests, today);
      const pomoPts = getPointRules(ctx.user.center_id).pomodoro;
      if (pomoPts > 0 || ref) addPoints(ctx.user.id, pomoPts, 'ساعت مطالعه', `یک پومودوروی ${minutes} دقیقه‌ای ${subject}`, ref);
      syncStudyPoints(ctx.user.id, today);
      pointsAwarded = get('SELECT COALESCE(SUM(amount),0) n FROM points WHERE student_id=?', ctx.user.id).n - before;
    });
    return { ok: true, today: get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date=?', ctx.user.id, today).m, points: totalPoints(ctx.user.id), points_awarded: pointsAwarded };
  });

  r.put('/api/student/pomodoro/:id/tests', S, (ctx) => {
    const tests = pomodoroTests(ctx.body.tests);
    const session = get('SELECT id FROM pomodoros WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!session) fail(404, 'جلسه مطالعه یافت نشد');
    run('UPDATE pomodoros SET tests=? WHERE id=? AND student_id=?', tests, session.id, ctx.user.id);
    return { ok: true, tests };
  });

  // ---------- گزارش دستی مطالعه روزانه به مشاور ----------
  r.get('/api/student/study-reports', S, (ctx) => {
    const rows = all('SELECT id, report_date, items_json, total_minutes, note, updated_at FROM study_reports WHERE student_id=? ORDER BY report_date DESC, id DESC LIMIT 30', ctx.user.id);
    return rows.map((x) => {
      let items = [];
      try { items = JSON.parse(x.items_json || '[]'); } catch {}
      return { id: x.id, report_date: x.report_date, items: Array.isArray(items) ? items : [], total_minutes: x.total_minutes, note: x.note || '', updated_at: x.updated_at };
    });
  });

  r.post('/api/student/study-reports', S, (ctx) => {
    const today = ymd();
    const minAllowedDate = addDays(today, -2);
    const reportDate = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.body.report_date || '')) ? String(ctx.body.report_date) : today;
    if (reportDate > today) fail(400, 'تاریخ گزارش نمی‌تواند در آینده باشد');
    if (reportDate < minAllowedDate) fail(400, 'ثبت گزارش مطالعه فقط برای امروز و حداکثر ۲ روز گذشته مجاز است');
    const rawItems = Array.isArray(ctx.body.items) ? ctx.body.items : [];
    const items = [];
    let totalMinutes = 0;
    for (const it of rawItems.slice(0, 30)) {
      const subject = clampStr(it?.subject || '', 60);
      const minutes = Math.round(Number(it?.minutes || 0));
      const tests = Math.max(0, Math.round(Number(it?.tests || 0)));
      const note = clampStr(it?.note || '', 200);
      if (!subject) continue;
      if (!(minutes >= 1 && minutes <= 720)) fail(400, `مدت مطالعه درس «${subject}» باید بین ۱ تا ۷۲۰ دقیقه باشد`);
      totalMinutes += minutes;
      items.push({ subject, minutes, tests, note });
    }
    if (!items.length) fail(400, 'حداقل یک درس با مدت مطالعه وارد کنید');
    if (totalMinutes > 1440) fail(400, 'مجموع مطالعه یک روز نمی‌تواند بیشتر از ۱۴۴۰ دقیقه باشد');
    const note = clampStr(ctx.body.note || '', 1000);
    let credit;
    tx(() => {
      run(
        `INSERT INTO study_reports (center_id, student_id, report_date, items_json, total_minutes, note, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(student_id, report_date) DO UPDATE SET
           items_json = excluded.items_json,
           total_minutes = excluded.total_minutes,
           note = excluded.note,
           updated_at = datetime('now')`,
        ctx.user.center_id, ctx.user.id, reportDate, JSON.stringify(items), totalMinutes, note
      );
      credit = syncStudyPoints(ctx.user.id, reportDate);
    });
    const saved = get('SELECT id, report_date, items_json, total_minutes, note, updated_at FROM study_reports WHERE student_id=? AND report_date=?', ctx.user.id, reportDate);
    return { ok: true, report: { ...saved, items }, points_awarded: credit.topup, daily_study_points: credit.daily_points, points_total: totalPoints(ctx.user.id) };
  });

  r.del('/api/student/study-reports/:id', S, (ctx) => {
    const row = get('SELECT id, report_date FROM study_reports WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!row) fail(404, 'گزارش یافت نشد');
    tx(() => {
      run('DELETE FROM study_reports WHERE id=?', row.id);
      syncStudyPoints(ctx.user.id, row.report_date);
    });
    return { ok: true };
  });

  // ---------- پروفایل ----------
  r.get('/api/student/profile', S, (ctx) => {
    const u = ctx.user, s = studentInfo(u.id);
    const ledger = all('SELECT amount, category, reason, created_at FROM points WHERE student_id=? ORDER BY id DESC', u.id);
    const schedule = all(`SELECT sc.weekday, sc.start, sc.end, sc.subject, sc.room, sc.kind, t.full_name teacher FROM schedule sc LEFT JOIN users t ON t.id=sc.teacher_id WHERE sc.class_id=? ORDER BY sc.weekday, sc.start`, s.class_id);
    const materials = all('SELECT id, title, kind, subject, url, size_kb, created_at FROM materials WHERE center_id=? AND (grade IS NULL OR grade=?) AND (class_id IS NULL OR class_id=?) ORDER BY id DESC', u.center_id, s.grade, s.class_id || 0);
    const purchased = all('SELECT items, created_at, tracking_code FROM orders WHERE user_id=? ORDER BY id DESC', u.id).flatMap((o) => JSON.parse(o.items).map((i) => ({ ...i, tracking_code: o.tracking_code })));
    const sum = (f) => ledger.filter(f).reduce((a, x) => a + x.amount, 0);
    return {
      info: { full_name: u.full_name, national_code: u.national_code, username: u.username || '', gender: u.gender, parent_phone: s.parent_phone || '', school: s.school, grade: s.grade, class_name: s.class_name, birth_date: s.birth_date, avatar: s.avatar, address: s.address || '', father_name: s.father_name || '', mother_name: s.mother_name || '', phone: s.parent_phone || '', phone2: s.phone2 || '' },
      ledger, positive: sum((x) => x.amount > 0), negative: sum((x) => x.amount < 0), schedule, materials, purchased,
    };
  });
  // تکمیل اختیاری اطلاعات پروفایل: هر فیلدی که فرستاده و پر باشد ذخیره می‌شود؛ خالی‌ها دست‌نخورده می‌مانند
  r.put('/api/student/info', { ...S, allowLocked: true }, (ctx) => {
    const b = ctx.body, uSet = [], uVals = [], set = [], vals = [];
    let usernameChanged = null;
    if (b.gender === 'm' || b.gender === 'f') { uSet.push('gender=?'); uVals.push(b.gender); }
    if (String(b.full_name ?? '').trim()) {
      const v = clampStr(b.full_name, 80);
      if (v.length < 2) fail(400, 'نام و نام خانوادگی را کامل وارد کنید');
      uSet.push('full_name=?'); uVals.push(v);
    }
    if (String(b.national_code ?? '').trim()) {
      const nc = normalizeNationalCode(b.national_code);
      if (!isValidNationalCode(nc)) fail(400, 'کد ملی ۱۰ رقمی معتبر نیست');
      if (get("SELECT id FROM users WHERE role='student' AND national_code=? AND id<>?", nc, ctx.user.id)) fail(400, 'این کد ملی قبلاً ثبت شده است');
      uSet.push('national_code=?'); uVals.push(nc);
    }
    if (String(b.username ?? '').trim()) {
      const un = toEnDigits(clampStr(b.username, 40)).trim().toLowerCase();
      if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(un)) fail(400, 'نام کاربری باید ۳ تا ۴۰ حرف انگلیسی/عدد باشد');
      if (get("SELECT id FROM users WHERE role='student' AND (username=? OR national_code=?) AND id<>?", un, un, ctx.user.id)) fail(400, 'این نام کاربری قبلاً استفاده شده است');
      uSet.push('username=?'); uVals.push(un); usernameChanged = un;
    }
    const text = (key, col, max, label) => { const v = clampStr(b[key], max); if (String(b[key] ?? '').trim()) { if (v.length < 2) fail(400, `${label} را کامل وارد کنید`); set.push(`${col}=?`); vals.push(v); } };
    text('school', 'school', 100, 'نام مدرسه'); text('address', 'address', 300, 'نشانی'); text('father_name', 'father_name', 80, 'نام پدر'); text('mother_name', 'mother_name', 80, 'نام مادر');
    if (String(b.birth_date ?? '').trim()) { let birth; try { birth = parseBirthDate(b.birth_date); } catch (e) { fail(400, e.message); } set.push('birth_date=?'); vals.push(birth); }
    for (const [key, col] of [['phone', 'parent_phone'], ['phone2', 'phone2']]) {
      if (!String(b[key] ?? '').trim()) continue;
      const p = normalizeIranianMobile(b[key]);
      if (!p) fail(400, 'شمارهٔ تماس باید ۱۱ رقم و با ۰۹ شروع شود');
      set.push(`${col}=?`); vals.push(p);
    }
    if (!uSet.length && !set.length) fail(400, 'چیزی برای ذخیره نیست');
    tx(() => {
      if (uSet.length) run(`UPDATE users SET ${uSet.join(', ')} WHERE id=?`, ...uVals, ctx.user.id);
      if (set.length) run(`UPDATE students SET ${set.join(', ')} WHERE user_id=?`, ...vals, ctx.user.id);
    });
    if (usernameChanged) recordStudentCredentials(ctx.user.id, usernameChanged, null, ctx.user.id);
    return { ok: true };
  });
  r.get('/api/student/payment', { ...S, allowLocked: true }, (ctx) => {
    const c = centerOf(ctx.user.center_id);
    return { ...feeStatus(ctx.user.id), card_number: c.card_number, card_holder: c.card_holder };
  });
  r.post('/api/student/payment', { ...S, allowLocked: true }, (ctx) => {
    if (ctx.body.invoice_id) {
      const invoiceId = Number(ctx.body.invoice_id);
      const inv = get('SELECT id, amount, paid, status FROM fee_invoices WHERE id=? AND student_id=?', invoiceId, ctx.user.id);
      if (!inv) fail(404, 'فاکتور یافت نشد یا متعلق به شما نیست');
      if (inv.status === 'paid' || (inv.paid && inv.paid >= inv.amount)) fail(400, 'این فاکتور قبلاً تسویه شده است');

      const pendingPay = get("SELECT 1 FROM payments WHERE invoice_id=? AND status='pending'", inv.id);
      if (pendingPay) fail(400, 'رسید قبلی این فاکتور در انتظار تأیید است');

      if (!ctx.body.file) fail(400, 'تصویر رسید را بارگذاری کنید');
      const file = saveUpload(ctx.body.file, 6);
      const remaining = Math.max(0, inv.amount - (inv.paid || 0));
      const payAmount = Number(ctx.body.amount) > 0 ? Math.min(Number(ctx.body.amount), remaining) : remaining;

      run("INSERT INTO payments (student_id, amount, receipt_path, invoice_id, fee_type, status) VALUES (?,?,?,?,?,'pending')",
        ctx.user.id, payAmount, file, inv.id, 'invoice');

      return { ok: true, invoice_id: inv.id, amount: payAmount, status: 'pending' };
    }

    const fs_ = feeStatus(ctx.user.id);
    if (!fs_.debt_period && fs_.status === 'paid') fail(400, 'حق عضویت شما قبلاً تأیید شده است');
    if (fs_.pending_debt_receipt || (!fs_.debt_period && fs_.status === 'pending')) fail(400, 'رسید قبلی شما در انتظار تأیید است');
    if (!ctx.body.file) fail(400, 'تصویر رسید را بارگذاری کنید');
    const file = saveUpload(ctx.body.file, 6);
    run('INSERT INTO payments (student_id, amount, system_fee, receipt_path, fee_type, period) VALUES (?,?,?,?,?,?)', ctx.user.id, fs_.total, fs_.system_fee, file, 'tuition', fs_.debt_period || null);
    return { ok: true };
  });

  // ---------- مسیر یادگیری ----------
  r.get('/api/student/learning-path', S, (ctx) => ensureLearningPath(ctx.user.id));
  r.put('/api/student/learning-path/:step', S, (ctx) => {
    const lp = ensureLearningPath(ctx.user.id);
    const st = lp.steps.find((x) => x.id === Number(ctx.params.step));
    if (!st) fail(404, 'گام یافت نشد');
    st.done = !!ctx.body.done;
    run('UPDATE learning_paths SET steps=? WHERE student_id=?', JSON.stringify(lp.steps), ctx.user.id);
    const lpPts = getPointRules(ctx.user.center_id).learning_path_step;
    if (st.done && lpPts > 0) addPoints(ctx.user.id, lpPts, 'فعالیت', `انجام گام «${st.title}» در مسیر یادگیری`, `lp:${lp.updated_at}:${st.id}`);
    return { ok: true };
  });

  // ---------- بازی و داستان ----------
  r.post('/api/student/game', S, (ctx) => {
    const game = ['math-rush', 'story'].includes(ctx.body.game) ? ctx.body.game : null;
    if (!game) fail(400, 'بازی نامعتبر');
    const score = Math.max(0, Math.min(100000, Math.round(Number(ctx.body.score) || 0)));
    run('INSERT INTO game_scores (student_id, game, score) VALUES (?,?,?)', ctx.user.id, game, score);
    let reward = 0;
    const rlGame = getPointRules(ctx.user.center_id);
    if (game === 'math-rush' && score >= 50 && rlGame.game_math_rush > 0 && addPoints(ctx.user.id, rlGame.game_math_rush, 'فعالیت', 'بازی درسی «مسابقه ذهن سریع»', `game:${ymd()}`)) reward = rlGame.game_math_rush;
    if (game === 'story' && score > 0 && rlGame.game_story > 0 && addPoints(ctx.user.id, rlGame.game_story, 'فعالیت', 'پایان داستان تعاملی «راز رصدخانه»', 'story:done')) reward = rlGame.game_story;
    const best = get('SELECT MAX(score) b FROM game_scores WHERE student_id=? AND game=?', ctx.user.id, game).b;
    return { ok: true, reward, best };
  });

  // ---------- آزمون‌های خودسنجی هوشمند (Option 1) ----------
  r.post('/api/student/self-exams', S, (ctx) => {
    const s = studentInfo(ctx.user.id);
    const count = Math.max(3, Math.min(30, Number(ctx.body.count || ctx.body.question_count) || 5));
    const duration = Math.max(5, Math.min(60, Number(ctx.body.duration_minutes) || Math.round(count * 2)));
    const subject = clampStr(ctx.body.subject, 50) || 'عمومی';
    const negative = ctx.body.negative_marking ? 1 : 0;

    const questions = buildSelfExamQuestions({ subject, count, grade: s.grade });
    const title = clampStr(ctx.body.title, 100) || `خودسنجی هوشمند (${subject})`;

    const res = run(`
      INSERT INTO self_exams (student_id, title, subject, duration_minutes, question_count, negative_marking, questions_json, status)
      VALUES (?,?,?,?,?,?,?, 'started')
    `, ctx.user.id, title, subject, duration, questions.length, negative, JSON.stringify(questions));

    return {
      id: res.lastInsertRowid,
      title,
      subject,
      duration_minutes: duration,
      question_count: questions.length,
      negative_marking: !!negative,
      questions: sanitizeQuestionsForStudent(questions),
      created_at: nowIso()
    };
  });

  r.get('/api/student/self-exams', S, (ctx) => {
    return all(`
      SELECT id, title, subject, duration_minutes, question_count, negative_marking,
             score, percentage, correct_count, wrong_count, blank_count, points_awarded,
             status, created_at, finished_at
      FROM self_exams WHERE student_id=? ORDER BY id DESC
    `, ctx.user.id).map((r) => ({
      ...r,
      negative_marking: !!r.negative_marking
    }));
  });

  r.get('/api/student/self-exams/:id', S, (ctx) => {
    const exam = get('SELECT * FROM self_exams WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!exam) fail(404, 'آزمون خودسنجی یافت نشد');
    const questions = JSON.parse(exam.questions_json || '[]');
    const answers = exam.answers_json ? JSON.parse(exam.answers_json) : null;

    if (exam.status === 'completed') {
      const evaluation = evaluateSelfExam(questions, answers || {}, exam.negative_marking === 1);
      return {
        ...exam,
        negative_marking: !!exam.negative_marking,
        questions,
        answers,
        evaluation
      };
    }

    return {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      duration_minutes: exam.duration_minutes,
      question_count: exam.question_count,
      negative_marking: !!exam.negative_marking,
      status: exam.status,
      created_at: exam.created_at,
      questions: sanitizeQuestionsForStudent(questions)
    };
  });

  r.post('/api/student/self-exams/:id/submit', S, (ctx) => {
    const exam = get('SELECT * FROM self_exams WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!exam) fail(404, 'آزمون خودسنجی یافت نشد');
    if (exam.status === 'completed') fail(409, 'پاسخ‌های این آزمون خودسنجی قبلاً ثبت شده است');

    const questions = JSON.parse(exam.questions_json || '[]');
    const answers = (typeof ctx.body.answers === 'object' && ctx.body.answers !== null) ? ctx.body.answers : {};
    const evalResult = evaluateSelfExam(questions, answers, exam.negative_marking === 1);

    // امتیاز آزمون‌های خودسنجی فعلاً غیرفعال است
    evalResult.pointsAwarded = 0;

    tx(() => {
      run(`
        UPDATE self_exams SET
          status = 'completed',
          answers_json = ?,
          score = ?,
          percentage = ?,
          correct_count = ?,
          wrong_count = ?,
          blank_count = ?,
          points_awarded = ?,
          finished_at = datetime('now')
        WHERE id = ?
      `, JSON.stringify(answers), evalResult.score, evalResult.percentage, evalResult.correctCount,
         evalResult.wrongCount, evalResult.blankCount, evalResult.pointsAwarded, exam.id);

    });

    return {
      ok: true,
      exam_id: exam.id,
      ...evalResult
    };
  });

  // ---------- نقشه راه گرافیکی سطوح رشد (Option 5) ----------
  r.get('/api/student/roadmap', S, (ctx) => {
    const total = totalPoints(ctx.user.id);
    const curLevel = studentLevel(ctx.user.id, total);
    const badges = [
      { id: 'first_step', title: 'گام نخست', desc: 'اولین مطالعه ثبت‌شده', unlocked: total >= 10, icon: '🎯' },
      { id: 'consistency', title: 'مداومت در یادگیری', desc: 'رسیدن به سطح نهال', unlocked: curLevel.index >= 2, icon: '🌱' },
      { id: 'sharp_mind', title: 'ذهن پویا', desc: 'رسیدن به سطح شکوفه', unlocked: curLevel.index >= 3, icon: '💡' },
      { id: 'scholar', title: 'پژوهشگر جوان', desc: 'رسیدن به سطح درخت', unlocked: curLevel.index >= 4, icon: '📚' },
      { id: 'shining_star', title: 'ستاره برتر کانون', desc: 'رسیدن به سطح ستاره', unlocked: curLevel.index >= 5, icon: '⭐' },
      { id: 'meteor', title: 'شهاب پرفروغ', desc: 'رسیدن به سطح شهاب', unlocked: curLevel.index >= 6, icon: '☄️' },
      { id: 'galaxy', title: 'قهرمان کهکشان', desc: 'رسیدن به سطح کهکشان', unlocked: curLevel.index >= 7, icon: '🌌' },
      { id: 'elite', title: 'نخبه کشوری', desc: 'بالاترین تراز و سطح نخبگی کانون', unlocked: curLevel.index >= 8, icon: '🏆' }
    ];

    const milestones = LEVELS.map((l, idx) => ({
      level: idx + 1,
      name: l.name,
      min_points: l.min,
      icon: l.icon,
      min_active_days: l.min_active_days || 0,
      days_remaining: Math.max(0, (l.min_active_days || 0) - curLevel.active_days),
      is_unlocked: curLevel.index >= idx + 1,
      is_current: curLevel.index === idx + 1,
      privilege: idx === 0 ? 'ورود به باشگاه دانش‌آموزی' :
                 idx === 1 ? 'نشان ویژه دانش‌آموز کوشا' :
                 idx === 2 ? 'دسترسی کامل به بانک تست‌های تیزهوشان' :
                 idx === 3 ? 'کد تخفیف خرید کتاب‌های کمک‌آموزشی' :
                 idx === 4 ? 'جلسه مشاوره فردی رایگان' :
                 idx === 5 ? 'عضویت در تالار نخبگان کانون' :
                 idx === 6 ? 'تقدیرنامه رسمی و لوح افتخار' : 'مدال طلایی و حمایت تحصیلی ویژه کانون'
    }));

    return {
      current_points: total,
      level: curLevel,
      milestones,
      badges
    };
  });

  // ---------- ثبت نمرات مستمر دستی کلاسی (Option 8) ----------
  r.get('/api/student/manual-scores', S, (ctx) => {
    return all(`
      SELECT m.id, m.subject, m.title, m.score, m.created_at, u.full_name teacher_name, c.name class_name
      FROM manual_scores m
      JOIN users u ON u.id=m.teacher_id
      LEFT JOIN classes c ON c.id=m.class_id
      WHERE m.student_id=? ORDER BY m.id DESC
    `, ctx.user.id);
  });

  // ---------- فاکتورهای بدهی دوره‌ای (Option 10) ----------
  r.get('/api/student/invoices', S, (ctx) => {
    return all(`
      SELECT i.id, i.id invoice_id, i.fee_type, i.period, i.amount, i.paid, i.status, i.created_at,
             COALESCE((SELECT SUM(amount) FROM payments p WHERE p.invoice_id=i.id AND p.status='approved'), 0) paid_calc
      FROM fee_invoices i
      WHERE i.student_id=? ORDER BY i.id DESC
    `, ctx.user.id).map((r) => {
      const paid = r.paid ?? r.paid_calc ?? 0;
      const remaining = Math.max(0, r.amount - paid);
      const status = paid >= r.amount ? 'paid' : (paid > 0 ? 'partial' : 'issued');
      return {
        id: r.id,
        invoice_id: r.id,
        fee_type: r.fee_type,
        period: r.period,
        amount: r.amount,
        paid,
        remaining,
        status,
        created_at: r.created_at
      };
    });
  });

  // ---------- استودیوی هوش دانش‌آموز (دانلود PDF مبحثی + آزمون استخراج‌شده از کتاب + کارنامه دقیق) ----------
  r.get('/api/student/hoosh/books', S, (ctx) => {
    return all('SELECT * FROM exam_books WHERE center_id=? OR center_id IS NULL ORDER BY is_custom ASC, id ASC', ctx.user.center_id);
  });

  r.get('/api/student/hoosh/books/:id/topics', S, (ctx) => {
    const id = String(ctx.params.id || '');
    const book = get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', id, ctx.user.center_id);
    if (!book) fail(404, 'کتاب آزمون یافت نشد');
    return loadHooshTopics(id);
  });

  r.get('/api/student/hoosh/books/:id/pages/:n', S, async (ctx) => {
    const id = String(ctx.params.id || '');
    const book = get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', id, ctx.user.center_id);
    if (!book) fail(404, 'کتاب آزمون یافت نشد');
    const n = Number(ctx.params.n);
    const maxPages = Math.max(book.pages_count || 0, id === 'hoosh_6' ? 706 : (id === 'hoosh_8_9' ? 722 : 0));
    if (!Number.isInteger(n) || n < 1 || (maxPages && n > maxPages)) {
      fail(400, 'شماره صفحه نامعتبر است');
    }
    const pageFile = resolveBookPage(id, n);
    if (!pageFile) fail(404, 'صفحه مورد نظر یافت نشد');
    ctx.handled = true;
    return await serveFile(ctx.req, ctx.res, pageFile, { priv: true });
  });

  function resolveHooshSelection(bookId, topicIdsRaw, chapterIdRaw) {
    const allTopics = loadHooshTopics(bookId);
    if (!allTopics.length) fail(404, 'مباحث این کتاب یافت نشد');
    const topicIds = String(topicIdsRaw || '').split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0);
    const chId = Number(chapterIdRaw) || 0;
    let picked = [];
    if (topicIds.length) picked = allTopics.filter((t) => topicIds.includes(Number(t.id)));
    else if (chId) picked = allTopics.filter((t) => Number(t.chapterId) === chId);
    if (!picked.length) picked = allTopics.slice(0, 3);
    const pages = [];
    for (const t of picked) {
      const s = Number(t.pdfStartPage || t.bookStartPage || 1);
      const e = Number(t.pdfEndPage || t.bookEndPage || s);
      for (let p = s; p <= e && pages.length < 60; p++) {
        if (!pages.includes(p)) pages.push(p);
      }
    }
    return { picked, pages };
  }

  r.get('/api/student/hoosh/download-pdf', S, async (ctx) => {
    const bookId = String(ctx.query.book_id || 'hoosh_6');
    const book = get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', bookId, ctx.user.center_id);
    if (!book) fail(404, 'کتاب یافت نشد');
    const { picked, pages } = resolveHooshSelection(bookId, ctx.query.topic_ids, ctx.query.chapter_id);
    const pdfBuf = await buildHooshPdfForPages({ bookId, pages });
    const safeTitle = (picked[0]?.title || bookId).replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 40);
    ctx.handled = true;
    ctx.res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="hoosh-${bookId}.pdf"; filename*=UTF-8''${encodeURIComponent(safeTitle)}.pdf`,
      'Content-Length': pdfBuf.length,
    });
    ctx.res.end(pdfBuf);
  });

  r.get('/api/student/hoosh/attempts', S, (ctx) => {
    return all(`SELECT id, book_id, title, scope_label, correct_count, wrong_count, blank_count, total_questions, percent, elapsed_seconds, created_at
      FROM hoosh_attempts WHERE student_id=? ORDER BY id DESC LIMIT 30`, ctx.user.id);
  });

  r.post('/api/student/hoosh/exams/build', S, (ctx) => {
    const b = ctx.body || {};
    const bookId = String(b.book_id || 'hoosh_6');
    const book = get('SELECT * FROM exam_books WHERE id=? AND (center_id=? OR center_id IS NULL)', bookId, ctx.user.center_id);
    if (!book) fail(404, 'کتاب یافت نشد');
    const topicIds = Array.isArray(b.topic_ids) ? b.topic_ids.join(',') : b.topic_ids;
    const { picked } = resolveHooshSelection(bookId, topicIds, b.chapter_id);
    const count = Math.max(5, Math.min(30, Number(b.count || 10)));
    const questions = generateHooshQuestions({ bookId, topics: picked, count });
    if (!questions.length) fail(400, 'برای این مبحث فعلاً کلید پاسخ ثبت نشده است؛ مبحث دیگری انتخاب کنید');
    const scopeLabel = picked.length === 1
      ? `${picked[0].chapterTitle} · ${picked[0].title}`
      : `${picked[0]?.chapterTitle || 'چند مبحث'} (${picked.length} مبحث)`;
    const title = clampStr(b.title, 120) || `آزمون استودیوی هوش — ${picked[0]?.title || book.title}`;
    const info = run(`INSERT INTO hoosh_attempts (student_id, center_id, book_id, title, scope_label, questions_json, total_questions)
      VALUES (?,?,?,?,?,?,?)`, ctx.user.id, ctx.user.center_id, bookId, title, scopeLabel, JSON.stringify(questions), questions.length);
    return { ok: true, id: Number(info.lastInsertRowid) };
  });

  r.get('/api/student/hoosh/attempts/:id', S, (ctx) => {
    const row = get('SELECT * FROM hoosh_attempts WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!row) fail(404, 'آزمون یافت نشد');
    const questions = JSON.parse(row.questions_json || '[]');
    const answers = JSON.parse(row.answers_json || '{}');
    const submitted = row.correct_count + row.wrong_count + row.blank_count > 0;
    if (!submitted) {
      return {
        id: row.id,
        book_id: row.book_id,
        title: row.title,
        scope_label: row.scope_label,
        total_questions: row.total_questions,
        submitted: false,
        questions: questions.map(({ answer, explanation, ...safe }) => safe),
      };
    }
    const byTopic = new Map();
    const items = questions.map((q) => {
      const given = answers[q.id];
      const hasAns = given !== undefined && given !== null && given !== '';
      const isCorr = hasAns && Number(given) === Number(q.answer);
      const status = !hasAns ? 'blank' : (isCorr ? 'correct' : 'wrong');
      const tk = q.topicTitle || 'مبحث';
      const stat = byTopic.get(tk) || {
        label: tk,
        correct: 0,
        wrong: 0,
        blank: 0,
        total: 0,
        bookStartPage: q.bookPage,
        bookEndPage: q.bookPage,
      };
      stat.total++;
      stat[status]++;
      if (q.bookPage) {
        stat.bookStartPage = Math.min(stat.bookStartPage || q.bookPage, q.bookPage);
        stat.bookEndPage = Math.max(stat.bookEndPage || q.bookPage, q.bookPage);
      }
      byTopic.set(tk, stat);
      return { ...q, student_answer: hasAns ? Number(given) : null, status };
    });
    const byTopicList = [...byTopic.values()].map((s) => ({
      ...s,
      net_percent: Math.max(0, Math.round(((s.correct * 3 - s.wrong) / ((s.total || 1) * 3)) * 1000) / 10),
      raw_percent: Math.round((s.correct / (s.total || 1)) * 1000) / 10,
    }));
    const rawPercent = Math.round((row.correct_count / (row.total_questions || 1)) * 1000) / 10;
    const estTraz = Math.round(4500 + (row.percent / 100) * 3500);
    return {
      id: row.id,
      book_id: row.book_id,
      title: row.title,
      scope_label: row.scope_label,
      submitted: true,
      percent: row.percent,
      raw_percent: rawPercent,
      estimated_traz: estTraz,
      correct_count: row.correct_count,
      wrong_count: row.wrong_count,
      blank_count: row.blank_count,
      total_questions: row.total_questions,
      elapsed_seconds: row.elapsed_seconds,
      created_at: row.created_at,
      by_topic: byTopicList,
      items,
    };
  });

  r.get('/api/student/hoosh/mastery', S, (ctx) => {
    const rows = all(
      'SELECT book_id, questions_json, answers_json FROM hoosh_attempts WHERE student_id=? AND (correct_count + wrong_count + blank_count) > 0 ORDER BY id DESC LIMIT 40',
      ctx.user.id
    );
    const byTopic = new Map();
    const mistakeIds = new Set();
    for (const r of rows) {
      const qs = JSON.parse(r.questions_json || '[]');
      const ans = JSON.parse(r.answers_json || '{}');
      for (const q of qs) {
        const g = ans[q.id];
        const has = g !== undefined && g !== null && g !== '';
        const ok = has && Number(g) === Number(q.answer);
        if (!ok) mistakeIds.add(q.id);
        const key = q.topicTitle || 'مبحث هوش';
        const st = byTopic.get(key) || { label: key, book_id: r.book_id, total: 0, correct: 0, wrong: 0, blank: 0 };
        st.total++;
        if (!has) st.blank++;
        else if (ok) st.correct++;
        else st.wrong++;
        byTopic.set(key, st);
      }
    }
    const topics = [...byTopic.values()].map((t) => ({
      ...t,
      percent: t.total ? Math.round((t.correct / t.total) * 100) : 0,
    })).sort((a, b) => a.percent - b.percent || b.total - a.total);
    return { topics, mistakes_count: mistakeIds.size };
  });

  r.post('/api/student/hoosh/exams/retry-mistakes', S, (ctx) => {
    const aid = Number(ctx.body?.attempt_id || 0);
    const rows = aid
      ? all('SELECT * FROM hoosh_attempts WHERE id=? AND student_id=?', aid, ctx.user.id)
      : all('SELECT * FROM hoosh_attempts WHERE student_id=? AND (correct_count + wrong_count + blank_count) > 0 ORDER BY id DESC LIMIT 20', ctx.user.id);
    const picked = [];
    const seen = new Set();
    let bookId = rows[0]?.book_id || 'hoosh_6';
    for (const r of rows) {
      const qs = JSON.parse(r.questions_json || '[]');
      const ans = JSON.parse(r.answers_json || '{}');
      for (const q of qs) {
        if (seen.has(q.id)) continue;
        const g = ans[q.id];
        const has = g !== undefined && g !== null && g !== '';
        if (!has || Number(g) !== Number(q.answer)) {
          seen.add(q.id);
          picked.push(q);
          bookId = r.book_id || bookId;
          if (picked.length >= 20) break;
        }
      }
      if (picked.length >= 20) break;
    }
    if (!picked.length) fail(400, 'سؤال غلط یا نزده‌ای برای تمرین مجدد وجود ندارد');
    picked.sort((a, b) => (Number(a.pdfPage || 0) - Number(b.pdfPage || 0)) || (Number(a.qNum || 0) - Number(b.qNum || 0)));
    const title = aid ? 'تمرین مجدد غلط‌ها و نزده‌های آزمون' : 'بانک اشتباهات استودیوی هوش';
    const info = run(`INSERT INTO hoosh_attempts (student_id, center_id, book_id, title, scope_label, questions_json, total_questions)
      VALUES (?,?,?,?,?,?,?)`, ctx.user.id, ctx.user.center_id, bookId, title, `مرور ${picked.length} سؤال غلط و نزده`, JSON.stringify(picked), picked.length);
    return { ok: true, id: Number(info.lastInsertRowid) };
  });

  r.post('/api/student/hoosh/attempts/:id/submit', S, (ctx) => {
    const row = get('SELECT * FROM hoosh_attempts WHERE id=? AND student_id=?', Number(ctx.params.id), ctx.user.id);
    if (!row) fail(404, 'آزمون یافت نشد');
    const wasSubmitted = (row.correct_count + row.wrong_count + row.blank_count) > 0;
    const questions = JSON.parse(row.questions_json || '[]');
    const answers = ctx.body?.answers || {};
    const elapsed = Math.max(0, Math.round(Number(ctx.body?.elapsed_seconds || 0)));
    let correct = 0, wrong = 0, blank = 0;
    for (const q of questions) {
      const g = answers[q.id];
      if (g === undefined || g === null || g === '') blank++;
      else if (Number(g) === Number(q.answer)) correct++;
      else wrong++;
    }
    const total = questions.length || 1;
    const percent = Math.max(0, Math.round(((correct * 3 - wrong) / (total * 3)) * 1000) / 10);
    run(`UPDATE hoosh_attempts SET answers_json=?, correct_count=?, wrong_count=?, blank_count=?, percent=?, elapsed_seconds=? WHERE id=?`,
      JSON.stringify(answers), correct, wrong, blank, percent, elapsed, row.id);

    // امتیاز رشد محدود برای تشویق تمرین در استودیوی هوش (حداکثر ۲ آزمون در روز، هر بار ۲ یا ۳ امتیاز)
    let awardedPoints = 0;
    if (!wasSubmitted && (correct + wrong) >= 3) {
      const todayCnt = get("SELECT COUNT(*) c FROM points WHERE student_id=? AND category='hoosh' AND date(created_at)=date('now')", ctx.user.id)?.c || 0;
      if (todayCnt < 2) {
        awardedPoints = percent >= 40 ? 3 : 2;
        run("INSERT INTO points (student_id, amount, category, reason) VALUES (?, ?, 'hoosh', ?)",
          ctx.user.id, awardedPoints, `تمرین استودیوی هوش (${row.title})`);
      }
    }
    return { ok: true, id: row.id, percent, correct, wrong, blank, awarded_points: awardedPoints };
  });
}
