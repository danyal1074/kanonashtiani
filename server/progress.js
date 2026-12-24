// موتور تحلیل توصیفی پیشرفت دانش‌آموز — مشترک بین پنل مشاور، معلم، مدیر و دانش‌آموز
import { all, get } from './db.js';
import { addDays, weekStart, ymd } from './util.js';

const FA = '۰۱۲۳۴۵۶۷۸۹';
const fa = (n) => String(Math.round(Number(n) || 0)).replace(/\d/g, (d) => FA[+d]);
const pct = (v) => (v == null ? '—' : `${fa(v)}٪`);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dirWord = (delta) => (delta >= 6 ? 'صعودی' : delta <= -6 ? 'نزولی' : 'نسبتاً پایدار');

function parseJson(v, fallback) {
  try { const x = JSON.parse(v || ''); return x ?? fallback; } catch { return fallback; }
}

export function progressAnalysis(centerId, studentId) {
  const student = get(`SELECT u.id, u.full_name, u.gender, s.grade, s.class_id, c.name class_name, s.school
    FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
    WHERE u.id=? AND u.center_id=? AND u.role='student'`, studentId, centerId);
  if (!student) return null;

  const today = ymd();
  const from30 = addDays(today, -29);
  const week = weekStart();
  const prevWeek = addDays(week, -7);

  // ---- آزمون‌ها ----
  const examRows = all(`SELECT e.id, e.title, e.subject, e.questions, e.created_at, r.answers, r.percent, r.correct, r.wrong, r.blank
    FROM exam_results r JOIN exams e ON e.id=r.exam_id
    WHERE r.student_id=? AND r.percent IS NOT NULL ORDER BY r.created_at DESC LIMIT 10`, student.id);
  const exams = examRows.map((r) => ({ id: r.id, title: r.title, date: r.created_at, percent: Math.round(Number(r.percent)), correct: r.correct, wrong: r.wrong, blank: r.blank }));
  const examAvg = exams.length ? exams.reduce((a, x) => a + x.percent, 0) / exams.length : null;
  const examIds = exams.map((e) => e.id);
  let classAvg = null, classRank = null, classSize = 0;
  if (student.class_id && examIds.length) {
    const peers = all(`SELECT r.exam_id, r.student_id, r.percent FROM exam_results r JOIN students s ON s.user_id=r.student_id
      WHERE s.class_id=? AND r.exam_id IN (${examIds.map(() => '?').join(',')})`, student.class_id, ...examIds);
    if (peers.length) {
      const byStudent = {};
      for (const p of peers) { (byStudent[p.student_id] ||= []).push(Number(p.percent)); }
      const avgs = Object.entries(byStudent).map(([id, arr]) => ({ id: Number(id), avg: arr.reduce((a, b) => a + b, 0) / arr.length }));
      classAvg = Math.round((avgs.reduce((a, x) => a + x.avg, 0) / avgs.length) * 10) / 10;
      avgs.sort((a, b) => b.avg - a.avg);
      classSize = avgs.length;
      classRank = avgs.findIndex((x) => x.id === student.id) + 1 || null;
    }
  }
  const recent = exams.slice(0, 3), older = exams.slice(3, 6);
  const avgOf = (arr) => (arr.length ? arr.reduce((a, x) => a + x.percent, 0) / arr.length : null);
  const recentAvg = avgOf(recent), olderAvg = avgOf(older);
  const delta = recentAvg != null && olderAvg != null ? recentAvg - olderAvg : null;

  // وضعیت دروس
  const subjects = {};
  for (const r of examRows) {
    const qs = parseJson(r.questions, []);
    const ans = parseJson(r.answers, []);
    qs.forEach((q, i) => {
      const name = q.subject || r.subject || 'عمومی';
      const s = subjects[name] || (subjects[name] = { name, total: 0, correct: 0 });
      s.total++;
      if (Number(ans[i]) === Number(q.answer)) s.correct++;
    });
  }
  const subjectRows = Object.values(subjects).map((s) => ({ ...s, pct: s.total ? Math.round((s.correct / s.total) * 100) : 0 })).sort((a, b) => b.pct - a.pct);
  const strongest = subjectRows.slice(0, 2).filter((s) => s.pct >= 50);
  const weakest = subjectRows.filter((s) => s.pct < 60).slice(-2).reverse();

  // ---- مطالعه ----
  const pomo = get(`SELECT COALESCE(SUM(minutes),0) m, COUNT(DISTINCT date) days FROM pomodoros WHERE student_id=? AND date>=?`, student.id, from30);
  const pomoWeek = get('SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date>=?', student.id, addDays(today, -6));
  const pomoPrevWeek = get(`SELECT COALESCE(SUM(minutes),0) m FROM pomodoros WHERE student_id=? AND date>=? AND date<?`, student.id, addDays(today, -13), addDays(today, -6));
  const topSubject = get(`SELECT subject, SUM(minutes) m FROM pomodoros WHERE student_id=? AND date>=? GROUP BY subject ORDER BY m DESC LIMIT 1`, student.id, from30);
  const studyDelta = Number(pomoWeek.m) - Number(pomoPrevWeek.m);

  // ---- حضور ----
  const att = all(`SELECT status, COUNT(*) n FROM attendance WHERE student_id=? AND date>=? GROUP BY status`, student.id, from30);
  const attMap = Object.fromEntries(att.map((a) => [a.status, a.n]));
  const present = attMap.present || 0, late = attMap.late || 0, absent = attMap.absent || 0, excused = attMap.excused || 0;
  const attTotal = present + late + absent + excused;

  // ---- برنامه ----
  const plan = get('SELECT tasks_json, week_start FROM counselor_plans WHERE student_id=? AND week_start=?', student.id, week);
  const prevPlan = get('SELECT tasks_json FROM counselor_plans WHERE student_id=? AND week_start=?', student.id, prevWeek);
  const tasks = parseJson(plan?.tasks_json, []);
  const prevTasks = parseJson(prevPlan?.tasks_json, []);
  const doneTasks = tasks.filter((t) => t.done).length;
  const planPct = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : null;
  const prevPlanPct = prevTasks.length ? Math.round((prevTasks.filter((t) => t.done).length / prevTasks.length) * 100) : null;

  // ---- تکالیف ----
  const asg = get(`SELECT COUNT(*) total, SUM(CASE WHEN sb.id IS NOT NULL THEN 1 ELSE 0 END) done,
      SUM(CASE WHEN sb.id IS NOT NULL AND sb.late=1 THEN 1 ELSE 0 END) late
    FROM assignments a LEFT JOIN submissions sb ON sb.assignment_id=a.id AND sb.student_id=?
    WHERE a.class_id=? AND a.deadline>=?`, student.id, student.class_id || 0, addDays(today, -30));

  // ---- هدف و امتیاز ----
  const goal = get('SELECT target_percent, note FROM counselor_goals WHERE student_id=?', student.id);
  const target = Number(goal?.target_percent) || null;
  const points = get('SELECT COALESCE(SUM(amount),0) p FROM points WHERE student_id=?', student.id).p;
  const gap = target != null && examAvg != null ? Math.round((examAvg - target) * 10) / 10 : null;

  // ---- متن توصیفی ----
  const sections = [];
  const strengths = [];
  const risks = [];
  const actions = [];

  // ۱) خلاصه
  let summary = `${student.full_name} در پایهٔ ${fa(student.grade)}${student.class_name ? ` (کلاس ${student.class_name})` : ''} `;
  if (exams.length) {
    summary += `در ${fa(exams.length)} آزمون اخیر میانگین ${pct(examAvg)} دارد`;
    summary += delta != null ? `؛ روند کلی ${dirWord(delta)} است` : '';
    summary += target != null ? ` و ${gap >= 0 ? 'بالاتر از' : 'پایین‌تر از'} هدف ${fa(target)}٪ قرار دارد.` : '.';
  } else {
    summary += 'هنوز نتیجهٔ آزمونی برای او ثبت نشده است.';
  }
  sections.push({ id: 'summary', title: 'خلاصهٔ وضعیت', body: summary });

  // ۲) روند تحصیلی
  if (exams.length) {
    const first = exams[exams.length - 1], last = exams[0];
    let trend = `در بازهٔ این آزمون‌ها، از ${pct(first.percent)} در «${first.title}» به ${pct(last.percent)} در «${last.title}» رسیده است. `;
    if (recentAvg != null && olderAvg != null) {
      trend += delta >= 6
        ? `میانگین سه آزمون آخر (${pct(recentAvg)}) حدود ${fa(delta)} واحد بالاتر از سه آزمون قبل (${pct(olderAvg)}) است؛ نشانهٔ بهبود واقعی در عملکرد.`
        : delta <= -6
          ? `میانگین سه آزمون آخر (${pct(recentAvg)}) حدود ${fa(Math.abs(delta))} واحد پایین‌تر از سه آزمون قبل (${pct(olderAvg)}) است؛ این افت نیازمند بررسی فوری است.`
          : `میانگین سه آزمون آخر (${pct(recentAvg)}) نزدیک به سه آزمون قبل (${pct(olderAvg)}) است؛ عملکرد نسبتاً پایدار اما بدون جهش.`;
    }
    if (classAvg != null && classRank) {
      const diff = Math.round((examAvg - classAvg) * 10) / 10;
      trend += ` میانگین هم‌کلاسی‌ها در همین آزمون‌ها ${pct(classAvg)} است؛ این دانش‌آموز ${diff >= 0 ? `${fa(diff)} واحد بالاتر از` : `${fa(Math.abs(diff))} واحد پایین‌تر از`} میانگین کلاس و در رتبهٔ ${fa(classRank)} از ${fa(classSize)} قرار دارد.`;
    }
    sections.push({ id: 'trend', title: 'روند تحصیلی و آزمون‌ها', body: trend });
  } else {
    sections.push({ id: 'trend', title: 'روند تحصیلی و آزمون‌ها', body: 'برای تحلیل روند، لازم است دست‌کم دو آزمون ثبت شود. پیشنهاد می‌شود یک آزمون تشخیصی برگزار و نتیجه‌اش ثبت شود.' });
  }

  // ۳) وضعیت دروس
  if (subjectRows.length) {
    const strongTxt = strongest.length ? `قوی‌ترین حوزه‌ها ${strongest.map((s) => `${s.name} (${pct(s.pct)})`).join(' و ')} است.` : 'هنوز درس قوی مشخصی شکل نگرفته است.';
    const weakTxt = weakest.length ? `در مقابل، ${weakest.map((s) => `${s.name} (${pct(s.pct)})`).join(' و ')} پایین‌تر از حد انتظار است.` : 'هیچ درسی به‌طور مشخص زیر آستانهٔ ۶۰٪ نیست.';
    sections.push({ id: 'subjects', title: 'نقشهٔ قوت و ضعف دروس', body: `${strongTxt} ${weakTxt} این تصویر از ${fa(subjectRows.reduce((a, s) => a + s.total, 0))} سؤال پاسخ‌داده‌شده در آزمون‌های اخیر به دست آمده است.` });
    strongest.forEach((s) => strengths.push(`${s.name} با ${pct(s.pct)}`));
    weakest.forEach((s) => { risks.push(`ضعف در ${s.name} (${pct(s.pct)})`); actions.push(`تمرین هدفمند ${s.name} در برنامهٔ هفته`); });
  }

  // ۴) مطالعه
  const dailyAvg = Math.round(Number(pomo.m) / 30);
  const activeRate = Math.round((Number(pomo.days) / 30) * 100);
  let studyTxt = `در ۳۰ روز گذشته ${fa(pomo.m)} دقیقه مطالعه ثبت شده است؛ میانگین روزانه ${fa(dailyAvg)} دقیقه و فعالیت در ${fa(pomo.days)} روز از ۳۰ روز (${pct(activeRate)}).`;
  studyTxt += studyDelta > 30 ? ` در هفتهٔ اخیر ${fa(studyDelta)} دقیقه بیشتر از هفتهٔ قبل مطالعه کرده است.` : studyDelta < -30 ? ` در هفتهٔ اخیر ${fa(Math.abs(studyDelta))} دقیقه کمتر از هفتهٔ قبل مطالعه شده است.` : ' حجم مطالعهٔ هفتهٔ اخیر تقریباً ثابت مانده است.';
  if (topSubject) studyTxt += ` بیشترین تمرکز روی ${topSubject.subject} با ${fa(topSubject.m)} دقیقه بوده است.`;
  if (Number(pomo.m) < 120) { risks.push('حجم مطالعهٔ ماهانه پایین'); actions.push('افزایش مطالعه به حداقل ۳۰ دقیقه در روز با پومودورو'); }
  sections.push({ id: 'study', title: 'عادت مطالعه و تمرکز', body: studyTxt });

  // ۵) حضور
  if (attTotal) {
    let attTxt = `در ۳۰ روز گذشته ${fa(present)} حضور، ${fa(late)} تأخیر، ${fa(absent)} غیبت و ${fa(excused)} غیبت موجه ثبت شده است. `;
    if (absent >= 2) { attTxt += 'تعداد غیبت‌ها بالاتر از حد مطلوب است و می‌تواند بر پیوستگی یادگیری اثر بگذارد.'; risks.push(`${fa(absent)} غیبت در ۳۰ روز`); actions.push('بررسی علت غیبت‌ها و هماهنگی با خانواده'); }
    else attTxt += 'وضعیت حضور در محدودهٔ قابل قبول است.';
    sections.push({ id: 'attendance', title: 'حضور، نظم و پیوستگی', body: attTxt });
  } else {
    sections.push({ id: 'attendance', title: 'حضور، نظم و پیوستگی', body: 'در ۳۰ روز گذشته سابقهٔ حضوری برای این دانش‌آموز ثبت نشده است.' });
  }

  // ۶) اجرای برنامه
  if (tasks.length) {
    let planTxt = `برنامهٔ این هفته ${fa(tasks.length)} فعالیت دارد و ${fa(doneTasks)} مورد (${pct(planPct)}) انجام شده است. `;
    if (planPct < 50) { planTxt += 'نرخ اجرا پایین است و نشان می‌دهد برنامه با ظرفیت واقعی دانش‌آموز هم‌خوان نیست یا پیگیری کافی انجام نشده است.'; risks.push('اجرای کمتر از نیمی از برنامهٔ هفته'); actions.push('بازبینی حجم برنامه و تقسیم آن به بازه‌های کوتاه‌تر'); }
    else if (planPct < 80) planTxt += 'اجرا در حد متوسط است؛ با کمی پیگیری می‌تواند کامل شود.';
    else planTxt += 'اجرای برنامه در سطح خوبی است.';
    if (prevPlanPct != null) planTxt += ` نرخ اجرای هفتهٔ قبل ${pct(prevPlanPct)} بود.`;
    sections.push({ id: 'plan', title: 'اجرای برنامهٔ هفتگی', body: planTxt });
  } else {
    sections.push({ id: 'plan', title: 'اجرای برنامهٔ هفتگی', body: 'برای این هفته برنامه‌ای ثبت نشده است؛ بدون برنامه، سنجش اجرا ممکن نیست.' });
    risks.push('نبود برنامهٔ هفتگی');
    actions.push('ثبت برنامهٔ هفته با بانک مباحث');
  }

  // ۷) تکالیف
  if (Number(asg.total)) {
    const done = Number(asg.done) || 0, lateAsg = Number(asg.late) || 0;
    let txt = `از ${fa(asg.total)} تکلیف ۳۰ روز گذشته، ${fa(done)} مورد ارسال شده است (${pct(Math.round((done / asg.total) * 100))})`;
    txt += lateAsg ? ` و ${fa(lateAsg)} مورد با تأخیر بوده است.` : '.';
    if (done / asg.total < 0.7) { risks.push('تحویل ناقص تکالیف'); actions.push('پیگیری تکالیف ارسال‌نشده با معلم و خانواده'); }
    sections.push({ id: 'homework', title: 'تکالیف و مسئولیت‌پذیری', body: txt });
  }

  // ۸) جمع‌بندی و پیشنهاد
  if (target != null) {
    sections.push({ id: 'goal', title: 'فاصله با هدف', body: `هدف مشاور برای این دانش‌آموز ${pct(target)} است و میانگین فعلی ${pct(examAvg)} است؛ فاصله ${gap == null ? '—' : `${fa(Math.abs(gap))} واحد ${gap >= 0 ? 'به نفع دانش‌آموز' : 'تا هدف'}`}. ${gap != null && gap < 0 ? 'برای رسیدن به هدف، تمرکز بر دروس ضعیف و افزایش اجرای برنامه ضروری است.' : 'حفظ روند فعلی و تثبیت آن پیشنهاد می‌شود.'}` });
  }
  if (!strengths.length) strengths.push('پیگیری منظم مشاور و وجود پروندهٔ فعال');
  if (!risks.length) risks.push('ریسک مشخصی شناسایی نشد؛ روند پایدار است');
  if (!actions.length) actions.push('ادامهٔ روند فعلی و پایش هفتگی آزمون‌ها');
  actions.push('مرور این تحلیل در جلسهٔ بعدی با دانش‌آموز و خانواده');

  // نمودار روند (۶ آزمون آخر)
  const trend = exams.slice(0, 6).reverse().map((e) => ({ title: e.title, date: e.date, percent: e.percent }));

  return {
    student: { id: student.id, full_name: student.full_name, grade: student.grade, class_name: student.class_name, school: student.school },
    generated_at: new Date().toISOString(),
    metrics: {
      exams: exams.length, exam_avg: examAvg == null ? null : Math.round(examAvg * 10) / 10,
      recent_avg: recentAvg == null ? null : Math.round(recentAvg * 10) / 10,
      older_avg: olderAvg == null ? null : Math.round(olderAvg * 10) / 10,
      delta: delta == null ? null : Math.round(delta * 10) / 10,
      study_minutes_30: Number(pomo.m), study_days: Number(pomo.days), study_week: Number(pomoWeek.m),
      attendance: { present, late, absent, excused }, attendance_total: attTotal,
      plan_total: tasks.length, plan_done: doneTasks, plan_pct: planPct, prev_plan_pct: prevPlanPct,
      assignments_total: Number(asg.total) || 0, assignments_done: Number(asg.done) || 0,
      class_avg: classAvg, class_rank: classRank, class_size: classSize,
      goal: target, gap, points: Number(points),
      subjects: subjectRows, trend,
    },
    sections, strengths, risks, actions,
  };
}
