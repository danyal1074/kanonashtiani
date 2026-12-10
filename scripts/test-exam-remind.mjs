// تست یادآوری پیامکی آزمون (حالت شبیه‌سازی‌شده)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-remind-'));
const PORT = 4250 + Math.floor(Math.random() * 200);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '3000', ROSHD_USER_RPS: '300', ROSHD_HOST: '127.0.0.1' };
delete env.ROSHD_SMS_API_KEY; env.ROSHD_SMS_PROVIDER = 'simulated'; env.ROSHD_DEMO = '1';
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
const grade = [...new Set((ov.data?.classes || []).map((c) => c.grade))][0];
const ex = await call(T, 'POST', '/api/teacher/exams', {
  title: 'آزمون یادآوری پیامکی', subject: 'ریاضی', grade, kind: 'online',
  questions: [{ text: '۱+۱؟', options: ['۱', '۲', '۳', '۴'], answer: 1 }], duration_min: 15,
  starts_at: new Date(Date.now() + 3600e3).toISOString(),
});
check('ساخت آزمون', ex.status === 200 && ex.data?.id, JSON.stringify(ex.data));
const id = ex.data?.id;

const remind = await call(T, 'POST', `/api/teacher/exams/${id}/remind`, { confirm_send: true });
check('یادآوری پیامکی اجرا شد', remind.status === 200, JSON.stringify(remind.data).slice(0, 120));
check('حالت شبیه‌سازی گزارش می‌شود', remind.data?.simulated === true, JSON.stringify(remind.data));
check('برای دانش‌آموزان پیامک ثبت شد', Number(remind.data?.sent) > 0, JSON.stringify(remind.data));
check('شمارندهٔ ناموفق صفر است', Number(remind.data?.failed) === 0, JSON.stringify(remind.data));

const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const rows = db.prepare("SELECT COUNT(*) n FROM sms_outbox WHERE message_type='exam'").get();
const sample = db.prepare("SELECT content, status FROM sms_outbox WHERE message_type='exam' LIMIT 1").get();
db.close();
check('پیامک‌ها در صندوق خروجی ثبت شدند', Number(rows.n) > 0, JSON.stringify(rows));
check('متن پیامک عنوان آزمون را دارد', String(sample?.content || '').includes('یادآوری آزمون'), String(sample?.content || '').slice(0, 80));

console.log(`\nنتیجه تست یادآوری پیامکی: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
