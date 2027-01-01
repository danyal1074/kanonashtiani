import { get, run } from './db.js';
import { manualRulesForDate, getStudentCenterId } from './point-rules.js';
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
  const {unit,cap}=manualRulesForDate(getStudentCenterId(studentId),date);
  // Ledger timestamps are UTC. The school day starts at midnight in Tehran.
  const start=new Date(date+'T00:00:00+03:30').toISOString().slice(0,19).replace('T',' ');
  const end=new Date(addDays(date,1)+'T00:00:00+03:30').toISOString().slice(0,19).replace('T',' ');
  const pomoPoints=get(`SELECT COALESCE(SUM(amount),0) n FROM points WHERE student_id=?
    AND created_at>=? AND created_at<? AND category='ساعت مطالعه'
    AND (ref LIKE 'pomodoro:%' OR (ref IS NULL AND reason LIKE 'یک پومودوروی %'))`,studentId,start,end).n;
  const report=get('SELECT total_minutes,created_at FROM study_reports WHERE student_id=? AND report_date=?',studentId,date);
  const submitted=report && ymd(new Date(report.created_at.replace(' ','T')+'Z'));
  const timely=report && submitted>=date && submitted<=addDays(date,2);
  const manualPoints=timely ? Math.min(cap,Math.floor(report.total_minutes/25)*unit) : 0;
  return { pomo_points: pomoPoints, manual_points: manualPoints, topup: Math.max(0, manualPoints - pomoPoints), daily_points: Math.max(pomoPoints, manualPoints) };
}

// Call inside the same transaction as the study write. Keep zero-credit rows
// and their original award date so delete/recreate cannot manufacture new days.
export function syncStudyPoints(studentId, date) {
  const credit = studyCredit(studentId, date);
  const ref = `manual_study:${date}`;
  const previous = get('SELECT id FROM points WHERE student_id=? AND ref=?', studentId, ref);
  const reason = `پومودوروهای ثبت دستی ${formatJalaliYmd(date)} پس از لحاظ تایمر`;
  if (previous) {
    run('UPDATE points SET amount=?, reason=? WHERE id=?', credit.topup, reason, previous.id);
  } else if (credit.topup > 0) {
    run("INSERT INTO points(student_id,amount,category,reason,ref) VALUES(?,?,'ساعت مطالعه',?,?)", studentId, credit.topup, reason, ref);
  }
  return credit;
}
