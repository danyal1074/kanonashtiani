// سامانه آزمون‌های خودسنجی هوشمند دانش‌آموز (Self-Assessment Exam Engine)
import { all, get } from './db.js';

export const CURATED_QUESTIONS = [
  // هوش و استعداد تحلیلی
  {
    text: 'در دنباله اعداد ۲، ۶، ۱۲، ۲۰، ۳۰، ... عدد بعدی کدام است؟',
    options: ['۴۰', '۴۲', '۴۴', '۴۸'],
    answer: 1,
    subject: 'هوش و استعداد',
    explanation: 'اختلاف اعداد متوالی به ترتیب ۴، ۶، ۸، ۱۰ است؛ بنابراین اختلاف بعدی ۱۲ خواهد بود: ۳۰ + ۱۲ = ۴۲.'
  },
  {
    text: 'اگر ساعت ۳:۳۰ باشد، زاویه بین عقربه ساعت‌شمار و دقیقه‌شمار چند درجه است؟',
    options: ['۷۰ درجه', '۷۵ درجه', '۸۰ درجه', '۸۵ درجه'],
    answer: 1,
    subject: 'هوش و استعداد',
    explanation: 'در ساعت ۳:۳۰ عقربه دقیقه روی ۶ (۱۸۰ درجه) و عقربه ساعت بین ۳ و ۴ یعنی ۱۰۵ درجه است. اختلاف: ۱۸۰ - ۱۰۵ = ۷۵ درجه.'
  },
  {
    text: 'کدام کلمه با سایر گزینه‌ها تناسب معنایی کمتری دارد؟',
    options: ['عالم', 'معلوم', 'تعلیم', 'علامت'],
    answer: 3,
    subject: 'هوش و استعداد',
    explanation: 'واژه‌های عالم، معلوم و تعلیم از ریشه «ع-ل-م» به معنای دانش و آگاهی هستند، ولی علامت به معنی نشانه است.'
  },
  {
    text: 'نسبت مساحت مربعی با ضلع ۴ به مساحت مربعی با ضلع ۸ برابر است با:',
    options: ['۱ به ۲', '۱ به ۴', '۱ به ۸', '۱ به ۱۶'],
    answer: 1,
    subject: 'هوش و استعداد',
    explanation: 'مساحت مربع اول ۴×۴=۱۶ و دومی ۸×۸=۶۴ است. نسبت ۱۶ به ۶۴ برابر با ۱/۴ می‌باشد.'
  },
  {
    text: 'اگر ۳ گربه در ۳ دقیقه ۳ موش بگیرند، ۱۰۰ گربه در ۱۰۰ دقیقه چند موش می‌گیرند؟',
    options: ['۱۰۰', '۳۰۰', '۱۰۰۰', '۳۳۳۳'],
    answer: 3,
    subject: 'هوش و استعداد',
    explanation: 'هر گربه در ۳ دقیقه ۱ موش می‌گیرد. در ۱۰۰ دقیقه هر گربه ۳۳.۳ موش و ۱۰۰ گربه حدود ۳۳۳۳ موش می‌گیرند.'
  },

  // ریاضی
  {
    text: 'اگر مساحت مربعی ۶۴ سانتی‌متر مربع باشد، محیط آن چند سانتی‌متر است؟',
    options: ['۲۴', '۳۲', '۱۶', '۴۸'],
    answer: 1,
    subject: 'ریاضی',
    explanation: 'طول ضلع مربع ۸ است (۸ × ۸ = ۶۴). محیط مربع: ۴ × ۸ = ۳۲ سانتی‌متر.'
  },
  {
    text: 'کوچک‌ترین مضرب مشترک (ک.م.م) دو عدد ۱۲ و ۱۸ کدام است؟',
    options: ['۲۴', '۳۶', '۵۴', '۷۲'],
    answer: 1,
    subject: 'ریاضی',
    explanation: 'مضرب‌های ۱۲: ۱۲، ۲۴، ۳۶، ۴۸ ... و مضرب‌های ۱۸: ۱۸، ۳۶، ۵۴ ... کوچک‌ترین مضرب مشترک ۳۶ است.'
  },
  {
    text: 'حاصل عبارت (۵ - ۸) × (۳ + ۴) کدام است؟',
    options: ['۲۱', '-۲۱', '-۳۵', '۳۵'],
    answer: 1,
    subject: 'ریاضی',
    explanation: '(۵ - ۸) = -۳ و (۳ + ۴) = ۷ ؛ بنابراین (-۳) × ۷ = -۲۱.'
  },
  {
    text: 'مجموع زوایای داخلی یک پنج‌ضلعی محدب چند درجه است؟',
    options: ['۳۶۰', '۴۵۰', '۵۴۰', '۷۲۰'],
    answer: 2,
    subject: 'ریاضی',
    explanation: 'فرمول مجموع زوایا: ۱۸۰ × (n - ۲) که برای پنج‌ضلعی ۱۸۰ × ۳ = ۵۴۰ درجه است.'
  },

  // علوم تجربی
  {
    text: 'کدام گزینه نمونه‌ای از یک تغییر شیمیایی است؟',
    options: ['ذوب یخ', 'تبخیر آب', 'سوختن چوب', 'خرد کردن کاغذ'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'سوختن چوب همراه با تولید مواد جدید (گاز دی‌اکسید کربن، آب و خاکستر) بوده و یک تغییر شیمیایی است.'
  },
  {
    text: 'اندام اصلی تنفس در گیاهان که روزنه‌های هوایی دارد کدام است؟',
    options: ['ریشه', 'ساقه', 'برگ', 'گل'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'بیشترین تبادل گازهای تنفسی و فتوسنتز از طریق روزنه‌های موجود در برگ‌ها انجام می‌شود.'
  },
  {
    text: 'یکای اندازه‌گیری نیرو در سیستم بین‌المللی (SI) چیست؟',
    options: ['ژول', 'پاسکال', 'نیوتون', 'وات'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'یکای استاندارد اندازه‌گیری نیرو نیوتون (N) است.'
  },

  // فارسی و ادبیات
  {
    text: 'در بیت «ابر آمد و باز بر سر سبزه گریست / بی باده گلرنگ نمی‌شاید زیست» چه آرایه‌ای به کار رفته است؟',
    options: ['تشبیه', 'تشخیص (جان‌بخشی)', 'کنایه', 'تضاد'],
    answer: 1,
    subject: 'فارسی',
    explanation: 'نسبت دادن گریستن به ابر آرایه تشخیص (جان‌بخشی به اشیاء) است.'
  },
  {
    text: 'کدام دسته از کلمات همگی جمع مکسر هستند؟',
    options: ['دانش‌آموزان، معلمان', 'کتاب‌ها، دفترها', 'علما، کتب، مدارس', 'دوستان، یاران'],
    answer: 2,
    subject: 'فارسی',
    explanation: 'کلمات علما (جمع عالم)، کتب (جمع کتاب) و مدارس (جمع مدرسه) همگی جمع مکسر عربی هستند.'
  }
  ,
  {
    text: 'اگر x + y = 10 و x - y = 4 باشد، مقدار x² - y² کدام است؟',
    options: ['۲۰', '۴۰', '۶۰', '۸۰'],
    answer: 1,
    subject: 'ریاضی',
    explanation: 'x² - y² = (x - y)(x + y) = ۴ × ۱۰ = ۴۰.'
  },
  {
    text: 'در یک مثلث قائم‌الزاویه، طول دو ضلع زاویهٔ راست ۹ و ۱۲ است. محیط مثلث چند است؟',
    options: ['۲۱', '۳۰', '۳۶', '۴۲'],
    answer: 2,
    subject: 'ریاضی',
    explanation: 'وتر = √(۹² + ۱۲²) = ۱۵؛ پس محیط = ۹ + ۱۲ + ۱۵ = ۳۶.'
  },
  {
    text: 'اگر ۲۰٪ یک عدد برابر ۴۸ باشد، آن عدد کدام است؟',
    options: ['۲۰۰', '۲۴۰', '۲۶۰', '۳۰۰'],
    answer: 1,
    subject: 'ریاضی',
    explanation: '۲۰٪ عدد یعنی یک‌پنجم آن؛ پس عدد اصلی = ۴۸ × ۵ = ۲۴۰.'
  },
  {
    text: 'کدام‌یک از موارد زیر مخلوط ناهمگن است؟',
    options: ['آب و نمک', 'هوا', 'آب و روغن', 'محلول شکر در آب'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'آب و روغن در هم حل نمی‌شوند و دو لایهٔ جدا می‌سازند؛ پس مخلوط ناهمگن است.'
  },
  {
    text: 'جسمی با نیروی ۲۰ نیوتون در راستای نیرو ۳ متر جابه‌جا می‌شود. کار انجام‌شده چند ژول است؟',
    options: ['۶', '۲۳', '۶۰', '۱۲۰'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'کار = نیرو × جابه‌جایی = ۲۰ × ۳ = ۶۰ ژول.'
  },
  {
    text: 'در یک اهرم، اگر بازوی نیرو ۸۰ سانتی‌متر و بازوی مقاومت ۴۰ سانتی‌متر باشد، مزیت مکانیکی اهرم چند است؟',
    options: ['۰٫۵', '۱', '۲', '۴'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'مزیت مکانیکی = بازوی نیرو ÷ بازوی مقاومت = ۸۰ ÷ ۴۰ = ۲.'
  }
];

const EASY_TEXTS = new Set([
  'اگر مساحت مربعی ۶۴ سانتی‌متر مربع باشد، محیط آن چند سانتی‌متر است؟',
  'کوچک‌ترین مضرب مشترک (ک.م.م) دو عدد ۱۲ و ۱۸ کدام است؟',
  'حاصل عبارت (۵ - ۸) × (۳ + ۴) کدام است؟',
  'کدام گزینه نمونه‌ای از یک تغییر شیمیایی است؟',
  'اندام اصلی تنفس در گیاهان که روزنه‌های هوایی دارد کدام است؟',
  'یکای اندازه‌گیری نیرو در سیستم بین‌المللی (SI) چیست؟',
  'اگر ۲۰٪ یک عدد برابر ۴۸ باشد، آن عدد کدام است؟'
]);
const validSelfQuestion = (q) => {
  const qtext = String(q?.text || '').trim();
  if (!qtext || qtext.length < 25) return false;
  if (/^(حاصل|مجموع|تفریق|ضرب|تقسیم|اختلاف)/.test(qtext)) return false;
  if (/\d+\s*[-+×÷*/]\s*\d+/.test(qtext) && qtext.length < 60) return false;
  if (/(تومان|ریال)/.test(qtext) && /(چند|قیمت)/.test(qtext)) return false;
  if (/^(اگر\s+)?[۰-۹0-9]+\s*(دفتر|مداد|کتاب|پاک‌کن|خودکار)/.test(qtext)) return false;
  if (/الگوی عددی/.test(qtext)) return false;
  if (/برای نمایش/.test(qtext) && /کارت/.test(qtext)) return false;
  if (/کدام کسر/.test(qtext)) return false;
  if (qtext.length < 35) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o).trim())) return false;
  if (new Set(q.options.map((o) => String(o).trim())).size !== 4) return false;
  const ans = Number(q.answer);
  if (!Number.isInteger(ans) || ans < 0 || ans > 3) return false;
  if (q.difficulty != null && Number(q.difficulty) <= 1) return false;
  return !EASY_TEXTS.has(String(q.text).trim());
};

export function buildSelfExamQuestions({ subject = null, count = 5, grade = null }) {
  const pool = [];
  const bankPool = [];

  // ۰) بانک سؤال: ابتدا سؤالات سطح ۴، در صورت کمبود سطح ۳
  try {
    const bankSeen = new Set();
    const loadBank = (minDiff) => {
      const where = ["q.type='single_choice'", 'q.difficulty>=?'];
      const params = [minDiff];
      if (grade) { where.push('b.grade=?'); params.push(Number(grade)); }
      if (subject && subject !== 'عمومی') { where.push('(b.subject_key LIKE ? OR b.title LIKE ?)'); params.push(`%${subject}%`, `%${subject}%`); }
      const rows = all(`SELECT q.id, q.stem, q.options_json, q.answer_json, q.difficulty, q.explanation, b.subject_key
        FROM questions q JOIN textbooks b ON b.id=q.book_id
        WHERE ${where.join(' AND ')} ORDER BY RANDOM() LIMIT ?`, ...params, Math.max(40, count * 6));
      for (const r of rows) {
        let opts = [], optObjs = [];
        try {
          const parsed = JSON.parse(r.options_json || '[]');
          optObjs = Array.isArray(parsed) ? parsed : [];
          opts = optObjs.map((o) => (typeof o === 'string' ? o : (o && o.text) || '')).filter(Boolean);
        } catch { opts = []; optObjs = []; }
        let ans = null;
        try {
          const a = JSON.parse(r.answer_json);
          if (Array.isArray(a)) ans = Number(a[0]);
          else if (a && typeof a === 'object') {
            const cid = Array.isArray(a.correct_option_ids) ? a.correct_option_ids[0] : a.correct_option_id;
            if (cid != null) ans = optObjs.findIndex((o) => o && String(o.id) === String(cid));
            else if (a.index != null) ans = Number(a.index);
            else if (a.answer != null) ans = Number(a.answer);
          } else ans = Number(a);
        } catch { ans = null; }
        const q = { text: r.stem, options: opts.slice(0, 4), answer: ans, subject: r.subject_key || subject || 'عمومی', explanation: r.explanation || 'بر اساس مفاهیم کتاب درسی.', difficulty: r.difficulty };
        const key = String(q.text || '').trim();
        if (validSelfQuestion(q) && !bankSeen.has(key)) { bankSeen.add(key); bankPool.push(q); pool.push(q); }
      }
    };
    loadBank(4);
    if (bankPool.length < count) loadBank(3);
  } catch { /* ignore */ }

  // ۱) استخراج سوالات پایگاه داده از آزمون‌های موجود
  try {
    const dbExams = all('SELECT questions, subject, grade FROM exams WHERE questions IS NOT NULL');
    for (const e of dbExams) {
      if (grade && e.grade && e.grade !== grade) continue;
      if (subject && e.subject && e.subject !== subject && subject !== 'عمومی') continue;
      try {
        const qs = JSON.parse(e.questions);
        if (Array.isArray(qs)) {
          for (const q of qs) {
            if (validSelfQuestion(q)) {
              pool.push({
                text: q.text,
                options: q.options,
                answer: Number(q.answer),
                subject: e.subject || q.subject || 'عمومی',
                explanation: q.explanation || 'بر اساس مفاهیم کتاب درسی.'
              });
            }
          }
        }
      } catch { /* نادیده گرفتن خطای json */ }
    }
  } catch { /* */ }

  // ۲) افزودن سوالات برگزیده
  for (const q of CURATED_QUESTIONS) {
    if (validSelfQuestion(q) && (!subject || subject === 'عمومی' || q.subject === subject)) {
      pool.push(q);
    }
  }

  // در صورتی که مبحث خاصی سوال نداشت، از کل استخر استفاده شود
  const candidatePool = bankPool.length >= count ? bankPool : (pool.length >= count ? pool : CURATED_QUESTIONS);

  // شافل و انتخاب تعداد درخواستی
  const shuffled = candidatePool.slice().sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, Math.min(count, shuffled.length)).map((q, idx) => ({
    id: idx + 1,
    text: q.text,
    q: q.text,
    options: q.options,
    answer: q.answer,
    correct: q.answer,
    subject: q.subject,
    explanation: q.explanation || 'پاسخ صحیح گزینه شماره ' + (Number(q.answer) + 1) + ' می‌باشد.'
  }));

  return selected;
}

export function sanitizeQuestionsForStudent(questions) {
  return questions.map((q) => ({
    id: q.id,
    text: q.text || q.q,
    q: q.text || q.q,
    options: q.options,
    subject: q.subject
  }));
}

export function evaluateSelfExam(questions, studentAnswers = {}, negativeMarking = false) {
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;

  const analysis = questions.map((q, idx) => {
    // دانش‌آموز ممکن است با کلید عددی یا رشته‌ای فرستاده باشد: answers[q.id] یا answers[idx]
    let chosen = studentAnswers[q.id] !== undefined ? studentAnswers[q.id] : studentAnswers[idx];
    if (chosen !== undefined && chosen !== null && chosen !== '') {
      chosen = Number(chosen);
    } else {
      chosen = null;
    }

    const expected = Number(q.answer ?? q.correct ?? 0);
    const isBlank = chosen === null || isNaN(chosen);
    const isCorrect = !isBlank && chosen === expected;

    if (isBlank) {
      blankCount++;
    } else if (isCorrect) {
      correctCount++;
    } else {
      wrongCount++;
    }

    return {
      id: q.id,
      text: q.text || q.q,
      options: q.options,
      chosen,
      correct: expected,
      is_correct: isCorrect,
      is_blank: isBlank,
      explanation: q.explanation
    };
  });

  const total = questions.length || 1;
  const answeredCount = correctCount + wrongCount;
  let score = correctCount;
  if (negativeMarking) {
    score = Math.max(0, correctCount - (wrongCount / 3));
  }
  const percentage = Math.max(0, Math.min(100, Math.round((score / total) * 100)));

  // امتیاز آزمون‌های خودسنجی فعلاً غیرفعال است
  let pointsAwarded = 0;

  return {
    total,
    correctCount,
    wrongCount,
    blankCount,
    score: Number(score.toFixed(2)),
    percentage,
    pointsAwarded,
    analysis
  };
}
