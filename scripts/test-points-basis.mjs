// تست مبنای امتیاز: حضور والدین در همایش (+) و غیبت در آزمون (−)
// اجرا: node scripts/test-points-basis.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-points-'));
const PORT = 4100 + Math.floor(Math.random() * 400);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '2000', ROSHD_USER_RPS: '200', ROSHD_HOST: '127.0.0.1' };

const { spawnSync } = await import('node:child_process');
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'inherit' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }

const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok ? '' : '  ' + extra}`); };

const login = async (role, identifier, password = '123456') => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, identifier, password }) });
  return { status: r.status, ck: r.headers.get('set-cookie')?.split(';')[0] };
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const S = await login('student', 'student');
const T = await login('teacher', 'teacher');
const M = await login('manager', 'manager');
check('ورود دانش‌آموز/معلم/مدیر', S.status === 200 && T.status === 200 && M.status === 200);

const prof0 = await call(S.ck, 'GET', '/api/student/profile');
const myName = prof0.data?.info?.full_name;
const ledger0 = prof0.data?.ledger || [];
check('پروفایل دانش‌آموز خوانده شد', Boolean(myName), JSON.stringify(prof0.data).slice(0, 80));

// پیدا کردن شناسه دانش‌آموز از فهرست معلم
const tStudents = await call(T.ck, 'GET', '/api/teacher/students');
const me = (tStudents.data || []).find((x) => x.full_name === myName);
check('دانش‌آموز در فهرست معلم پیدا شد', Boolean(me), `name=${myName}`);

// ---------- ۱) همایش والدین ----------
const create = await call(M.ck, 'POST', '/api/manager/seminars', { title: 'همایش آزمایشی والدین', held_at: '2026-12-10', location: 'سالن', points: 10 });
check('ساخت همایش', create.status === 200 && create.data?.id > 0, JSON.stringify(create.data));
const semId = create.data?.id;

const forbidden = await call(T.ck, 'POST', '/api/manager/seminars', { title: 'x' });
check('معلم اجازه ساخت همایش ندارد', forbidden.status === 403, String(forbidden.status));

const attList = await call(M.ck, 'GET', `/api/manager/seminars/${semId}/attendance`);
check('فهرست حضور همایش', attList.status === 200 && Array.isArray(attList.data?.students) && attList.data.students.length > 0);

const markPresent = await call(M.ck, 'POST', `/api/manager/seminars/${semId}/attendance`, { student_id: me?.id, status: 'present' });
check('ثبت حضور والدین', markPresent.status === 200, JSON.stringify(markPresent.data));

const semesterPoints = (l) => (l || []).filter((x) => x.category === 'همایش والدین');
let prof = await call(S.ck, 'GET', '/api/student/profile');
let semRows = semesterPoints(prof.data?.ledger);
check('امتیاز مثبت همایش ثبت شد (۱۰)', semRows.length === 1 && semRows[0].amount === 10, JSON.stringify(semRows));

await call(M.ck, 'POST', `/api/manager/seminars/${semId}/attendance`, { student_id: me?.id, status: 'present' });
prof = await call(S.ck, 'GET', '/api/student/profile');
semRows = semesterPoints(prof.data?.ledger);
check('ثبت دوباره حضور امتیاز تکراری نمی‌سازد', semRows.length === 1, String(semRows.length));

await call(M.ck, 'POST', `/api/manager/seminars/${semId}/attendance`, { student_id: me?.id, status: 'absent' });
prof = await call(S.ck, 'GET', '/api/student/profile');
check('تغییر به غایب، امتیاز همایش را برمی‌دارد', semesterPoints(prof.data?.ledger).length === 0);

await call(M.ck, 'POST', `/api/manager/seminars/${semId}/attendance`, { student_id: me?.id, status: 'present' });
prof = await call(S.ck, 'GET', '/api/student/profile');
check('بازگشت به حاضر، امتیاز را دوباره می‌دهد', semesterPoints(prof.data?.ledger).length === 1);

// ---------- ۲) غیبت در آزمون ----------
const exams = await call(T.ck, 'GET', '/api/teacher/exams');
let exam = null;
for (const e of exams.data || []) {
  const d = await call(T.ck, 'GET', `/api/teacher/exams/${e.id}`);
  if ((d.data?.students || []).some((s) => s.id === me?.id)) { exam = d.data; break; }
}
check('آزمونی شامل این دانش‌آموز پیدا شد', Boolean(exam), `exams=${(exams.data || []).length}`);

if (exam) {
  const absent = await call(T.ck, 'POST', `/api/teacher/exams/${exam.id}/absence`, { student_id: me.id, absent: true });
  check('ثبت غیبت در آزمون', absent.status === 200, JSON.stringify(absent.data));

  prof = await call(S.ck, 'GET', '/api/student/profile');
  const absRows = (prof.data?.ledger || []).filter((x) => x.category === 'غیبت در آزمون');
  check('امتیاز منفی غیبت ثبت شد (−۱۰)', absRows.length === 1 && absRows[0].amount === -10, JSON.stringify(absRows));

  await call(T.ck, 'POST', `/api/teacher/exams/${exam.id}/absence`, { student_id: me.id, absent: true });
  prof = await call(S.ck, 'GET', '/api/student/profile');
  check('ثبت دوباره غیبت امتیاز تکراری نمی‌سازد', (prof.data?.ledger || []).filter((x) => x.category === 'غیبت در آزمون').length === 1);

  const unmark = await call(T.ck, 'POST', `/api/teacher/exams/${exam.id}/absence`, { student_id: me.id, absent: false });
  prof = await call(S.ck, 'GET', '/api/student/profile');
  check('برداشتن غیبت، امتیاز منفی را پاک می‌کند', unmark.status === 200 && (prof.data?.ledger || []).filter((x) => x.category === 'غیبت در آزمون').length === 0);

  // شرکت در آزمون باید غیبت را خودکار پاک کند
  await call(T.ck, 'POST', `/api/teacher/exams/${exam.id}/absence`, { student_id: me.id, absent: true });
  const n = (exam.questions || []).length;
  await call(T.ck, 'POST', `/api/teacher/exams/${exam.id}/result`, { student_id: me.id, answers: Array.from({ length: n }, () => 0) });
  prof = await call(S.ck, 'GET', '/api/student/profile');
  const detail = await call(T.ck, 'GET', `/api/teacher/exams/${exam.id}`);
  check('شرکت در آزمون، غیبت را خودکار پاک می‌کند', (prof.data?.ledger || []).filter((x) => x.category === 'غیبت در آزمون').length === 0 && !(detail.data?.absences || []).some((a) => a.student_id === me.id));
}

// ---------- ۳) حذف همایش، امتیاز را پاک می‌کند ----------
await call(M.ck, 'DELETE', `/api/manager/seminars/${semId}`);
prof = await call(S.ck, 'GET', '/api/student/profile');
check('حذف همایش، امتیازهای آن را پاک می‌کند', semesterPoints(prof.data?.ledger).length === 0);

console.log(`\nنتیجه تست مبناهای امتیاز: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* پاک‌سازی پوشه موقت در ویندوز ممکن است قفل باشد */ }
process.exit(fail ? 1 : 0);
