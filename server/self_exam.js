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
  },
  {
    text: 'در عبارت «چو فردا شود فکر فردا کنیم» کدام آرایه دیده می‌شود؟',
    options: ['تکرار', 'جناس', 'تشبیه', 'مراعات‌نظیر'],
    answer: 0,
    subject: 'فارسی',
    explanation: 'تکرار واژه «فردا» در دو بخش مصراع، آرایه تکرار را ایجاد کرده است.'
  },
  {
    text: 'مفهوم ضرب‌المثل «قطره قطره جمع گردد وانگهی دریا شود» چیست؟',
    options: ['عجله در کارها', 'تداوم و پشتکار در کارهای کوچک', 'پرهیز از اسراف', 'همدلی با دیگران'],
    answer: 1,
    subject: 'فارسی',
    explanation: 'این ضرب‌المثل بر اثرگذاری تلاش‌های پیوسته و کوچک در گذر زمان تأکید دارد.'
  },

  // هوش و استعداد تحلیلی (سؤالات جدید)
  {
    text: 'در یک مسابقه دو، اگر از نفر دوم سبقت بگیرید، اکنون نفر چندم هستید؟',
    options: ['اول', 'دوم', 'سوم', 'چهارم'],
    answer: 1,
    subject: 'هوش و استعداد',
    explanation: 'با سبقت گرفتن از نفر دوم، جایگاه او را می‌گیرید و نفر دوم می‌شوید.'
  },
  {
    text: 'در الگوی ۱، ۱، ۲، ۳، ۵، ۸، ۱۳، ... عدد بعدی کدام است؟',
    options: ['۱۸', '۲۰', '۲۱', '۲۴'],
    answer: 2,
    subject: 'هوش و استعداد',
    explanation: 'این دنباله فیبوناچی است؛ هر عدد از جمع دو عدد قبلی به دست می‌آید: ۸ + ۱۳ = ۲۱.'
  },
  {
    text: 'اگر همهٔ الف‌ها ب باشند و بعضی ب‌ها ج باشند، کدام نتیجه قطعاً درست است؟',
    options: ['همهٔ الف‌ها ج هستند', 'هیچ الفی ج نیست', 'همهٔ ب‌ها الف هستند', 'ممکن است برخی الف‌ها ج باشند'],
    answer: 3,
    subject: 'هوش و استعداد',
    explanation: 'از آنجا که تنها «بعضی» ب‌ها ج هستند، نمی‌توان به قطعیت دربارهٔ اشتراک الف و ج حکم داد؛ فقط امکان آن وجود دارد.'
  },

  // ریاضی (سؤالات جدید)
  {
    text: 'اگر ۳x - ۵ = ۱۶ باشد، مقدار x کدام است؟',
    options: ['۵', '۶', '۷', '۸'],
    answer: 2,
    subject: 'ریاضی',
    explanation: '۳x = ۱۶ + ۵ = ۲۱ ⇒ x = ۲۱ ÷ ۳ = ۷.'
  },
  {
    text: 'کدام کسر از بقیه بزرگ‌تر است؟',
    options: ['۳/۵', '۵/۸', '۷/۱۰', '۲/۳'],
    answer: 2,
    subject: 'ریاضی',
    explanation: 'به صورت اعشاری: ۳/۵=۰٫۶، ۵/۸=۰٫۶۲۵، ۲/۳≈۰٫۶۶۷ و ۷/۱۰=۰٫۷ که بیشترین مقدار است.'
  },
  {
    text: 'میانگین اعداد ۱۲، ۱۵، ۱۸ و ۲۳ کدام است؟',
    options: ['۱۶', '۱۷', '۱۸', '۱۹'],
    answer: 1,
    subject: 'ریاضی',
    explanation: 'مجموع اعداد: ۱۲ + ۱۵ + ۱۸ + ۲۳ = ۶۸؛ تقسیم بر ۴ برابر با ۱۷ است.'
  },

  // علوم تجربی (سؤالات جدید)
  {
    text: 'کدام سیاره در منظومه شمسی به «سیاره سرخ» معروف است؟',
    options: ['زهره', 'مریخ', 'مشتری', 'زحل'],
    answer: 1,
    subject: 'علوم تجربی',
    explanation: 'وجود اکسید آهن در سطح مریخ باعث رنگ سرخ آن شده است.'
  },
  {
    text: 'واحد سازندهٔ اصلی بدن جانداران کدام است؟',
    options: ['بافت', 'اندام', 'سلول (یاخته)', 'دستگاه'],
    answer: 2,
    subject: 'علوم تجربی',
    explanation: 'یاخته (سلول) کوچک‌ترین واحد ساختاری و عملیاتی حیات در جانداران است.'
  },
  {
    text: 'کدام گاز بیشترین درصد حجمی هوای پاک و خشک را تشکیل می‌دهد؟',
    options: ['اکسیژن', 'نیتروژن', 'کربن دی‌اکسید', 'آرگون'],
    answer: 1,
    subject: 'علوم تجربی',
    explanation: 'حدود ۷۸ درصد هوا را نیتروژن و حدود ۲۱ درصد آن را اکسیژن تشکیل می‌دهد.'
  },

  // زبان انگلیسی
  {
    text: 'Which word is the opposite of "ancient"?',
    options: ['Old', 'Modern', 'Famous', 'Heavy'],
    answer: 1,
    subject: 'زبان انگلیسی',
    explanation: 'کلمه ancient به معنی باستانی/قدیمی است و متضاد آن modern (مدرن/امروزی) است.'
  },
  {
    text: 'Choose the correct form: "She ___ to school every day."',
    options: ['go', 'goes', 'going', 'went'],
    answer: 1,
    subject: 'زبان انگلیسی',
    explanation: 'برای زمان حال ساده و فاعل مفرد (She)، فعل s سوم شخص می‌گیرد: goes.'
  }
];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function buildSelfExamQuestions({ subject = null, count = 5, grade = null, studentId = null }) {
  const pool = [];
  const seenInPool = new Set();
  const pushUnique = (item) => {
    const key = String(item.text || '').trim();
    if (!key || seenInPool.has(key)) return;
    seenInPool.add(key);
    pool.push({ ...item, text: key });
  };

  // ۱) استخراج سوالات چهارگزینه‌ای از بانک سؤالات کتاب‌های درسی (questions + textbooks)
  try {
    const where = ["q.type='single_choice'", "COALESCE(q.difficulty,'') NOT IN ('easy','آسان')"];
    const params = [];
    if (grade) { where.push('t.grade=?'); params.push(Number(grade)); }
    if (subject && subject !== 'عمومی') {
      where.push('(t.title LIKE ? OR q.topic LIKE ?)');
      params.push(`%${subject}%`, `%${subject}%`);
    }
    const qbRows = all(`
      SELECT q.stem, q.options_json, q.answer_json, q.explanation, q.topic, t.title book_title
      FROM questions q
      JOIN textbooks t ON t.id=q.book_id
      WHERE ${where.join(' AND ')}
      ORDER BY RANDOM()
      LIMIT 300
    `, ...params);
    for (const q of qbRows) {
      try {
        const rawOpts = JSON.parse(q.options_json || '[]');
        const ans = JSON.parse(q.answer_json || '{}');
        const correctId = Array.isArray(ans.correct_option_ids) ? ans.correct_option_ids[0] : null;
        const answerIdx = rawOpts.findIndex((o) => o && o.id === correctId);
        const options = rawOpts.map((o) => (typeof o === 'string' ? o : o?.text)).filter(Boolean);
        if (q.stem && options.length >= 2 && answerIdx >= 0) {
          pushUnique({
            text: q.stem,
            options,
            answer: answerIdx,
            subject: q.book_title || q.topic || subject || 'عمومی',
            explanation: q.explanation || 'بر اساس مفاهیم کتاب درسی.'
          });
        }
      } catch {}
    }
  } catch {}

  // ۲) استخراج سوالات پایگاه داده از آزمون‌های موجود
  try {
    const dbExams = all('SELECT questions, subject, grade FROM exams WHERE questions IS NOT NULL');
    for (const e of dbExams) {
      if (grade && e.grade && e.grade !== grade) continue;
      if (subject && e.subject && e.subject !== subject && subject !== 'عمومی') continue;
      try {
        const qs = JSON.parse(e.questions);
        if (Array.isArray(qs)) {
          for (const q of qs) {
            if (q.text && Array.isArray(q.options) && q.options.length >= 2 && q.answer != null) {
              pushUnique({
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

  // ۳) افزودن سوالات برگزیده
  for (const q of CURATED_QUESTIONS) {
    if (!subject || subject === 'عمومی' || q.subject === subject) {
      pushUnique(q);
    }
  }

  // در صورتی که مبحث خاصی سوال نداشت، از کل استخر استفاده شود
  const candidatePool = pool.length >= count ? pool : (pool.length ? pool : CURATED_QUESTIONS);

  // ۴) حذف سوالات تکراری که دانش‌آموز قبلاً در خودسنجی دیده است
  const prevSeen = new Set();
  if (studentId) {
    try {
      const prevExams = all('SELECT questions_json FROM self_exams WHERE student_id=? ORDER BY id DESC LIMIT 30', studentId);
      for (const pe of prevExams) {
        try {
          for (const pq of JSON.parse(pe.questions_json || '[]')) {
            if (pq.text) prevSeen.add(String(pq.text).trim());
          }
        } catch {}
      }
    } catch {}
  }

  const unseen = candidatePool.filter((q) => !prevSeen.has(String(q.text || '').trim()));
  const seenFallback = candidatePool.filter((q) => prevSeen.has(String(q.text || '').trim()));
  const ordered = [...shuffle(unseen), ...shuffle(seenFallback)];

  const selected = ordered.slice(0, Math.min(count, ordered.length)).map((q, idx) => ({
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

  let pointsAwarded = 0;
  // شرط امتیاز فقط در صورتی است که حداقل نصف سؤالات پاسخ داده شده باشند
  if (answeredCount >= Math.ceil(total / 2)) {
    pointsAwarded = 3;
    if (percentage >= 80) pointsAwarded += 2;
  }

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
