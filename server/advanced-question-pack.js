// Explicit, idempotent import of the assistant-authored bank. Never run on startup.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { contentHash, validateQuestion } from './qb-validator.js';
import { questionFamilyKey } from './qb-quality.js';

export const PACK_PATH = new URL('./data/advanced-questions-v1.json', import.meta.url);
export function readAdvancedPack() { return JSON.parse(fs.readFileSync(PACK_PATH, 'utf8')); }

export function importAdvancedPack(db, { operatorId, textbookRoot = null } = {}) {
  const pack = readAdvancedPack();
  const operator = db.prepare("SELECT id,role FROM users WHERE id=? AND active=1").get(operatorId);
  if (!operator || !['manager','admin'].includes(operator.role)) throw Error('An authorized active publishing operator is required');
  const families = new Set();
  for (const q of pack.questions) {
    const b = pack.curriculum.find(b => b.id === q.book_id);
    const c = b?.chapters.find(c => c.number === q.chapter);
    const v = validateQuestion(q, { printedPages: b?.printed_pages });
    if (!v.valid || !c || q.source.primary_page < c.printed_start || q.source.primary_page > c.printed_end) throw Error('Invalid item or source alignment: ' + q.external_id);
    const family = questionFamilyKey({ ...q, assets_json: '[]' });
    if (families.has(family)) throw Error('Duplicate family: ' + q.external_id);
    families.add(family);
  }
  for (const b of pack.curriculum) {
    const ed = db.prepare('SELECT * FROM textbook_editions WHERE book_id=? AND is_default=1').get(b.id);
    if (!ed || ed.sha256 !== b.sha256) throw Error('Textbook edition hash mismatch: ' + b.id);
    if (textbookRoot) {
      const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(textbookRoot,b.id,'source.pdf'))).digest('hex');
      if (sha !== b.sha256) throw Error('PDF source mismatch: ' + b.id);
    }
  }
  const note = 'ثبت سیستمی طبق درخواست مدیر؛ تألیف و بازبینی محتوایی توسط دستیار OpenBot. تأیید مستقل انسانی ثبت نشده است. سؤال تألیفی و صفحه، پشتیبان مفهوم است، نه نقل‌قول یا سؤال رسمی تیزهوشان.';
  const result = { inserted: 0, unchanged: 0, chapters: 0, notesRemapped: 0 };
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS qb_content_pack_imports (id TEXT PRIMARY KEY, sha256 TEXT NOT NULL, operator_id INTEGER NOT NULL, provenance_json TEXT NOT NULL, imported_at TEXT DEFAULT (datetime('now')))`);
    const packHash = crypto.createHash('sha256').update(fs.readFileSync(PACK_PATH)).digest('hex');
    const prior = db.prepare('SELECT sha256 FROM qb_content_pack_imports WHERE id=?').get(pack.id);
    if (prior && prior.sha256 !== packHash) throw Error('Pack changed after import; publish a new reviewed version instead');
    for (const b of pack.curriculum) {
      const ed = db.prepare('SELECT * FROM textbook_editions WHERE book_id=? AND is_default=1').get(b.id);
      if (b.id === 'math-5' && ed.pdf_offset === 6) {
        // Old images used physical page = app page + 6. Keep notes on the same physical sheet.
        const notes = db.prepare("SELECT id,page FROM textbook_notes WHERE book_id='math-5' ORDER BY page DESC").all();
        for (const n of notes) db.prepare('UPDATE textbook_notes SET page=? WHERE id=?').run(n.page+6,n.id);
        result.notesRemapped += notes.length;
      } else if (ed.pdf_offset !== b.pdf_offset) throw Error('Unexpected PDF offset: ' + b.id);
      db.prepare('UPDATE textbook_editions SET printed_pages=?,pdf_offset=? WHERE id=?').run(b.printed_pages,b.pdf_offset,ed.id);
      for (const c of b.chapters) {
        db.prepare(`INSERT INTO textbook_chapters (edition_id,number,title,printed_start,printed_end,pdf_start) VALUES (?,?,?,?,?,?)
          ON CONFLICT(edition_id,number) DO UPDATE SET title=excluded.title,printed_start=excluded.printed_start,printed_end=excluded.printed_end,pdf_start=excluded.pdf_start`).run(ed.id,c.number,c.title,c.printed_start,c.printed_end,c.pdf_start);
        result.chapters++;
      }
      const chapters=db.prepare('SELECT * FROM textbook_chapters WHERE edition_id=?').all(ed.id);
      for (let p=1;p<=b.printed_pages;p++) {
        const c=chapters.find(c=>p>=c.printed_start&&p<=c.printed_end);
        db.prepare(`INSERT INTO textbook_pages (edition_id,printed_page,pdf_page,chapter_id,excluded,exclude_reason) VALUES (?,?,?,?,?,?)
          ON CONFLICT(edition_id,printed_page) DO UPDATE SET pdf_page=excluded.pdf_page,chapter_id=excluded.chapter_id,
            excluded=CASE WHEN excluded.chapter_id IS NULL THEN 1 ELSE textbook_pages.excluded END,
            exclude_reason=CASE WHEN excluded.chapter_id IS NULL THEN excluded.exclude_reason ELSE textbook_pages.exclude_reason END`)
          .run(ed.id,p,p+b.pdf_offset,c?.id||null,c?0:1,c?null:'صفحهٔ غیرآموزشی یا پیش از فصل‌ها');
      }
    }
    for (const q of pack.questions) {
      const hash=contentHash(q);
      const old=db.prepare('SELECT content_hash FROM questions WHERE external_id=?').all(q.external_id);
      if (old.length) {
        if (old.length!==1 || old[0].content_hash!==hash) throw Error('External ID conflict: '+q.external_id);
        result.unchanged++;continue;
      }
      const ed=db.prepare('SELECT id FROM textbook_editions WHERE book_id=? AND is_default=1').get(q.book_id);
      const ch=db.prepare('SELECT id FROM textbook_chapters WHERE edition_id=? AND number=?').get(ed.id,q.chapter);
      const columns=['external_id','book_id','edition_id','chapter_id','primary_page','topic','type','difficulty','stem','options_json','answer_json','explanation','score','estimated_time_seconds','tags_json','status','content_hash','owner_id','reviewed_by','review_note'];
      const values=[q.external_id,q.book_id,ed.id,ch.id,q.source.primary_page,q.topic,q.type,q.difficulty,q.stem,JSON.stringify(q.options),JSON.stringify(q.answer),q.explanation,q.score,q.estimated_time_seconds,JSON.stringify(q.tags),'published',hash,operatorId,operatorId,note];
      const id=Number(db.prepare(`INSERT INTO questions (${columns.join(',')},reviewed_at,updated_at) VALUES (${columns.map(()=>'?').join(',')},datetime('now'),datetime('now'))`).run(...values).lastInsertRowid);
      db.prepare('INSERT INTO question_sources (question_id,edition_id,chapter_id,page_number,is_primary) VALUES (?,?,?,?,1)').run(id,ed.id,ch.id,q.source.primary_page);
      db.prepare('INSERT INTO question_versions (question_id,version,snapshot_json,changed_by,change_note) VALUES (?,1,?,?,?)').run(id,JSON.stringify({...q,provenance:pack.provenance}),operatorId,note);
      db.prepare('INSERT INTO question_review_logs (question_id,from_status,to_status,actor_id,note) VALUES (?,NULL,?,?,?)').run(id,'published',operatorId,note);
      result.inserted++;
    }
    db.prepare('INSERT OR IGNORE INTO qb_content_pack_imports (id,sha256,operator_id,provenance_json) VALUES (?,?,?,?)').run(pack.id,packHash,operatorId,JSON.stringify(pack.provenance));
    db.exec('COMMIT');return result;
  } catch(e) { db.exec('ROLLBACK');throw e; }
}
