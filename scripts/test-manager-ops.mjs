// تست: هشدارها، جست‌وجوی سراسری، بایگانی کارکنان و پیامک اطلاعیه
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-mgr-'));
const PORT = 4900 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
env.ROSHD_SMS_PROVIDER = 'simulated'; env.ROSHD_DEMO = '1'; delete env.ROSHD_SMS_API_KEY;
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

const M = await login('manager', 'manager');
check('ورود مدیر', !!M);
const alerts = await call(M, 'GET', '/api/manager/alerts');
check('هشدارهای عملیاتی', alerts.status === 200 && Array.isArray(alerts.data), JSON.stringify(alerts.data).slice(0, 80));

const meta = await call(M, 'GET', '/api/manager/meta');
const teacher = (meta.data.teachers || [])[0];
const cname = (meta.data.classes || [])[0]?.name || '';
const s = await call(M, 'GET', '/api/manager/search?q=' + encodeURIComponent(teacher.full_name.split(' ')[0]));
check('جست‌وجو: معلم پیدا می‌شود', s.status === 200 && (s.data.staff || []).some((x) => x.id === teacher.id), JSON.stringify(s.data.staff).slice(0, 80));
const sc = await call(M, 'GET', '/api/manager/search?q=' + encodeURIComponent(cname.slice(0, 3)));
check('جست‌وجو: کلاس پیدا می‌شود', sc.status === 200 && Array.isArray(sc.data.classes), JSON.stringify(sc.data.classes).slice(0, 60));

// بایگانی معلم
const del = await call(M, 'DELETE', `/api/manager/teachers/${teacher.id}`);
check('حذف معلم → بایگانی', del.status === 200 && del.data.archived === true, JSON.stringify(del.data));
const arch = await call(M, 'GET', '/api/manager/archive/staff');
check('معلم در بایگانی کارکنان', Array.isArray(arch.data) && arch.data.some((x) => x.id === teacher.id), JSON.stringify({ status: arch.status, body: arch.data }).slice(0, 160));
const rest = await call(M, 'POST', `/api/manager/staff/${teacher.id}/restore`, {});
check('بازگردانی معلم', rest.status === 200, JSON.stringify(rest.data));

// پیامک اطلاعیه
const ann = await call(M, 'POST', '/api/manager/announcements', { title: 'اطلاعیه پیامکی تست', body: 'متن تست', target_type: 'all' });
check('ساخت اطلاعیه', ann.status === 200, JSON.stringify(ann.data).slice(0, 80));
const pre = await call(M, 'POST', `/api/manager/announcements/${ann.data.id}/sms`, {});
check('برآورد مخاطبان پیامک', pre.status === 200 && pre.data.needs_confirm === true && pre.data.audience > 0, JSON.stringify(pre.data));
const send = await call(M, 'POST', `/api/manager/announcements/${ann.data.id}/sms`, { confirm_send: true });
check('ارسال پیامک (شبیه‌سازی)', send.status === 200 && send.data.sent > 0 && send.data.simulated === true, JSON.stringify(send.data));

console.log(`\nنتیجه تست عملیات مدیر: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
