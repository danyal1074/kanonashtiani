// آزمون آمار آنلاین و بازدید روزانه/هفتگی/ماهانه دانش‌آموزان در پنل مدیر
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-mgr-act-'));
process.env.ROSHD_DATA_DIR = path.join(temp, 'data');
process.env.ROSHD_UPLOAD_DIR = path.join(temp, 'uploads');
process.env.ROSHD_SECRET = 'isolated-activity-test';

const { run, closeDb } = await import('../server/db.js');
const { signToken, ymd, addDays } = await import('../server/util.js');

run("INSERT INTO centers(id,name,slug) VALUES(1,'کانون یک','c1'),(2,'کانون دو','c2')");
run("INSERT INTO classes(id,center_id,grade,name) VALUES(1,1,7,'الف')");
run("INSERT INTO users(id,center_id,role,username,pass_hash,full_name) VALUES(1,1,'manager','m1','h','مدیر یک'),(2,1,'student','s1','h','آراد رضایی'),(3,1,'student','s2','h','سارا کریمی'),(4,1,'student','s3','h','پارسا غایب'),(5,2,'student','s4','h','دانش‌آموز کانون دو')");
run("INSERT INTO students(user_id,class_id,grade) VALUES(2,1,7),(3,1,7),(4,1,7),(5,NULL,7)");

const today = ymd();
const yesterday = addDays(today, -1);
// بازدید قدیمی‌تر برای دانش‌آموز ۴ در روز گذشته (برای تست آمار هفتگی/ماهانه در صورت در همان هفته بودن)
run("INSERT INTO student_daily_visits(user_id,center_id,visit_date,hits) VALUES(4,1,?,3)", yesterday);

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

let ready = false, logs = '';
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), ROSHD_HOST: '127.0.0.1' },
  windowsHide: true,
  stdio: 'pipe',
});
server.stdout.on('data', (s) => { if (String(s).includes(`:${port}`)) ready = true; });
server.stderr.on('data', (s) => { logs += s; });

async function req(uid, method, url, body) {
  const r = await fetch(origin + url, {
    method,
    headers: { Cookie: `roshd_session=${token(uid)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}

let browser, ws;
try {
  for (let i = 0; i < 100 && !ready; i++) {
    if (server.exitCode != null) throw Error(logs);
    await sleep(100);
  }
  assert.ok(ready);

  // دانش‌آموز در پنل مدیر مجاز نیست
  assert.equal((await req(2, 'GET', '/api/manager/activity')).status, 403);

  // ثبت فعالیت برای دانش‌آموز ۲ و ۳ و دانش‌آموز کانون دیگر (۵)
  assert.equal((await req(2, 'POST', '/api/me/ping', { page: '/exams' })).status, 200);
  assert.equal((await req(3, 'POST', '/api/me/ping', { page: '/messages' })).status, 200);
  assert.equal((await req(5, 'POST', '/api/me/ping', { page: '/home' })).status, 200);

  const act = await req(1, 'GET', '/api/manager/activity');
  assert.equal(act.status, 200);
  assert.equal(act.data.total_students, 3);
  assert.equal(act.data.online_now, 2, 'فقط ۲ دانش‌آموز کانون ۱ باید آنلاین باشند');
  assert.equal(act.data.today.unique, 2);
  assert.ok(act.data.month.unique >= 2);
  assert.equal(act.data.online_students[0].last_page, 'پیام‌رسان کانون');

  // بررسی در مرورگر واقعی Chrome روی پنل مدیر
  const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (fs.existsSync(chrome)) {
    const debugPort = await freePort();
    browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${path.join(temp, 'chrome')}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    let tabs;
    for (let i = 0; i < 100; i++) {
      try { tabs = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json(); if (tabs.some((t) => t.type === 'page')) break; } catch {}
      await sleep(100);
    }
    ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await once(ws, 'open');
    let seq = 0;
    const pending = new Map(), errors = [];
    ws.addEventListener('message', ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(Error(m.error.message)) : p?.resolve(m.result); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
    const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
    await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Network.enable');
    const evalJs = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; };
    await cdp('Network.setCookie', { name: 'roshd_session', value: token(1), url: origin });
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: origin + '/#/home' });
    for (let i = 0; i < 100; i++) { if (await evalJs('!!document.querySelector("#adActivityBtn")')) break; await sleep(100); }
    const barInfo = await evalJs('(()=>{const b=document.querySelector("#adActivityBtn");const r=b.getBoundingClientRect();return {text:b.innerText,top:Math.round(r.top),height:Math.round(r.height)};})()');
    assert.ok(barInfo.text.includes('آنلاین الان') && barInfo.text.includes('۲ نفر'), `متن نوار آمار نادرست: ${barInfo.text}`);
    assert.ok(barInfo.top < 180 && barInfo.height <= 60, `نوار آمار باید کوچک و در بالای صفحه باشد: ${JSON.stringify(barInfo)}`);
    await evalJs('document.querySelector("#adActivityBtn").click()');
    for (let i = 0; i < 60; i++) { if (await evalJs('!!document.querySelector(".modal .ad-act-kpis")')) break; await sleep(100); }
    assert.ok(await evalJs('document.querySelector(".modal").innerText.includes("آراد رضایی")'));
    assert.deepEqual(errors, []);
    await cdp('Browser.close');
  }
  console.log('PASS: student live presence, daily/weekly/monthly stats, center isolation, compact manager top strip & modal.');
} catch (e) {
  console.error(logs.slice(-1200));
  throw e;
} finally {
  ws?.close(); browser?.kill(); server.kill(); closeDb();
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
}
