import { get, run } from './db.js';

// A manual report describes the whole study day, including timed sessions.
// Timer rewards remain intact; the manual report only tops up their credit.
export function studyCredit(studentId, date) {
  const pomoPoints = get('SELECT COUNT(*)*2 n FROM pomodoros WHERE student_id=? AND date=?', studentId, date).n;
  const report = get('SELECT total_minutes FROM study_reports WHERE student_id=? AND report_date=?', studentId, date);
  const manualPoints = report ? Math.min(20, Math.floor(report.total_minutes / 25) * 2) : 0;
  return { pomo_points: pomoPoints, manual_points: manualPoints, topup: Math.max(0, manualPoints - pomoPoints), daily_points: Math.max(pomoPoints, manualPoints) };
}

// Call inside the same transaction as the study write. Keep zero-credit rows
// and their original award date so delete/recreate cannot manufacture new days.
export function syncStudyPoints(studentId, date) {
  const credit = studyCredit(studentId, date);
  const ref = `manual_study:${date}`;
  const previous = get('SELECT id FROM points WHERE student_id=? AND ref=?', studentId, ref);
  const reason = `امتیاز تکمیلی مطالعه ${date} پس از لحاظ پومودورو`;
  if (previous) {
    run('UPDATE points SET amount=?, reason=? WHERE id=?', credit.topup, reason, previous.id);
  } else if (credit.topup > 0) {
    run("INSERT INTO points(student_id,amount,category,reason,ref) VALUES(?,?,'ساعت مطالعه',?,?)", studentId, credit.topup, reason, ref);
  }
  return credit;
}
