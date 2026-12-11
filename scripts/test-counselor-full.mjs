// تست کامل میان‌مدت مشاور: بانک مباحث، ردیاب اجرا، تحلیل آزمون، هدف، دستیار هوشمند و برنامهٔ دانش‌آموز
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-cofull-'));
const PORT = 5800 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
env.ROSHD_SMS_PROVIDER = 'simulated'; env.ROSHD_DEMO = '1';
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }
const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${n}${ok ? '' : '  ' + extra}`); };
const login = async (role, id, pw = '123456') => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, identifier: id, password: pw }) });
  return r.headers.get('set-cookie')?.split(';')[0];
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const M = await login('manager', 'manager');
await call(M, 'POST', '/api/manager/counselors', { full_name: 'مشاور کامل', username: 'co_full', password: '123456', counselor_grades: [4, 5, 6, 7, 8, 9] });
const C = await login('counselor', 'co_full');
const db = new DatabaseSync(path.join(tmp, 'data', 'roshd.db'));
const row = db.prepare("SELECT u.id, u.national_code, s.grade FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id IS NOT NULL AND u.active=1 LIMIT 1").get();
const student = { id: row.id, national_code: row.national_code, grade: row.grade };
const S = await login('student', student.national_code);
check('ورود مشاور و دانش‌آموز', !!C && !!S);

const topics = await call(C, 'GET', `/api/counselor/topics?grade=${student.grade}`);
check('بانک مباحث پایه', topics.status === 200 && Object.keys(topics.data.subjects).length > 0, JSON.stringify(Object.keys(topics.data.subjects || {})));

const week = new Date().toISOString().slice(0, 10);
const wd = new Date(week + 'T00:00:00Z').getUTCDay();
const wsDate = new Date(Date.parse(week) - ((wd + 1) % 7) * 864e5).toISOString().slice(0, 10);
const tasks = [{ weekday: 0, subject: 'ریاضی', title: 'تمرین', target: 2, done: false }, { weekday: 1, subject: 'علوم', title: 'مرور', target: 1, done: false }];
const put = await call(C, 'PUT', `/api/counselor/plans/${student.id}`, { week_start: wsDate, tasks });
check('ثبت برنامه', put.status === 200, JSON.stringify(put.data));
await call(S, 'POST', '/api/student/pomodoro', { subject: 'ریاضی', minutes: 50 });
await call(S, 'POST', '/api/student/pomodoro', { subject: 'ادبیات', minutes: 30 });
const ex = await call(C, 'GET', `/api/counselor/plans/execution?student_id=${student.id}&week_start=${wsDate}`);
check('ردیاب اجرا با پومودورو', ex.status === 200 && ex.data.tasks.length === 2 && Number(ex.data.days[wsDate]?.actual) >= 50, JSON.stringify(ex.data.totals));

// نتیجهٔ آزمون مصنوعی برای تحلیل
db.prepare("INSERT INTO exams (center_id,title,kind,subject,grade,class_id,duration_min,questions,created_by) VALUES (1,'آزمون تحلیل','online','ریاضی',?,?,20,?,1)")
  .run(student.grade, null, JSON.stringify([{ text: '۱+۱', options: ['۱', '۲', '۳', '۴'], answer: 1, subject: 'ریاضی' }, { text: 'آب چیست', options: ['ماده', 'انرژی', 'نیرو', 'نور'], answer: 0, subject: 'علوم' }]));
const exId = db.prepare('SELECT last_insert_rowid() id').get().id;
db.prepare("INSERT INTO exam_results (exam_id,student_id,answers,correct,wrong,blank,percent) VALUES (?,?,?,?,?,?,?)").run(exId, student.id, JSON.stringify([1, 3]), 1, 1, 0, 50);
const an = await call(C, 'GET', `/api/counselor/students/${student.id}/analysis`);
check('تحلیل آزمون و ضعف مبحثی', an.status === 200 && an.data.subjects.length >= 2 && an.data.weak.length >= 1, JSON.stringify(an.data.subjects));
const goal = await call(C, 'PUT', `/api/counselor/students/${student.id}/goal`, { target_percent: 80 });
check('ثبت هدف درصدی', goal.status === 200 && goal.data.target === 80, JSON.stringify(goal.data));
const an2 = await call(C, 'GET', `/api/counselor/students/${student.id}/analysis`);
check('مقایسه با هدف', an2.data.target === 80, JSON.stringify(an2.data.target));

const ai = await call(C, 'GET', `/api/counselor/students/${student.id}/ai-insight`);
check('دستیار هوشمند', ai.status === 200 && ai.data.suggested_tasks.length === 4 && ai.data.bullets.length > 0, JSON.stringify(ai.data.bullets));
const ap = await call(C, 'POST', `/api/counselor/students/${student.id}/ai-plan`, { week_start: wsDate, tasks: ai.data.suggested_tasks, confirm: true });
check('اعمال پیشنهاد با تأیید', ap.status === 200 && ap.data.count === 4, JSON.stringify(ap.data));

const splan = await call(S, 'GET', '/api/student/plan');
check('نمایش برنامهٔ مشاور برای دانش‌آموز', splan.status === 200 && splan.data.tasks.length === 4, JSON.stringify(splan.data.tasks?.length));
const toggle = await call(S, 'POST', '/api/student/plan/task', { index: 0, done: true });
check('تیک انجام توسط دانش‌آموز', toggle.status === 200 && toggle.data.done === true, JSON.stringify(toggle.data));

const wl = await call(C, 'GET', '/api/counselor/workload');
check('صف کار با فهرست‌های قابل اقدام', wl.status === 200 && Array.isArray(wl.data.list_sessions_today) && Array.isArray(wl.data.list_overdue) && Array.isArray(wl.data.list_without_plan), JSON.stringify(wl.data).slice(0, 100));

console.log(`\nنتیجه تست کامل مشاور: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
