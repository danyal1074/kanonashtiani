// تست بورد ماهانه واریزی‌ها: چرخش خودکار ماه، تیک واریزی چند ماه، سابقه پرداخت
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-fees-'));
const PORT = 4500 + Math.floor(Math.random() * 400);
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
  return r.headers.get('set-cookie')?.split(';')[0];
};
const call = async (ck, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: method !== 'GET' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const centerId = db.prepare('SELECT id FROM centers ORDER BY id LIMIT 1').get().id;
const cls = db.prepare('SELECT id, grade FROM classes WHERE center_id=? ORDER BY grade LIMIT 1').get(centerId);
const uid = Number(db.prepare("INSERT INTO users (center_id, role, full_name, pass_hash) VALUES (?,?,?,?)").run(centerId, 'student', 'دانش‌آموز تست واریزی', 'x').lastInsertRowid);
db.prepare('INSERT INTO students (user_id, grade, class_id) VALUES (?,?,?)').run(uid, cls.grade, cls.id);
db.close();

const M = await login('manager', 'manager');
check('ورود مدیر', Boolean(M));

const board = await call(M, 'GET', '/api/manager/fees/board');
const b = board.data || {};
check('بورد ماهانه پاسخ می‌دهد', board.status === 200 && Array.isArray(b.students) && b.students.length > 0);
check('شش ماه شمسی برمی‌گردد', Array.isArray(b.months) && b.months.length === 6 && b.months.every((m) => m.label && m.start && m.end), JSON.stringify(b.months?.slice(0, 2)));
check('خلاصهٔ ماه جاری کامل است', ['total', 'paid', 'pending', 'unpaid', 'collected'].every((k) => typeof b.summary?.[k] === 'number'), JSON.stringify(b.summary));
check('دیگر خبری از «بدهی ماه قبل» نیست', b.students.every((s) => !('prev_unpaid' in s)) && b.summary.prevUnpaid === undefined);

const me = (b.students || []).find((s) => s.id === uid);
check('دانش‌آموز تست در بورد هست', Boolean(me));
check('در ابتدا هیچ ماه تیک‌خورده ندارد', Array.isArray(me?.paid_months) && me.paid_months.length === 0, JSON.stringify(me?.paid_months));

// تیک دو ماه با هم
const twoMonths = [b.months[0].label, b.months[1].label];
const tick2 = await call(M, 'POST', `/api/manager/students/${uid}/fee-months`, { months: twoMonths });
check('تیک دو ماه با هم ثبت می‌شود', tick2.status === 200 && tick2.data?.added === 2, JSON.stringify(tick2.data));
let b2 = (await call(M, 'GET', '/api/manager/fees/board')).data;
let row = (b2.students || []).find((s) => s.id === uid);
check('هر دو ماه در بورد تیک‌خورده دیده می‌شوند', twoMonths.every((l) => row.paid_months.includes(l)), JSON.stringify(row.paid_months));
check('وضعیت ماه جاری «پرداخت‌شده» می‌شود', row.st === 'paid', row.st);

// سابقه باید دو پرداخت داشته باشد
const hist = await call(M, 'GET', `/api/manager/students/${uid}/fee-history`);
const periods = (hist.data?.history || []).map((p) => p.period);
check('سابقه هر دو ماه را دارد', twoMonths.every((l) => periods.includes(l)), JSON.stringify(periods));

// تیک تکراری، پرداخت جدید نمی‌سازد
const tickAgain = await call(M, 'POST', `/api/manager/students/${uid}/fee-months`, { months: twoMonths });
check('تیک تکراری پرداخت اضافه نمی‌سازد', tickAgain.data?.added === 0, JSON.stringify(tickAgain.data));

// برداشتن یک تیک
const oneMonth = [b.months[1].label];
const untick = await call(M, 'POST', `/api/manager/students/${uid}/fee-months`, { months: oneMonth });
check('برداشتن تیک ثبت می‌شود', untick.status === 200 && untick.data?.removed === 1, JSON.stringify(untick.data));
b2 = (await call(M, 'GET', '/api/manager/fees/board')).data;
row = (b2.students || []).find((s) => s.id === uid);
check('فقط ماه باقی‌مانده تیک دارد', row.paid_months.length === 1 && row.paid_months[0] === oneMonth[0], JSON.stringify(row.paid_months));

// ماه نامعتبر نادیده گرفته می‌شود
const bad = await call(M, 'POST', `/api/manager/students/${uid}/fee-months`, { months: ['ماه جعلی ۱'] });
check('ماه نامعتبر پذیرفته نمی‌شود', bad.status === 200 && (bad.data?.added || 0) === 0, JSON.stringify(bad.data));

// دانش‌آموز غیرمجاز
const badStudent = await call(M, 'POST', '/api/manager/students/999999/fee-months', { months: [b.months[0].label] });
check('دانش‌آموز ناموجود ۴۰۴ می‌دهد', badStudent.status === 404, String(badStudent.status));

console.log(`\nنتیجه تست بورد واریزی‌ها: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
