// Isolated end-to-end exam management and editing; no production data or network requests to the live service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync } from 'node:crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-exam-edit-'));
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
db.prepare("UPDATE users SET pass_hash=? WHERE username IN ('teacher','teacher2','student','student5')").run(`scrypt$1024$${salt}$${hash}`);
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
  for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await sleep(100);}
  const teacher=await login('teacher','teacher'),pupil=await login('student','student'),other=await login('teacher','teacher2');
  for(const a of (await api(teacher,'GET','/api/me')).data.unseen||[])await api(teacher,'POST',`/api/announcements/${a.id}/seen`,{});
  const questions=Array.from({length:4},(_,i)=>({text:'مطابق دفترچه سؤال '+(i+1),options:['گزینه ۱','گزینه ۲','گزینه ۳','گزینه ۴'],answer:i%2}));
  const sections=[{subject:'زبان و ادبیات فارسی',from:1,to:2,coefficient:2},{subject:'علوم تجربی',from:3,to:4,coefficient:1}];
  const pdf=Buffer.from('%PDF-1.4\n% Synthetic attachment for access test\n%%EOF');
  const init=await api(teacher,'POST','/api/teacher/exam-files/init',{name:'booklet.pdf',size:pdf.length,type:'application/pdf'});assert.equal(init.status,200);
  assert.equal((await fetch(origin+`/api/teacher/exam-files/chunk?id=${init.data.id}&index=0`,{method:'POST',headers:{Cookie:teacher,'Content-Type':'application/octet-stream'},body:pdf})).status,200);
  const file=await api(teacher,'POST','/api/teacher/exam-files/complete',{id:init.data.id});assert.equal(file.status,200);
  const originalStart=new Date(Date.now()-3600000).toISOString(),originalEnd=new Date(Date.now()+86400000).toISOString();
  const made=await api(teacher,'POST','/api/teacher/exams',{kind:'pdf',title:'جامع برپا ـ نمونه',subject:'جامع',duration_min:20,class_id:student.class_id,questions,sections,file_upload_ids:[file.data.id],starts_at:originalStart,deadline:originalEnd});
  assert.equal(made.status,200,JSON.stringify(made.data));const id=made.data.id,route='/api/teacher/exams/'+id;
  const getExam=async()=>{const r=await api(teacher,'GET',route);assert.equal(r.status,200);return r.data;};
  let exam=await getExam();
  assert.equal(exam.edit_info.locked,false);assert.equal(exam.edit_info.kind,'pdf');
  const oldFile=exam.pdf_urls[0].url, oldQs=exam.questions;
  assert.equal((await api(other,'PUT',route,{revision:exam.edit_info.revision,title:'forbidden'})).status,404);
  assert.equal((await api(teacher,'PUT',route,{revision:'stale',duration_min:30})).status,409);
  const start2=new Date(Date.now()-7200000).toISOString(),end2=new Date(Date.now()+2*86400000).toISOString();
  let result=await api(teacher,'PUT',route,{revision:exam.edit_info.revision,title:'جامع برپا ویرایش‌شده',duration_min:45,starts_at:start2,deadline:end2,late_entry_min:0,report_mode:'score'});
  assert.equal(result.status,200,JSON.stringify(result.data));exam=await getExam();
  assert.equal(exam.duration_min,45);assert.equal(exam.starts_at,start2);assert.equal(exam.deadline,end2);assert.deepEqual(exam.questions,oldQs);assert.equal(exam.pdf_urls[0].url,oldFile);
  // Change the ranges, key and question count in a not-yet-attempted exam.
  const newQuestions=exam.questions.map(q=>({...q}));newQuestions[1].answer=2;
  result=await api(teacher,'PUT',route,{revision:exam.edit_info.revision,questions:newQuestions,sections:[{subject:'فارسی',from:1,to:2,coefficient:3},{subject:'علوم',from:3,to:4,coefficient:1}]});
  assert.equal(result.status,200,JSON.stringify(result.data));exam=await getExam();assert.equal(exam.questions[1].answer,2);assert.equal(exam.questions[0].coefficient,3);assert.equal(exam.pdf_urls[0].url,oldFile);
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
  for(const look of ['classic','new']){
    assert.equal((await api(teacher,'PUT','/api/me/look',{look})).status,200);
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    await cdp('Page.navigate',{url:origin+`/?edit=${look}#/exams/${id}`});
    await wait(`!!document.querySelector('.exam-management .exam-edit-main') && !!document.querySelector('#scan')`);
    for(const width of [320,390,768,1440]){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});await sleep(150);
      const m=await ev(`({page:document.documentElement.scrollWidth-innerWidth,actions:document.querySelector('.exam-actions').scrollWidth-document.querySelector('.exam-actions').clientWidth})`);
      assert.ok(m.page<=1&&m.actions<=1,JSON.stringify({look,width,m}));
    }
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    if(process.env.REVIEW_SCREENSHOT&&look==='classic'){await ev(`document.querySelector('.scrim')?.click()`);await sleep(350);const {data}=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.REVIEW_SCREENSHOT,Buffer.from(data,'base64'));}
    await ev(`document.querySelector('.exam-edit-main').click()`);await wait(`!!document.querySelector('#eeDuration')`);
    for(const width of [320,390,768,1440]){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});await sleep(150);
      const m=await ev(`({page:document.documentElement.scrollWidth-innerWidth,fields:[...document.querySelectorAll('.exam-form,.exam-section-fields')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)})`);
      assert.ok(m.page<=1&&!m.fields.length,JSON.stringify({look,width,m}));
    }
    const duration=look==='classic'?60:75;
    await ev(`document.querySelector('#eeDuration').value='${duration}';document.querySelector('#eeStartTime').value='00:01';document.querySelector('#eeDeadlineTime').value='23:58';document.querySelector('#eeSaveTop').click()`);
    await wait(`location.hash==='#/exams/${id}' && !!document.querySelector('.exam-edit-main')`);
    exam=await getExam();assert.equal(exam.duration_min,duration);assert.equal(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tehran",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(exam.starts_at)),"00:01");assert.equal(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Tehran",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(exam.deadline)),"23:58");assert.equal(exam.pdf_urls[0].url,oldFile);
    console.log(`PASS ${look}: management and editing at 4 widths, duration saved`);
  }
  // An active student has an existing browser timer: guard the duration and question structure.
  const begun=await api(pupil,'POST',`/api/student/exams/${id}/start`,{});assert.equal(begun.status,200,JSON.stringify(begun.data));
  exam=await getExam();assert.equal(exam.edit_info.locked,true);assert.equal(exam.edit_info.active,1);
  assert.equal((await api(teacher,'PUT',route,{revision:exam.edit_info.revision,duration_min:90})).status,409);
  assert.equal((await api(teacher,'PUT',route,{revision:exam.edit_info.revision,questions:exam.questions.slice(0,2)})).status,409);
  const extension=new Date(Date.now()+3*86400000).toISOString();
  assert.equal((await api(teacher,'PUT',route,{revision:exam.edit_info.revision,deadline:extension})).status,200);
  const submitted=await api(pupil,'POST',`/api/student/exams/${id}/submit`,{answers:[0,2,0,1],order:[0,1,2,3]});assert.equal(submitted.status,200,JSON.stringify(submitted.data));assert.equal(submitted.data.percent,100);
  exam=await getExam();assert.equal(exam.edit_info.active,0);assert.equal(exam.results.length,1);
  const edited=exam.questions.map((q,i)=>({...q,answer:i===0?1:q.answer}));
  assert.equal((await api(teacher,'PUT',route,{revision:exam.edit_info.revision,questions:edited})).status,409);
  const checkDb=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'));const prior=checkDb.prepare('SELECT * FROM exam_results WHERE exam_id=?').get(id);checkDb.close();
  const corrected=await api(teacher,'PUT',route,{revision:exam.edit_info.revision,questions:edited,confirm_regrade:true});assert.equal(corrected.status,200,JSON.stringify(corrected.data));assert.equal(corrected.data.regraded,1);
  const afterDb=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'));const after=afterDb.prepare('SELECT * FROM exam_results WHERE exam_id=?').get(id);const points=afterDb.prepare('SELECT amount FROM points WHERE student_id=? AND ref=?').get(student.id,'exam:'+id);afterDb.close();
  assert.equal(after.answers,prior.answers);assert.equal(after.created_at,prior.created_at);assert.equal(after.source,prior.source);assert.equal(after.percent,62.5);assert.equal(points.amount,6);
  assert.deepEqual(exceptions,[]);
  console.log('PASS: authorization, revision guard, schedule and key edits, active timer guard, existing attachment, explicit transactional regrade and saved answers.');
} finally {
  ws?.close();browser?.kill();server.kill();
  await sleep(300);try{fs.rmSync(tmp,{recursive:true,force:true});}catch{}
}
