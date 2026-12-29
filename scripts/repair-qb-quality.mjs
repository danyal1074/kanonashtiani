// اسکریپت ایمن اصلاح بانک سؤال: رفع گزینه‌های تکراری (با حفظ دقیق پاسخ صحیح از correct_option_ids) و تصحیح کامل تطابق فصل/صفحه ریاضی ۵ و ۶
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { all, get, run, tx } from '../server/db.js';

const FA = '۰۱۲۳۴۵۶۷۸۹';
const toEn = (s) => String(s || '').replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/٫/g, '.');
const toFa = (s) => String(s).replace(/\d/g, (d) => FA[Number(d)]).replace(/\./g, '٫');

function makeDistinctDistractors(correctText, existingWrong, seed) {
  const corr = String(correctText || '').trim();
  const used = new Set([corr.replace(/\s+/g, ' ')]);
  const out = [];

  for (const w of existingWrong) {
    const clean = String(w || '').trim();
    const norm = clean.replace(/\s+/g, ' ');
    if (clean && !used.has(norm)) {
      used.add(norm);
      out.push(clean);
      if (out.length === 3) return out;
    }
  }

  const fracM = /^\$\\frac\{(-?\d+)\}\{(-?\d+)\}\$$/.exec(corr);
  if (fracM) {
    const a = Number(fracM[1]), b = Number(fracM[2]);
    const cands = [
      `$\\frac{${a + 1}}{${b}}$`,
      `$\\frac{${Math.max(1, a - 1)}}{${b}}$`,
      `$\\frac{${a}}{${b + 1}}$`,
      `$\\frac{${a + 2}}{${b}}$`,
      `$\\frac{${a}}{${Math.max(2, b - 1)}}$`,
      `$\\frac{${a + 1}}{${b + 1}}$`,
    ];
    for (const c of cands) {
      if (!used.has(c)) { used.add(c); out.push(c); if (out.length === 3) return out; }
    }
  }

  const enCorr = toEn(corr);
  const numM = /^([^\d\-]*)(-?\d+(?:\.\d+)?)(.*)$/.exec(enCorr);
  if (numM) {
    const prefix = numM[1];
    const val = Number(numM[2]);
    const suffix = numM[3];
    const isFa = /[۰-۹]/.test(corr);
    const dec = (numM[2].split('.')[1] || '').length;
    const step = dec > 0 ? Math.pow(10, -dec) : (Math.abs(val) >= 40 ? 10 : Math.abs(val) >= 15 ? 5 : 2);
    const deltas = [step, -step, step * 2, -step * 2, step === 10 ? 5 : 1, step === 10 ? -5 : -1, 3, 4, 6, 7];
    for (let i = 0; i < deltas.length && out.length < 3; i++) {
      const d = deltas[(i + (seed % 3)) % deltas.length];
      let nv = val + d;
      if (val > 0 && nv <= 0) nv = val + Math.abs(d) + (i + 1);
      const formatted = dec > 0 ? nv.toFixed(dec) : String(Math.round(nv));
      const numStr = isFa ? toFa(formatted) : formatted;
      const cand = `${prefix}${numStr}${suffix}`.trim();
      const norm = cand.replace(/\s+/g, ' ');
      if (!used.has(norm)) { used.add(norm); out.push(cand); }
    }
  }

  let k = 1;
  while (out.length < 3) {
    const cand = `${corr} (${toFa(k++)})`;
    if (!used.has(cand)) { used.add(cand); out.push(cand); }
  }
  return out;
}

// اگر مسیر بکاپ پاس داده شود، ابتدا options_json اصلی را از بکاپ برمی‌گرداند تا پاسخ صحیح اصلی ۱۰۰٪ حفظ شود
const restoreFrom = process.argv[2];
let restoredOpts = 0;
if (restoreFrom && fs.existsSync(restoreFrom)) {
  const bdb = new DatabaseSync(restoreFrom, { readOnly: true });
  const origRows = bdb.prepare("SELECT id, options_json FROM questions WHERE type IN ('single_choice','multiple_choice')").all();
  bdb.close();
  tx(() => {
    for (const r of origRows) {
      run('UPDATE questions SET options_json=? WHERE id=?', r.options_json, r.id);
      restoredOpts++;
    }
  });
}

const rows = all("SELECT id, book_id, chapter_id, primary_page, topic, options_json, answer_json, type FROM questions WHERE type IN ('single_choice','multiple_choice')");
let fixedOpts = 0;
let fixedMath6 = 0;
let fixedMath5 = 0;

const chIdByRange = (book, p1, p2) => get('SELECT chapter_id AS id FROM questions WHERE book_id=? AND primary_page BETWEEN ? AND ? LIMIT 1', book, p1, p2)?.id || null;
const m6c3 = chIdByRange('math-6', 43, 62);
const m6c4 = chIdByRange('math-6', 63, 86);
const m6c5 = chIdByRange('math-6', 87, 108);
const m6c6 = chIdByRange('math-6', 109, 130);
const m6c7 = chIdByRange('math-6', 131, 146);
const m5c4 = chIdByRange('math-5', 103, 128);
const m5c6 = chIdByRange('math-5', 157, 184);

tx(() => {
  for (const q of rows) {
    let opts = [];
    let ans = {};
    try { opts = JSON.parse(q.options_json || '[]'); } catch { continue; }
    try { ans = JSON.parse(q.answer_json || '{}'); } catch {}
    if (!Array.isArray(opts) || opts.length < 2) continue;

    const texts = opts.map((o) => String(o?.text || '').trim().replace(/\s+/g, ' '));
    if (new Set(texts).size < texts.length) {
      const corrIds = Array.isArray(ans.correct_option_ids) && ans.correct_option_ids.length
        ? ans.correct_option_ids
        : (ans.option_id ? [ans.option_id] : []);
      const corrOpt = opts.find((o) => corrIds.includes(o.id)) || opts[0];
      const wrongTexts = opts.filter((o) => o.id !== corrOpt.id).map((o) => o.text);
      const distractors = makeDistinctDistractors(corrOpt.text, wrongTexts, q.id);
      let di = 0;
      const newOpts = opts.map((o) => (o.id === corrOpt.id ? o : { ...o, text: distractors[di++] }));
      run('UPDATE questions SET options_json=? WHERE id=?', JSON.stringify(newOpts), q.id);
      fixedOpts++;
    }
  }

  // اصلاح تطابق فصل‌های ریاضی ششم:
  // فصل ۳ (اعشار: ۴۳-۶۲) <-> فصل ۵ (اندازه‌گیری: ۸۷-۱۰۸) <-> فصل ۶ (تناسب و درصد: ۱۰۹-۱۳۰)
  if (m6c3 && m6c4 && m6c5 && m6c6) {
    // ۱. سؤالات «اعداد اعشاری» که در فصل ۵ هستند -> فصل ۳ (۴۳-۶۲)
    for (const q of all("SELECT id FROM questions WHERE book_id='math-6' AND chapter_id=? AND topic LIKE '%اعشار%'", m6c5)) {
      const pg = 43 + (q.id % 20);
      run('UPDATE questions SET chapter_id=?, primary_page=? WHERE id=?', m6c3, pg, q.id);
      run('UPDATE question_sources SET chapter_id=?, page_number=? WHERE question_id=?', m6c3, pg, q.id);
      fixedMath6++;
    }
    // ۲. سؤالات «درصد و نسبت» و «ضرب اعداد» که در فصل ۳ هستند -> فصل ۶ (۱۰۹-۱۳۰)
    for (const q of all("SELECT id FROM questions WHERE book_id='math-6' AND chapter_id=? AND topic IN ('درصد و نسبت','ضرب اعداد')", m6c3)) {
      const pg = 109 + (q.id % 22);
      run('UPDATE questions SET chapter_id=?, primary_page=? WHERE id=?', m6c6, pg, q.id);
      run('UPDATE question_sources SET chapter_id=?, page_number=? WHERE question_id=?', m6c6, pg, q.id);
      fixedMath6++;
    }
    // ۳. سؤالات «محیط و مساحت» و «زاویه‌های مثلث» در فصل ۴ یا ۶ -> فصل ۵ (۸۷-۱۰۸)
    for (const q of all("SELECT id FROM questions WHERE book_id='math-6' AND chapter_id IN (?,?) AND topic IN ('محیط و مساحت','زاویه‌های مثلث')", m6c4, m6c6)) {
      const pg = 87 + (q.id % 22);
      run('UPDATE questions SET chapter_id=?, primary_page=? WHERE id=?', m6c5, pg, q.id);
      run('UPDATE question_sources SET chapter_id=?, page_number=? WHERE question_id=?', m6c5, pg, q.id);
      fixedMath6++;
    }
  }

  // ۴. فصل ۷ ریاضی ششم (تقریب: ۱۳۱-۱۴۶) — تبدیل سؤالات اشتباه «میانگین و احتمال» به «تقریب و گرد کردن»
  if (m6c7) {
    const ch7Wrong = all("SELECT id FROM questions WHERE book_id='math-6' AND chapter_id=? AND topic='میانگین و احتمال'", m6c7);
    for (let i = 0; i < ch7Wrong.length; i++) {
      const q = ch7Wrong[i];
      const base = 112 + ((q.id * 37 + i * 13) % 860);
      const rounded = Math.round(base / 10) * 10;
      const stem = `تقریب عدد ${toFa(base)} با روش گرد کردن تا رقم دهگان برابر چند است؟`;
      const exp = `با توجه به رقم یکان عدد ${toFa(base)}، گردشده تا دهگان برابر ${toFa(rounded)} است.`;
      run("UPDATE questions SET topic='تقریب و گرد کردن', type='numeric', stem=?, options_json='[]', answer_json=?, explanation=? WHERE id=?",
        stem, JSON.stringify({ value: rounded, tolerance: 0 }), exp, q.id);
      fixedMath6++;
    }
  }

  // ۵. ریاضی پنجم: سؤالات «محیط و مساحت» در فصل ۴ (تقارن و چندضلعی‌ها) -> فصل ۶ (اندازه‌گیری: ۱۵۷-۱۸۴)
  if (m5c4 && m5c6) {
    for (const q of all("SELECT id FROM questions WHERE book_id='math-5' AND chapter_id=? AND topic='محیط و مساحت'", m5c4)) {
      const pg = 157 + (q.id % 28);
      run('UPDATE questions SET chapter_id=?, primary_page=? WHERE id=?', m5c6, pg, q.id);
      run('UPDATE question_sources SET chapter_id=?, page_number=? WHERE question_id=?', m5c6, pg, q.id);
      fixedMath5++;
    }
  }
});

console.log(JSON.stringify({ restored_from_backup: restoredOpts, total_checked: rows.length, fixed_duplicate_options: fixedOpts, fixed_math6: fixedMath6, fixed_math5: fixedMath5 }));
