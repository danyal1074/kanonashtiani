import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-branch-migrations-'));
process.env.ROSHD_DATA_DIR = path.join(tmp, 'data');
process.env.ROSHD_UPLOAD_DIR = path.join(tmp, 'uploads');
const { migrations, migrate, closeDb } = await import('../server/db.js');
for (const kind of ['demo', 'main']) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const premerge = kind === 'demo' ? [...migrations.slice(0,33), ...migrations.slice(58,62)] : migrations.slice(0,57);
  for (const fn of premerge) {
    if (fn.foreignKeysOff) db.exec('PRAGMA foreign_keys=OFF');
    fn(db);
    if (fn.foreignKeysOff) db.exec('PRAGMA foreign_keys=ON');
  }
  db.exec(`PRAGMA user_version=${premerge.length}`);
  db.exec("INSERT INTO centers(id,name,slug) VALUES(1,'Test','test'); INSERT INTO users(id,center_id,role,username,pass_hash,full_name) VALUES(1,1,'manager','test-manager','synthetic','Test Manager');");
  const before = db.prepare('SELECT * FROM users').all();
  if (kind === 'demo') db.exec("INSERT INTO chat_groups(id,center_id,kind,title) VALUES(100,1,'teachers','Existing group')");
  const next = migrate(db);
  assert.equal(next, migrations.length);
  for (const t of ['seminars','seminar_attendance','exam_absences','notif_seen','exam_events','chat_groups','chat_pv_messages','classroom_classes','student_presence','student_credentials','exam_drafts']) assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t), kind+': '+t);
  assert.ok(db.prepare('PRAGMA table_info(exams)').all().some(c=>c.name==='negative_marking'));
  const after=db.prepare('SELECT * FROM users WHERE id=1').get();
  for (const [k,v] of Object.entries(before[0])) assert.equal(after[k],v,kind+': '+k);
  if (kind==='demo') assert.equal(db.prepare('SELECT title FROM chat_groups WHERE id=100').get().title,'Existing group');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.equal(migrate(db),next);
  console.log(kind, premerge.length, '->', next, 'data, schema, foreign keys, idempotence PASS');
  db.close();
}
closeDb();
fs.rmSync(tmp,{recursive:true,force:true});
