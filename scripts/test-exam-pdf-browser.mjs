// Isolated end-to-end PDF exam viewer; no production data or network requests to the live service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync } from 'node:crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-pdf-viewer-'));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const s = createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening');
  const port = s.address().port; await new Promise(resolve => s.close(resolve)); return port;
}
const port = await freePort();
const env = { ...process.env, ROSHD_HOST: '127.0.0.1', PORT: String(port), ROSHD_DATA_DIR: path.join(tmp, 'data'), ROSHD_UPLOAD_DIR: path.join(tmp, 'uploads'), ROSHD_DEMO: '1', ROSHD_SMS_PROVIDER: 'simulated', ROSHD_USER_BURST: '2000', ROSHD_USER_RPS: '200' };
assert.equal(spawnSync(process.execPath, ['server/seed.js'], { env, stdio: 'ignore' }).status, 0);
const db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
db.exec("UPDATE fee_settings SET amount=0; UPDATE students SET birth_date=NULL");
// Generate a throwaway credential per run in the isolated fixture; nothing is stored in source.
const testCredential = randomBytes(24).toString('base64url');
const salt = randomBytes(16).toString('base64url');
const hash = scryptSync(testCredential,salt,32,{N:1024,r:8,p:1}).toString('base64url');
db.prepare("UPDATE users SET pass_hash=? WHERE username IN ('teacher','student','student5')").run(`scrypt$1024$${salt}$${hash}`);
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
  const r = await api(null,'POST','/api/auth/login',{role,identifier,password:testCredential});
  assert.equal(r.status,200); return r.cookie;
}
try {
  for (let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await sleep(100);}
  const teacher = await login('teacher','teacher'), pupil = await login('student','student'), other = await login('student','student5');
  for(const a of (await api(pupil,'GET','/api/me')).data.unseen || []) await api(pupil,'POST',`/api/announcements/${a.id}/seen`,{});
  // Two locally generated distinct pages (no production content).
  const streams = ['BT /F1 30 Tf 50 730 Td (FIRST EXAM PAGE) Tj ET','BT /F1 30 Tf 50 730 Td (SECOND EXAM PAGE) Tj ET 0 0 1 rg 50 400 180 120 re f'];
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',...streams.map(s=>`<< /Length ${s.length} >>\nstream\n${s}\nendstream`)];
  let pdf='%PDF-1.4\n'; const offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;} const xref=pdf.length;
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes=Buffer.from(pdf);
  const init=await api(teacher,'POST','/api/teacher/exam-files/init',{name:'exam-test.pdf',size:bytes.length,type:'application/pdf'});assert.equal(init.status,200);
  const chunk=await fetch(origin+`/api/teacher/exam-files/chunk?id=${init.data.id}&index=0`,{method:'POST',headers:{Cookie:teacher,'Content-Type':'application/octet-stream'},body:bytes});assert.equal(chunk.status,200);
  const file=await api(teacher,'POST','/api/teacher/exam-files/complete',{id:init.data.id});assert.equal(file.status,200);
  const exam=await api(teacher,'POST','/api/teacher/exams',{kind:'pdf',title:'آزمون دو صفحه‌ای',subject:'ریاضی',duration_min:20,class_id:student.class_id,questions:[{text:'سؤال یک',options:['۱','۲','۳','۴'],answer:0},{text:'سؤال دو',options:['۱','۲','۳','۴'],answer:1}],file_upload_ids:[file.data.id]}); assert.equal(exam.status,200); const examId=exam.data.id;
  const fileUrl='/uploads/'+file.data.path;
  const download=await fetch(origin+fileUrl,{headers:{Cookie:pupil}}); assert.equal(download.status,200); assert.match(download.headers.get('content-security-policy'),/sandbox/); assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
  assert.equal((await fetch(origin+fileUrl,{headers:{Cookie:other}})).status,404); assert.equal((await fetch(origin+fileUrl)).status,401);
  const lib=await fetch(origin+'/vendor/pdfjs-6.5.438/pdf.min.mjs');assert.equal(lib.status,200);assert.match(lib.headers.get('content-type'),/javascript/);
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
  await cdp('Network.setCookie',{name:'roshd_session',value:pupil.slice(pupil.indexOf('=')+1),url:origin});
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
  await cdp('Page.navigate',{url:origin+'/#/exam/'+examId});
  await wait(`!![...document.querySelectorAll('.modal button')].find(x=>x.textContent.includes('بزن بریم'))`);
  await ev(`[...document.querySelectorAll('.modal button')].find(x=>x.textContent.includes('بزن بریم')).click()`);
  await wait(`!!document.querySelector('roshd-exam-pdf')`);
  await ev(`document.querySelector('roshd-exam-pdf').scrollIntoView()`);
  await wait(`!!document.querySelector('roshd-exam-pdf canvas') && document.querySelectorAll('[data-pdf-next]')[0].disabled===false`);
  assert.match(await ev(`document.querySelector('[data-pdf-page]').textContent`),/صفحه ۱ از ۲/);
  const first = await ev(`document.querySelector('roshd-exam-pdf canvas').toDataURL()`);
  assert.ok(first.length>1000);
  await ev(`document.querySelector('[data-pdf-next]').click()`);
  await wait(`document.querySelector('[data-pdf-page]').textContent.includes('صفحه ۲ از ۲') && !document.querySelector('[data-pdf-prev]').disabled`);
  const second=await ev(`document.querySelector('roshd-exam-pdf canvas').toDataURL()`);
  assert.notEqual(first,second);assert.equal(await ev(`document.querySelector('[data-pdf-next]').disabled`),true);
  await ev(`document.querySelector('[data-pdf-plus]').click()`);
  await wait(`!document.querySelector('[data-pdf-minus]').disabled`);
  assert.ok(await ev(`document.querySelector('[data-pdf-viewport]').scrollWidth>document.querySelector('[data-pdf-viewport]').clientWidth`));
  assert.ok(await ev(`document.documentElement.scrollWidth<=innerWidth+1`));
  await ev(`document.querySelector('[data-pdf-fit]').click()`);
  await wait(`document.querySelector('[data-pdf-minus]').disabled && !document.querySelector('[data-pdf-prev]').disabled`);
  for(const width of [320,390,768,1440]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
    await sleep(600);
    const metric=await ev(`({page:document.documentElement.scrollWidth-innerWidth,viewer:document.querySelector('[data-pdf-viewport]').scrollWidth-document.querySelector('[data-pdf-viewport]').clientWidth})`);
    assert.ok(metric.page<=1 && metric.viewer<=1,JSON.stringify({width,metric}));
  }
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});await sleep(500);
  await ev(`document.querySelector('[data-pdf-prev]').click()`);
  await wait(`document.querySelector('[data-pdf-page]').textContent.includes('صفحه ۱ از ۲') && !document.querySelector('[data-pdf-next]').disabled`);
  await ev(`document.querySelector('[data-opt="1"]').click()`);
  await wait(`document.querySelector('#answered').textContent.includes('۱ از ۲')`);
  assert.ok(await ev(`!!document.querySelector('#timer').textContent.trim() && location.hash.includes('/exam/')`));
  assert.deepEqual(exceptions,[],'Browser exceptions');
  if (process.env.REVIEW_SCREENSHOT) {await ev(`document.querySelector('roshd-exam-pdf').scrollIntoView({block:'start'})`);await sleep(250);const {data}=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.REVIEW_SCREENSHOT,Buffer.from(data,'base64'));}
  console.log('PASS: authentic student exam, private PDF, independent canvas pages, page turn, zoom/fit, 4 widths, answer and timer preserved.');
} finally {
  ws?.close();browser?.kill();server.kill();
  await sleep(300);try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}
}
