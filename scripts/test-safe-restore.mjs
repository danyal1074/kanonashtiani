import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'roshd-restore-'));
Object.assign(process.env,{ROSHD_DATA_DIR:path.join(temp,'data'),ROSHD_UPLOAD_DIR:path.join(temp,'uploads')});
const {db,run,all,get,closeDb}=await import('../server/db.js');
const {Router}=await import('../server/http.js');
const {default:register}=await import('../server/routes/admin.js');
const {makeBackup}=await import('../server/backup.js');
const router=new Router();register(router);
const restore=router.match('POST','/api/admin/restore').route.handler;
run("INSERT INTO centers(id,name,slug) VALUES(1,'History','history')");
run("INSERT INTO users(id,center_id,role,username,pass_hash,full_name) VALUES(1,1,'student','legacy','unchanged-hash','History')");
run('INSERT INTO students(user_id,grade) VALUES(1,7)');
run("INSERT INTO points(student_id,amount,category,reason) VALUES(1,10,'audit','Historical record')");
const snapshot=()=>JSON.stringify({users:all('SELECT * FROM users'),points:all('SELECT * FROM points'),students:all('SELECT * FROM students')});
const before=snapshot();
const call=buf=>restore({body:{file:{data:buf.toString('base64')}},user:{role:'admin'}});
try {
  const b1=makeBackup('test'),b2=makeBackup('test');assert.notEqual(b1.name,b2.name);console.log('PASS rapid backups have unique names');
  assert.throws(()=>call(Buffer.from('SQLite format 3\0garbage')),e=>e.status===400);assert.equal(snapshot(),before);assert.equal(get('SELECT 1 n').n,1);console.log('PASS corrupt SQLite header does not close or overwrite current database');
  const generic=path.join(temp,'generic.db');const other=new DatabaseSync(generic);other.exec('CREATE TABLE unrelated(id INTEGER)');other.close();assert.throws(()=>call(fs.readFileSync(generic)),e=>e.status===400);assert.equal(snapshot(),before);console.log('PASS unrelated SQLite database rejected without data loss');
  const bad=path.join(temp,'bad.db');fs.copyFileSync(b1.file,bad);const broken=new DatabaseSync(bad);broken.exec('PRAGMA foreign_keys=OFF; UPDATE students SET class_id=999');broken.close();assert.throws(()=>call(fs.readFileSync(bad)),e=>e.status===400);assert.equal(snapshot(),before);console.log('PASS orphan relationships rejected before replacing live database');
  run("INSERT INTO points(student_id,amount,category,reason) VALUES(1,5,'audit','After snapshot')");
  assert.equal(call(fs.readFileSync(b1.file)).ok,true);assert.equal(snapshot(),before);assert.equal(get('PRAGMA integrity_check').integrity_check,'ok');console.log('PASS verified backup restores complete historical rows and passes integrity checks');
} finally {closeDb();fs.rmSync(temp,{recursive:true,force:true});}
