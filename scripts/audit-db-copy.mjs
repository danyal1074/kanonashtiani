// Accept only a copied database, never the live data path.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const source=path.resolve(process.argv[2] || 'scratch/full-system-audit/demo-before.db');
assert.ok(source.includes(`${path.sep}scratch${path.sep}`),'Use an audit copy only');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'roshd-db-copy-'));
process.env.ROSHD_DATA_DIR=path.join(temp,'data');process.env.ROSHD_UPLOAD_DIR=path.join(temp,'uploads');
const {migrate,migrations,closeDb}=await import('../server/db.js');
const dest=path.join(temp,'copy.db');fs.copyFileSync(source,dest);
const copy=new DatabaseSync(dest);copy.exec('PRAGMA foreign_keys=ON');
const quote=s=>'"'+s.replaceAll('"','""')+'"';
const tables=copy.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(t=>t.name);
const before=new Map(tables.map(t=>[t,copy.prepare(`SELECT * FROM ${quote(t)}`).all()]));
const version=copy.prepare('PRAGMA user_version').get().user_version;
const result={sourceVersion:version,targetVersion:migrations.length,tables:[],integrity:null,foreignKeys:null};
try {
  migrate(copy);
  for(const [table,rows] of before) {
    const columns=copy.prepare(`PRAGMA table_info(${quote(table)})`).all();
    const key=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
    const after=copy.prepare(`SELECT * FROM ${quote(table)}`).all();
    assert.ok(after.length>=rows.length,`${table}: row loss`);
    const lookup=new Map(after.map(r=>[JSON.stringify(key.map(k=>r[k])),r]));
    for(const old of rows) {
      const current=key.length?lookup.get(JSON.stringify(key.map(k=>old[k]))):after.find(r=>Object.keys(old).every(k=>r[k]===old[k]));
      assert.ok(current,`${table}: historical row missing`);
      for(const [k,v] of Object.entries(old))assert.deepEqual(current[k],v,`${table}.${k}: historical value changed`);
    }
    result.tables.push({table,before:rows.length,after:after.length,originalValuesPreserved:true});
  }
  result.integrity=copy.prepare('PRAGMA integrity_check').get().integrity_check;
  result.foreignKeys=copy.prepare('PRAGMA foreign_key_check').all().length;
  assert.equal(result.integrity,'ok');assert.equal(result.foreignKeys,0);
  assert.equal(migrate(copy),migrations.length);
  result.sourceSha256=crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  fs.writeFileSync('scratch/full-system-audit/db-copy-results.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify({from:version,to:migrations.length,tablesPreserved:tables.length,rowsPreserved:result.tables.reduce((n,r)=>n+r.before,0),integrity:result.integrity,foreignKeys:result.foreignKeys}));
} finally {copy.close();closeDb();fs.rmSync(temp,{recursive:true,force:true});}
