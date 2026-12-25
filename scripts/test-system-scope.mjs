// Real HTTP regressions against a disposable database. Never uses deployment data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import http from 'node:http';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-scope-'));
Object.assign(process.env, { NODE_ENV: 'test', ROSHD_DATA_DIR: path.join(temp, 'data'), ROSHD_UPLOAD_DIR: path.join(temp, 'uploads'), ROSHD_SECRET: 'isolated-audit-scope' });
const { db, run, get, closeDb } = await import('../server/db.js');
const { signToken } = await import('../server/util.js');
const { parseXlsx } = await import('../server/qb-xlsx.js');
run("INSERT INTO centers(id,name,slug) VALUES(1,'Audit','audit'),(2,'Other','other')");
run("INSERT INTO classes(id,center_id,grade,name) VALUES(1,1,7,'A'),(2,1,7,'B'),(3,1,5,'C'),(4,2,7,'Other')");
for (const [id, cid, role] of [[1,1,'manager'],[2,1,'teacher'],[3,1,'counselor'],[4,1,'student'],[5,1,'student'],[6,1,'student'],[7,2,'manager'],[8,1,'teacher']]) {
  run('INSERT INTO users(id,center_id,role,username,pass_hash,full_name) VALUES(?,?,?,?,?,?)', id,cid,role,`scope_${id}`,'fixture-hash',`Fixture ${id}`);
}
run('INSERT INTO students(user_id,grade,class_id) VALUES(4,7,1),(5,7,2),(6,5,3)');
run("INSERT INTO teacher_classes VALUES(2,1,'Math')");
run("UPDATE users SET counselor_grades_json='[7]' WHERE id=3");
run("INSERT INTO counselor_sessions(id,student_id,counselor_id,title,starts_at) VALUES(1,6,3,'Restricted old session','2026-11-29T12:00:00Z')");
for (const sid of [4,5,6]) run("INSERT INTO comprehensive_exam_reports(center_id,exam_id,exam_title,grade,student_id,student_name) VALUES(1,'audit','Audit',?,?,?)", String(sid === 6 ? 5 : 7),sid,`Fixture ${sid}`);
run("INSERT INTO assignments(id,center_id,class_id,teacher_id,title,deadline) VALUES(1,1,1,2,'Private work','2099-01-01')");
run("INSERT INTO submissions(assignment_id,student_id,file_path) VALUES(1,4,'private-work.txt')");
run("INSERT INTO payments(student_id,amount,receipt_path) VALUES(4,100,'private-receipt.txt')");
run("INSERT INTO materials(center_id,grade,title,kind,url) VALUES(1,7,'Grade material','file','/uploads/material.txt')");
const book=get("SELECT id FROM textbooks WHERE id='math-7'");
const edition=get('SELECT id FROM textbook_editions WHERE book_id=? LIMIT 1',book.id);
const questionIds=db.prepare('SELECT id FROM questions WHERE book_id=? LIMIT 2').all(book.id).map(q=>q.id);
const [autoId,manualId]=questionIds;
run("INSERT INTO qb_exams(id,center_id,creator_id,mode,title,book_id,edition_id,class_id,question_count) VALUES(1,1,2,'official','Scoped official',?,?,1,2)",book.id,edition.id);
for(const [id,type,score] of [[autoId,'single_choice',2],[manualId,'descriptive',10]])run('INSERT INTO qb_exam_questions(exam_id,question_id,order_index,score,snapshot_json) VALUES(1,?,?,?,?)',id,id,score,JSON.stringify({id,type,stem:'Audit question',score,answer_json:'{}',options_json:'[]',assets_json:'[]',primary_page:1}));
const grading={[autoId]:{status:'correct',score:2,max_score:2},[manualId]:{status:'pending_review',score:0,max_score:10}};
run("INSERT INTO qb_exam_attempts(id,exam_id,student_id,grading_json,status,auto_score,total_score,max_score,pending_count) VALUES(1,1,4,?,'submitted',2,2,12,1)",JSON.stringify(grading));
run("INSERT INTO exams(id,center_id,title,kind,grade,class_id,questions,deadline,created_by) VALUES(1,1,'Timed legacy','online',7,1,?,'2099-01-01T00:00:00Z',2)",JSON.stringify([{text:'Secret key',options:['A','B','C','D'],correct:2,explanation:'Secret explanation'}]));
for (const file of ['private-work.txt','private-receipt.txt','material.txt']) fs.writeFileSync(path.join(process.env.ROSHD_UPLOAD_DIR,file),'private fixture');
const sock = createServer(); sock.listen(0,'127.0.0.1'); await once(sock,'listening'); const port=sock.address().port; await new Promise(r=>sock.close(r));
const server=spawn(process.execPath,['server/index.js'], { env:{...process.env,PORT:String(port),ROSHD_HOST:'127.0.0.1'},stdio:'pipe',windowsHide:true });
let logs=''; server.stderr.on('data',s=>logs+=s); server.stdout.on('data',()=>{});
const base=`http://127.0.0.1:${port}`;
async function call(id,method,url,body) {
  const res=await fetch(base+url,{method,headers:{Cookie:`roshd_session=${signToken({uid:id})}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const text=await res.text(); let data; try{data=JSON.parse(text);}catch{data=text;}
  return {status:res.status,data};
}
let passed=0,failed=0;
async function test(name,fn) {try {await fn();passed++;console.log(`PASS ${name}`);}catch(e){failed++;console.log(`FAIL ${name}: ${e.message}`);}}
try {
  for(let i=0;i<80;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{}if(server.exitCode!=null)throw Error(logs);await new Promise(r=>setTimeout(r,100));}
  await test('Counselor sessions obey current grade scope',async()=>assert.equal((await call(3,'GET','/api/counselor/sessions')).data.length,0));
  await test('Ordinary teacher cannot mutate counselor sessions',async()=>assert.equal((await call(8,'PUT','/api/counselor/sessions/1',{status:'completed'})).status,403));
  await test('Explicit counselor request rejects out-of-scope student',async()=>assert.equal((await call(6,'POST','/api/student/counselor-sessions',{counselor_id:3,title:'Request',starts_at:'2026-11-30T12:00:00Z'})).status,403));
  await test('Default counselor request has no unauthorized fallback',async()=>assert.equal((await call(6,'POST','/api/student/counselor-sessions',{title:'Request',starts_at:'2026-11-30T12:00:00Z'})).status,404));
  await test('Counselor BARPA list obeys grade scope',async()=>assert.ok((await call(3,'GET','/api/barpa-exams/reports')).data.every(r=>r.student_id!==6)));
  await test('Teacher BARPA list obeys assigned classes',async()=>assert.deepEqual((await call(2,'GET','/api/barpa-exams/reports')).data.map(r=>r.student_id),[4]));
  await test('Teacher BARPA detail rejects another class',async()=>assert.equal((await call(2,'GET','/api/barpa-exams/reports/2')).status,403));
  await test('Counselor BARPA detail rejects another grade',async()=>assert.equal((await call(3,'GET','/api/barpa-exams/reports/3')).status,403));
  await test('Receipt private to student and center management',async()=>{assert.equal((await call(5,'GET','/uploads/private-receipt.txt')).status,404);assert.equal((await call(4,'GET','/uploads/private-receipt.txt')).status,200);assert.equal((await call(1,'GET','/uploads/private-receipt.txt')).status,200);assert.equal((await call(7,'GET','/uploads/private-receipt.txt')).status,404);assert.equal((await call(2,'GET','/uploads/private-receipt.txt')).status,404);});
  await test('Homework download private to student and assigned teacher',async()=>{assert.equal((await call(5,'GET','/uploads/private-work.txt')).status,404);assert.equal((await call(4,'GET','/uploads/private-work.txt')).status,200);assert.equal((await call(2,'GET','/uploads/private-work.txt')).status,200);assert.equal((await call(8,'GET','/uploads/private-work.txt')).status,404);});
  await test('Material downloads respect grade and center',async()=>{assert.equal((await call(4,'GET','/uploads/material.txt')).status,200);assert.equal((await call(6,'GET','/uploads/material.txt')).status,404);assert.equal((await call(7,'GET','/uploads/material.txt')).status,404);});
  await test('XLSX fee filter returns actual matching students',async()=>{
    const res=await fetch(base+'/api/manager/students/export.xlsx?pay=free',{headers:{Cookie:`roshd_session=${signToken({uid:1})}`}});
    const rows=parseXlsx(Buffer.from(await res.arrayBuffer()));assert.equal(res.status,200);assert.equal(rows.length,3);assert.ok(rows.slice(1).every(r=>r[7]==='معاف'));
  });
  await test('QB report rejects other center and unassigned teacher',async()=>{assert.equal((await call(7,'GET','/api/qb/attempts/1/report')).status,403);assert.equal((await call(8,'GET','/api/qb/attempts/1/report')).status,403);assert.equal((await call(2,'GET','/api/qb/attempts/1/report')).status,200);});
  await test('QB grade and submissions reject unassigned teacher',async()=>{assert.equal((await call(8,'GET','/api/qb/exams/1/submissions')).status,403);assert.equal((await call(8,'POST','/api/qb/attempts/1/grade',{manual_scores:{[manualId]:9}})).status,403);});
  await test('QB repeated manual grading is stable and validates scores',async()=>{
    for(const score of [6,6]){const r=await call(2,'POST','/api/qb/attempts/1/grade',{manual_scores:{[manualId]:score}});assert.equal(r.status,200);assert.equal(r.data.total_score,8);}
    const r=await call(2,'POST','/api/qb/attempts/1/grade',{manual_scores:{[autoId]:0}});assert.equal(r.status,200);assert.equal(r.data.total_score,6);
    assert.equal((await call(2,'POST','/api/qb/attempts/1/grade',{manual_scores:{[manualId]:'bad'}})).status,400);assert.equal(get('SELECT total_score FROM qb_exam_attempts WHERE id=1').total_score,6);
  });
  await test('Active official answer keys hidden until authorized close',async()=>{
    let report=await call(4,'GET','/api/qb/attempts/1/report');assert.equal(report.data.answers_released,false);assert.ok(report.data.items.every(q=>Object.keys(q.correct_answer).length===0&&!q.explanation));
    assert.equal((await call(8,'POST','/api/qb/exams/1/close',{})).status,403);
    assert.equal((await call(2,'POST','/api/qb/exams/1/close',{})).status,200);
    report=await call(4,'GET','/api/qb/attempts/1/report');assert.equal(report.data.answers_released,true);
  });
  await test('Timed official exams reject new starts and edits but finalize saved answers',async()=>{
    run("UPDATE qb_exams SET status='published',starts_at='2099-01-01T00:00:00Z',ends_at=NULL WHERE id=1");assert.equal((await call(4,'GET','/api/qb/exams/1')).status,403);
    run("UPDATE qb_exams SET starts_at=NULL,ends_at='2000-01-01T00:00:00Z' WHERE id=1");
    run("UPDATE qb_exam_attempts SET status='started',answers_json='{}' WHERE id=1");
    assert.equal((await call(4,'POST','/api/qb/attempts/1/autosave',{answers:{[autoId]:'new'}})).status,409);
    const late=await call(4,'POST','/api/qb/attempts/1/submit',{answers:{[autoId]:'late answer'}});assert.equal(late.status,200);assert.equal(late.data.expired,true);assert.equal(get('SELECT answers_json FROM qb_exam_attempts WHERE id=1').answers_json,'{}');
  });
  await test('Official class creation rejects foreign or wrong-grade classes',async()=>{
    for(const class_id of [3,4])assert.equal((await call(1,'POST','/api/qb/exams/build',{book_id:'math-7',mode:'official',class_id,count:1})).status,400);
  });
  await test('Legacy online answer keys stay hidden through active deadline',async()=>{
    assert.equal((await call(4,'POST','/api/student/exams/1/start',{})).status,200);
    let res=await call(4,'POST','/api/student/exams/1/submit',{answers:[0]});assert.equal(res.status,200);assert.equal(res.data.questions[0].correct,undefined);assert.equal(res.data.questions[0].explanation,undefined);
    res=await call(4,'GET','/api/student/results/1');assert.equal(res.data.questions[0].correct,undefined);
    run("UPDATE exams SET deadline='2000-01-01T00:00:00Z' WHERE id=1");res=await call(4,'GET','/api/student/results/1');assert.equal(res.data.questions[0].correct,2);
  });
  await test('Exam center lists grade-wide official exams and excludes foreign centers',async()=>{
    run("INSERT INTO qb_exams(id,center_id,creator_id,mode,title,book_id,edition_id,class_id,question_count) VALUES(2,1,1,'official','Whole grade',?,?,NULL,1),(3,2,7,'official','Foreign center',?,?,1,1)",book.id,edition.id,book.id,edition.id);
    const r=await call(4,'GET','/api/exam-center/student/home');assert.equal(r.status,200);assert.ok(r.data.qb_exams.some(e=>e.id===2));assert.ok(!r.data.qb_exams.some(e=>e.id===3));
  });
  await test('Malformed API bodies are validation errors, not server errors',async()=>{for(const body of [null,[],42,'text'])assert.equal((await call(4,'PUT','/api/me/avatar',body)).status,400);});
  await test('Raw upload validates filename, size and legitimate download',async()=>{
    const ck=`roshd_session=${signToken({uid:2})}`;
    const bad=await fetch(base+'/api/teacher/materials/upload?title=bad&filename=%25zz.pdf',{method:'POST',headers:{Cookie:ck,'Content-Type':'application/octet-stream'},body:'test'});assert.equal(bad.status,400);
    const ok=await fetch(base+'/api/teacher/materials/upload?title=test&filename=test.pdf&grade=7',{method:'POST',headers:{Cookie:ck,'Content-Type':'application/pdf'},body:'%PDF-1.4 test'});assert.equal(ok.status,200);const data=await ok.json();assert.equal((await call(4,'GET',data.url)).status,200);assert.equal((await call(6,'GET',data.url)).status,404);
    const tooBig=await new Promise((resolve,reject)=>{const q=http.request(base+'/api/teacher/materials/upload?title=big&filename=test.pdf',{method:'POST',headers:{Cookie:ck,'Content-Type':'application/pdf','Content-Length':1024*1024*1024+1,Connection:'close'}},res=>{res.resume();res.once('end',()=>resolve(res.statusCode));});q.on('error',reject);q.setTimeout(3000,()=>q.destroy(Error('timeout')));q.end();});assert.equal(tooBig,413);
    const csrf=await fetch(base+'/api/teacher/materials/upload?title=csrf&filename=test.pdf',{method:'POST',headers:{Cookie:ck,'Content-Type':'text/plain'},body:'test'});assert.equal(csrf.status,415);
    const outside=await fetch(base+'/api/teacher/materials/upload?title=csrf&filename=test.pdf',{method:'POST',headers:{Cookie:ck,'Content-Type':'application/pdf',Origin:'https://untrusted.example'},body:'test'});assert.equal(outside.status,403);
  });
  await test('Aborted raw upload leaves no record or partial file',async()=>{
    const before=fs.readdirSync(process.env.ROSHD_UPLOAD_DIR).length;
    await new Promise(resolve=>{const q=http.request(base+'/api/teacher/materials/upload?title=aborted&filename=test.pdf',{method:'POST',headers:{Cookie:`roshd_session=${signToken({uid:2})}`,'Content-Type':'application/pdf'}});q.on('error',()=>{});q.write(Buffer.alloc(256));setTimeout(()=>{q.destroy();resolve();},30);});
    await new Promise(r=>setTimeout(r,150));assert.equal(get("SELECT COUNT(*) n FROM materials WHERE title='aborted'").n,0);assert.equal(fs.readdirSync(process.env.ROSHD_UPLOAD_DIR).length,before);
  });
  await test('Material deletion cannot remove files outside uploads',async()=>{
    const victim=path.join(temp,'must-survive.txt');fs.writeFileSync(victim,'audit sentinel');
    const bad=await call(2,'POST','/api/teacher/materials',{title:'Traversal',kind:'file',url:'/uploads/../must-survive.txt'});
    if(bad.status===200)await call(2,'DELETE',`/api/teacher/materials/${bad.data.id}`);
    assert.ok(fs.existsSync(victim),'path traversal deleted a file outside upload directory');assert.equal(bad.status,400);
  });
  await test('Question-bank exam counts cannot include another center',async()=>{
    const before=(await call(1,'GET','/api/qb/dashboard')).data.kpis.exams_held;
    run("INSERT INTO qb_exam_attempts(exam_id,student_id,status) VALUES(3,5,'graded')");
    assert.equal((await call(1,'GET','/api/qb/dashboard')).data.kpis.exams_held,before);
  });
  if(process.argv.includes('--classes')) {
    await test('Class assignments persist and narrow all counselor views',async()=>{
      assert.equal((await call(1,'PUT','/api/manager/counselors/3',{class_ids:[1]})).status,200);
      assert.deepEqual((await call(1,'GET','/api/manager/counselors')).data.find(c=>c.id===3).class_ids,[1]);
      assert.deepEqual((await call(3,'GET','/api/counselor/students')).data.map(s=>s.id),[4]);
      assert.equal((await call(3,'GET','/api/counselor/students/5')).status,403);
      assert.deepEqual((await call(3,'GET','/api/barpa-exams/reports')).data.map(s=>s.student_id),[4]);
      const contacts=await call(3,'GET','/api/messages/contacts');assert.equal(contacts.status,200);assert.ok(!contacts.data.some(s=>s.id===5));
      assert.equal((await call(5,'POST','/api/student/counselor-sessions',{counselor_id:3,title:'Denied',starts_at:'2026-11-30T12:00:00Z'})).status,403);
    });
    await test('Invalid and foreign class assignments rejected atomically',async()=>{for(const ids of [[4],[9999],['oops']])assert.equal((await call(1,'PUT','/api/manager/counselors/3',{class_ids:ids})).status,400);assert.deepEqual((await call(1,'GET','/api/manager/counselors')).data.find(c=>c.id===3).class_ids,[1]);});
    await test('Empty selection grants no access; null restores grade-wide scope',async()=>{await call(1,'PUT','/api/manager/counselors/3',{class_ids:[]});assert.equal((await call(3,'GET','/api/counselor/students')).data.length,0);await call(1,'PUT','/api/manager/counselors/3',{class_ids:null});assert.equal((await call(3,'GET','/api/counselor/students')).data.length,2);});
    await test('Deleting last assigned class never broadens scope',async()=>{await call(1,'PUT','/api/manager/counselors/3',{class_ids:[2]});run('UPDATE students SET class_id=NULL WHERE class_id=2');run('DELETE FROM classes WHERE id=2');assert.equal((await call(3,'GET','/api/counselor/students')).data.length,0);});
    await test('Database integrity after scope updates',()=>{assert.equal(get('PRAGMA integrity_check').integrity_check,'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);});
  }
  console.log(JSON.stringify({passed,failed}));process.exitCode=failed?1:0;
} finally {const done=once(server,'exit');server.kill();await done;closeDb();fs.rmSync(temp,{recursive:true,force:true});}
