// Isolated end-to-end teacher review; no production data or network requests to the live service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-assignment-review-'));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const s = createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening');
  const port = s.address().port; await new Promise(resolve => s.close(resolve)); return port;
}
const port = await freePort();
const env = { ...process.env, ROSHD_HOST: '127.0.0.1', PORT: String(port), ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'uploads'), ROSHD_DEMO: '1', ROSHD_SMS_PROVIDER: 'simulated', ROSHD_USER_BURST: '2000', ROSHD_USER_RPS: '200' };
assert.equal(spawnSync(process.execPath, ['server/seed.js'], { env, stdio: 'ignore' }).status, 0);
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
db.exec('UPDATE fee_settings SET amount=0');
const student = db.prepare("SELECT u.id,s.class_id FROM users u JOIN students s ON s.user_id=u.id WHERE u.username='student'").get();
db.close();
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['server/index.js'], { env, stdio: 'ignore' });
let browser, ws;
let sequence = 0;
const pending = new Map(), exceptions = [];
async function api(cookie, method, pathname, body) {
  const r = await fetch(origin+pathname,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function login(role,identifier) {
  const r = await api(null,'POST','/api/auth/login',{role,identifier,password:'123456'});
  assert.equal(r.status,200); return r.cookie;
}
try {
  for (let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await sleep(100);}
  const teacher = await login('teacher','teacher'), pupil = await login('student','student');
  const me = (await api(teacher,'GET','/api/me')).data;
  for (const announcement of me.unseen || []) await api(teacher,'POST',`/api/announcements/${announcement.id}/seen`,{});
  const name = 'آزمون نمایش پاسخ طولانی';
  assert.equal((await api(teacher,'POST','/api/teacher/assignments',{class_ids:[student.class_id],subject:'ریاضی',title:name,deadline:new Date(Date.now()+864e5).toISOString()})).status,200);
  const a = (await api(teacher,'GET','/api/teacher/assignments')).data.find(x=>x.title===name);
  assert.ok(a);
  const note = ('پاسخ کامل مسئله را محاسبه کردم و سپس توضیح دادم.\n').repeat(12)+'\n'+'متنبدونفاصله'.repeat(25)+'\n20=4+4+4+8';
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZcAAAAASUVORK5CYII=';
  assert.equal((await api(pupil,'POST',`/api/student/assignments/${a.id}/submit`,{note,files:[{name:'پاسخ_'+ 'طولانی'.repeat(18)+'.png',data:image},{name:'صفحه دوم.png',data:image}]})).status,200);
  const detail = (await api(teacher,'GET',`/api/teacher/assignments/${a.id}`)).data;
  const sub = detail.students.find(s=>s.id===student.id);
  assert.equal(sub.review_status,'pending'); assert.equal(sub.files.length,2); assert.equal(sub.note,note);
  const before = (await api(teacher,'GET','/api/teacher/workload')).data.submissions;

  const debug = await freePort();
  browser = spawn(process.env.CHROME_PATH || (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/chromium'), ['--headless=new','--no-sandbox','--disable-gpu','--no-first-run',`--remote-debugging-port=${debug}`,`--user-data-dir=${path.join(tmp,'chrome')}`,'about:blank'],{stdio:'ignore'});
  let tabs;
  for(let i=0;i<100;i++){try{tabs=await(await fetch(`http://127.0.0.1:${debug}/json`)).json(); if(tabs.some(t=>t.type==='page'))break;}catch{}await sleep(100);}
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);});
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const wait=async expression=>{for(let i=0;i<100;i++){if(await ev(expression))return;await sleep(100);}throw Error('Timeout '+expression);};
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBypassServiceWorker',{bypass:true});
  await cdp('Network.setCookie',{name:'roshd_session',value:teacher.slice(teacher.indexOf('=')+1),url:origin});
  const row = `[data-sub-row="${sub.sub_id}"]`;
  const open = async () => {
    await wait(`!!document.querySelector('[data-view="${a.id}"]:not([disabled])')`);
    await ev(`document.querySelector('[data-view="${a.id}"]').click()`);
    await wait(`!!document.querySelector('.ar-modal ${row}')`);
  };
  const measure = async (look,width) => {
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
    await sleep(120);
    const metrics = await ev(`(() => {
      const modal=document.querySelector('.ar-modal'); const row=modal.querySelector('${row}');
      const note=row.querySelector('.ar-note');const answer=row.querySelector('.ar-answer');
      const nodes=[modal,modal.querySelector('.modal-body'),modal.querySelector('.ar-root'),row,answer,note,...row.querySelectorAll('.ar-files,.ar-file,.ar-review,.ar-actions,.ar-result')];
      return {page:document.documentElement.scrollWidth-innerWidth,overflow:nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>({class:n.className,overflow:n.scrollWidth-n.clientWidth})),noteWidth:note.clientWidth,cardWidth:row.clientWidth,images:row.querySelectorAll('img').length,note:note.textContent};
    })()`);
    assert.ok(metrics.page<=1,JSON.stringify({look,width,metrics}));
    assert.deepEqual(metrics.overflow,[],JSON.stringify({look,width,metrics}));
    assert.equal(metrics.note,note);assert.equal(metrics.images,2);
    if(width<600)assert.ok(metrics.noteWidth>metrics.cardWidth*.78,JSON.stringify({look,width,metrics}));
    console.log(`PASS: ${look} ${width}px, no horizontal overflow, text and photos intact`);
  };
  for (const look of ['classic','new']) {
    assert.equal((await api(teacher,'PUT','/api/me/look',{look})).status,200);
    await cdp('Page.navigate',{url:origin+`/?review=${look}#/assignments`});await open();
    for(const width of [320,390,768,1440])await measure(look,width);
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    await ev(`document.querySelector('#ar-search').value='آرین';document.querySelector('#ar-search').dispatchEvent(new Event('input'))`);
    assert.equal(await ev(`document.querySelector('${row}').hidden`),false);
    assert.ok(await ev(`[...document.querySelectorAll('.ar-card')].some(x=>x.hidden)`));
    const status = look==='classic'?'approved':'needs_revision';
    const comment = look==='classic'?'آفرین، پاسخ تأیید شد.':'لطفاً مرحله آخر را دوباره بررسی کن.';
    await ev(`document.querySelector('${row} textarea').value=${JSON.stringify(comment)};document.querySelector('${row} [data-st="${status}"]').click()`);
    await wait(`document.querySelector('${row}').dataset.reviewStatus==='${status}' && document.querySelector('${row} [data-sub-result]').textContent.includes('با موفقیت ذخیره شد')`);
    assert.equal(await ev(`document.querySelector('${row} [data-st="${status}"]').getAttribute('aria-pressed')`),'true');
    assert.match(await ev(`document.querySelector('[data-asg-status="${a.id}"]').textContent`),status==='approved'?/۱ تأیید شده/:/۱ نیاز به اصلاح/);
    const saved=(await api(teacher,'GET',`/api/teacher/assignments/${a.id}`)).data.students.find(s=>s.id===student.id);
    assert.equal(saved.review_status,status);assert.equal(saved.teacher_comment,comment);assert.ok(saved.reviewed_at);
    const pupilView=(await api(pupil,'GET','/api/student/assignments')).data.find(x=>x.id===a.id);
    assert.equal(pupilView.review_status,status);assert.equal(pupilView.teacher_comment,comment);
    assert.equal((await api(teacher,'GET','/api/teacher/workload')).data.submissions,before-1);
    await ev("document.querySelector('.ar-modal [data-close]').click()");await open();
    assert.equal(await ev(`document.querySelector('${row}').dataset.reviewStatus`),status);
    assert.equal(await ev(`document.querySelector('${row} textarea').value`),comment);
    if (process.env.REVIEW_SCREENSHOT && look==='classic') {
      await ev(`document.querySelector('${row}').scrollIntoView({block:'start'})`);await sleep(150);
      const {data}=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.REVIEW_SCREENSHOT,Buffer.from(data,'base64'));
      await ev(`document.querySelector('${row} [data-sub-result]').scrollIntoView({block:'center'})`);await sleep(150);
      const lower = await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.REVIEW_SCREENSHOT+'.status.png',Buffer.from(lower.data,'base64'));
    }
    await ev("document.querySelector('.ar-modal [data-close]').click()");
    console.log(`PASS: ${look} status persists in teacher and student APIs, parent counts, reopening modal`);
  }
  assert.deepEqual(exceptions,[]);
  console.log('PASS: teacher assignment review end-to-end.');
} finally {
  ws?.close();browser?.kill();server.kill();
  await sleep(300);try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}
}
