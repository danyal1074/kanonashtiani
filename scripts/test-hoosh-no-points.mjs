import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-hoosh-no-points-'));
const port = 4800 + Math.floor(Math.random() * 500);
const env = { ...process.env, ROSHD_DATA_DIR: path.join(temp, 'data'), ROSHD_UPLOAD_DIR: path.join(temp, 'up'), ROSHD_HOST: '127.0.0.1', PORT: String(port), ROSHD_SMS_PROVIDER: 'simulated', CLASSROOM_API: '', CLASSROOM_DB_CONTAINER: '' };
let app, db;
try {
  assert.equal(spawnSync(process.execPath, ['server/seed.js'], { cwd: root, env, stdio: 'ignore' }).status, 0);
  db = new DatabaseSync(path.join(env.ROSHD_DATA_DIR, 'roshd.db'));
  const students = ['student', 'student5'].map(username => db.prepare('SELECT u.id,u.center_id,s.grade FROM users u JOIN students s ON s.user_id=u.id WHERE u.username=?').get(username));
  assert.ok(students.every(Boolean));
  const [a,b] = students;
  const insert = db.prepare('INSERT INTO points(student_id,amount,category,reason,ref) VALUES(?,?,?,?,?)');
  db.prepare('DELETE FROM points WHERE student_id IN (?,?)').run(a.id,b.id); // isolated fixtures only
  for (const [amount, category, ref] of [[90,'ساعت مطالعه','study:test'],[23,'فعالیت','activity:test'],[5,'تکلیف','asg:test'],[2425,'استودیوی هوش','hoosh:legacy-a']]) insert.run(a.id,amount,category,'fixture',ref);
  for (const [amount,category,ref] of [[30,'آزمون','exam:hoosh-teacher'],[18,'ساعت مطالعه','study:test'],[-5,'غیبت','absence:test'],[2000,'استودیوی هوش','hoosh:legacy-b'],[15,'استودیو هوش',null]]) insert.run(b.id,amount,category,'fixture',ref);
  const oldAttempt = db.prepare('INSERT INTO hoosh_attempts(student_id,center_id,book_id,title,questions_json,total_questions) VALUES(?,?,?,?,?,?)');
  const attempt = Number(oldAttempt.run(a.id,a.center_id,'hoosh_6','Practice fixture',JSON.stringify([{id:1,answer:1,topicTitle:'fixture',bookPage:1}]),1).lastInsertRowid);
  const oldVersion = db.prepare('PRAGMA user_version').get().user_version;
  db.exec(`PRAGMA user_version=${oldVersion-1}`);
  db.close(); db=null;
  app=spawn(process.execPath,['server/index.js'],{cwd:root,env,stdio:'ignore'});
  const origin=`http://127.0.0.1:${port}`;
  let healthy=false;
  for(let i=0;i<80;i++){try{healthy=(await fetch(origin+'/api/health')).ok;if(healthy)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  assert.ok(healthy);
  async function login(role,identifier) {
    const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role,identifier,password:'123456'})});
    assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];
  }
  async function call(cookie,route,body) {
    const r=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    assert.equal(r.status,200,route);return r.json();
  }
  const ca=await login('student','student'), cb=await login('student','student5'), cm=await login('manager','manager');
  const pa=await call(ca,'/api/student/profile'),pb=await call(cb,'/api/student/profile');
  assert.equal(pa.positive,118);assert.equal(pa.negative,0);
  assert.equal(pb.positive,48);assert.equal(pb.negative,-5);
  assert.ok([...pa.ledger,...pb.ledger].every(p=>!['استودیوی هوش','استودیو هوش'].includes(p.category)));
  assert.equal((await call(ca,'/api/student/dashboard')).points,118);
  assert.equal((await call(cb,'/api/student/dashboard')).points,43);
  for(const [s,total] of [[a,118],[b,43]]){
    const rows=await call(cm,`/api/manager/performance?grade=${s.grade}`);
    assert.equal(rows.find(r=>r.id===s.id).points,total);
  }
  for(let i=0;i<2;i++){
    const result=await call(ca,`/api/student/hoosh/attempts/${attempt}/submit`,{answers:{1:1},elapsed_seconds:5});
    assert.equal(result.percent,100);assert.equal(result.correct,1);
  }
  const report=await call(ca,`/api/student/hoosh/attempts/${attempt}`);
  assert.equal(report.submitted,true);assert.equal(report.percent,100);
  assert.equal((await call(ca,'/api/student/dashboard')).points,118);
  db=new DatabaseSync(path.join(env.ROSHD_DATA_DIR,'roshd.db'),{readOnly:true});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM points WHERE category IN ('استودیوی هوش','استودیو هوش') OR ref GLOB 'hoosh:*'").get().n,0);
  const archived=db.prepare('SELECT student_id,SUM(amount) total,COUNT(*) n FROM hoosh_point_revocations GROUP BY student_id ORDER BY student_id').all();
  assert.equal(archived.find(r=>r.student_id===a.id).total,2425);
  assert.equal(archived.find(r=>r.student_id===b.id).total,2015);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,oldVersion);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  console.log('PASS: historical studio scores removed across students; other awards, penalties, ranks, result history and repeated submissions correct; archived records intact.');
} finally {
  if(db)db.close();
  if(app && app.exitCode===null && app.signalCode===null){app.kill();await new Promise(r=>app.once('exit',r));}
  fs.rmSync(temp,{recursive:true,force:true});
}
