// تست ثبت امتیاز مثبت/منفی توسط معلم از صفحهٔ حضور و غیاب
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-tpts-'));
const PORT = 4400 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }

const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const t = db.prepare("SELECT id FROM users WHERE role='teacher' LIMIT 1").get();
const myClass = db.prepare('SELECT class_id FROM teacher_classes WHERE teacher_id=? LIMIT 1').get(t.id)?.class_id;
const mine = db.prepare('SELECT user_id FROM students WHERE class_id=? LIMIT 1').get(myClass);
const otherClass = db.prepare('INSERT INTO classes(center_id,grade,name) VALUES(1,9,?)').run('کلاس بیرونی تست').lastInsertRowid;
const foreign = db.prepare('SELECT user_id FROM students WHERE class_id<>? LIMIT 1').get(myClass);
db.prepare('UPDATE students SET class_id=? WHERE user_id=?').run(Number(otherClass), foreign.user_id);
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

const att = await call(ck, 'GET', `/api/teacher/attendance?class_id=${myClass}&date=${new Date().toISOString().slice(0, 10)}`);
check('فهرست حضور با امتیاز فعلی', att.status === 200 && att.data.students.every((s) => s.points !== undefined), JSON.stringify(att.data?.students?.[0]));

const add = await call(ck, 'POST', `/api/teacher/students/${mine.user_id}/points`, { amount: 7, reason: 'مشارکت فعال در کلاس' });
check('ثبت امتیاز مثبت', add.status === 200 && add.data.total >= 7, JSON.stringify(add.data));

const minus = await call(ck, 'POST', `/api/teacher/students/${mine.user_id}/points`, { amount: -3, reason: 'بی‌نظمی' });
check('ثبت امتیاز منفی', minus.status === 200 && minus.data.total === add.data.total - 3, JSON.stringify({ before: add.data.total, after: minus.data?.total }));

const hist = await call(ck, 'GET', `/api/teacher/students/${mine.user_id}/points`);
check('سابقهٔ امتیازها ثبت شده', hist.status === 200 && hist.data.rows.length >= 2, JSON.stringify(hist.data?.rows?.slice(0, 2)));
check('دستهٔ مثبت و منفی درست است', hist.data.rows.some((r) => r.category === 'امتیاز مثبت معلم') && hist.data.rows.some((r) => r.category === 'امتیاز منفی معلم'), JSON.stringify(hist.data?.rows?.map((r) => r.category)));

const zero = await call(ck, 'POST', `/api/teacher/students/${mine.user_id}/points`, { amount: 0 });
check('امتیاز صفر رد می‌شود', zero.status === 400, JSON.stringify(zero.data));
const big = await call(ck, 'POST', `/api/teacher/students/${mine.user_id}/points`, { amount: 500 });
check('امتیاز بیش از ۱۰۰ رد می‌شود', big.status === 400, JSON.stringify(big.data));
const outs = await call(ck, 'POST', `/api/teacher/students/${foreign.user_id}/points`, { amount: 5 });
check('دانش‌آموز کلاس دیگر مجاز نیست', [403, 404].includes(outs.status), JSON.stringify(outs.data));

console.log(`\nنتیجه تست امتیاز معلم: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
