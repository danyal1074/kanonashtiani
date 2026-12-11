// تست تقسیم دانش‌آموزان بین دو کلاس هم‌پایه
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-split-'));
const PORT = 4350 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }

const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const t = db.prepare("SELECT id FROM users WHERE role='teacher' LIMIT 1").get();
const c1 = db.prepare('SELECT c.* FROM classes c JOIN teacher_classes tc ON tc.class_id=c.id WHERE tc.teacher_id=? LIMIT 1').get(t.id)
  || db.prepare('SELECT c.* FROM classes c JOIN schedule sc ON sc.class_id=c.id WHERE sc.teacher_id=? LIMIT 1').get(t.id);
db.prepare('INSERT INTO classes(id,center_id,grade,name) VALUES(901,1,?,?)').run(c1.grade, 'کلاس دوم تست');
db.prepare('INSERT INTO teacher_classes(teacher_id,class_id,subject) VALUES(?,?,?)').run(t.id, 901, 'ریاضی');
db.prepare('INSERT INTO classes(id,center_id,grade,name) VALUES(902,1,?,?)').run(c1.grade + 1, 'کلاس پایهٔ دیگر');
db.prepare('INSERT INTO teacher_classes(teacher_id,class_id,subject) VALUES(?,?,?)').run(t.id, 902, 'ریاضی');
db.prepare('INSERT INTO classes(id,center_id,grade,name) VALUES(903,1,?,?)').run(c1.grade, 'کلاس معلم دیگر');

db.prepare('INSERT INTO classes(id,center_id,grade,name) VALUES(904,2,?,?)').run(c1.grade, 'کلاس کانون دیگر');
const students = db.prepare('SELECT user_id FROM students WHERE class_id=? LIMIT 3').all(c1.id);
db.close();

const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${n}${ok ? '' : '  ' + extra}`); };
const login = async () => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'teacher', identifier: 'teacher', password: '123456' }) });
  return r.headers.get('set-cookie')?.split(';')[0];
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const ck = await login();
check('ورود معلم', !!ck);
const s1 = await call(ck, 'GET', `/api/teacher/classes/${c1.id}/students`);
check('دریافت دانش‌آموزان کلاس', s1.status === 200 && Array.isArray(s1.data.students), JSON.stringify(s1.data).slice(0, 90));
check('دانش‌آموزان کلاس موجودند', s1.data.students.length >= 3, JSON.stringify(s1.data.students.length));

const moveIds = students.map((x) => x.user_id).slice(0, 2);
const mv = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: 901, student_ids: moveIds });
check('انتقال دو دانش‌آموز', mv.status === 200 && mv.data.moved === 2, JSON.stringify(mv.data));
const s2 = await call(ck, 'GET', '/api/teacher/classes/901/students');
check('دانش‌آموزان در کلاس مقصد دیده می‌شوند', s2.data.students.some((s) => s.id === moveIds[0]), JSON.stringify(s2.data.students.map((s) => s.id)));
const s3 = await call(ck, 'GET', `/api/teacher/classes/${c1.id}/students`);
check('از کلاس مبدأ حذف شدند', !s3.data.students.some((s) => s.id === moveIds[0]), '');

const wrongGrade = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: 902, student_ids: moveIds });
check('انتقال بین پایه‌های مختلف رد می‌شود', wrongGrade.status === 400, JSON.stringify(wrongGrade.data));
const sameClass = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: c1.id, student_ids: moveIds });
check('انتقال به همان کلاس رد می‌شود', sameClass.status === 400, JSON.stringify(sameClass.data));
const remain = (await call(ck, 'GET', `/api/teacher/classes/${c1.id}/students`)).data.students.map((x) => x.id);
const foreign = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: 903, student_ids: remain.slice(0, 1) });
check('انتقال به کلاس دیگر همان کانون مجاز است', foreign.status === 200, JSON.stringify(foreign.data));
const otherCenter = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: 904, student_ids: moveIds });
check('انتقال به کانون دیگر ممنوع است', [400, 403, 404].includes(otherCenter.status), JSON.stringify(otherCenter.data));
const empty = await call(ck, 'POST', `/api/teacher/classes/${c1.id}/move-students`, { to_class_id: 901, student_ids: [] });
check('انتخاب خالی رد می‌شود', empty.status === 400, JSON.stringify(empty.data));
const outsider = await call(ck, 'GET', '/api/teacher/classes/903/students');
check('دیدن دانش‌آموزان کلاس دیگر همان کانون مجاز است', outsider.status === 200, JSON.stringify(outsider.data));
const allClasses = await call(ck, 'GET', '/api/classes');
check('فهرست کلاس‌های کانون', allClasses.status === 200 && Array.isArray(allClasses.data.classes) && allClasses.data.classes.length >= 3, JSON.stringify(allClasses.data?.classes?.length));

// مدیر هم دسترسی دارد
const mgr = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'manager', identifier: 'manager', password: '123456' }) });
const mck = mgr.headers.get('set-cookie')?.split(';')[0];
check('ورود مدیر', !!mck);
const mList = await call(mck, 'GET', '/api/classes');
check('مدیر فهرست کلاس‌ها را می‌بیند', mList.status === 200 && mList.data.classes.length >= 3, JSON.stringify(mList.status));
const mStud = await call(mck, 'GET', `/api/teacher/classes/${c1.id}/students`);
check('مدیر دانش‌آموزان کلاس را می‌بیند', mStud.status === 200 && Array.isArray(mStud.data.students), JSON.stringify(mStud.data).slice(0, 80));
const m2 = await call(mck, 'POST', '/api/teacher/classes/' + c1.id + '/move-students', { to_class_id: 901, student_ids: mStud.data.students.slice(0, 1).map((x) => x.id) });
check('مدیر می‌تواند انتقال دهد', m2.status === 200 && m2.data.moved === 1, JSON.stringify(m2.data));

console.log(`\nنتیجه تست تقسیم کلاس: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
