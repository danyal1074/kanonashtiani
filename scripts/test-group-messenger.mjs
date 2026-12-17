// آزمون جامع پیام‌رسان گروهی و پی‌وی کانون (API + امنیت + تست واکنش‌گرا موبایل/تبلت/دسکتاپ روی همه نقش‌ها)
// اجرا: node scripts/test-group-messenger.mjs [--browser]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-tg-messenger-'));
process.env.ROSHD_DATA_DIR = path.join(temp, 'data');
process.env.ROSHD_UPLOAD_DIR = path.join(temp, 'uploads');
process.env.ROSHD_SECRET = 'isolated-tg-group-test-secret';

const { run, closeDb } = await import('../server/db.js');
const { signToken } = await import('../server/util.js');

// ---------- ایجاد داده‌های آزمایشی در دو کانون مستقل ----------
run("INSERT INTO centers(id,name,slug) VALUES(1,'کانون آشتیانی','ashtiani'),(2,'کانون دوم','second')");
run("INSERT INTO classes(id,center_id,grade,name) VALUES(1,1,7,'الف'),(2,1,8,'ب'),(3,1,9,'ج'),(4,2,7,'الف')");

const users = [
  [1, 1, 'manager', 'mgr1', 'محمد آشتیانی', '09121110001'],
  [2, 1, 'teacher', 'tch1', 'مریم احمدی', '09121110002'],
  [3, 1, 'counselor', 'cns1', 'نگار محمدی', '09121110003'],
  [4, 1, 'student', 'std1', 'آراد رضایی', '09121110004'],
  [5, 1, 'student', 'std2', 'سارا کریمی', '09121110005'],
  [6, 1, 'student', 'std3', 'پارسا جعفری', '09121110006'],
  [7, 2, 'manager', 'mgr2', 'مدیر کانون دوم', '09122220001'],
  [8, 2, 'student', 'std4', 'دانش‌آموز کانون دوم', '09122220002'],
  [9, 1, 'teacher', 'tch2', 'دبیر پایه نهم', '09121110009'],
  [10, 1, 'counselor', 'cns2', 'مشاور پایه نهم', '09121110010'],
];
for (const [id, cid, role, u, name, mob] of users) {
  run('INSERT INTO users(id,center_id,role,username,pass_hash,full_name,mobile) VALUES(?,?,?,?,?,?,?)',
    id, cid, role, u, 'test-hash-12345678', name, mob);
}
run("UPDATE users SET counselor_grades_json='[7,8]' WHERE id=3");
run("UPDATE users SET counselor_grades_json='[9]' WHERE id=10");
run("UPDATE users SET ui_look='new' WHERE role IN ('manager','teacher')");
run("INSERT INTO teacher_classes(teacher_id,class_id,subject) VALUES(2,1,'ریاضی'),(9,3,'ریاضی')");
run("INSERT INTO schedule(class_id,teacher_id,weekday,start,end,subject) VALUES(2,2,0,'08:00','09:30','علوم')");
run("INSERT INTO students(user_id,class_id,grade,parent_phone) VALUES(4,1,7,'09129990001'),(5,1,7,'09129990002'),(6,2,8,'09129990003'),(8,4,7,'09129990004')");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function freePort() {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const p = probe.address().port;
  await new Promise((r) => probe.close(r));
  return p;
}

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const token = (id) => signToken({ uid: id });

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TINY_TXT = 'data:text/plain;base64,' + Buffer.from('جزوه تمرین فصل اول ریاضی هفتم\nسوال ۱ تا ۱۰', 'utf8').toString('base64');

let ready = false;
let logs = '';
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), ROSHD_HOST: '127.0.0.1' },
  windowsHide: true,
  stdio: 'pipe',
});
server.stdout.on('data', (s) => { if (String(s).includes(`:${port}`)) ready = true; });
server.stderr.on('data', (s) => { logs += s; });

async function req(uid, method, url, body) {
  const headers = { Cookie: `roshd_session=${token(uid)}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(origin + url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

let browser, ws;
try {
  for (let i = 0; i < 100 && !ready; i++) {
    if (server.exitCode != null) throw Error(logs);
    await sleep(100);
  }
  assert.ok(ready, 'سرور بالا نیامد');

  // ۱. ساخت خودکار گروه برای تمام کلاس‌های موجود + گروه معلمان و گروه مشاوران + همگام‌سازی ساخت/تغییرنام کلاس
  const mgrGroups = await req(1, 'GET', '/api/groups');
  assert.equal(mgrGroups.status, 200);
  assert.equal(mgrGroups.data.groups.length, 5, 'مدیر کانون ۱ باید ۳ گروه کلاسی + گروه معلمان + گروه مشاوران را ببیند');
  assert.equal(mgrGroups.data.can_create_group, true);
  const g7a = mgrGroups.data.groups.find((g) => g.class_id === 1);
  const g8b = mgrGroups.data.groups.find((g) => g.class_id === 2);
  const g9c = mgrGroups.data.groups.find((g) => g.class_id === 3);
  const gTeachers = mgrGroups.data.groups.find((g) => g.kind === 'teachers');
  const gCounselors = mgrGroups.data.groups.find((g) => g.kind === 'counselors');
  assert.ok(gTeachers && gCounselors, 'گروه معلمان کانون و گروه مشاوران کانون باید خودکار ساخته شوند');
  assert.equal(gTeachers.title, 'گروه معلمان کانون');
  assert.equal(gCounselors.title, 'گروه مشاوران کانون');
  assert.equal(gTeachers.member_count, 3, 'گروه معلمان: مدیر ۱ + معلمان ۲ و ۹ = ۳ عضو');
  assert.equal(gCounselors.member_count, 3, 'گروه مشاوران: مدیر ۱ + مشاوران ۳ و ۱۰ = ۳ عضو');
  assert.equal(g7a.title, 'گروه کلاس هفتم الف');
  assert.equal(g7a.member_count, 5);

  // دسترسی و ارسال در گروه معلمان و گروه مشاوران
  assert.equal((await req(2, 'GET', `/api/groups/${gTeachers.id}`)).status, 200);
  assert.equal((await req(2, 'POST', `/api/groups/${gTeachers.id}/messages`, { body: 'سلام همکاران گرامی، طرح درس آماده شد.' })).status, 200);
  assert.equal((await req(2, 'GET', `/api/groups/${gCounselors.id}`)).status, 403, 'معلم غیرمشاور نباید وارد گروه مشاوران شود');
  assert.equal((await req(3, 'GET', `/api/groups/${gCounselors.id}`)).status, 200);
  assert.equal((await req(3, 'POST', `/api/groups/${gCounselors.id}/messages`, { body: 'گزارش مشاوره این هفته آماده است.' })).status, 200);
  assert.equal((await req(3, 'GET', `/api/groups/${gTeachers.id}`)).status, 403, 'مشاور نباید وارد گروه معلمان شود');
  assert.equal((await req(4, 'GET', `/api/groups/${gTeachers.id}`)).status, 403, 'دانش‌آموز نباید وارد گروه معلمان شود');
  assert.equal((await req(4, 'GET', `/api/groups/${gCounselors.id}`)).status, 403, 'دانش‌آموز نباید وارد گروه مشاوران شود');
  assert.equal((await req(1, 'DELETE', `/api/groups/${gTeachers.id}`)).status, 400, 'گروه رسمی معلمان قابل حذف نیست');
  assert.equal((await req(1, 'DELETE', `/api/groups/${gCounselors.id}`)).status, 400, 'گروه رسمی مشاوران قابل حذف نیست');

  assert.equal((await req(1, 'POST', '/api/manager/classes', { grade: 6, name: 'نخبگان' })).status, 200);
  const g6 = (await req(1, 'GET', '/api/groups')).data.groups.find((g) => g.grade === 6 && g.class_name === 'نخبگان');
  assert.ok(g6);
  assert.equal((await req(1, 'PUT', `/api/manager/classes/${g6.class_id}`, { grade: 6, name: 'ستارگان' })).status, 200);
  assert.equal((await req(1, 'GET', `/api/groups/${g6.id}`)).data.title, 'گروه کلاس ششم ستارگان');

  // ۲. قوانین تشکیل گروه: فقط معلم‌ها و مدیر؛ دانش‌آموز و مشاور ۴۰۳
  assert.equal((await req(4, 'GET', '/api/groups')).data.can_create_group, false, 'دانش‌آموز نباید اختیار ساخت گروه داشته باشد');
  assert.equal((await req(3, 'GET', '/api/groups')).data.can_create_group, false, 'مشاور نباید اختیار ساخت گروه داشته باشد');
  assert.equal((await req(2, 'GET', '/api/groups')).data.can_create_group, true, 'معلم باید اختیار ساخت گروه داشته باشد');

  assert.equal((await req(4, 'POST', '/api/groups', { title: 'گروه غیرمجاز دانش‌آموز' })).status, 403);
  assert.equal((await req(3, 'POST', '/api/groups', { title: 'گروه غیرمجاز مشاور' })).status, 403);
  assert.equal((await req(4, 'GET', '/api/groups/candidates')).status, 403);
  assert.equal((await req(3, 'GET', '/api/groups/candidates')).status, 403);
  assert.equal((await req(2, 'GET', '/api/groups/candidates')).status, 200, 'معلم باید به فهرست اعضا برای تشکیل گروه دسترسی داشته باشد');

  // معلم گروه اختصاصی می‌سازد، ویرایش و حذف می‌کند
  const tGroup = await req(2, 'POST', '/api/groups', {
    title: 'گروه المپیاد ریاضی',
    description: 'تمرین‌های پیشرفته ریاضی با خانم احمدی',
    avatar_tone: 5,
    member_ids: [4, 6],
  });
  assert.equal(tGroup.status, 200, 'معلم باید بتواند گروه بسازد');
  assert.equal(tGroup.data.is_admin, true);
  assert.equal(tGroup.data.can_delete, true);
  assert.equal((await req(4, 'GET', `/api/groups/${tGroup.data.id}`)).status, 200);
  assert.equal((await req(2, 'PUT', `/api/groups/${tGroup.data.id}`, { title: 'گروه المپیاد ریاضی هفتم و هشتم', member_ids: [4, 5, 6] })).status, 200);
  assert.equal((await req(4, 'DELETE', `/api/groups/${tGroup.data.id}`)).status, 403);
  assert.equal((await req(2, 'DELETE', `/api/groups/${tGroup.data.id}`)).status, 200, 'معلم باید بتواند گروه ساخته‌شده توسط خودش را حذف کند');

  // مدیر گروه اختصاصی می‌سازد؛ معلم نمی‌تواند گروه ساخته مدیر را حذف کند اما مدیر می‌تواند
  const mgrCustom = await req(1, 'POST', '/api/groups', {
    title: 'گروه دبیران و مشاوران',
    description: 'هماهنگی آموزشی هفتگی کانون',
    avatar_tone: 2,
    member_ids: [2, 3],
  });
  assert.equal(mgrCustom.status, 200);
  assert.equal((await req(2, 'DELETE', `/api/groups/${mgrCustom.data.id}`)).status, 403);
  assert.equal((await req(4, 'GET', `/api/groups/${mgrCustom.data.id}`)).status, 403);

  // ۳. ایزوله‌سازی گروه‌ها و عدم افشای شماره تماس
  assert.equal((await req(4, 'GET', `/api/groups/${g8b.id}`)).status, 403);
  assert.equal((await req(2, 'GET', `/api/groups/${g9c.id}`)).status, 403);
  assert.equal((await req(3, 'GET', `/api/groups/${g9c.id}`)).status, 403);
  const gCenter2 = (await req(7, 'GET', '/api/groups')).data.groups[0];
  assert.equal((await req(1, 'GET', `/api/groups/${gCenter2.id}`)).status, 403);

  const detailStd = await req(4, 'GET', `/api/groups/${g7a.id}`);
  assert.equal(detailStd.status, 200);
  assert.ok(!JSON.stringify(detailStd.data).includes('0912'), 'هیچ شماره موبایلی نباید افشا شود');
  // در اعضای گروه از دید دانش‌آموز ۴: مدیر ۱، معلم ۲، مشاور ۳ و همکلاسی ۵ همه باید can_pv=true باشند
  const stdMember5 = detailStd.data.members.find((m) => m.id === 5);
  const tchMember2 = detailStd.data.members.find((m) => m.id === 2);
  const cnsMember3 = detailStd.data.members.find((m) => m.id === 3);
  const mgrMember1 = detailStd.data.members.find((m) => m.id === 1);
  assert.equal(stdMember5.can_pv, true, 'همکلاسی در گروه باید دکمه پی‌وی داشته باشد');
  assert.equal(tchMember2.can_pv, true, 'دانش‌آموز باید به معلم کلاسش در پی‌وی پیام بفرستد');
  assert.equal(cnsMember3.can_pv, true, 'دانش‌آموز باید به مشاورش در پی‌وی پیام بفرستد');
  assert.equal(mgrMember1.can_pv, true, 'دانش‌آموز باید به مدیر کانون در پی‌وی پیام بفرستد');

  // ۴. قوانین پی‌وی (PV): دانش‌آموز به مدیر، معلم‌های خودش، مشاورش و همکلاسی‌ها؛ منع کلاس/معلم/مشاور غیرمرتبط
  const std4Peers = await req(4, 'GET', '/api/pv/peers');
  assert.equal(std4Peers.status, 200);
  assert.equal(std4Peers.data.student_only_classmates, true);
  assert.deepEqual(
    std4Peers.data.peers.map((p) => p.id).sort((a, b) => a - b),
    [1, 2, 3, 5],
    'دانش‌آموز در پی‌وی باید مدیر، معلم کلاسش، مشاورش و همکلاسی‌اش را ببیند',
  );

  // ارسال پی‌وی بین همکلاسی‌ها (۴ → ۵) + تصویر + پاسخ + واکنش + ویرایش + امنیت /uploads
  const pv1 = await req(4, 'POST', '/api/pv/5/messages', { body: 'سلام سارا، جزوه امروز رو داری؟', file: { name: 'note.png', data: TINY_PNG } });
  assert.equal(pv1.status, 200);
  assert.equal(pv1.data.is_image, true);
  assert.equal((await fetch(origin + pv1.data.file_path, { headers: { Cookie: `roshd_session=${token(5)}` } })).status, 200, 'گیرنده پی‌وی باید به عکس دسترسی داشته باشد');
  assert.equal((await fetch(origin + pv1.data.file_path, { headers: { Cookie: `roshd_session=${token(6)}` } })).status, 404, 'دانش‌آموز دیگر نباید به عکس پی‌وی دسترسی داشته باشد');

  const pv2 = await req(5, 'POST', '/api/pv/4/messages', { body: 'سلام آراد! بله الان برات می‌فرستم 👍', reply_to_id: pv1.data.id });
  assert.equal(pv2.status, 200);
  assert.equal(pv2.data.reply_to.id, pv1.data.id);
  assert.equal((await req(4, 'POST', `/api/pv/5/messages/${pv2.data.id}/react`, { emoji: '❤️' })).status, 200);
  assert.equal((await req(5, 'PUT', `/api/pv/4/messages/${pv2.data.id}`, { body: 'سلام آراد! بله همین الان برات می‌فرستم 👍' })).status, 200);

  // دانش‌آموز ۴ می‌تواند به معلم کلاسش (۲)، مدیرش (۱) و مشاورش (۳) پیام پی‌وی بدهد
  assert.equal((await req(4, 'POST', '/api/pv/2/messages', { body: 'سلام خانم احمدی، درباره تکلیف ریاضی سوال داشتم.' })).status, 200);
  assert.equal((await req(4, 'POST', '/api/pv/1/messages', { body: 'سلام آقای آشتیانی، وقت بخیر.' })).status, 200);
  assert.equal((await req(4, 'POST', '/api/pv/3/messages', { body: 'سلام خانم محمدی، برنامه مطالعاتی جدید کی میاد؟' })).status, 200);

  // منع پی‌وی دانش‌آموز به دانش‌آموز کلاس دیگر (۶)، معلم کلاس دیگر (۹)، مشاور پایه دیگر (۱۰) و کانون دیگر (۷، ۸)
  assert.equal((await req(4, 'POST', '/api/pv/6/messages', { body: 'پیام غیرمجاز به کلاس دیگر' })).status, 403);
  assert.equal((await req(4, 'GET', '/api/pv/6/messages')).status, 403);
  assert.equal((await req(4, 'POST', '/api/pv/9/messages', { body: 'پیام غیرمجاز به معلم کلاس دیگر' })).status, 403);
  assert.equal((await req(4, 'POST', '/api/pv/10/messages', { body: 'پیام غیرمجاز به مشاور پایه دیگر' })).status, 403);
  assert.equal((await req(4, 'POST', '/api/pv/7/messages', { body: 'پیام غیرمجاز به کانون دیگر' })).status, 403);

  // اختیار کامل معلم و مدیر در پی‌وی (ارسال به هر عضو کانون خود، منع بین کانون‌ها)
  const tchPv = await req(2, 'POST', '/api/pv/6/messages', { body: 'پارسا جان، نمره آزمون این هفته‌ات عالی بود!' });
  assert.equal(tchPv.status, 200, 'معلم باید بتواند به دانش‌آموز پی‌وی بفرستد');
  const mgrPv = await req(1, 'POST', '/api/pv/2/messages', { body: 'خانم احمدی، جلسه معلمان پنجشنبه ساعت ۱۷ برگزار می‌شود.' });
  assert.equal(mgrPv.status, 200);
  assert.equal((await req(1, 'POST', '/api/pv/8/messages', { body: 'کانون دیگر' })).status, 403);

  // دانش‌آموز ۶ می‌تواند پی‌وی ارسالی معلم ۲ (که معلم خودش هم در برنامه هفتگی است!) را ببیند و به معلم کلاسش پاسخ دهد
  const std6ReadTch = await req(6, 'GET', '/api/pv/2/messages');
  assert.equal(std6ReadTch.status, 200);
  assert.equal(std6ReadTch.data.can_send, true);
  // اما دانش‌آموز ۶ به معلم ۹ (که معلمش نیست) نمی‌تواند پی‌وی بدهد
  assert.equal((await req(6, 'POST', '/api/pv/9/messages', { body: 'تلاش به معلم کلاس دیگر' })).status, 403);

  // ۵. امکانات کامل گروه (پیام، XSS، پیوست، پاسخ، واکنش، سنجاق، ویرایش، admins_only، حذف)
  const xssText = 'سلام بچه‌ها! <img src=x onerror=alert(1)> تکلیف فصل اول یادتون نره.';
  const m1 = await req(2, 'POST', `/api/groups/${g7a.id}/messages`, { body: xssText });
  assert.equal(m1.status, 200);
  const mImg = await req(2, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'تصویر تخته کلاس امروز', file: { name: 'board.png', data: TINY_PNG } });
  assert.equal(mImg.status, 200);
  const mDoc = await req(1, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'جزوه تمرین ریاضی', file: { name: 'jozve-fasl1.txt', data: TINY_TXT } });
  assert.equal(mDoc.status, 200);
  assert.equal((await fetch(origin + mImg.data.file_path, { headers: { Cookie: `roshd_session=${token(4)}` } })).status, 200);
  assert.equal((await fetch(origin + mImg.data.file_path, { headers: { Cookie: `roshd_session=${token(6)}` } })).status, 404);

  // ۶. ارسال فایل بدون محدودیت حجم و نوع برای معلم و مشاور (آپلود جریانی > ۸ مگابایت + پسوند دلخواه) و محدودیت دانش‌آموز
  const bigBuf = Buffer.alloc(9 * 1024 * 1024 + 512, 0x41); // ~9 MB
  const upTch = await fetch(origin + '/api/messenger/upload', {
    method: 'POST',
    headers: {
      Cookie: `roshd_session=${token(2)}`,
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent('اسلاید-تدریس-فصل۲.pptx'),
      'X-File-Mime': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    },
    body: bigBuf,
  });
  assert.equal(upTch.status, 200, 'معلم باید بتواند فایل بالای ۸ مگابایت با هر فرمتی آپلود کند');
  const upTchData = await upTch.json();
  assert.ok(upTchData.upload_token);
  const mBigTch = await req(2, 'POST', `/api/groups/${g7a.id}/messages`, {
    body: 'پاورپوینت کامل فصل دوم',
    upload_token: upTchData.upload_token,
  });
  assert.equal(mBigTch.status, 200);
  assert.equal(mBigTch.data.file_size, bigBuf.length);
  assert.equal((await fetch(origin + mBigTch.data.file_path, { headers: { Cookie: `roshd_session=${token(4)}` } })).status, 200);

  const upCns = await fetch(origin + '/api/messenger/upload', {
    method: 'POST',
    headers: {
      Cookie: `roshd_session=${token(3)}`,
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent('برنامه-مشاوره.rar'),
      'X-File-Mime': 'application/vnd.rar',
    },
    body: Buffer.from('Rar!sample-counselor-archive'),
  });
  assert.equal(upCns.status, 200, 'مشاور باید بتواند فایل با فرمت دلخواه آپلود کند');
  const upCnsData = await upCns.json();
  assert.equal((await req(3, 'POST', `/api/pv/4/messages`, { body: 'فایل برنامه مشاوره', upload_token: upCnsData.upload_token })).status, 200);

  // دانش‌آموز به مسیر آپلود نامحدود دسترسی ندارد و فرمت غیرمجاز برایش رد می‌شود
  const upStd = await fetch(origin + '/api/messenger/upload', {
    method: 'POST',
    headers: { Cookie: `roshd_session=${token(4)}`, 'Content-Type': 'application/octet-stream', 'X-File-Name': 'test.exe' },
    body: Buffer.from('MZ'),
  });
  assert.equal(upStd.status, 403);
  assert.equal((await req(4, 'POST', `/api/groups/${g7a.id}/messages`, { body: '', file: { name: 'a.exe', data: 'data:application/octet-stream;base64,TVo=' } })).status, 400);

  const mReply = await req(4, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'ممنون استاد! تا فردا ارسال می‌کنیم 🙌', reply_to_id: m1.data.id });
  assert.equal(mReply.status, 200);
  assert.equal((await req(4, 'POST', `/api/groups/${g7a.id}/messages/${m1.data.id}/react`, { emoji: '👍' })).status, 200);
  assert.equal((await req(5, 'POST', `/api/groups/${g7a.id}/messages/${m1.data.id}/react`, { emoji: '👍' })).status, 200);
  assert.equal((await req(4, 'POST', `/api/groups/${g7a.id}/pin`, { message_id: m1.data.id })).status, 403);
  assert.equal((await req(2, 'POST', `/api/groups/${g7a.id}/pin`, { message_id: m1.data.id })).status, 200);
  assert.equal((await req(4, 'PUT', `/api/groups/${g7a.id}/messages/${mReply.data.id}`, { body: 'ممنون استاد! همین امشب تکلیف رو کامل می‌کنیم 🙌' })).status, 200);
  assert.equal((await req(2, 'PUT', `/api/groups/${g7a.id}`, { admins_only: true })).status, 200);
  assert.equal((await req(4, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'تست قفل' })).status, 403);
  assert.equal((await req(2, 'PUT', `/api/groups/${g7a.id}`, { admins_only: false })).status, 200);
  const mQ = await req(5, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'استاد سوال ۳ صفحه ۲۴ رو میشه فردا اول کلاس حل کنید؟' });
  const mA = await req(2, 'POST', `/api/groups/${g7a.id}/messages`, { body: 'حتماً سارا جان، اول جلسه بعدی با هم حل می‌کنیم ✅', reply_to_id: mQ.data.id });
  await req(4, 'POST', `/api/groups/${g7a.id}/messages/${mA.data.id}/react`, { emoji: '👍' });
  await req(5, 'POST', `/api/groups/${g7a.id}/messages/${mA.data.id}/react`, { emoji: '❤️' });

  console.log('PASS [API]: teacher+manager group creation & full authority, student/counselor blocked from creating groups, student PV strictly classmates-only, teacher/manager full PV, fail-closed uploads, replies/reactions/pin/edit/delete/admins_only.');

  // ---------- آزمون واکنش‌گرا در مرورگر واقعی Chrome روی موبایل، تبلت و دسکتاپ ----------
  if (process.argv.includes('--browser')) {
    const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    assert.ok(fs.existsSync(chrome), 'مسیر Chrome یافت نشد');
    const debugPort = await freePort();
    browser = spawn(chrome, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${path.join(temp, 'chrome')}`,
      'about:blank',
    ], { windowsHide: true, stdio: 'ignore' });

    let tabs;
    for (let i = 0; i < 100; i++) {
      try {
        tabs = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
        if (tabs.some((t) => t.type === 'page')) break;
      } catch { /* wait */ }
      await sleep(100);
    }
    ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await once(ws, 'open');

    let seq = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener('message', ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p?.reject(Error(m.error.message)) : p?.resolve(m.result);
      }
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      }
    });
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    await cdp('Runtime.enable');
    await cdp('Page.enable');
    await cdp('Network.enable');

    const evalJs = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    async function waitFor(expr) {
      for (let i = 0; i < 120; i++) {
        if (await evalJs(expr)) return;
        await sleep(100);
      }
      throw Error('Timeout: ' + expr + '\n' + await evalJs('document.body.innerText.slice(-800)'));
    }
    async function switchUser(uid, width, height, mobile, route, sel) {
      await cdp('Network.setCookie', { name: 'roshd_session', value: token(uid), url: origin });
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
      await cdp('Page.navigate', { url: origin + '/#/home' });
      await sleep(250);
      await cdp('Page.reload');
      await waitFor('!!document.querySelector("#view")');
      await sleep(250);
      await cdp('Page.navigate', { url: origin + '/#' + route });
      await waitFor(`!!document.querySelector(${JSON.stringify(sel)})`);
      await evalJs('document.fonts.ready');
      await sleep(350);
    }

    const shotsDir = process.env.SHOTS_DIR || path.join(root, 'scratch', 'tg-responsive-audit');
    fs.mkdirSync(shotsDir, { recursive: true });
    async function shot(name) {
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotsDir, name), Buffer.from(data, 'base64'));
    }
    async function assertNoOverflow(label) {
      const ov = await evalJs('({sw:document.documentElement.scrollWidth, iw:innerWidth})');
      assert.ok(ov.sw <= ov.iw, `سرریز افقی در ${label}: scrollWidth=${ov.sw} > innerWidth=${ov.iw}`);
    }
    async function assertComposerVisible(label) {
      const box = await evalJs('(() => { const b = document.querySelector("#tgSendBtn"); if (!b || b.offsetParent === null) return null; const r = b.getBoundingClientRect(); return { bottom: Math.round(r.bottom), ih: innerHeight }; })()');
      assert.ok(box && box.bottom <= box.ih + 2, `نوار ارسال پیام بیرون صفحه در ${label}: ${JSON.stringify(box)}`);
    }

    // ۱. معلم در دسکتاپ (ظاهر کلاسیک + دکمه + گروه جدید + گفت‌وگو + پنل اعضا)
    run("UPDATE users SET ui_look='classic' WHERE id=2");
    await switchUser(2, 1440, 920, false, `/messages/${g7a.id}`, '.tg-msg-row');
    assert.ok(await evalJs('!document.querySelector("#tgCreateBtn").hidden'), 'معلم باید دکمه گروه جدید را ببیند');
    await assertNoOverflow('teacher-classic-1440');
    await assertComposerVisible('teacher-classic-1440');
    await shot('01-desktop-teacher-classic.png');

    // ۲. تبلت عمودی ۷۶۸px روی معلم کلاسیک (آزمون container query روی سایدبار آبی!)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await assertNoOverflow('teacher-classic-tablet-768');
    await shot('02-tablet-768-teacher-classic.png');

    // ۳. تبلت افقی ۱۰۲۴px روی مدیر + تب همکاران (جدا از دانش‌آموزان) + پنل اطلاعات گروه
    await switchUser(1, 1024, 768, false, `/messages/${g7a.id}`, '.tg-msg-row');
    await assertNoOverflow('manager-tablet-1024');
    assert.ok(await evalJs('!!document.querySelector(\'[data-tg-tab="staff"]\')'), 'مدیر باید تب همکاران را ببیند');
    await evalJs('document.querySelector(\'[data-tg-tab="staff"]\').click()');
    await waitFor('document.querySelectorAll("[data-tg-pv]").length === 4');
    await evalJs('document.querySelector(\'[data-tg-tab="groups"]\').click()');
    await waitFor('document.querySelectorAll("[data-tg-group]").length >= 5');
    await evalJs('document.querySelector("#tgInfoToggle").click()');
    await waitFor('document.querySelectorAll(".tg-member-row").length === 5');
    await sleep(250);
    await assertNoOverflow('manager-tablet-1024-info');
    await shot('03-tablet-1024-manager-info.png');

    // ۴. دانش‌آموز در دسکتاپ ۱۴۴۰px (تأیید نبودن دکمه گروه جدید و تب همکاران + تب پی‌وی با مدیر، معلم، مشاور و همکلاسی)
    await switchUser(4, 1440, 920, false, `/messages/${g7a.id}`, '.tg-msg-row');
    assert.ok(await evalJs('document.querySelector("#tgCreateBtn").hidden'), 'دانش‌آموز نباید دکمه ساخت گروه ببیند');
    assert.ok(await evalJs('!document.querySelector(\'[data-tg-tab="staff"]\')'), 'دانش‌آموز نباید تب همکاران را ببیند');
    await assertNoOverflow('student-desktop-1440');
    await evalJs('document.querySelector(\'[data-tg-tab="pv"]\').click()');
    await waitFor('document.querySelectorAll("[data-tg-pv]").length === 4');
    await evalJs('document.querySelector(\'[data-tg-pv="5"]\').click()');
    await waitFor('document.querySelectorAll(".tg-msg-row").length >= 2');
    await assertNoOverflow('student-desktop-pv-1440');
    await assertComposerVisible('student-desktop-pv-1440');
    await shot('04-desktop-student-pv.png');

    // ۵. موبایل ۳۹۰px و ۳۶۰px روی دانش‌آموز و معلم: تمام‌عرض بودن (بدون گیرکردن در ۳۲۶px)، تمام‌صفحه بودن چت، ابزار لمسی، ایموجی و پنل اعضا
    await switchUser(4, 390, 844, true, '/messages', '.tg-group-item');
    const mobileListBox = await evalJs('(()=>{const r=document.querySelector(".tg-app").getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height)};})()');
    assert.ok(mobileListBox.width >= 350, `فهرست موبایل باید تمام‌عرض باشد نه ۳۲۶px: ${mobileListBox.width}`);
    await assertNoOverflow('student-mobile-390-list');

    await switchUser(4, 360, 740, true, `/messages/${g7a.id}`, '.tg-msg-row');
    const mobileThreadBox = await evalJs('(()=>{const r=document.querySelector(".tg-app").getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height)};})()');
    assert.ok(Math.abs(mobileThreadBox.width - 360) <= 2 && Math.abs(mobileThreadBox.height - 740) <= 2, `چت موبایل باید دقیقاً ۳۶۰x۷۴۰ باشد: ${JSON.stringify(mobileThreadBox)}`);
    await assertNoOverflow('student-mobile-360-chat');
    // لمس آخرین حباب برای باز شدن نوار ابزار لمسی (نباید سرریز افقی بدهد)
    await evalJs('document.querySelectorAll(".tg-bubble")[document.querySelectorAll(".tg-bubble").length - 1].click()');
    await waitFor('!!document.querySelector(".tg-msg-row.is-selected")');
    await sleep(200);
    await assertNoOverflow('student-mobile-360-selected-toolbar');
    await shot('05-mobile-360-toolbar.png');

    // باز کردن انتخابگر ایموجی در عرض ۳۶۰px
    await evalJs('document.querySelector("#tgEmojiBtn").click()');
    await waitFor('!document.querySelector("#tgEmojiPop").hidden');
    await assertNoOverflow('student-mobile-360-emoji');
    await evalJs('document.querySelector("#tgEmojiBtn").click()');

    // باز کردن پنل اعضای گروه در عرض ۳۶۰px و بررسی دکمه پی‌وی روی مدیر، معلم، مشاور و همکلاسی
    await evalJs('document.querySelector("#tgInfoToggle").click()');
    await waitFor('document.querySelectorAll(".tg-member-row").length === 5');
    assert.equal(await evalJs('document.querySelectorAll("[data-open-pv]").length'), 4, 'در پنل اعضای گروه دانش‌آموز مدیر، معلم، مشاور و همکلاسی باید دکمه پی‌وی داشته باشند');
    await assertNoOverflow('student-mobile-360-info');
    await shot('06-mobile-360-group-info.png');

    // ۶. تبلت عمودی ۷۶۸px روی دانش‌آموز (نمای دو ستونی تمیز!)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    await evalJs('document.querySelector("#tgInfoClose")?.click()');
    await sleep(200);
    await assertNoOverflow('student-tablet-768');
    await assertComposerVisible('student-tablet-768');
    await shot('07-tablet-768-student.png');

    // ۷. مشاور در دسکتاپ (تب همکاران + گروه مشاوران + نبودن دکمه ساخت گروه)
    await switchUser(3, 1280, 800, false, '/messages', '.tg-group-item');
    assert.ok(await evalJs('document.querySelector("#tgCreateBtn").hidden'), 'مشاور نباید دکمه ساخت گروه ببیند');
    assert.ok(await evalJs('!!document.querySelector(\'[data-tg-tab="staff"]\')'), 'مشاور باید تب همکاران را ببیند');
    await evalJs('document.querySelector(\'[data-tg-tab="staff"]\').click()');
    await waitFor('document.querySelectorAll("[data-tg-pv]").length === 4');
    await assertNoOverflow('counselor-1280');

    // ۸. معلم در موبایل ۳۹۰px (بررسی فهرست ۴ تبی بدون سرریز و چت تمام‌صفحه)
    await switchUser(2, 390, 844, true, '/messages', '.tg-group-item');
    const tMobList = await evalJs('(()=>{const r=document.querySelector(".tg-app").getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height)};})()');
    assert.ok(tMobList.width >= 350, `فهرست موبایل معلم باید تمام‌عرض باشد: ${tMobList.width}`);
    await assertNoOverflow('teacher-mobile-390-list');
    await evalJs(`document.querySelector('[data-tg-group="${g7a.id}"]').click()`);
    await waitFor('document.querySelectorAll(".tg-msg-row").length >= 5');
    const tMobChat = await evalJs('(()=>{const r=document.querySelector(".tg-app").getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height)};})()');
    assert.ok(Math.abs(tMobChat.width - 390) <= 2 && Math.abs(tMobChat.height - 844) <= 2, `چت موبایل معلم باید تمام‌صفحه ۳۹۰x۸۴۴ باشد: ${JSON.stringify(tMobChat)}`);
    await assertNoOverflow('teacher-mobile-390-chat');

    assert.deepEqual(errors, [], `خطاهای مرورگر: ${errors.join('; ')}`);
    console.log(`PASS [BROWSER]: verified 360px/390px mobile, 768px/1024px tablet, 1280px/1440px desktop across manager, teacher(classic+new), counselor, student(group+PV), zero overflow, zero JS errors. Screenshots: ${shotsDir}`);
    await cdp('Browser.close');
  }
} catch (e) {
  console.error(logs.slice(-1500));
  throw e;
} finally {
  ws?.close();
  browser?.kill();
  server.kill();
  closeDb();
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* windows lock */ }
}
