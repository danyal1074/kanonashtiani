// تست: کارنامه‌های برپا و آزمون‌های معلم برای مشاور با تحلیل
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-corep-'));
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
await call(M, 'POST', '/api/manager/counselors', { full_name: 'مشاور کارنامه', username: 'co_rep', password: '123456', counselor_grades: [4, 5, 6, 7, 8, 9] });
const C = await login('counselor', 'co_rep');
const db = new DatabaseSync(path.join(tmp, 'data', 'roshd.db'));
const student = db.prepare("SELECT u.id, u.full_name, s.grade, s.class_id FROM users u JOIN students s ON s.user_id=u.id WHERE s.class_id IS NOT NULL AND u.active=1 LIMIT 1").get();
check('ورود مشاور و دانش‌آموز', !!C && !!student);

// کارنامه برپا مصنوعی
const subjects = [{ name: 'ریاضی', percentage: 42 }, { name: 'علوم', percentage: 78 }];
const cats = [{ name: 'تحلیلی', percentage: 55 }];
db.prepare("INSERT INTO comprehensive_exam_reports (center_id,exam_id,exam_title,grade,student_id,candidate_code,student_name,total_attendees,overall_traz,overall_rank_all,overall_rank_center,overall_percentage,overall_correct,overall_wrong,overall_unanswered,total_questions,subjects_json,categories_json) VALUES (1,'barpa_test','آزمون جامع برپا',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(String(student.grade), student.id, 'C-1', student.full_name, 100, 6500, 120, 8, 48, 20, 5, 10, 60, JSON.stringify(subjects), JSON.stringify(cats));
const barpa = await call(C, 'GET', '/api/counselor/barpa');
check('فهرست کارنامه‌های برپا', barpa.status === 200 && (barpa.data || []).some((r) => r.exam_id === 'barpa_test'), JSON.stringify((barpa.data || []).length));
const b = (barpa.data || []).find((r) => r.exam_id === 'barpa_test');
const bd = await call(C, 'GET', `/api/counselor/barpa/${b.id}`);
check('تحلیل کارنامهٔ برپا', bd.status === 200 && bd.data.weakest?.length >= 1 && bd.data.suggestions.length >= 1, JSON.stringify(bd.data.suggestions));
check('مقایسه با میانگین گروه', typeof bd.data.peer_avg === 'number', JSON.stringify(bd.data.peer_avg));

// آزمون معلم مصنوعی
const qs = [
  { text: '۱+۱', options: ['۱', '۲', '۳', '۴'], answer: 1, subject: 'ریاضی' },
  { text: '۲+۲', options: ['۲', '۴', '۶', '۸'], answer: 1, subject: 'ریاضی' },
  { text: 'آب', options: ['ماده', 'انرژی', 'نیرو', 'نور'], answer: 0, subject: 'علوم' },
];
const ex = db.prepare("INSERT INTO exams (center_id,title,kind,subject,grade,class_id,duration_min,questions,created_by) VALUES (1,'آزمون تحلیل معلم','online','ریاضی',?,?,20,?,1)").run(student.grade, student.class_id, JSON.stringify(qs));
const exId = db.prepare('SELECT last_insert_rowid() id').get().id;
db.prepare("INSERT INTO exam_results (exam_id,student_id,answers,correct,wrong,blank,percent) VALUES (?,?,?,?,?,?,?)").run(exId, student.id, JSON.stringify([1, 2, 0]), 2, 1, 0, 66.7);
const rep = await call(C, 'GET', `/api/counselor/exams/${exId}/report`);
check('تحلیل آزمون معلم', rep.status === 200 && rep.data.participants === 1 && rep.data.subjects.length >= 2, JSON.stringify(rep.data.subjects));
check('سخت‌ترین سؤال‌ها', rep.data.questions.length === 3 && rep.data.questions[0].pct <= 50, JSON.stringify(rep.data.questions.map((q) => q.pct)));
check('پیشنهاد اقدام', rep.data.suggestions.length >= 1, JSON.stringify(rep.data.suggestions));

console.log(`\nنتیجه تست کارنامه‌های مشاور: ${pass} موفق، ${fail} ناموفق`);
app.kill();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* */ }
process.exit(fail ? 1 : 0);
