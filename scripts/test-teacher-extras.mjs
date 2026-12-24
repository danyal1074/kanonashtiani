// تست: پیوست تکلیف، چند دفترچهٔ آزمون و بایگانی دانش‌آموز
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-extras-'));
const PORT = 4600 + Math.floor(Math.random() * 200);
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
const pdf = 'data:application/pdf;base64,JVBERi0xLjQKJcfsj6IKMSAwIG9iago8PC9UeXBlL0NhdGFsb2c+PgplbmRvYmoKdHJhaWxlcgo8PC9Sb290IDEgMCBSPj4KJSVFT0YK';

const S = await login('student', 'student');
const meS = await call(S, 'GET', '/api/me');
const stClass = meS.data?.student?.class_id ?? meS.data?.class_id;

const T = await login('teacher', 'teacher');
const ov = await call(T, 'GET', '/api/teacher/overview');
const cls = ov.data.classes.find((c) => Number(c.id) === Number(stClass)) || ov.data.classes[0];
check('ورود معلم و کلاس', !!T && !!cls, '');

// ۱) پیوست تکلیف
const asg = await call(T, 'POST', '/api/teacher/assignments', {
  class_ids: [cls.id], subject: 'ریاضی', title: 'تکلیف با پیوست',
  deadline: new Date(Date.now() + 864e5).toISOString(),
  file: pdf, file_name: 'تمرین.pdf',
});
check('ساخت تکلیف با پیوست', asg.status === 200, JSON.stringify(asg.data));
const asgList = await call(T, 'GET', '/api/teacher/assignments');
const created = (Array.isArray(asgList.data) ? asgList.data : []).find((a) => a.title === 'تکلیف با پیوست');
check('پیوست در فهرست تکالیف ذخیره شده', !!created?.attachment_path, JSON.stringify(created?.attachment_path));
const asgDet = await call(T, 'GET', `/api/teacher/assignments/${created.id}`);
check('آدرس پیوست در جزئیات', String(asgDet.data?.attachment_url || '').startsWith('/uploads/'), JSON.stringify(asgDet.data?.attachment_url));

const stAsg = await call(S, 'GET', '/api/student/assignments');
const stItem = (Array.isArray(stAsg.data) ? stAsg.data : []).find((a) => a.title === 'تکلیف با پیوست');
check('دانش‌آموز پیوست را می‌بیند', !!stItem?.attachment_url, JSON.stringify(stItem?.attachment_url));

// ۲) چند دفترچهٔ آزمون
const ex = await call(T, 'POST', '/api/teacher/exams', {
  title: 'آزمون دو دفترچه', kind: 'pdf', subject: 'ریاضی', class_id: cls.id, grade: cls.grade, duration_min: 20,
  pdf_files: [{ data: pdf, name: 'دفترچه اول' }, { data: pdf, name: 'دفترچه دوم' }],
  questions: [{ text: '۱+۱؟', options: ['۱', '۲', '۳', '۴'], answer: 1 }],
});
check('ساخت آزمون با دو دفترچه', ex.status === 200 && ex.data?.id, JSON.stringify(ex.data).slice(0, 100));
const exDet = await call(T, 'GET', `/api/teacher/exams/${ex.data.id}`);
check('هر دو دفترچه در جزئیات', (exDet.data?.pdf_urls || []).length === 2, JSON.stringify(exDet.data?.pdf_urls));
const stExam = await call(S, 'POST', `/api/student/exams/${ex.data.id}/start`, {});
check('دانش‌آموز هر دو دفترچه را می‌گیرد', (stExam.data?.pdf_urls || []).length === 2, JSON.stringify(stExam.data?.pdf_urls));

// ۳) بایگانی دانش‌آموز
const M = await login('manager', 'manager');
const stList = await call(M, 'GET', '/api/manager/students');
const target = (stList.data?.rows || [])[0];
check('فهرست دانش‌آموزان مدیر', !!target, JSON.stringify(stList.data).slice(0, 80));
const del = await call(M, 'DELETE', `/api/manager/students/${target.id}`);
check('حذف → بایگانی', del.status === 200 && del.data.archived === true, JSON.stringify(del.data));
const arch = await call(M, 'GET', '/api/manager/archive/students');
check('در بایگانی دیده می‌شود', (arch.data || []).some((s) => s.id === target.id), JSON.stringify((arch.data || []).length));
const rest = await call(M, 'POST', `/api/manager/students/${target.id}/restore`, {});
check('بازگردانی از بایگانی', rest.status === 200, JSON.stringify(rest.data));
const arch2 = await call(M, 'GET', '/api/manager/archive/students');
check('پس از بازگردانی از بایگانی خارج شد', !(arch2.data || []).some((s) => s.id === target.id), '');
const restored = await call(M, 'GET', '/api/manager/students');
const r2 = (restored.data?.rows || []).find((x) => x.id === target.id);
check('دانش‌آموز در فهرست فعال برگشت', !!r2, '');

console.log(`\nنتیجه تست پیوست/چنددفترچه/بایگانی: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
