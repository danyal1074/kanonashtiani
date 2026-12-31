import { get, run } from './db.js';
import { getPointRules, getStudentCenterId } from './point-rules.js';
import { ymd, addDays, g2j } from './util.js';

const toFaDigits = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
function formatJalaliYmd(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return String(dateStr || '');
  const [jy, jm, jd] = g2j(Number(m[1]), Number(m[2]), Number(m[3]));
  return toFaDigits(`${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`);
}

// A manual report describes the whole study day, including timed sessions.
// Timer rewards remain intact; the manual report only tops up their credit.
export function studyCredit(studentId, date) {
  const rules = getPointRules(getStudentCenterId(studentId));
  const pomoUnit = Math.max(0, Number(rules.pomodoro ?? 5));
  const manualUnit = Math.max(0, Number(rules.manual_study_per_25 ?? 2));
  const manualCap = Math.max(0, Number(rules.manual_study_daily_cap ?? 20));
  const pomoCount = get('SELECT COUNT(*) n FROM pomodoros WHERE student_id=? AND date=?', studentId, date).n;
  const pomoPoints = pomoCount * pomoUnit;
  const report = get('SELECT total_minutes FROM study_reports WHERE student_id=? AND report_date=?', studentId, date);
  const tooOld = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < addDays(ymd(), -2);
  const manualPoints = (!tooOld && report) ? Math.min(manualCap, Math.floor(report.total_minutes / 25) * manualUnit) : 0;
  return { pomo_points: pomoPoints, manual_points: manualPoints, topup: Math.max(0, manualPoints - pomoPoints), daily_points: Math.max(pomoPoints, manualPoints) };
}

// Call inside the same transaction as the study write. Keep zero-credit rows
// and their original award date so delete/recreate cannot manufacture new days.
export function syncStudyPoints(studentId, date) {
  const credit = studyCredit(studentId, date);
  const ref = `manual_study:${date}`;
  const previous = get('SELECT id FROM points WHERE student_id=? AND ref=?', studentId, ref);
  const reason = `امتیاز تکمیلی مطالعه ${formatJalaliYmd(date)} پس از لحاظ پومودورو`;
  if (previous) {
    run('UPDATE points SET amount=?, reason=? WHERE id=?', credit.topup, reason, previous.id);
  } else if (credit.topup > 0) {
    run("INSERT INTO points(student_id,amount,category,reason,ref) VALUES(?,?,'ساعت مطالعه',?,?)", studentId, credit.topup, reason, ref);
  }
  return credit;
}
