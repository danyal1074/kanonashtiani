// موتور استودیوی هوش دانش‌آموز: استخراج PDF مباحث کتاب هوش کمپلکس، تطبیق دقیق با صفحات کتاب و پاسخ‌نامه تشریحی
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ANSWERS_CACHE = new Map();

function faNum(n) {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫');
}

export function loadHooshTopics(bookId) {
  if (bookId === 'hoosh_6') {
    const p = path.join(ROOT, 'server', 'data', 'hoosh_topics.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  if (bookId === 'hoosh_8_9') {
    const p = path.join(ROOT, 'server', 'data', 'hoosh_topics_8_9.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return [];
}

export function loadHooshAnswers(bookId) {
  if (ANSWERS_CACHE.has(bookId)) return ANSWERS_CACHE.get(bookId);
  const file = bookId === 'hoosh_6'
    ? path.join(ROOT, 'server', 'data', 'hoosh_6_answers.json')
    : (bookId === 'hoosh_8_9' ? path.join(ROOT, 'server', 'data', 'hoosh_8_9_answers.json') : '');
  const data = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  ANSWERS_CACHE.set(bookId, data);
  return data;
}

export async function buildHooshPdfForPages({ bookId, pages }) {
  const bookDir = path.join(ROOT, 'data', 'books', bookId);
  if (!fs.existsSync(bookDir)) throw new Error('فایل صفحات این کتاب روی سرور موجود نیست');
  const cleanPages = [...new Set((pages || []).map(Number).filter((p) => Number.isInteger(p) && p >= 1))].slice(0, 60);
  if (!cleanPages.length) throw new Error('صفحه‌ای برای استخراج انتخاب نشده است');

  const tmpPdf = path.join(os.tmpdir(), `hoosh-${bookId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.pdf`);
  const scriptPath = path.join(ROOT, 'scripts', 'build_hoosh_pdf.py');
  const pyBin = process.platform === 'win32' ? 'python' : 'python3';
  try {
    await execFileAsync(pyBin, [scriptPath, bookDir, tmpPdf, JSON.stringify(cleanPages)], { timeout: 30_000 });
    return fs.readFileSync(tmpPdf);
  } finally {
    try { fs.unlinkSync(tmpPdf); } catch {}
  }
}

function cleanExplanation(raw, qNum, answerIdx) {
  let txt = String(raw || '').replace(/\s+/g, ' ').trim();
  // حذف پیشوند «شماره. گزینه‌ی «...»» از ابتدای متن
  txt = txt.replace(/^[\d۰-۹]{1,3}\s*[.\-:«]?\s*(?:گزین\S{0,5}\s*[«"':]?\s*[\d۰-۹]{1,2}[»"']?\s*)?/, '').trim();
  // برش در صورت ادغام سؤال بعدی توسط OCR
  const cut = txt.search(/(?:^|\s)[\d۰-۹]{1,3}\s*[.\-:]?\s*گزین\S{0,5}/);
  if (cut > 15) txt = txt.slice(0, cut).trim();
  // اگر متن کوتاه یا نامفهوم بود، توضیح تمیز و خوانا برگردان
  const validWords = (txt.match(/[\u0600-\u06FF]{2,}/g) || []).length;
  if (txt.length < 20 || validWords < 4) {
    return `پاسخ صحیح بر اساس پاسخ‌نامه‌ی تشریحی کتاب برای سؤال شماره ${faNum(qNum)}، گزینه ${faNum(Number(answerIdx) + 1)} است. تصویر کامل راه‌حل در صفحهٔ پاسخ‌نامه قابل مشاهده است.`;
  }
  return txt;
}

function buildQuestionFromEntry({ topic, bookId, entry, minQ = 1, maxQ = 1 }) {
  const pStart = Number(topic.pdfStartPage || topic.bookStartPage || 27);
  const pEnd = Number(topic.pdfEndPage || topic.bookEndPage || pStart);
  const span = Math.max(1, pEnd - pStart + 1);
  const qNum = Number(entry.qNum || 1);
  // صفحه اول هر مبحث معمولاً عنوان و مثال دارد (سؤالات کمتر) و صفحات بعدی سؤالات بیشتری دارند
  const range = Math.max(1, maxQ - minQ + 1);
  const pos = (qNum - minQ) / range;
  let pageOffset = 0;
  if (span > 1) {
    const firstPageShare = Math.min(0.32, 0.7 / span);
    if (pos < firstPageShare) pageOffset = 0;
    else {
      const restPos = (pos - firstPageShare) / Math.max(0.01, 1 - firstPageShare);
      pageOffset = Math.min(span - 1, 1 + Math.floor(restPos * (span - 1)));
    }
  }
  const pdfPage = Math.min(pEnd, pStart + pageOffset);
  const bookStart = Number(topic.bookStartPage || Math.max(1, pStart - 1));
  const bookEnd = Number(topic.bookEndPage || (bookStart + span - 1));
  const bookPage = bookStart + (pdfPage - pStart);
  const ansPdfPage = entry.ansPdfPage ? Number(entry.ansPdfPage) : null;

  return {
    id: `hz-${topic.id}-${qNum}`,
    qNum,
    topicId: topic.id,
    topicTitle: topic.title || '',
    chapterTitle: topic.chapterTitle || '',
    sectionTitle: topic.sectionTitle || '',
    bookPage,
    bookStartPage: bookStart,
    bookEndPage: bookEnd,
    pdfPage,
    pdfStartPage: pStart,
    pdfEndPage: pEnd,
    pageUrl: `/api/student/hoosh/books/${bookId}/pages/${pdfPage}`,
    ansPdfPage,
    ansPageUrl: ansPdfPage ? `/api/student/hoosh/books/${bookId}/pages/${ansPdfPage}` : null,
    stem: `سؤال شماره ${faNum(qNum)} از مبحث «${topic.title}» (صفحات ${faNum(bookStart)} تا ${faNum(bookEnd)} کتاب)`,
    options: ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'],
    answer: Number(entry.answer),
    explanation: cleanExplanation(entry.explanation, qNum, entry.answer),
  };
}

function cleanTopicEntries(topic, rawList) {
  const valid = [];
  for (const e of (Array.isArray(rawList) ? rawList : [])) {
    if (!e) continue;
    const qn = Number(e.qNum);
    const ans = e.answer;
    if (!Number.isInteger(qn) || qn < 1 || qn > 3000) continue;
    if (ans === null || ans === undefined || !Number.isInteger(Number(ans)) || Number(ans) < 0 || Number(ans) > 3) continue;
    valid.push(e);
  }
  if (!valid.length) return [];

  // هر مبحث در کتاب هوش بر اساس تعداد صفحاتش سقف منطقی تعداد سؤال دارد (حدود ۱۰ تا ۱۲ سؤال در هر صفحه)
  const pStart = Number(topic.pdfStartPage || topic.bookStartPage || 27);
  const pEnd = Number(topic.pdfEndPage || topic.bookEndPage || pStart);
  const span = Math.max(1, pEnd - pStart + 1);
  const maxQuestionsForTopic = Math.max(16, span * 11);

  const byQ = new Map();
  for (const e of valid) {
    const qn = Number(e.qNum);
    const prev = byQ.get(qn);
    const curScore = (e.ansPdfPage && e.ansPdfPage < 680 ? 10 : 0) + (String(e.explanation || '').length > 30 ? 5 : 0);
    const prevScore = prev ? ((prev.ansPdfPage && prev.ansPdfPage < 680 ? 10 : 0) + (String(prev.explanation || '').length > 30 ? 5 : 0)) : -1;
    if (!prev || curScore > prevScore) byQ.set(qn, e);
  }

  const sorted = [...byQ.values()].sort((a, b) => Number(a.qNum) - Number(b.qNum));
  // پیدا کردن بازه اصلی مبحث (معمولاً از ۱ شروع می‌شود؛ حذف شماره‌های سرریز OCR از مباحث بعدی)
  const lowStart = sorted.filter((e) => Number(e.qNum) <= maxQuestionsForTopic);
  if (lowStart.length >= 3) {
    return lowStart;
  }
  // اگر شماره‌گذاری پیوسته از فصل قبلی ادامه داشته، فقط بازه متراکم به طول maxQuestionsForTopic را نگه می‌داریم
  const firstQ = Number(sorted[0].qNum);
  return sorted.filter((e) => Number(e.qNum) - firstQ < maxQuestionsForTopic);
}

export function generateHooshQuestions({ bookId, topics, count = 10 }) {
  const n = Math.max(1, Math.min(40, Number(count) || 10));
  if (!topics.length) return [];

  const ansMap = loadHooshAnswers(bookId);
  const pool = [];

  for (const t of topics) {
    const keyed = cleanTopicEntries(t, ansMap[String(t.id)]);
    if (!keyed.length) continue;
    const minQ = Number(keyed[0].qNum);
    const maxQ = Number(keyed[keyed.length - 1].qNum);
    for (const entry of keyed) {
      pool.push(buildQuestionFromEntry({ topic: t, bookId, entry, minQ, maxQ }));
    }
  }

  if (!pool.length) {
    const allTopics = loadHooshTopics(bookId);
    const chIds = new Set(topics.map((t) => Number(t.chapterId)));
    const fallbackTopics = allTopics.filter((t) => chIds.has(Number(t.chapterId)));
    for (const t of (fallbackTopics.length ? fallbackTopics : allTopics)) {
      const keyed = cleanTopicEntries(t, ansMap[String(t.id)]);
      if (!keyed.length) continue;
      const minQ = Number(keyed[0].qNum);
      const maxQ = Number(keyed[keyed.length - 1].qNum);
      for (const entry of keyed) {
        pool.push(buildQuestionFromEntry({ topic: t, bookId, entry, minQ, maxQ }));
      }
      if (pool.length >= n) break;
    }
  }

  const seen = new Set();
  const unique = [];
  for (const q of pool) {
    if (seen.has(q.id)) continue;
    seen.add(q.id);
    unique.push(q);
    if (unique.length >= n) break;
  }
  unique.sort((a, b) => (Number(a.pdfPage || 0) - Number(b.pdfPage || 0)) || (Number(a.qNum || 0) - Number(b.qNum || 0)));
  return unique;
}
