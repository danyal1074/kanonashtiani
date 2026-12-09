// Chrome DevTools smoke + responsive review of all static role routes and counselor form.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';import {once} from 'node:events';import {createServer} from 'node:net';import assert from 'node:assert/strict';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'roshd-browser-scope-')),out='scratch/full-system-audit/browser';fs.mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const port=await freePort(),env={...process.env,PORT:String(port),ROSHD_HOST:'127.0.0.1',ROSHD_DATA_DIR:path.join(temp,'data'),ROSHD_UPLOAD_DIR:path.join(temp,'uploads'),ROSHD_DEMO:'1',ROSHD_USER_BURST:'2000',ROSHD_USER_RPS:'200'};
assert.equal(spawnSync(process.execPath,['server/seed.js'],{env,stdio:'ignore'}).status,0);
const {DatabaseSync}=await import('node:sqlite');const fixture=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'));fixture.exec('UPDATE fee_settings SET amount=0');fixture.close();
const origin=`http://127.0.0.1:${port}`,server=spawn(process.execPath,['server/index.js'],{env,stdio:'ignore',windowsHide:true});
let browser,ws,seq=0;const pending=new Map(),errors=[],rows=[],checks=[];
async function login(role,name,password='123456'){const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role,identifier:name,password})});assert.equal(r.status,200,role);return r.headers.get('set-cookie').split(';')[0];}
try {
  for(let i=0;i<80;i++){try{if((await fetch(origin+'/api/health')).ok)break;}catch{}await sleep(100);}
  const mgr=await login('manager','manager');
  let r=await fetch(origin+'/api/manager/counselors',{method:'POST',headers:{Cookie:mgr,'Content-Type':'application/json'},body:JSON.stringify({full_name:'Browser counselor',username:'browser_co',password:'BrowserPass1',grades:[7]})});assert.equal(r.status,200);
  const debug=await freePort();browser=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run',`--remote-debugging-port=${debug}`,`--user-data-dir=${path.join(temp,'chrome')}`,'about:blank'],{stdio:'ignore',windowsHide:true});
  let tabs;for(let i=0;i<100;i++){try{tabs=await(await fetch(`http://127.0.0.1:${debug}/json`)).json();if(tabs.some(t=>t.type==='page'))break;}catch{}await sleep(100);}
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);});
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const ev=async expression=>{const x=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||x.exceptionDetails.text);return x.result.value;};
  const wait=async expression=>{for(let i=0;i<80;i++){if(await ev(expression))return;await sleep(100);}throw Error('Timeout '+expression);};
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBypassServiceWorker',{bypass:true});
  for(const [label,role,name,password] of [['admin','admin','admin'],['manager','manager','manager'],['teacher','teacher','teacher'],['counselor','counselor','browser_co','BrowserPass1'],['elementary','student','student5'],['secondary','student','student9']]) {
    const ck=await login(role,name,password);await cdp('Network.clearBrowserCookies');await cdp('Network.setCookie',{name:'roshd_session',value:ck.slice(ck.indexOf('=')+1),url:origin});
    const me=await(await fetch(origin+'/api/me',{headers:{Cookie:ck}})).json();for(const a of me.unseen||[])await fetch(origin+`/api/announcements/${a.id}/seen`,{method:'POST',headers:{Cookie:ck,'Content-Type':'application/json'},body:'{}'});
    await cdp('Page.navigate',{url:origin+`/?audit=${label}#/home`});await wait('!!document.querySelector("#view")');await sleep(300);
    const routes=await ev(`(async()=> (await import('/js/${role}.js')).routes.map(r=>r.path).filter(p=>!p.includes(':')))()`);
    for(const width of [1440,768,390]) {
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:950,deviceScaleFactor:1,mobile:width<600});
      for(const route of routes) {
        await ev(`location.hash=${JSON.stringify('#'+route)}`);await sleep(140);
        await wait('!!document.querySelector("#view") && !document.querySelector("#view .spinner")');
        const metric=await ev(`({hash:location.hash,text:document.querySelector('#view').innerText.slice(0,180),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),rtl:document.documentElement.dir==='rtl',images:[...document.querySelectorAll('#view img')].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src'))})`);
        rows.push({label,route,width,...metric});
        if(route==='/home'||route==='/counselors'||metric.overflow>1){const {data}=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,`${label}-${route.slice(1).replaceAll('/','-')}-${width}.png`),Buffer.from(data,'base64'));}
      }
    }
    if(role==='manager') {
      await ev("location.hash='#/counselors'");await wait('!!document.querySelector("#newCounselor")?.onclick');await ev('document.querySelector("#newCounselor").click()');await wait('!!document.querySelector("#counselorForm")');
      await ev(`{const f=document.querySelector('#counselorForm');f.full_name.value='UI scope test';f.username.value='ui_scope_test';f.password.value='BrowserPass2';const mode=document.querySelector('#counselorMode');mode.value='selected';mode.dispatchEvent(new Event('change'));document.querySelector('[data-counselor-class="counselor"]').checked=true;document.querySelector('.modal-foot [data-act="1"]').click();}`);
      await wait('!document.querySelector("#counselorForm")');
      r=await fetch(origin+'/api/manager/counselors',{headers:{Cookie:ck}});const list=await r.json();const created=list.find(c=>c.username==='ui_scope_test');assert.ok(created?.class_ids?.length===1);checks.push({name:'Manager counselor creation persists selected class through real UI',passed:true});
    }
    console.log(`${label}: ${routes.length} static routes x 3 viewports`);
  }
  assert.deepEqual(errors,[],'Browser exceptions');
} finally {
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({rows,errors,checks},null,2));ws?.close();browser?.kill();server.kill();
}
const failures=rows.filter(r=>r.overflow>1||!r.rtl||/این بخش باز نشد/.test(r.text));
console.log(JSON.stringify({screens:rows.length,exceptions:errors.length,failures:failures.map(r=>({role:r.label,route:r.route,width:r.width,overflow:r.overflow,text:r.text}))}));process.exitCode=failures.length?1:0;
