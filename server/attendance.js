import { ACTIVE_STUDENT_SQL } from './student-roster.js';
import { all, get, run, tx } from './db.js';
import { ymd, fail } from './util.js';
import { addPoints } from './logic.js';
import { getPointRules } from './point-rules.js';

// Class authorization is performed by the calling teacher/counselor route.
export function readAttendance(ctx, c) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.date || '') ? ctx.query.date : ymd();
  const rows = all(`SELECT u.id, u.full_name, s.avatar, a.status, a.sms_sent, (SELECT MAX(0, COALESCE(SUM(amount),0)) FROM points p WHERE p.student_id=u.id) points FROM students s JOIN users u ON u.id=s.user_id
    LEFT JOIN attendance a ON a.student_id=u.id AND a.class_id=? AND a.date=? WHERE s.class_id=? AND u.center_id=? AND ${ACTIVE_STUDENT_SQL} ORDER BY u.full_name`, c.id, date, c.id, ctx.user.center_id);
  return { class: c, date, students: rows, saved: rows.some((x) => x.status) };
}

export function saveAttendance(ctx, c, { sms = true } = {}) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(ctx.body.date || '') ? ctx.body.date : ymd();
  if (date > ymd()) fail(400, 'ثبت حضور برای روزهای آینده ممکن نیست');
  const valid = new Set(all(`SELECT s.user_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? AND u.center_id=? AND ${ACTIVE_STUDENT_SQL}`, c.id, ctx.user.center_id).map((x) => x.user_id));
  let absent = 0, excused = 0, present = 0, late = 0;
  tx(() => {
    for (const rec of ctx.body.records || []) {
      if (!valid.has(rec.student_id) || !['present', 'late', 'absent', 'excused'].includes(rec.status)) continue;
      const prev = get('SELECT status FROM attendance WHERE class_id=? AND student_id=? AND date=?', c.id, rec.student_id, date);
      if (prev && prev.status !== rec.status) {
        run('INSERT INTO attendance_changes (session_id, student_id, old_status, new_status, actor_id, date) VALUES (?,?,?,?,?,?)',
          c.id, rec.student_id, prev.status, rec.status, ctx.user.id, date);
      }
      run(`INSERT INTO attendance (class_id, student_id, date, status, teacher_id) VALUES (?,?,?,?,?)
        ON CONFLICT(class_id, student_id, date) DO UPDATE SET status=excluded.status, teacher_id=excluded.teacher_id`, c.id, rec.student_id, date, rec.status, ctx.user.id);
      const ref = `abs:${c.id}:${date}`;
      const absPts = getPointRules(ctx.user.center_id).class_absence;
      if (rec.status === 'absent') { absent++; if (absPts < 0) addPoints(rec.student_id, absPts, 'غیبت', `غیبت بدون اطلاع در کلاس ${c.name} (${date})`, ref); }
      else { run('DELETE FROM points WHERE student_id=? AND ref=?', rec.student_id, ref); if (rec.status === 'excused') excused++; else if (rec.status === 'late') late++; else present++; }
    }
  });
  const smsPending = sms ? get(`SELECT COUNT(*) n FROM attendance WHERE class_id=? AND date=? AND status='absent' AND sms_sent=0`, c.id, date).n : 0;
  return { ok: true, present, late, absent, excused, sms: smsPending };
}
