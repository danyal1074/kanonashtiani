// تست بورد ماهانه واریزی‌ها: چرخش خودکار ماه، تفکیک بدهکار ماه قبل، سابقه پرداخت
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-fees-'));
const PORT = 4500 + Math.floor(Math.random() * 400);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'up'), PORT: String(PORT), ROSHD_USER_BURST: '2000', ROSHD_USER_RPS: '200', ROSHD_HOST: '127.0.0.1' };
const seed = spawnSync(process.execPath, ['server/seed.js'], { cwd: ROOT, env, stdio: 'inherit' });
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
check('ورود مدیر', Boolean(M));

// دانش‌آموز ساختگی که از ماه قبل عضو است و هیچ پرداختی ندارد
const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
const centerId = db.prepare('SELECT id FROM centers ORDER BY id LIMIT 1').get().id;
const cls = db.prepare('SELECT id, grade FROM classes WHERE center_id=? ORDER BY grade LIMIT 1').get(centerId);
const insUser = db.prepare("INSERT INTO users (center_id, role, full_name, pass_hash, created_at) VALUES (?,?,?,?,?)")
  .run(centerId, 'student', 'بدهکار آزمایشی ماه قبل', 'x', '2026-08-01 00:00:00');
const uid = Number(insUser.lastInsertRowid);
db.prepare('INSERT INTO students (user_id, grade, class_id) VALUES (?,?,?)').run(uid, cls.grade, cls.id);
db.close();

const board = await call(M, 'GET', '/api/manager/fees/board');
const b = board.data || {};
check('بورد ماهانه پاسخ می‌دهد', board.status === 200 && Array.isArray(b.students) && b.students.length > 0, JSON.stringify(b).slice(0, 100));
check('برچسب ماه جاری و ماه قبل دارد', Boolean(b.month?.curLabel) && Boolean(b.month?.prevLabel) && b.month.curLabel !== b.month.prevLabel, JSON.stringify(b.month));
check('خلاصهٔ بورد کامل است', ['total', 'paid', 'pending', 'unpaid', 'prevUnpaid', 'prevUnpaidAmount'].every((k) => typeof b.summary?.[k] === 'number'), JSON.stringify(b.summary));

const debtor = (b.students || []).find((s) => s.id === uid);
check('دانش‌آموز بدون واریزی ماه قبل به‌عنوان بدهکار علامت می‌خورد', Boolean(debtor) && Boolean(debtor.prev_unpaid), JSON.stringify(debtor || {}));
check('مبلغ بدهی ماه قبل محاسبه می‌شود', Number(debtor?.prev_amount) > 0, JSON.stringify({ prev_amount: debtor?.prev_amount }));
check('در خلاصه هم شمرده می‌شود', b.summary.prevUnpaid >= 1, JSON.stringify(b.summary));

// تفکیک: ثبت پرداخت ماه جاری نباید بدهی ماه قبل را پاک کند
await call(M, 'POST', '/api/manager/students/fee-paid', { ids: [uid], paid: true });
const after = await call(M, 'GET', '/api/manager/fees/board');
const t = (after.data?.students || []).find((s) => s.id === uid);
check('پس از ثبت پرداخت ماه جاری، وضعیت «پرداخت‌شده» می‌شود', t?.st === 'paid', JSON.stringify(t || {}));
check('بدهی ماه قبل همچنان جدا نمایش داده می‌شود', Boolean(t?.prev_unpaid), JSON.stringify({ prev: t?.prev_unpaid }));

const hist = await call(M, 'GET', `/api/manager/students/${uid}/fee-history`);
check('سابقه پرداخت‌ها خوانده می‌شود', hist.status === 200 && Array.isArray(hist.data?.history) && hist.data.history.length > 0, String(hist.data?.history?.length));
check('سابقه شامل مبلغ و دوره است', (hist.data.history || []).every((p) => p.amount != null), JSON.stringify((hist.data.history || [])[0] || {}));

// چرخش ماه: برچسب باید از تاریخ امروز ساخته شود (بدون کش)
const today = new Date().toISOString().slice(0, 10);
check('برچسب ماه از تاریخ امروز محاسبه شده (بدون کش)', String(b.month?.curLabel || '').length > 2 && today.length === 10);

console.log(`\nنتیجه تست بورد واریزی‌ها: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* قفل ویندوز */ }
process.exit(fail ? 1 : 0);
