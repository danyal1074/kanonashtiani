// تست میان‌مدت مشاور: ریسک، قالب/کپی برنامه، توجیه غیبت‌ها و تداخل جلسات
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-comid-'));
const PORT = 5600 + Math.floor(Math.random() * 200);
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
await call(M, 'POST', '/api/manager/counselors', { full_name: 'مشاور میان‌مدت', username: 'co_mid', password: '123456', counselor_grades: [4, 5, 6, 7, 8, 9] });
const C = await login('counselor', 'co_mid');
const st = await call(C, 'GET', '/api/counselor/students');
const db = new DatabaseSync(path.join(tmp, 'data', 'roshd.db'), { readOnly: true });
const row = db.prepare("SELECT u.id, u.national_code FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id IS NOT NULL AND u.active=1 LIMIT 1").get();
const student = { id: row.id, national_code: row.national_code };
check('ورود مشاور و دانش‌آموز', !!C && (st.data || []).some((s) => s.id === student.id));

const risk = await call(C, 'GET', '/api/counselor/risk');
check('هشدار ریسک با دلیل', risk.status === 200 && Array.isArray(risk.data) && risk.data.every((r) => Array.isArray(r.reasons)), JSON.stringify(risk.data).slice(0, 100));
const tpl = await call(C, 'GET', '/api/counselor/plan-templates');
check('قالب‌های برنامه', tpl.status === 200 && Object.keys(tpl.data).length === 3, JSON.stringify(Object.keys(tpl.data || {})));

const week = new Date().toISOString().slice(0, 10);
const cp = await call(C, 'POST', `/api/counselor/plans/${student.id}/copy`, { week_start: week, template: 'review' });
check('اعمال قالب برنامه', cp.status === 200 && cp.data.count === 6, JSON.stringify(cp.data));
const cp2 = await call(C, 'POST', `/api/counselor/plans/${student.id}/copy`, { week_start: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), from_week: week });
check('کپی برنامهٔ هفتهٔ قبل', cp2.status === 200 && cp2.data.count === 6, JSON.stringify(cp2.data));

// توجیه غیبت: ثبت توسط دانش‌آموز و مشاهدهٔ مشاور
const S = await login('student', student.national_code);
const ex = await call(S, 'POST', '/api/student/excuses', { date: new Date().toISOString().slice(0, 10), reason: 'تست میان‌مدت مشاور' });
check('ثبت درخواست توجیه', ex.status === 200, JSON.stringify(ex.data));
const exList = await call(C, 'GET', '/api/counselor/excuses');
check('مشاور توجیه‌ها را می‌بیند', (exList.data || []).some((x) => x.reason === 'تست میان‌مدت مشاور'), JSON.stringify((exList.data || []).length));

// تداخل جلسات
const t1 = new Date(Date.now() + 864e5); t1.setUTCHours(9, 0, 0, 0);
const s1 = await call(C, 'POST', '/api/counselor/sessions', { student_id: student.id, title: 'جلسه اول', starts_at: t1.toISOString(), duration_min: 60 });
check('ثبت جلسهٔ اول', s1.status === 200, JSON.stringify(s1.data));
const t2 = new Date(t1.getTime() + 30 * 60000);
const s2 = await call(C, 'POST', '/api/counselor/sessions', { student_id: student.id, title: 'جلسه متداخل', starts_at: t2.toISOString(), duration_min: 30 });
check('جلوگیری از تداخل', s2.status === 400 && String(s2.data?.error || '').includes('تداخل'), JSON.stringify(s2.data));

console.log(`\nنتیجه تست میان‌مدت مشاور: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
