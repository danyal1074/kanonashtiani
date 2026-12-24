import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { importAdvancedPack } from '../server/advanced-question-pack.js';
const dbPath=process.env.ROSHD_DATA_DIR ? path.join(process.env.ROSHD_DATA_DIR,'roshd.db') : path.resolve('data/roshd.db');
const operatorId=Number(process.env.ROSHD_PACK_OPERATOR_ID);
if(!Number.isSafeInteger(operatorId))throw Error('Set ROSHD_PACK_OPERATOR_ID to the authorized publishing operator');
const db=new DatabaseSync(dbPath);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000');
try { console.log(JSON.stringify(importAdvancedPack(db,{operatorId,textbookRoot:process.env.ROSHD_TEXTBOOKS_DIR||null}))); }
finally { db.close(); }
