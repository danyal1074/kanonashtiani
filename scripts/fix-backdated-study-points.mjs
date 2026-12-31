// کسر امتیازهای گزارش دستی مطالعه با تاریخ گذشته (بیش از ۲ روز قبل از زمان ثبت)
// بدون حذف یا تغییر گزارش‌های مطالعه (study_reports کاملاً دست‌نخورده می‌ماند) + ارسال اطلاعیه اختصاصی + تنظیم پومودورو روی ۵ امتیاز
import { all, get, run, tx } from '../server/db.js';
import { getPointRules, savePointRules } from '../server/point-rules.js';

const backdatedRows = all(`
  SELECT p.id, p.student_id, p.amount, p.reason, p.ref, p.created_at, u.full_name, u.center_id
  FROM points p
  JOIN users u ON u.id = p.student_id
  WHERE p.ref LIKE 'manual_study:____-__-__'
    AND p.amount > 0
    AND (julianday(date(p.created_at)) - julianday(substr(p.ref, 14))) > 2
  ORDER BY p.student_id, p.id
`);

const byCenter = new Map();
const perStudent = new Map();
let totalDeducted = 0;

tx(() => {
  // ۱. تنظیم امتیاز پومودوروی تایمردار روی ۵ امتیاز در تنظیمات همه کانون‌ها (سقف دستی همان ۲۰ باقی می‌ماند)
  for (const c of all('SELECT id FROM centers')) {
    const cur = getPointRules(c.id);
    if (cur.pomodoro !== 5 || cur.manual_study_daily_cap !== 20) {
      savePointRules(c.id, { ...cur, pomodoro: 5, manual_study_daily_cap: 20 }, null);
    }
  }

  // ۲. صفر کردن امتیاز رکوردهای تاریخ‌گذشته در جدول points (بدون دست زدن به study_reports)
  for (const r of backdatedRows) {
    run(
      "UPDATE points SET amount = 0, reason = ? WHERE id = ?",
      `${r.reason} (کسر بابت ثبت تاریخ گذشته بیش از ۲ روز)`,
      r.id
    );
    totalDeducted += Number(r.amount);
    const st = perStudent.get(r.student_id) || { student_id: r.student_id, full_name: r.full_name, center_id: r.center_id, count: 0, deducted: 0 };
    st.count++;
    st.deducted += Number(r.amount);
    perStudent.set(r.student_id, st);
    if (!byCenter.has(r.center_id)) byCenter.set(r.center_id, new Set());
    byCenter.get(r.center_id).add(r.student_id);
  }

  // ۳. ثبت اطلاعیه اختصاصی فقط برای همان دانش‌آموزان در هر کانون
  const title = 'اصلاح امتیاز گزارش‌های مطالعه تاریخ‌گذشته';
  const body = [
    'دانش‌آموز عزیز، سلام!',
    '',
    'در بررسی سیستم امتیازدهی، مشخص شد بخشی از امتیازهای مطالعه شما مربوط به ثبت گزارش دستی برای تاریخ‌های قدیمی‌تر از ۲ روز گذشته بوده است. به همین دلیل، برای حفظ عدالت در رتبه‌بندی کانون، امتیاز مربوط به آن روزهای تاریخ‌گذشته از ترازنامه شما کسر شد.',
    '',
    '✅ نکته مهم: تمام گزارش‌های مطالعه‌ای که برای مشاورتان ثبت کرده‌اید به‌طور کامل حفظ شده‌اند و هیچ گزارشی حذف نشده است.',
    '⏱️ خبر خوب: از این پس ثبت گزارش مطالعه فقط برای امروز و حداکثر ۲ روز گذشته مجاز است و هر جلسه مطالعه با تایمر پومودورو به‌جای ۲ امتیاز، ۵ امتیاز کامل برای شما ثبت می‌کند!'
  ].join('\n');

  for (const [centerId, idSet] of byCenter.entries()) {
    const ids = [...idSet];
    if (!ids.length) continue;
    const sender = get("SELECT id FROM users WHERE center_id=? AND role='manager' AND active=1 ORDER BY id LIMIT 1", centerId)
      || get("SELECT id FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1");
    run(
      `INSERT INTO announcements (center_id, author_id, title, body, emoji, target_type, target_value)
       VALUES (?, ?, ?, ?, '📌', 'students', ?)`,
      centerId, sender?.id || 1, title, body, JSON.stringify(ids)
    );
  }
});

console.log(JSON.stringify({
  affected_students: perStudent.size,
  deducted_rows: backdatedRows.length,
  total_points_deducted: totalDeducted,
  top_affected: [...perStudent.values()].sort((a, b) => b.deducted - a.deducted).slice(0, 10),
}, null, 2));
