// تست آزمون تشریحی و نحوهٔ نمایش کارنامه
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-essay-'));
const PORT = 4300 + Math.floor(Math.random() * 200);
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
const ov = await call(T.ck, 'GET', '/api/teacher/overview');
const grade = [...new Set((ov.data?.classes || []).map((c) => c.grade))][0];
const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const row = db.prepare("SELECT u.username FROM students s JOIN users u ON u.id=s.user_id WHERE s.grade=? AND u.username IS NOT NULL LIMIT 1").get(grade);
db.close();
const S = await login('student', row.username);
check('ورود معلم و دانش‌آموز', T.status === 200 && S.status === 200, JSON.stringify({ grade }));

// ۱) آزمون تشریحی
const ex = await call(T.ck, 'POST', '/api/teacher/exams', {
  title: 'آزمون تشریحی تست', subject: 'ریاضی', grade, descriptive: 1,
  questions: [{ text: 'توضیح بده چرا ۲+۲=۴ است' }, { text: 'یک مثال بنویس' }],
  duration_min: 20, report_mode: 'full',
});
check('ساخت آزمون تشریحی', ex.status === 200 && ex.data?.id, JSON.stringify(ex.data));
const exId = ex.data?.id;
const st = await call(S.ck, 'POST', `/api/student/exams/${exId}/start`);
check('شروع آزمون تشریحی', st.status === 200 && st.data?.descriptive === true, JSON.stringify(st.data).slice(0, 90));
check('سؤال‌ها بدون گزینه برمی‌گردند', Array.isArray(st.data?.questions) && st.data.questions.every((q) => !q.options), JSON.stringify(st.data?.questions?.[0]));

const sub = await call(S.ck, 'POST', `/api/student/exams/${exId}/text-submit`, { texts: ['چون دو و دو چهار است', 'مثال: ۳+۳'] });
check('ثبت پاسخ تشریحی', sub.status === 200 && sub.data?.pending === true, JSON.stringify(sub.data));

const nT = await call(T.ck, 'GET', '/api/notifications');
check('نشان معلم برای تصحیح تشریحی فعال است', Number(nT.data?.exams) >= 1, JSON.stringify(nT.data));

const again = await call(S.ck, 'POST', `/api/student/exams/${exId}/start`);
check('شروع دوباره پیام «قبلاً ثبت شده» می‌دهد', again.data?.already === true, JSON.stringify(again.data).slice(0, 80));

const det = await call(T.ck, 'GET', `/api/teacher/exams/${exId}`);
check('معلم پاسخ‌ها را می‌بیند', Array.isArray(det.data?.text_answers) && det.data.text_answers.length === 1, JSON.stringify(det.data?.text_answers));
check('قبل از تصحیح نمره‌ای ندارد', det.data.text_answers[0].score === null, JSON.stringify(det.data.text_answers[0]));

const gradeRes = await call(T.ck, 'POST', `/api/teacher/exams/${exId}/grade`, { student_id: (await (async () => {
  const d2 = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
  const u = d2.prepare("SELECT id FROM users WHERE role='student' AND username=?").get(row.username);
  d2.close(); return u.id;
})()), score: 16, feedback: 'خوب بود' });
check('ثبت نمرهٔ تشریحی', gradeRes.status === 200 && Number(gradeRes.data?.percent) === 80, JSON.stringify(gradeRes.data));

const rd = await call(S.ck, 'GET', `/api/student/results/${exId}`);
check('کارنامهٔ تشریحی برای دانش‌آموز', rd.status === 200 && Number(rd.data?.percent) === 80, JSON.stringify({ percent: rd.data?.percent }));
check('جزئیات پاسخ‌ها نمایش داده می‌شود (حالت کامل)', rd.data?.hide_detail === false, JSON.stringify({ hide: rd.data?.hide_detail }));
check('کارنامه تشریحی علامت‌گذاری شده', rd.data?.descriptive === true, JSON.stringify({ descriptive: rd.data?.descriptive }));
check('تفکیک درس برای تشریحی خالی است', rd.data?.bySubject && Object.keys(rd.data.bySubject).length === 0, JSON.stringify(rd.data?.bySubject));
const nT2 = await call(T.ck, 'GET', '/api/notifications');
check('پس از تصحیح، نشان معلم صفر می‌شود', Number(nT2.data?.exams) === 0, JSON.stringify({ exams: nT2.data?.exams }));

// ۲) نحوهٔ نمایش کارنامه: فقط درصد
const exScore = await call(T.ck, 'POST', '/api/teacher/exams', {
  title: 'آزمون گزارش‌مودی', subject: 'ریاضی', grade, kind: 'online', report_mode: 'score',
  questions: [{ text: '۱+۱؟', options: ['۱', '۲', '۳', '۴'], answer: 1 }], duration_min: 10,
});
const exScoreId = exScore.data?.id;
const st2 = await call(S.ck, 'POST', `/api/student/exams/${exScoreId}/start`);
await call(S.ck, 'POST', `/api/student/exams/${exScoreId}/submit`, { answers: [1], order: [0] });
const rd2 = await call(S.ck, 'GET', `/api/student/results/${exScoreId}`);
check('حالت «فقط درصد» جزئیات را پنهان می‌کند', rd2.data?.hide_detail === true, JSON.stringify({ hide: rd2.data?.hide_detail, p: rd2.data?.percent }));

console.log(`\nنتیجه تست آزمون تشریحی و کارنامه: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
