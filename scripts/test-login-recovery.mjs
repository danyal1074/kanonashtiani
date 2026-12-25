// Regression for successful authentication followed by a broken session bootstrap.
// Uses only a newly seeded, disposable database; no real user data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync } from 'node:crypto';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'roshd-login-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const port=await freePort();
const env={...process.env,ROSHD_HOST:'127.0.0.1',PORT:String(port),ROSHD_DATA_DIR:path.join(tmp,'data'),ROSHD_UPLOAD_DIR:path.join(tmp,'uploads'),ROSHD_DEMO:'1',ROSHD_SMS_PROVIDER:'simulated'};
assert.equal(spawnSync(process.execPath,['server/seed.js'],{env,stdio:'ignore'}).status,0);
const db=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'));
const pw=randomBytes(24).toString('base64url'),salt=randomBytes(16).toString('base64url');
const hash=scryptSync(pw,salt,32,{N:1024,r:8,p:1}).toString('base64url');
db.prepare('UPDATE users SET pass_hash=?').run('scrypt$1024$'+salt+'$'+hash);
db.exec('UPDATE fee_settings SET amount=0; UPDATE students SET birth_date=NULL');
const grade=db.prepare("SELECT s.grade FROM students s JOIN users u ON u.id=s.user_id WHERE u.username='student'").get().grade;
const admin=db.prepare("SELECT id FROM users WHERE username='admin'").get().id;
const orig=db.prepare("INSERT INTO announcements(center_id,title,body,target_type,target_value,author_id) VALUES(1,?,?,?,?,?)");
const scalar=Number(orig.run('Legacy scalar grade','Synthetic','grade',String(grade),admin).lastInsertRowid);
const malformed=Number(orig.run('Malformed target','Synthetic','grade','{}',admin).lastInsertRowid);
const nullValue=Number(orig.run('Null target','Synthetic','classes','null',admin).lastInsertRowid);
db.close();
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server/index.js'],{env,stdio:'ignore'});
let browser,ws;
async function req(cookie,method,url,body){
 const response=await fetch(origin+url,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
async function login(role,identifier){const r=await req(null,'POST','/api/auth/login',{role,identifier,password:pw});assert.equal(r.status,200,'credentials accepted: '+role);return r.cookie;}
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await sleep(100);}
 const teach=await login('teacher','teacher'),student=await login('student','student'),other=await login('student','student5'),mgr=await login('manager','manager'),adm=await login('admin','admin');
 for(const [role,cookie] of [['teacher',teach],['student',student],['other student',other],['manager',mgr],['admin',adm]]){
   const m=await req(cookie,'GET','/api/me'); console.log(role+' authentication succeeded, /api/me status='+m.status);
   assert.equal(m.status,200,role+' session bootstrap must succeed');
   const ids=(m.data.unseen||[]).map(a=>a.id);assert.ok(!ids.includes(malformed)&&!ids.includes(nullValue));
   if(role==='student')assert.ok(ids.includes(scalar),'legacy scalar must match selected grade');
   if(role==='other student')assert.ok(!ids.includes(scalar),'legacy scalar must not cross grades');
 }
 const list=await req(mgr,'GET','/api/manager/announcements');
 assert.equal(list.status,200);assert.deepEqual(list.data.find(a=>a.id===scalar).target_value,[grade]);
 for(const id of [malformed,nullValue])assert.equal(list.data.find(a=>a.id===id).audience,0);
 const made=await req(adm,'POST','/api/admin/announcements',{title:'New grade announcement',body:'Synthetic',target_type:'grade',target_value:String(grade)});
 assert.equal(made.status,200);const st=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'));assert.equal(st.prepare('SELECT target_value FROM announcements WHERE id=?').get(made.data.id).target_value,JSON.stringify([grade]));st.close();
 assert.equal((await req(adm,'POST','/api/admin/announcements',{title:'Invalid grade',body:'Synthetic',target_type:'grade',target_value:'99'})).status,400);
 assert.equal((await req(null,'GET','/api/me')).status,401);
 console.log('PASS: malformed targets fail closed, correct grade receives announcement, new targets canonical, auth preserved.');
 const debug=await freePort();
 browser=spawn(process.env.CHROME_PATH||'/usr/bin/chromium',['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--remote-debugging-port='+debug,'--user-data-dir='+path.join(tmp,'chrome'),'about:blank'],{stdio:'ignore'});
 let tabs;
 for(let i=0;i<100;i++){try{tabs=await(await fetch('http://127.0.0.1:'+debug+'/json')).json();if(tabs.some(t=>t.type==='page'))break;}catch{}await sleep(100);}
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
 let seq=0;const pending=new Map(),exceptions=[];
 ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let i=0;i<100;i++){if(await ev(expression))return;await sleep(100);}throw Error('Timeout '+expression);};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBypassServiceWorker',{bypass:true});
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
 const openLogin=async()=>{await cdp('Network.clearBrowserCookies');await cdp('Page.navigate',{url:'about:blank'});await cdp('Page.navigate',{url:origin+'/#/login'});await wait('!!document.querySelector("#loginForm")');};
 const fill=async(role,identifier)=>{
   await ev('document.querySelector("[data-role='+role+']").click();document.querySelector("#ident").value='+JSON.stringify(identifier)+';document.querySelector("#pw").value='+JSON.stringify(pw)+';document.querySelector("#loginForm").requestSubmit()');
 };
 // A network error or rejected cookie after accepted credentials must be visible
 // in the same form, not a false welcome followed by a silent return to login.
 for(const failure of [401,500]){
   await openLogin();
   await ev(`(()=>{const real=window.fetch;window.fetch=(url,opts)=>url==='/api/me'?Promise.resolve(new Response(JSON.stringify({error:'synthetic bootstrap failure'}),{status:${failure},headers:{'Content-Type':'application/json'}})):real(url,opts);})()`);
   await fill('teacher','teacher');
   await wait('document.querySelector("#loginErr")?.textContent.includes("رمز پذیرفته شد")');
   assert.equal(await ev('!!document.querySelector(".toast.ok")'),false);
   assert.equal(await ev('document.querySelector("#loginBtn").disabled'),false);
   await openLogin();
   // Network.clearBrowserCookies and a genuine reload remove the simulated error.
   await cdp('Page.reload');await wait('!!document.querySelector("#loginForm")');
   await fill('teacher','teacher');
   await wait('!!document.querySelector("#view") && !document.querySelector("#loginForm") && !!document.querySelector(".toast.ok")');
   assert.equal(await ev('location.hash'),'#/home');
   console.log('PASS: browser reports bootstrap '+failure+' and normal teacher login succeeds on retry.');
   // navigate with a fresh document so the next mock cannot inherit the old page
   await cdp('Page.navigate',{url:'about:blank'});
 }
 await openLogin();await fill('student','student');
 await wait('!!document.querySelector("#view") && !document.querySelector("#loginForm") && !!document.querySelector(".toast.ok")');
 assert.deepEqual(exceptions,[]);
 console.log('PASS: actual mobile login form renders teacher and student dashboard without exceptions.');
}finally{ws?.close();browser?.kill();server.kill();await sleep(250);fs.rmSync(tmp,{recursive:true,force:true});}
