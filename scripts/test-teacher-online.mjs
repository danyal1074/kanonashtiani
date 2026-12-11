// تست برگزاری کلاس آنلاین توسط معلم
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-online-'));
const PORT = 4700 + Math.floor(Math.random() * 200);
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
  return r.headers.get('set-cookie')?.split(';')[0];
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const T = await login('teacher', 'teacher');
const ov = await call(T, 'GET', '/api/teacher/overview');
const cls = ov.data.classes[0];
check('ورود معلم و کلاس', !!T && !!cls, '');

const mk = await call(T, 'POST', '/api/teacher/online-sessions', { class_id: cls.id, title: 'کلاس تست آنلاین', duration_min: 60 });
check('ساخت جلسهٔ آنلاین', mk.status === 200 && /^https?:\/\//.test(mk.data.room_url || ''), JSON.stringify(mk.data));
const list = await call(T, 'GET', '/api/teacher/online-sessions');
check('جلسه در فهرست معلم', (list.data.sessions || []).some((x) => x.id === mk.data.id), '');

const S = await login('student', 'student');
const sList = await call(S, 'GET', '/api/student/online-classes');
const found = (sList.data.classes || []).find((c) => c.local && String(c.classId) === `local-${mk.data.id}`);
check('دانش‌آموز جلسه را با لینک می‌بیند', !!found && /^https?:\/\//.test(found.joinUrl || ''), JSON.stringify(found));

const other = await login('teacher', 'teacher');
const end = await call(T, 'POST', `/api/teacher/online-sessions/${mk.data.id}/end`, {});
check('پایان کلاس', end.status === 200, JSON.stringify(end.data));
const sList2 = await call(S, 'GET', '/api/student/online-classes');
check('جلسهٔ پایان‌یافته از دید دانش‌آموز حذف شد', !(sList2.data.classes || []).some((c) => c.local && String(c.classId) === `local-${mk.data.id}`), '');

const delRes = await call(T, 'DELETE', `/api/teacher/online-sessions/${mk.data.id}`);
check('حذف جلسه توسط معلم', delRes.status === 200, JSON.stringify(delRes.data));
const bad = await call(S, 'POST', '/api/teacher/online-sessions', { class_id: cls.id, title: 'x' });
check('دانش‌آموز اجازهٔ ساخت ندارد', bad.status === 403, JSON.stringify(bad.data));

console.log(`\nنتیجه تست کلاس آنلاین: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
