import { ACTIVE_STUDENT_SQL } from './student-roster.js';
// موتور تحلیل دانش‌آموزان: طبقه‌بندی سه‌گانه با مقایسهٔ فردی و کلاسی
// «در مسیر»، «نیاز به پیگیری»، «افت فاحش» — بر اساس روند خود دانش‌آموز،
// میانگین کلاس، حضور، مطالعه، برنامه و تحویل تکلیف.
import { all, get } from './db.js';
import { addDays, weekStart, ymd } from './util.js';

const faN = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
export const TIER_LABEL = { onTrack: 'در مسیر', followup: 'نیاز به پیگیری', decline: 'افت فاحش' };
export const TIER_ORDER = { decline: 0, followup: 1, onTrack: 2 };

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export function buildInsights(centerId) {
  const today = ymd();
  const students = all(`SELECT u.id, u.full_name, u.username, u.gender, u.national_code, s.grade, s.class_id, c.name class_name,
      s.school, s.avatar, s.parent_phone, s.phone2
    FROM users u JOIN students s ON s.user_id=u.id LEFT JOIN classes c ON c.id=s.class_id
    WHERE u.center_id=? AND ${ACTIVE_STUDENT_SQL}
    ORDER BY s.grade, c.name, u.full_name`, centerId);
  const byId = new Map(students.map((s) => [s.id, s]));
  const res = all(`SELECT r.student_id, r.percent, r.created_at FROM exam_results r JOIN users u ON u.id=r.student_id
    WHERE u.center_id=? AND r.percent IS NOT NULL ORDER BY r.id`, centerId);
  const results = new Map();
  for (const r of res) { if (!results.has(r.student_id)) results.set(r.student_id, []); results.get(r.student_id).push(r.percent); }

  const studyRows = all(`SELECT p.student_id, COALESCE(SUM(p.minutes),0) m FROM pomodoros p JOIN users u ON u.id=p.student_id
    WHERE u.center_id=? AND p.date>=? AND p.date<=? GROUP BY p.student_id`, centerId, addDays(today, -13), today);
  const study = new Map(studyRows.map((r) => [r.student_id, r.m]));
  const attRows = all(`SELECT a.student_id, SUM(a.status='present') present, COUNT(*) total FROM attendance a JOIN users u ON u.id=a.student_id
    WHERE u.center_id=? AND a.date>=? AND a.date<=? GROUP BY a.student_id`, centerId, addDays(today, -29), today);
  const att = new Map(attRows.map((r) => [r.student_id, r.total ? Math.round((r.present / r.total) * 100) : null]));
  const planRows = all('SELECT student_id FROM counselor_plans WHERE week_start=?', weekStart());
  const hasPlan = new Map([...byId.keys()].map((id) => [id, planRows.some((p) => p.student_id === id)]));
  // تحویل تکالیف ۳۰ روز اخیر: شمارندهٔ هر کلاس و تعداد ارسال‌های هر دانش‌آموز
  const asgCount = new Map();
  const asgRows = all(`SELECT a.class_id, COUNT(*) n, MIN(a.id) min_id, MAX(a.id) max_id FROM assignments a
    WHERE a.center_id=? AND a.deadline>=? GROUP BY a.class_id`, centerId, addDays(today, -29));
  for (const r of asgRows) asgCount.set(r.class_id, r.n);
  const subRows = all(`SELECT sb.student_id, COUNT(DISTINCT sb.assignment_id) n FROM submissions sb JOIN assignments a ON a.id=sb.assignment_id
    JOIN users u ON u.id=sb.student_id WHERE u.center_id=? AND a.deadline>=? GROUP BY sb.student_id`, centerId, addDays(today, -29));
  const subs = new Map(subRows.map((r) => [r.student_id, r.n]));

  // میانگین کلاس‌ها و شاخص‌های فردی
  const classAvgMap = new Map();
  for (const s of students) {
    if (!s.class_id) continue;
    const arr = results.get(s.id) || [];
    if (!arr.length) continue;
    if (!classAvgMap.has(s.class_id)) classAvgMap.set(s.class_id, []);
    classAvgMap.get(s.class_id).push(...arr);
  }
  const classAvg = new Map([...classAvgMap.entries()].map(([id, arr]) => [id, mean(arr)]));
  const classStudyMap = new Map();
  for (const s2 of students) { if (!s2.class_id) continue; if (!classStudyMap.has(s2.class_id)) classStudyMap.set(s2.class_id, []); classStudyMap.get(s2.class_id).push(study.get(s2.id) || 0); }
  const classStudy = new Map([...classStudyMap.entries()].map(([id, arr]) => [id, mean(arr)]));

  const rows = [];
  for (const s of students) {
    const arr = results.get(s.id) || [];
    const last3 = arr.slice(-3), prev3 = arr.slice(-6, -3);
    const avg = arr.length ? Math.round(mean(arr)) : null;
    const last3avg = last3.length ? mean(last3) : avg;
    const trend = (last3.length >= 2 && prev3.length >= 2) ? Math.round(last3avg - mean(prev3)) : null;
    const cAvg = s.class_id ? classAvg.get(s.class_id) ?? null : null;
    const cStudy = s.class_id ? classStudy.get(s.class_id) ?? null : null;
    const rel = avg != null && cAvg != null ? Math.round(avg - cAvg) : null;
    const attR = att.get(s.id) ?? null;
    const studyMin = study.get(s.id) || 0;
    const planActive = !!hasPlan.get(s.id);
    const aCount = asgCount.get(s.class_id) || 0;
    const subR = aCount ? Math.min(1, (subs.get(s.id) || 0) / aCount) : null;
    const reasons = []; let score = 0;
    const hard = [], soft = [];
    if (trend != null && trend <= -18) { hard.push(`افت ${faN(Math.abs(trend))} واحدی نسبت به سه آزمون قبل`); score += 4; }
    else if (trend != null && trend <= -10) { soft.push(`کاهش ${faN(Math.abs(trend))} واحدی روند آزمون`); score += 2; }
    if (rel != null && rel <= -20) { hard.push(`${faN(Math.abs(rel))} واحد پایین‌تر از میانگین کلاس`); score += 3; }
    else if (rel != null && rel <= -12) { soft.push(`${faN(Math.abs(rel))} واحد پایین‌تر از میانگین کلاس`); score += 1.5; }
    if (attR != null && attR < 75) { hard.push(`حضور ${faN(attR)}٪ در ۳۰ روز`); score += 3; }
    else if (attR != null && attR < 88) { soft.push(`حضور ${faN(attR)}٪ در ۳۰ روز`); score += 1.5; }
    if (studyMin < 45 && avg != null && avg < 55 && cStudy != null && cStudy >= 60) { hard.push(`مطالعهٔ کم: ${faN(studyMin)} دقیقه در ۱۴ روز`); score += 3; }
    else if (cStudy != null && cStudy >= 60 && studyMin < cStudy * 0.4) { soft.push(`مطالعهٔ ${faN(studyMin)} دقیقه؛ کمتر از هم‌کلاسی‌ها`); score += 1; }
    if (subR != null && aCount >= 3 && subR < 0.4) { hard.push(`تحویل ${faN(Math.round(subR * 100))}٪ تکالیف`); score += 2; }
    else if (subR != null && aCount >= 2 && subR < 0.7) { soft.push(`تحویل ${faN(Math.round(subR * 100))}٪ تکالیف`); score += 1; }
    if (!planActive) { soft.push('برنامهٔ هفته ندارد'); score += 1; }

    const tier = hard.length ? 'decline' : (soft.length >= 2 ? 'followup' : 'onTrack');
    const series = arr.slice(-6).map((v) => Math.round(v));
    const bits = [];
    if (avg != null) bits.push(`میانگین ${faN(avg)}٪${cAvg != null ? ` (میانگین کلاس ${faN(Math.round(cAvg))}٪)` : ''}`);
    if (trend != null) bits.push(trend < 0 ? `روند آزمون ${faN(Math.abs(trend))} واحد نزولی` : trend > 0 ? `روند آزمون ${faN(trend)} واحد رو به بهبود` : 'روند آزمون تقریباً ثابت');
    else bits.push('برای دقت بیشتر روند، آزمون‌های بیشتری لازم است');
    if (attR != null) bits.push(`حضور ${faN(attR)}٪ در ۳۰ روز`);
    if (studyMin) bits.push(`مطالعه ${faN(studyMin)} دقیقه در ۱۴ روز`);
    const suggestions = [];
    if (tier === 'decline') {
      if (trend != null && trend <= -10) suggestions.push('مرور سه آزمون آخر و تمرین هدفمند روی مباحث غلط');
      if (rel != null && rel <= -15) suggestions.push('برنامهٔ جبرانی در درس‌های زیر میانگین کلاس');
      if (attR != null && attR < 85) suggestions.push('تماس با خانواده و پیگیری حضور در کلاس‌ها');
      if (studyMin < 60) suggestions.push('سه جلسهٔ پومودورو در هفته با هدف افزایش تدریجی');
      if (suggestions.length === 0) suggestions.push('جلسهٔ فردی این هفته و بازتعریف هدف کوتاه‌مدت');
    } else if (tier === 'followup') {
      if (!planActive) suggestions.push('ساخت برنامهٔ هفته از بانک مباحث');
      if (trend != null && trend < 0) suggestions.push('مرور اشتباه‌های آزمون اخیر');
      if (rel != null && rel < 0) suggestions.push('تمرین درس‌های نزدیک به میانگین کلاس');
      if (studyMin < 90) suggestions.push('ثبت مطالعهٔ روزانه با پومودورو');
      if (suggestions.length === 0) suggestions.push('پیگیری هفتگی و ثبت هدف کوچک');
    } else {
      suggestions.push('ادامهٔ روند فعلی و مرور دوره‌ای');
    }
    rows.push({ ...s, tier, score: Math.round(score * 10) / 10, reasons: tier === 'onTrack' ? [] : [...hard, ...soft].slice(0, 4), series, narrative: bits.join(' · '), suggestions, avg, class_avg: cAvg == null ? null : Math.round(cAvg), trend,
      study_min: studyMin, attendance_rate: attR, plan_active: planActive, submission_rate: subR == null ? null : Math.round(subR * 100),
      assignments: aCount });
  }

  // رتبه‌بندی کلاس‌ها: سه طبقه برای کل کلاس
  const classes = new Map();
  for (const s of rows) {
    if (!s.class_id) continue;
    if (!classes.has(s.class_id)) classes.set(s.class_id, { id: s.class_id, name: s.class_name, grade: s.grade, students: [] });
    classes.get(s.class_id).students.push(s);
  }
  const classList = [...classes.values()].map((c) => {
    const avgVals = c.students.map((s) => s.avg).filter((v) => v != null);
    const avg = avgVals.length ? Math.round(mean(avgVals)) : null;
    const trends = c.students.map((s) => s.trend).filter((v) => v != null);
    const trend = trends.length ? Math.round(mean(trends)) : null;
    const decline = c.students.filter((s) => s.tier === 'decline').length;
    const followup = c.students.filter((s) => s.tier === 'followup').length;
    const total = c.students.length;
    const tier = (avg != null && avg < 50) || (trend != null && trend <= -10) || decline / total >= 0.25 ? 'decline'
      : (avg != null && avg < 58) || (trend != null && trend <= -5) || (decline + followup) / total >= 0.4 ? 'followup' : 'onTrack';
    return { id: c.id, name: c.name, grade: c.grade, total, avg, trend, decline, followup, onTrack: total - decline - followup, tier };
  }).sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || a.grade - b.grade || String(a.name).localeCompare(String(b.name)));

  rows.sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || b.score - a.score || a.grade - b.grade || String(a.full_name).localeCompare(String(b.full_name)));
  return { students: rows, classes: classList, generated: today };
}

export function filterInsights(data, query = {}) {
  let rows = data.students;
  const q = String(query.q || '').trim();
  if (q) rows = rows.filter((s) => String(s.full_name).includes(q) || String(s.national_code || '').includes(q));
  if (query.grade) rows = rows.filter((s) => Number(s.grade) === Number(query.grade));
  if (query.class_id) rows = rows.filter((s) => Number(s.class_id) === Number(query.class_id));
  if (query.school) rows = rows.filter((s) => String(s.school || '') === String(query.school));
  if (query.gender === 'm' || query.gender === 'f') rows = rows.filter((s) => s.gender === query.gender);
  if (query.tier && ['onTrack', 'followup', 'decline'].includes(query.tier)) rows = rows.filter((s) => s.tier === query.tier);
  if (query.plan === 'yes') rows = rows.filter((s) => s.plan_active);
  if (query.plan === 'no') rows = rows.filter((s) => !s.plan_active);
  if (query.attendance === 'low') rows = rows.filter((s) => s.attendance_rate != null && s.attendance_rate < 80);
  if (query.attendance === 'mid') rows = rows.filter((s) => s.attendance_rate != null && s.attendance_rate >= 80 && s.attendance_rate < 92);
  if (query.attendance === 'high') rows = rows.filter((s) => s.attendance_rate != null && s.attendance_rate >= 92);
  if (query.study === 'low') rows = rows.filter((s) => s.study_min < 60);
  if (query.study === 'mid') rows = rows.filter((s) => s.study_min >= 60 && s.study_min < 180);
  if (query.study === 'high') rows = rows.filter((s) => s.study_min >= 180);
  if (query.avg === 'low') rows = rows.filter((s) => s.avg != null && s.avg < 50);
  if (query.avg === 'mid') rows = rows.filter((s) => s.avg != null && s.avg >= 50 && s.avg < 70);
  if (query.avg === 'high') rows = rows.filter((s) => s.avg != null && s.avg >= 70);
  return rows;
}

export function scopeMeta(data, { grades = null, classIds = null } = {}) {
  let rows = data.students;
  if (classIds) rows = rows.filter((s) => classIds.includes(Number(s.class_id)));
  if (grades) rows = rows.filter((s) => grades.includes(Number(s.grade)));
  const ids = new Set(rows.map((s) => s.id));
  const students = data.students.filter((s) => ids.has(s.id));
  const classes = data.classes.filter((c) => students.some((s) => s.class_id === c.id));
  return { ...data, students, classes };
}
