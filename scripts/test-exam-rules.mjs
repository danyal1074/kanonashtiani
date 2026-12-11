// تست قواعد آزمون: نمرهٔ منفی، یک‌بار شرکت، ادامه، مهلت ورود، نظارت و بانک سؤال
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-rules-'));
const PORT = 4400 + Math.floor(Math.random() * 300);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }
const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${n}${ok ? '' : '  ' + extra}`); };
const login = async (role, id) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, identifier: id, password: '123456' }) });
  return { status: r.status, ck: r.headers.get('set-cookie')?.split(';')[0] };
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const T = await login('teacher', 'teacher');
check('ورود معلم', T.status === 200);

const ov = await call(T.ck, 'GET', '/api/teacher/overview');
const grades = [...new Set((ov.data?.classes || []).map((c) => c.grade))];
check('معلم کلاس دارد', grades.length > 0, JSON.stringify(grades));
const grade = grades[0];

// دانش‌آموزی با نام کاربری در همین پایه
const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const row = db.prepare("SELECT u.username FROM students s JOIN users u ON u.id=s.user_id WHERE s.grade=? AND u.username IS NOT NULL LIMIT 1").get(grade);
db.close();
check('دانش‌آموز آزمون‌دهنده پیدا شد', Boolean(row?.username), JSON.stringify({ grade }));
const S = await login('student', row.username);
check('ورود دانش‌آموز', S.status === 200);

const { hashPassword } = await import('../server/util.js');
const mkStudent = async (username) => {
  const d = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
  const exists = d.prepare("SELECT 1 FROM users WHERE role='student' AND username=?").get(username);
  if (!exists) {
    const hash = await hashPassword('123456', 1024);
    const centerId = d.prepare('SELECT id FROM centers ORDER BY id LIMIT 1').get().id;
    const info = d.prepare("INSERT INTO users (center_id, role, username, pass_hash, full_name) VALUES (?,?,?,?,?)").run(centerId, 'student', username, hash, 'دانش‌آموز تست قواعد');
    d.prepare('INSERT INTO students (user_id, grade) VALUES (?,?)').run(Number(info.lastInsertRowid), grade);
  }
  d.close();
  return login('student', username);
};

const QS = [
  { text: 'سؤال یک', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { text: 'سؤال دو', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
];
const mk = (extra = {}) => call(T.ck, 'POST', '/api/teacher/exams', {
  title: `آزمون قواعد ${Date.now()}`, subject: 'ریاضی', grade, kind: 'online', questions: QS, duration_min: 15,
  ...extra,
});

// ۱) نمرهٔ منفی
const exNeg = await mk({ negative_marking: 1 });
check('ساخت آزمون با نمرهٔ منفی', exNeg.status === 200 && exNeg.data?.id, JSON.stringify(exNeg.data));
const negId = exNeg.data?.id;
const st1 = await call(S.ck, 'POST', `/api/student/exams/${negId}/start`);
check('شروع آزمون', st1.status === 200, JSON.stringify(st1.data));
check('قواعد به دانش‌آموز برمی‌گردد', st1.data?.negative_marking === true, JSON.stringify(st1.data && { neg: st1.data.negative_marking }));
const sub1 = await call(S.ck, 'POST', `/api/student/exams/${negId}/submit`, { answers: [0, 2], order: [0, 1] });
check('ارسال پاسخ', sub1.status === 200, JSON.stringify(sub1.data).slice(0, 80));
const detNeg = await call(T.ck, 'GET', `/api/teacher/exams/${negId}`);
const rrNeg = (detNeg.data?.results || [])[0] || {};
check('تحلیل کارنامه: تفکیک درسی', Array.isArray(rrNeg.by_subject) && rrNeg.by_subject.length > 0, JSON.stringify(rrNeg.by_subject));
check('تحلیل کارنامه: وضعیت تک‌تک سؤال‌ها', Array.isArray(rrNeg.statuses) && rrNeg.statuses.length === 2, JSON.stringify(rrNeg.statuses));
check('تحلیل کارنامه: مقایسهٔ کلاسی', rrNeg.class_avg != null && Number(rrNeg.class_rank) >= 1, JSON.stringify({ avg: rrNeg.class_avg, rank: rrNeg.class_rank, of: rrNeg.class_of }));
check('تحلیل کارنامه: روند آزمون‌ها', Array.isArray(rrNeg.trend) && rrNeg.trend.length >= 1, JSON.stringify(rrNeg.trend));
check('تحلیل کارنامه: سؤال‌های نیازمند تمرین', Array.isArray(rrNeg.weak_questions) && rrNeg.weak_questions.length >= 1, JSON.stringify(rrNeg.weak_questions));

check('تحلیل کارنامه: نقطهٔ قوت/ضعف', 'strength' in rrNeg && 'weakness' in rrNeg, JSON.stringify({ s: rrNeg.strength, w: rrNeg.weakness }));

check('درصد با نمرهٔ منفی محاسبه شد', Number(sub1.data?.percent) < 100 && Number(sub1.data?.percent) > 0, JSON.stringify({ percent: sub1.data?.percent, correct: sub1.data?.correct }));

// ۲) آزمون بدون نمرهٔ منفی برای مقایسه (همان پاسخ‌ها)
const exPos = await mk();
const posId = exPos.data?.id;
// با حساب دانش‌آموز دیگری همان پایه مقایسه می‌کنیم تا محدودیت یک‌بار شرکت مزاحم نشود
const S2 = await mkStudent('rules_s2');
{
  const row2 = { username: 'rules_s2' };
  await call(S2.ck, 'POST', `/api/student/exams/${posId}/start`);
  const sub2 = await call(S2.ck, 'POST', `/api/student/exams/${posId}/submit`, { answers: [0, 2], order: [0, 1] });
  check('بدون نمرهٔ منفی درصد بالاتر است', Number(sub2.data?.percent) > Number(sub1.data?.percent), JSON.stringify({ neg: sub1.data?.percent, pos: sub2.data?.percent }));
}

// ۳) یک‌بار شرکت و ممنوعیت ادامه
const exOne = await mk({ single_attempt: 1, resume_allowed: 0 });
const oneId = exOne.data?.id;
const S3 = await mkStudent('rules_s3');
const st3 = await call(S3.ck, 'POST', `/api/student/exams/${oneId}/start`);
check('شروع اولیهٔ آزمون یک‌باره', st3.status === 200, JSON.stringify(st3.data).slice(0, 60));
const st3b = await call(S3.ck, 'POST', `/api/student/exams/${oneId}/start`);
check('شروع دوباره با resume_allowed=0 رد می‌شود', st3b.status === 400 && /ادامه|یک‌بار/.test(st3b.data?.error || ''), JSON.stringify(st3b.data));

// ۴) مهلت ورود پس از شروع
const exLate = await mk({ starts_at: new Date(Date.now() - 60 * 60e3).toISOString(), late_entry_min: 5 });
const lateId = exLate.data?.id;
{
  const S4 = await mkStudent('rules_s4');
  const st4 = await call(S4.ck, 'POST', `/api/student/exams/${lateId}/start`);
  check('ورود بعد از مهلت ورود رد می‌شود', st4.status === 400 && /مهلت/.test(st4.data?.error || ''), JSON.stringify(st4.data));

  // ۵) رویداد نظارتی
  const ev1 = await call(S4.ck, 'POST', `/api/student/exams/${lateId}/event`, { kind: 'blur' });
  check('ثبت رویداد نظارتی', ev1.status === 200 && ev1.data?.ok, JSON.stringify(ev1.data));
  const bad = await call(S4.ck, 'POST', `/api/student/exams/${lateId}/event`, { kind: 'hack' });
  check('نوع رویداد نامعتبر رد می‌شود', bad.status === 400, String(bad.status));
  const detail = await call(T.ck, 'GET', `/api/teacher/exams/${lateId}`);
  check('گزارش معلم رویدادها را دارد', Array.isArray(detail.data?.events) && detail.data.events.length > 0, JSON.stringify(detail.data?.events));
}

// ۶) بانک سؤال
const bank = await call(T.ck, 'GET', '/api/teacher/exam-bank/questions?limit=5');
check('بانک سؤال پاسخ می‌دهد', bank.status === 200 && Array.isArray(bank.data), JSON.stringify(bank.data).slice(0, 80));
if (Array.isArray(bank.data) && bank.data.length) {
  check('سؤال بانک چهار گزینه و کلید دارد', bank.data.every((q) => Array.isArray(q.options) && q.options.length === 4 && q.answer >= 0 && q.answer <= 3), JSON.stringify(bank.data[0]));
}

// ── مدیر: انتشار و مدیریت آزمون از استودیوی هوش ──
const M = await login('manager', 'manager');
check('ورود مدیر', M.status === 200);
const mClasses = await call(M.ck, 'GET', '/api/classes');
const mCls = (mClasses.data?.classes || [])[0];
check('مدیر فهرست کلاس‌ها را دارد', !!mCls, JSON.stringify(mClasses.data).slice(0, 80));
const mExam = await call(M.ck, 'POST', '/api/teacher/exams', {
  title: 'آزمون مدیر از استودیو', kind: 'online', subject: 'هوش و استعداد', class_id: mCls?.id, duration_min: 10,
  questions: [{ text: '۱+۱؟', options: ['۱', '۲', '۳', '۴'], answer: 2 }, { text: '۲+۲؟', options: ['۲', '۳', '۴', '۵'], answer: 3 }],
});
check('مدیر می‌تواند آزمون منتشر کند', mExam.status === 200 && mExam.data?.id, JSON.stringify(mExam.data).slice(0, 90));
const mDet = await call(M.ck, 'GET', `/api/teacher/exams/${mExam.data?.id}`);
check('پاسخ‌های انتخابی مدیر ذخیره شده‌اند', JSON.stringify((mDet.data?.questions || []).map((q) => q.answer)) === JSON.stringify([2, 3]), JSON.stringify((mDet.data?.questions || []).map((q) => q.answer)));
const mDel = await call(M.ck, 'DELETE', `/api/teacher/exams/${mExam.data?.id}`);
check('مدیر می‌تواند آزمون را حذف کند', mDel.status === 200, JSON.stringify(mDel.data));

console.log(`\nنتیجه تست قواعد آزمون: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
