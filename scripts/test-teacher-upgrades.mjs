// تست: ویرایش تکلیف، تأخیر در حضور، حذف امتیاز، صف کار، جست‌وجو، آزمون جبرانی و یادآوری پیامکی
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-tup-'));
const PORT = 5000 + Math.floor(Math.random() * 200);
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

const T = await login('teacher', 'teacher');
const ov = await call(T, 'GET', '/api/teacher/overview');
const cls = ov.data.classes[0];
check('ورود معلم و کلاس', !!T && !!cls);

// تکلیف و ویرایش
const asg = await call(T, 'POST', '/api/teacher/assignments', { class_ids: [cls.id], subject: 'ریاضی', title: 'تکلیف ویرایشی', deadline: new Date(Date.now() + 864e5).toISOString() });
const list = await call(T, 'GET', '/api/teacher/assignments');
const a = (list.data || []).find((x) => x.title === 'تکلیف ویرایشی');
check('ساخت تکلیف', asg.status === 200 && !!a, JSON.stringify(asg.data));
const ed = await call(T, 'PUT', `/api/teacher/assignments/${a.id}`, { title: 'تکلیف ویرایش‌شده', deadline: new Date(Date.now() + 2 * 864e5).toISOString(), reward_points: 7 });
check('ویرایش تکلیف', ed.status === 200, JSON.stringify(ed.data));
const det = await call(T, 'GET', `/api/teacher/assignments/${a.id}`);
check('عنوان و امتیاز جدید ذخیره شد', det.data.title === 'تکلیف ویرایش‌شده' && Number(det.data.reward_points) === 7, JSON.stringify({ t: det.data.title, r: det.data.reward_points }));

// یادآوری پیامکی تکلیف
const rem = await call(T, 'POST', `/api/teacher/assignments/${a.id}/remind`, {});
check('یادآوری تکلیف (برآورد/شبیه‌سازی)', rem.status === 200 && (rem.data.needs_confirm || rem.data.sent > 0), JSON.stringify(rem.data));

// تأخیر در حضور و غیاب
const att = await call(T, 'POST', '/api/teacher/attendance', { class_id: cls.id, date: new Date().toISOString().slice(0, 10), records: [{ student_id: det.data.students[0]?.id, status: 'late' }] });
check('ثبت وضعیت تأخیر', att.status === 200 && (att.data.late === 1 || att.data.present === 0), JSON.stringify(att.data));

// امتیاز و حذف آن
const stu = det.data.students[0].id;
const pt = await call(T, 'POST', `/api/teacher/students/${stu}/points`, { amount: 4, reason: 'تست' });
const hist = await call(T, 'GET', `/api/teacher/students/${stu}/points`);
const pid = hist.data.rows[0].id;
const delp = await call(T, 'DELETE', `/api/teacher/points/${pid}`);
check('حذف ثبت امتیاز', pt.status === 200 && delp.status === 200, JSON.stringify(delp.data));

// صف کار و جست‌وجو
const wl = await call(T, 'GET', '/api/teacher/workload');
check('صف کار معلم', wl.status === 200 && typeof wl.data.submissions === 'number', JSON.stringify(wl.data));
const se = await call(T, 'GET', '/api/teacher/search?q=' + encodeURIComponent('تکلیف ویرایش‌شده'));
check('جست‌وجوی معلم تکلیف را می‌یابد', se.status === 200 && (se.data.assignments || []).some((x) => x.id === a.id), JSON.stringify(se.data.assignments));

// آزمون جبرانی
const ex = await call(T, 'POST', '/api/teacher/exams', { title: 'آزمون جبرانی پایه', kind: 'online', subject: 'ریاضی', class_id: cls.id, duration_min: 10, questions: [{ text: '۱+۱؟', options: ['۱', '۲', '۳', '۴'], answer: 1 }] });
const mk = await call(T, 'POST', `/api/teacher/exams/${ex.data.id}/makeup`, {});
check('ساخت آزمون جبرانی', mk.status === 200 && mk.data.students > 0, JSON.stringify(mk.data));

console.log(`\nنتیجه تست ارتقای پنل معلم: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
