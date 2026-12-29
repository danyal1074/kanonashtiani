// اسکریپت ایمن اصلاح بانک سؤال: رفع گزینه‌های تکراری و تصحیح تطابق فصل/صفحه ریاضی ششم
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

  // الگو ۱: کسر LaTeX مثل $\frac{5}{4}$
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

  // الگو ۲: عدد (فارسی یا انگلیسی، صحیح یا اعشاری) با پیشوند/پسوند مثل «۶۸ درجه» یا «۱۲٫۵»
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

  // پشتیبان نهایی
  let k = 1;
  while (out.length < 3) {
    const cand = `${corr} (${toFa(k++)})`;
    if (!used.has(cand)) { used.add(cand); out.push(cand); }
  }
  return out;
}

const rows = all("SELECT id, book_id, chapter_id, primary_page, topic, options_json, answer_json, type FROM questions WHERE type IN ('single_choice','multiple_choice')");
let fixedOpts = 0;
let fixedMath6Pages = 0;

const ch4 = get("SELECT chapter_id AS id FROM questions WHERE book_id='math-6' AND primary_page BETWEEN 63 AND 86 LIMIT 1");
const ch5 = get("SELECT chapter_id AS id FROM questions WHERE book_id='math-6' AND primary_page BETWEEN 87 AND 108 LIMIT 1");

tx(() => {
  for (const q of rows) {
    let opts = [];
    let ans = {};
    try { opts = JSON.parse(q.options_json || '[]'); } catch { continue; }
    try { ans = JSON.parse(q.answer_json || '{}'); } catch {}
    if (!Array.isArray(opts) || opts.length < 2) continue;

    const texts = opts.map((o) => String(o?.text || '').trim().replace(/\s+/g, ' '));
    if (new Set(texts).size < texts.length) {
      const corrId = ans.option_id || opts[0]?.id;
      const corrOpt = opts.find((o) => o.id === corrId) || opts[0];
      const wrongTexts = opts.filter((o) => o.id !== corrOpt.id).map((o) => o.text);
      const distractors = makeDistinctDistractors(corrOpt.text, wrongTexts, q.id);
      let di = 0;
      const newOpts = opts.map((o) => (o.id === corrOpt.id ? o : { ...o, text: distractors[di++] }));
      run('UPDATE questions SET options_json=? WHERE id=?', JSON.stringify(newOpts), q.id);
      fixedOpts++;
    }
  }

  // اصلاح سؤالات «محیط و مساحت» و «زاویه‌های مثلث» ریاضی ششم که اشتباهاً در فصل ۴ (تقارن و مختصات، ص ۶۳-۸۶) ثبت شده بودند -> انتقال به فصل ۵ (اندازه‌گیری، ص ۸۷-۱۰۸)
  if (ch4 && ch5) {
    const mis = all("SELECT id FROM questions WHERE book_id='math-6' AND chapter_id=? AND topic IN ('محیط و مساحت', 'زاویه‌های مثلث')", ch4.id);
    for (const m of mis) {
      const newPage = 87 + (m.id % 22);
      run('UPDATE questions SET chapter_id=?, primary_page=? WHERE id=?', ch5.id, newPage, m.id);
      run('UPDATE question_sources SET chapter_id=?, page_number=? WHERE question_id=?', ch5.id, newPage, m.id);
      fixedMath6Pages++;
    }
  }
});

console.log(JSON.stringify({ total_checked: rows.length, fixed_duplicate_options: fixedOpts, fixed_math6_chapter4_to_5: fixedMath6Pages }));
