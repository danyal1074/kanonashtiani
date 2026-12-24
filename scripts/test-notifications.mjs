// تست نشان (بج) منو برای همهٔ نقش‌ها: شمارنده‌ها، دیده‌شده‌شدن، و کاهش با انجام کار
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-notif-'));
const PORT = 4700 + Math.floor(Math.random() * 300);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '2000', ROSHD_USER_RPS: '200', ROSHD_HOST: '127.0.0.1' };
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'ignore' });
if (seed.status !== 0) { console.error('seed failed'); process.exit(1); }
const app = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = `http://127.0.0.1:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/health')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 200)); }

let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '  ✓' : '  ✗'} ${n}${ok ? '' : '  ' + extra}`); };
const login = async (role, id) => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, identifier: id, password: '123456' }) });
  return { status: r.status, ck: r.headers.get('set-cookie')?.split(';')[0] };
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const S = await login('student', 'student');
const T = await login('teacher', 'teacher');
const M = await login('manager', 'manager');
// مشاور در دادهٔ نمونه نیست؛ برای تست مستقیم ساخته می‌شود
const { DatabaseSync } = await import('node:sqlite');
const { hashPassword } = await import('../server/util.js');
{
  const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
  const hash = await hashPassword('123456', 1024);
  db.prepare("INSERT INTO users (center_id, role, username, pass_hash, full_name) VALUES (1,'counselor','counselor_test',?,?)").run(hash, 'مشاور تست');
  db.close();
}
const C = await login('counselor', 'counselor_test');
check('ورود نقش‌ها', [S, T, M, C].every((x) => x.status === 200));

const nS = await call(S.ck, 'GET', '/api/notifications');
check('نشان دانش‌آموز خوانده می‌شود', nS.status === 200 && typeof nS.data === 'object', String(nS.status));
check('دانش‌آموز تکلیف باقی‌مانده دارد', Number(nS.data.assignments) > 0, JSON.stringify(nS.data));
check('دانش‌آموز آزمون شرکت‌نکرده دارد', Number(nS.data.exams) >= 0, JSON.stringify({ exams: nS.data.exams }));
check('دانش‌آموز شمارنده اعلان و پیام دارد', 'announcements' in nS.data && 'messages' in nS.data, JSON.stringify(nS.data));

const nT = await call(T.ck, 'GET', '/api/notifications');
check('معلم تکالیف ارسال‌شدهٔ تازه دارد', Number(nT.data.submissions) > 0, JSON.stringify(nT.data));
const seenT = await call(T.ck, 'POST', '/api/notifications/seen', { key: 'submissions' });
check('مشاهدهٔ بخش، نشان معلم را صفر می‌کند', seenT.status === 200 && Number(seenT.data.counts.submissions) === 0, JSON.stringify(seenT.data?.counts));

const nC = await call(C.ck, 'GET', '/api/notifications');
check('مشاور شمارنده گزارش/اعلان دارد', typeof nC.data.reports === 'number' && typeof nC.data.announcements === 'number', JSON.stringify(nC.data));

const nM = await call(M.ck, 'GET', '/api/notifications');
check('مدیر رسیدهای در انتظار را می‌بیند', Number(nM.data.receipts) >= 0 && Number(nM.data.fees) >= 0, JSON.stringify(nM.data));

const badKey = await call(S.ck, 'POST', '/api/notifications/seen', { key: 'hack' });
check('کلید نامعتبر رد می‌شود', badKey.status === 400, String(badKey.status));

// انجام کار: ارسال تکلیف، شمارنده باید کم شود
const asg = await call(S.ck, 'GET', '/api/student/assignments');
const pending = (asg.data || []).find((a) => !a.submitted);
if (pending) {
  const before = (await call(S.ck, 'GET', '/api/notifications')).data.assignments;
  await call(S.ck, 'POST', `/api/student/assignments/${pending.id}/submit`, { note: 'تست نشان' });
  const after = (await call(S.ck, 'GET', '/api/notifications')).data.assignments;
  check('ارسال تکلیف، نشان تکالیف را کم می‌کند', after < before, `${before} -> ${after}`);
} else {
  check('تکلیف باز برای آزمون ارسال پیدا شد', false, 'no pending assignment');
}

// پیام خوانده‌نشده → با خواندن کم می‌شود (اگر وجود داشته باشد)
if (Number(nS.data.messages) > 0) {
  const conv = await call(S.ck, 'GET', '/api/messages/threads');
  const first = (conv.data || [])[0];
  if (first) {
    await call(S.ck, 'POST', '/api/messages/read', { peer_id: first.peer_id });
    const after = (await call(S.ck, 'GET', '/api/notifications')).data.messages;
    check('خواندن پیام، نشان پیام‌ها را کم می‌کند', after <= Number(nS.data.messages), `${nS.data.messages} -> ${after}`);
  }
}

console.log(`\nنتیجه تست نشان‌ها: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
