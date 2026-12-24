// تست: جلسهٔ کامل مشاور، یادآوری، صف کار، جست‌وجو و پیام گروهی
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-cou-'));
const PORT = 5400 + Math.floor(Math.random() * 200);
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
const mk = await call(M, 'POST', '/api/manager/counselors', { full_name: 'مشاور تست', username: 'co_test', password: '123456', counselor_grades: [4, 5, 6, 7, 8, 9] });
check('ساخت مشاور', mk.status === 200 || mk.status === 201, JSON.stringify(mk.data));
const C = await login('counselor', 'co_test');
check('ورود مشاور', !!C);
const st = await call(C, 'GET', '/api/counselor/students');
const student = (st.data || [])[0];
check('فهرست دانش‌آموزان', !!student, JSON.stringify((st.data || []).length));

const start = new Date(Date.now() + 3600e3).toISOString();
const se = await call(C, 'POST', '/api/counselor/sessions', { student_id: student.id, title: 'جلسهٔ برنامه‌ریزی', starts_at: start, kind: 'phone', attendee: 'both', duration_min: 45, notes: 'بررسی برنامهٔ هفته', next_action: 'تماس با ولی', next_action_at: new Date(Date.now() + 2 * 864e5).toISOString() });
check('ثبت جلسهٔ کامل', se.status === 200 && se.data.id > 0, JSON.stringify(se.data));
const list = await call(C, 'GET', '/api/counselor/sessions');
const sess = (list.data || []).find((x) => x.id === se.data.id);
check('فیلدهای جلسه ذخیره شد', sess && sess.kind === 'phone' && sess.attendee === 'both' && Number(sess.duration_min) === 45 && sess.next_action === 'تماس با ولی', JSON.stringify(sess).slice(0, 160));
const up = await call(C, 'PUT', `/api/counselor/sessions/${se.data.id}`, { status: 'completed', outcome: 'برنامه تنظیم شد' });
check('ثبت نتیجهٔ جلسه', up.status === 200, JSON.stringify(up.data));

const wl = await call(C, 'GET', '/api/counselor/workload');
check('صف کار مشاور', wl.status === 200 && typeof wl.data.students_without_plan === 'number', JSON.stringify(wl.data));
const sr = await call(C, 'GET', '/api/counselor/search?q=' + encodeURIComponent(student.full_name.split(' ')[0]));
check('جست‌وجوی مشاور', sr.status === 200 && (sr.data.students || []).some((s) => s.id === student.id), JSON.stringify(sr.data.students?.length));

const pre = await call(C, 'POST', `/api/counselor/sessions/${se.data.id}/remind`, {});
check('برآورد مخاطبان یادآوری', pre.status === 200 && pre.data.needs_confirm === true && pre.data.audience > 0, JSON.stringify(pre.data));
const snd = await call(C, 'POST', `/api/counselor/sessions/${se.data.id}/remind`, { confirm_send: true });
check('یادآوری پیامکی جلسه', snd.status === 200 && snd.data.sent > 0 && snd.data.simulated === true, JSON.stringify(snd.data));

const an = await call(C, 'POST', '/api/counselor/announcements', { title: 'اطلاعیهٔ مشاور', body: 'برنامهٔ هفته را ببینید', target_type: 'all' });
check('ارسال پیام گروهی', an.status === 200 && an.data.id > 0, JSON.stringify(an.data));
const anl = await call(C, 'GET', '/api/counselor/announcements');
check('فهرست اطلاعیه‌های مشاور', (anl.data || []).some((a) => a.title === 'اطلاعیهٔ مشاور'), JSON.stringify((anl.data || []).length));

console.log(`\nنتیجه تست ارتقای پنل مشاور: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
