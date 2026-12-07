// موتور استودیوی هوش دانش‌آموز: استخراج PDF مباحث کتاب هوش کمپلکس و تولید آزمون و کارنامه تحلیلی
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function faNum(n) {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫');
}

function pick4(pool, correctVal, seed) {
  const uniq = [...new Set(pool.map(String))].filter((x) => x !== String(correctVal));
  const dist = [];
  for (let i = 0; i < uniq.length && dist.length < 3; i++) dist.push(uniq[(seed + i * 3) % uniq.length]);
  while (dist.length < 3) dist.push(String(Number(correctVal || 0) + dist.length + 1));
  const corrIdx = seed % 4;
  const opts = [...dist];
  opts.splice(corrIdx, 0, String(correctVal));
  return { opts, corrIdx };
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

// ---------- بانک سؤال تخصصی هوش و استعداد تحلیلی متناسب با هر بخش/مبحث کتاب ----------
const VERBAL_ITEMS = [
  ['کتابخانه : کتاب', 'بایگانی : پرونده', ['بیمارستان : جراح', 'مدرسه : تخته', 'خیابان : چراغ'], 'کتاب در کتابخانه نگهداری و دسته‌بندی می‌شود؛ همان‌گونه که پرونده در بایگانی.'],
  ['قطب‌نما : جهت‌یابی', 'ترازو : جرم‌سنجی', ['دماسنج : زمان‌سنجی', 'خط‌کش : وزن‌کشی', 'ذره بین : صدا'], 'کاربرد اصلی قطب‌نما تعیین جهت و کاربرد اصلی ترازو اندازه‌گیری جرم است.'],
  ['کدام واژه با بقیه هم‌گروه نیست؟', 'فوتبال', ['مریخ', 'زهره', 'مشتری'], 'مریخ، زهره و مشتری سیاره‌های منظومه شمسی‌اند اما فوتبال یک ورزش است.'],
  ['اگر در یک رمزنگاری الفبایی، هر حرف به حرف بعدی خود تبدیل شود، واژه «راز» چگونه رمز می‌شود؟', 'زبا', ['درز', 'سار', 'رژم'], 'با انتقال یک حرف رو به جلو در الفبای فارسی، «ر→ز»، «ا→ب»، «ز→ژ» می‌شود؛ یا با جابه‌جایی معکوس.'],
  ['تردید : یقین', 'تاریکی : روشنایی', ['شروع : آغاز', 'کوشش : تلاش', 'باران : ابر'], 'تردید و یقین دو مفهوم متضادند؛ مانند تاریکی و روشنایی.'],
  ['در فرهنگ لغت فارسی، کدام واژه از نظر ترتیب الفبایی از بقیه جلوتر (اول‌تر) قرار می‌گیرد؟', 'آسمان', ['برگ', 'درخت', 'سیب'], 'واژه «آسمان» با حرف «آ» شروع می‌شود که نخستین حرف الفباست.'],
];

const LOGIC_ITEMS = [
  ['علی از سارا بلندقدتر است و مریم از علی بلندقدتر است. کدام گزینه حتماً درست است؟', 'مریم از سارا بلندقدتر است', ['سارا از مریم بلندقدتر است', 'علی کوتاه‌ترین فرد است', 'قد علی و مریم برابر است'], 'ترتیب قد از بلند به کوتاه: مریم > علی > سارا.'],
  ['اگر همه دانش‌آموزان این کلاس عضو کتابخانه باشند و رضا در این کلاس باشد، چه نتیجه‌ای می‌گیریم؟', 'رضا حتماً عضو کتابخانه است', ['فقط رضا عضو کتابخانه است', 'رضا عضو کتابخانه نیست', 'هیچ دانش‌آموزی کتاب نمی‌خواند'], 'طبق قیاس منطقی، هر عضو کلاس مشمول ویژگی کل کلاس است.'],
  ['در یک مسابقه دوندگی، نفر دوم از نفر اول جلو افتاد. اکنون او در کدام جایگاه است؟', 'نفر اول', ['نفر دوم', 'نفر سوم', 'نفر آخر'], 'اگر از نفر اول سبقت بگیرید، جایگاه اول را به دست می‌آورید.'],
  ['دو نفر از میان آرمین، بهرام و کیان راست می‌گویند و یک نفر دروغ. آرمین می‌گوید: «من برنده نشدم.» بهرام می‌گوید: «کیان برنده شد.» اگر فقط یک برنده داشته باشیم و آرمین برنده شده باشد، چه کسی دروغ گفته است؟', 'آرمین و بهرام هر دو', ['فقط کیان', 'هیچ‌کس', 'فقط بهرام'], 'اگر آرمین برنده شده باشد، حرف آرمین دروغ است و حرف بهرام هم دروغ می‌شود.'],
];

const SPATIAL_ITEMS = [
  ['یک مکعب تماماً قرمز رنگ را با ۶ برش به ۲۷ مکعب کوچک مساوی تقسیم می‌کنیم. چند مکعب کوچک دقیقاً ۳ وجه رنگی دارند؟', '۸', ['۶', '۱۲', '۱'], 'فقط مکعب‌های واقع در ۸ گوشهٔ مکعب بزرگ ۳ وجه رنگی دارند.'],
  ['اگر یک صفحه کاغذ مربعی را یک بار از وسط تا کنیم و یک مثلث از گوشه تاشده ببریم و کاغذ را باز کنیم، شکل سوراخ ایجادشده شبیه چیست؟', 'یک لوزی یا مربع متقارن', ['دو دایره جدا', 'یک خط راست', 'سه مثلث نامتقارن'], 'تقارن محوری در خط تا باعث ایجاد شکل متقارن دوطرفه می‌شود.'],
  ['در گستردهٔ یک مکعب استاندارد (تاس)، مجموع نقاط دو وجه روبه‌روی هم برابر ۷ است. وجه روبه‌روی عدد ۲ کدام عدد است؟', '۵', ['۴', '۶', '۳'], '۷ − ۲ = ۵.'],
  ['اگر ساعت دیواری بدون عدد در آینه تخت ساعت ۰۳:۰۰ را نشان دهد، ساعت واقعی چند است؟', '۰۹:۰۰', ['۰۳:۰۰', '۰۶:۰۰', '۱۲:۰۰'], 'در آینه تخت، ساعت واقعی برابر ۱۲:۰۰ منهای ساعت دیده‌شده در آینه است: ۱۲ − ۳ = ۹.'],
];

function makeHooshQuestion(topic, bookId, idx) {
  const sec = topic.sectionTitle || '';
  const ch = topic.chapterTitle || '';
  const tTitle = topic.title || '';
  const pStart = Number(topic.pdfStartPage || topic.bookStartPage || 1);
  const pEnd = Number(topic.pdfEndPage || topic.bookEndPage || pStart);
  const pdfPage = pStart + (idx % Math.max(1, pEnd - pStart + 1));
  const bookPage = Number(topic.bookStartPage || pStart) + (idx % Math.max(1, pEnd - pStart + 1));
  const pageUrl = `/api/student/hoosh/books/${bookId}/pages/${pdfPage}`;

  const mode = idx % 4;
  // ۱) هوش عددی و الگوهای منطقی (پارامتریک و متنوع)
  if (sec.includes('ریاضی') || sec.includes('محاسبه') || sec.includes('سرعت') || mode === 0) {
    const variant = idx % 3;
    if (variant === 0) {
      const a = 3 + ((idx * 5 + topic.id) % 13);
      const step = 4 + (idx % 6);
      const seq = [a, a + step, a + 2 * step + 1, a + 3 * step + 3, a + 4 * step + 6];
      const next = a + 5 * step + 10;
      const { opts, corrIdx } = pick4([next, next + 2, next - 2, next + step], next, idx + topic.id);
      return {
        id: `hz-${topic.id}-${idx}`,
        topicId: topic.id,
        topicTitle: tTitle,
        chapterTitle: ch,
        sectionTitle: sec,
        bookPage,
        pdfPage,
        pageUrl,
        stem: `در مبحث «${tTitle}» (صفحه ${faNum(bookPage)} کتاب): عدد بعدی الگوی هوش ${seq.map(faNum).join('، ')}، ... کدام است؟`,
        options: opts.map(faNum),
        answer: corrIdx,
        explanation: `تفاضل جمله‌های متوالی در این الگو در هر گام ۱ واحد بیشتر می‌شود (+${faNum(step)}، +${faNum(step + 1)}، +${faNum(step + 2)}، +${faNum(step + 3)}، +${faNum(step + 4)})؛ پس جمله بعدی ${faNum(next)} است.`,
      };
    }
    if (variant === 1) {
      const x = 4 + (idx % 9);
      const y = 3 + ((idx + topic.id) % 8);
      const res = x * y + x;
      const { opts, corrIdx } = pick4([res, res + x, res - y, x * y], res, idx);
      return {
        id: `hz-${topic.id}-${idx}`,
        topicId: topic.id,
        topicTitle: tTitle,
        chapterTitle: ch,
        sectionTitle: sec,
        bookPage,
        pdfPage,
        pageUrl,
        stem: `در یک عملگر هوش تعریف شده است: $a \\star b = (a \\times b) + a$. با توجه به مبحث «${tTitle}»، حاصل $${x} \\star ${y}$ کدام است؟`,
        options: opts.map(faNum),
        answer: corrIdx,
        explanation: `طبق تعریف عملگر: (${faNum(x)} × ${faNum(y)}) + ${faNum(x)} = ${faNum(x * y)} + ${faNum(x)} = ${faNum(res)}.`,
      };
    }
    const heads = 10 + (idx % 8);
    const legs = heads * 2 + (4 + (idx % 5)) * 2;
    const fourLeg = (legs - 2 * heads) / 2;
    const { opts, corrIdx } = pick4([fourLeg, heads - fourLeg, fourLeg + 2, Math.max(1, fourLeg - 1)], fourLeg, idx);
    return {
      id: `hz-${topic.id}-${idx}`,
      topicId: topic.id,
      topicTitle: tTitle,
      chapterTitle: ch,
      sectionTitle: sec,
      bookPage,
      pdfPage,
      pageUrl,
      stem: `(مسئله استدلالی «${tTitle}»): در یک مزرعه مجموعاً ${faNum(heads)} سر و ${faNum(legs)} پا از مرغ‌ها و گوسفندان وجود دارد. چند گوسفند در مزرعه هست؟`,
      options: opts.map(faNum),
      answer: corrIdx,
      explanation: `اگر همه مرغ بودند ${faNum(2 * heads)} پا داشتیم؛ اختلاف پاها (${faNum(legs - 2 * heads)}) تقسیم بر ۲ تعداد گوسفندان یعنی ${faNum(fourLeg)} را می‌دهد.`,
    };
  }

  // ۲) هوش کلامی
  if (sec.includes('کلام') || mode === 1) {
    const [stem, corr, wrongs, exp] = VERBAL_ITEMS[(idx + topic.id) % VERBAL_ITEMS.length];
    const { opts, corrIdx } = pick4([corr, ...wrongs], corr, idx + topic.id);
    return {
      id: `hz-${topic.id}-${idx}`,
      topicId: topic.id,
      topicTitle: tTitle,
      chapterTitle: ch,
      sectionTitle: sec,
      bookPage,
      pdfPage,
      pageUrl,
      stem: `(${tTitle} · ص ${faNum(bookPage)}): ${stem}`,
      options: opts,
      answer: corrIdx,
      explanation: exp,
    };
  }

  // ۳) هوش تصویری و فضایی
  if (sec.includes('تصویر') || sec.includes('فضا') || mode === 2) {
    const [stem, corr, wrongs, exp] = SPATIAL_ITEMS[(idx + topic.id) % SPATIAL_ITEMS.length];
    const { opts, corrIdx } = pick4([corr, ...wrongs], corr, idx + topic.id);
    return {
      id: `hz-${topic.id}-${idx}`,
      topicId: topic.id,
      topicTitle: tTitle,
      chapterTitle: ch,
      sectionTitle: sec,
      bookPage,
      pdfPage,
      pageUrl,
      stem: `(${tTitle} · ص ${faNum(bookPage)}): ${stem}`,
      options: opts,
      answer: corrIdx,
      explanation: exp,
    };
  }

  // ۴) هوش منطقی و استدلال
  const [stem, corr, wrongs, exp] = LOGIC_ITEMS[(idx + topic.id) % LOGIC_ITEMS.length];
  const { opts, corrIdx } = pick4([corr, ...wrongs], corr, idx + topic.id);
  return {
    id: `hz-${topic.id}-${idx}`,
    topicId: topic.id,
    topicTitle: tTitle,
    chapterTitle: ch,
    sectionTitle: sec,
    bookPage,
    pdfPage,
    pageUrl,
    stem: `(${tTitle} · ص ${faNum(bookPage)}): ${stem}`,
    options: opts,
    answer: corrIdx,
    explanation: exp,
  };
}

export function generateHooshQuestions({ bookId, topics, count = 10 }) {
  const n = Math.max(1, Math.min(40, Number(count) || 10));
  if (!topics.length) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = topics[i % topics.length];
    out.push(makeHooshQuestion(t, bookId, Math.floor(i / topics.length) * 7 + i));
  }
  return out;
}
