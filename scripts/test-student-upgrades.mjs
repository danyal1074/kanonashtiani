// تست: توجیه غیبت، پیش‌نویس آزمون، جست‌وجو، تقویم، گزارش هفتگی و پاداش امتیازی
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-sup-'));
const PORT = 5200 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
env.ROSHD_SMS_PROVIDER = 'simulated'; env.ROSHD_DEMO = '1';
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }
const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${n}${ok ? '' : '  ' + extra}`); };
const login = async (role, id) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, identifier: id, password: '123456' }) });
  return r.headers.get('set-cookie')?.split(';')[0];
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const db = new DatabaseSync(path.join(tmp, 'data', 'roshd.db'), { readOnly: true });
const T = await login('teacher', 'teacher');
const ov = await call(T, 'GET', '/api/teacher/overview');
const cls = ov.data.classes[0];
const roster = await call(T, 'GET', `/api/teacher/students?class=${cls.id}`);
const row = db.prepare("SELECT u.id, u.national_code FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id=? AND u.active=1 LIMIT 1").get(cls.id);
const stu = { id: row.id, national_code: row.national_code };
const S = await login('student', stu.national_code);
check('ورود معلم و دانش‌آموز', !!T && !!S, JSON.stringify(stu));

// توجیه غیبت
const ex = await call(S, 'POST', '/api/student/excuses', { date: new Date().toISOString().slice(0, 10), reason: 'بیماری با گواهی پزشک' });
check('ثبت درخواست توجیه', ex.status === 200 && ex.data.id > 0, JSON.stringify(ex.data));
const tlist = await call(T, 'GET', '/api/teacher/excuses');
check('معلم درخواست را می‌بیند', (tlist.data || []).some((x) => x.id === ex.data.id), JSON.stringify((tlist.data || []).length));
const rv = await call(T, 'POST', `/api/teacher/excuses/${ex.data.id}/review`, { status: 'approved', comment: 'تأیید شد' });
check('بررسی توجیه', rv.status === 200, JSON.stringify(rv.data));

// آزمون: ساخت + پیش‌نویس
const mk = await call(T, 'POST', '/api/teacher/exams', { title: 'آزمون پیش‌نویس', kind: 'online', subject: 'ریاضی', class_id: cls.id, duration_min: 20, questions: [{ text: '۱+۱', options: ['۱', '۲', '۳', '۴'], answer: 1 }, { text: '۲+۲', options: ['۲', '۴', '۶', '۸'], answer: 1 }] });
const examId = mk.data.id;
const s1 = await call(S, 'POST', `/api/student/exams/${examId}/start`, {});
check('شروع آزمون', s1.status === 200, JSON.stringify(s1.data).slice(0, 100));
const dr = await call(S, 'POST', `/api/student/exams/${examId}/draft`, { answers: [1, 3] });
check('ذخیرهٔ پیش‌نویس', dr.status === 200, JSON.stringify(dr.data));
const s2 = await call(S, 'POST', `/api/student/exams/${examId}/start`, {});
check('بازیابی پیش‌نویس', (s2.data?.draft || []).join(',') === '1,3', JSON.stringify(s2.data?.draft));

// جست‌وجو/تقویم/گزارش
const se = await call(S, 'GET', '/api/student/search?q=' + encodeURIComponent('پیش‌نویس'));
check('جست‌وجوی دانش‌آموز', se.status === 200 && (se.data.exams || []).some((x) => x.id === examId), JSON.stringify(se.data.exams));
const ag = await call(S, 'GET', '/api/student/agenda');
check('تقویم یکپارچه', ag.status === 200 && Array.isArray(ag.data.items), JSON.stringify(ag.data).slice(0, 100));
const wr = await call(S, 'GET', '/api/student/weekly-report');
check('گزارش هفتگی', wr.status === 200 && typeof wr.data.assignments.total === 'number', JSON.stringify(wr.data));
const rw = await call(S, 'GET', '/api/student/rewards');
check('فهرست پاداش‌ها', rw.status === 200 && rw.data.items.length === 3, JSON.stringify(rw.data));

// پاداش: امتیاز کم → خطا، سپس افزودن امتیاز و دریافت کد
const low = await call(S, 'POST', '/api/student/rewards/redeem', { key: 'discount10' });
check('پاداش با امتیاز کم رد می‌شود', low.status === 400, JSON.stringify(low.data));
const add = await call(T, 'POST', `/api/teacher/students/${stu.id}/points`, { amount: 50, reason: 'تست پاداش' });
check('افزودن امتیاز', add.status === 200, JSON.stringify(add.data));
for (let i = 0; i < 9; i++) await call(T, 'POST', `/api/teacher/students/${stu.id}/points`, { amount: 50, reason: 'تست پاداش' });
const red = await call(S, 'POST', '/api/student/rewards/redeem', { key: 'discount10' });
check('دریافت کد تخفیف با امتیاز', red.status === 200 && /^RWD-/.test(red.data.code || ''), JSON.stringify(red.data));

console.log(`\nنتیجه تست ارتقای پنل دانش‌آموز: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
