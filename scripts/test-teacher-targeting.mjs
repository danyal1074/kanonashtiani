// تست هدف‌گیری کلاسی برای فایل‌های آموزشی و اطلاعیه‌ها
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-target-'));
const PORT = 4800 + Math.floor(Math.random() * 200);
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

const S = await login('student', 'student');
const meS = await call(S, 'GET', '/api/me');
const myClass = meS.data?.student?.class_id;
const T = await login('teacher', 'teacher');
const ov = await call(T, 'GET', '/api/teacher/overview');
const cls = ov.data.classes.find((c) => Number(c.id) === Number(myClass)) || ov.data.classes[0];
const otherCls = ov.data.classes.find((c) => Number(c.id) !== Number(cls.id));
check('کلاس دانش‌آموز در اختیار معلم است', !!cls && Number(cls.id) === Number(myClass), JSON.stringify({ myClass, cls: cls?.id }));

// فایل آموزشی: کلاس مشخص
const mat = await call(T, 'POST', '/api/teacher/materials', { title: 'جزوه مخصوص کلاس', kind: 'pdf', url: 'https://example.com/a.pdf', class_id: cls.id });
check('ثبت فایل با هدف کلاس', mat.status === 200, JSON.stringify(mat.data));
const sMat = await call(S, 'GET', '/api/student/profile');
const sMaterials = (sMat.data?.materials || []).map((m) => m.title);
check('دانش‌آموز فایل کلاس خودش را می‌بیند', sMaterials.includes('جزوه مخصوص کلاس'), JSON.stringify(sMaterials));

if (otherCls) {
  await call(T, 'POST', '/api/teacher/materials', { title: 'جزوه کلاس دیگر', kind: 'pdf', url: 'https://example.com/b.pdf', class_id: otherCls.id });
  const sMat2 = await call(S, 'GET', '/api/student/profile');
  check('فایل کلاس دیگر دیده نمی‌شود', !(sMat2.data?.materials || []).some((m) => m.title === 'جزوه کلاس دیگر'), '');
}

// اطلاعیه: کلاس مشخص
const ann = await call(T, 'POST', '/api/teacher/announcements', { title: 'اطلاعیه کلاس', body: 'فردا آزمون داریم', target_type: 'class', class_ids: [cls.id] });
check('ثبت اطلاعیه برای کلاس', ann.status === 200, JSON.stringify(ann.data));
const sAnn = await call(S, 'GET', '/api/announcements');
check('دانش‌آموز اطلاعیه کلاس خود را می‌بیند', (sAnn.data || []).some((a) => a.title === 'اطلاعیه کلاس'), JSON.stringify((sAnn.data || []).map((a) => a.title)));

if (otherCls) {
  const annOther = await call(T, 'POST', '/api/teacher/announcements', { title: 'اطلاعیه کلاس دیگر', body: 'x', target_type: 'class', class_ids: [otherCls.id] });
  check('ثبت اطلاعیه کلاس دیگر', annOther.status === 200, JSON.stringify(annOther.data));
  const sAnn2 = await call(S, 'GET', '/api/announcements');
  check('اطلاعیه کلاس دیگر دیده نمی‌شود', !(sAnn2.data || []).some((a) => a.title === 'اطلاعیه کلاس دیگر'), '');
}

const annGrade = await call(T, 'POST', '/api/teacher/announcements', { title: 'اطلاعیه پایه', body: 'y', target_type: 'grade', grades: [Number(cls.grade)] });
check('ثبت اطلاعیه برای پایه', annGrade.status === 200, JSON.stringify(annGrade.data));
const listAnn = await call(T, 'GET', '/api/teacher/announcements');
check('فهرست اطلاعیه‌های معلم', (listAnn.data || []).length >= 2, JSON.stringify((listAnn.data || []).length));

const badClass = await call(T, 'POST', '/api/teacher/announcements', { title: 'بدون کلاس', body: 'z', target_type: 'class', class_ids: [] });
check('اطلاعیه بدون کلاس رد می‌شود', badClass.status === 400, JSON.stringify(badClass.data));

console.log(`\nنتیجه تست هدف‌گیری کلاسی: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
