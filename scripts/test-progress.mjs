// تست تحلیل توصیفی پیشرفت در چهار پنل
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-prog-'));
const PORT = 6000 + Math.floor(Math.random() * 200);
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
await call(M, 'POST', '/api/manager/counselors', { full_name: 'مشاور تحلیل', username: 'co_prog', password: '123456', counselor_grades: [4, 5, 6, 7, 8, 9] });
const C = await login('counselor', 'co_prog');
const db = new DatabaseSync(path.join(tmp, 'data', 'roshd.db'));
const row = db.prepare("SELECT u.id, u.national_code FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id IS NOT NULL AND u.active=1 LIMIT 1").get();

const out = await call(C, 'GET', `/api/counselor/students/${row.id}/progress`);
check('تحلیل مشاور', out.status === 200 && out.data.sections.length >= 6, JSON.stringify(out.data).slice(0, 120));
check('متن توصیفی شامل نام و عدد', /میانگین|مطالعه|برنامه/.test(out.data.sections[0].body) && out.data.student.full_name.length > 2, out.data.sections[0].body);
check('قوت/ریسک/اقدام', Array.isArray(out.data.strengths) && Array.isArray(out.data.risks) && Array.isArray(out.data.actions), JSON.stringify(out.data.risks));
check('نمودار روند', Array.isArray(out.data.metrics.trend), JSON.stringify(out.data.metrics.trend?.length));
check('مقایسه با کلاس', out.data.metrics.class_avg == null || (typeof out.data.metrics.class_avg === 'number' && out.data.metrics.class_size > 0), JSON.stringify({avg:out.data.metrics.class_avg, rank:out.data.metrics.class_rank}));

const T = await login('teacher', 'teacher');
const tov = await call(T, 'GET', '/api/teacher/overview');
const tcls = tov.data.classes[0].id;
const trow = db.prepare("SELECT u.id FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id=? AND u.active=1 LIMIT 1").get(tcls);
const tOut = await call(T, 'GET', `/api/teacher/students/${trow.id}/progress`);
check('تحلیل معلم', tOut.status === 200 && tOut.data.sections.length >= 6, JSON.stringify(tOut.data).slice(0, 80));

const mOut = await call(M, 'GET', `/api/manager/students/${row.id}/progress`);
check('تحلیل مدیر', mOut.status === 200 && mOut.data.sections.length >= 6, JSON.stringify(mOut.data).slice(0, 80));

const S = await login('student', row.national_code);
const sOut = await call(S, 'GET', '/api/student/progress');
check('تحلیل دانش‌آموز', sOut.status === 200 && sOut.data.sections.length >= 6, JSON.stringify(sOut.data).slice(0, 80));

console.log(`\nنتیجه تست تحلیل توصیفی: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
