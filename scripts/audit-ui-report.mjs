import { readFileSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'docs/audit/12-ui-browser-matrix.md';
const root = 'scratch/ui-audit';
const phases = [
  ['پیش از اصلاح', ['baseline', 'student-base', 'public-base', 'details-base', 'studio-base', 'books-base', 'looks-base', 'charts-base', 'grades-base']],
  ['پس از اصلاح', ['verified', 'student-final', 'public-final', 'details-final', 'studio-final', 'books-final', 'looks-final', 'charts-final', 'grades-final']],
];
const widths = [1440, 768, 390];
const evidence = new Map();
const out = [
  '# ماتریس آزمون مرورگر رشد نخبه',
  '',
  'امتیاز هر اجرا از چهار مشاهدهٔ مستقل می‌آید. بارگذاری صفحهٔ خواسته‌شده، جهت راست‌به‌چپ، نبود سرریز افقی بیشتر از ۲ پیکسل و وجود نام برای کنترل‌های شناسایی‌شده هر کدام ۲۵ امتیاز دارند. علامت «—» به معنی نبود شاهد معتبر است. مسیر آزمونی که منتظر تأیید شروع است در جدول امتیاز نمی‌گیرد و جداگانه در آزمون گردش‌کار ثبت می‌شود.',
  '',
  'این امتیاز یک شاخص محدود برای مشاهدهٔ مرورگر است. دسترس‌پذیری کامل، کنتراست، کیفیت بصری، کارایی، تعامل و تناسب با سن فقط با این چهار مشاهده ارزیابی نمی‌شوند.',
  '',
  '| نقش | صفحه | ۱۴۴۰ قبل ← بعد | ۷۶۸ قبل ← بعد | ۳۹۰ قبل ← بعد |',
  '| --- | --- | --- | --- | --- |',
];
const metrics = [];
const flows = new Map();
const missing = [];
const descriptions = {
  'Admin login is identified': 'عنوان ورود مدیر سامانه مشخص است',
  'Return from admin login restores role focus': 'بازگشت از ورود مدیر، فوکوس را به نقش قبلی برمی‌گرداند',
  'Student can sign in from the public form': 'ورود دانش‌آموز از فرم عمومی',
  'Closing manager dialog restores trigger focus': 'بازگشت فوکوس پس از بستن پنجرهٔ افزودن مدیر',
  'Keyboard shortcut reaches main content': 'پرش به محتوای اصلی با صفحه‌کلید',
  'Adding a study plan row focuses its subject': 'فوکوس نام درس پس از افزودن ردیف برنامه',
  'Teacher can save the updated study plan': 'ذخیرهٔ برنامهٔ پومودورو توسط معلم',
  'student-elementary: Manual next cancels queued advance': 'لغو حرکت خودکار با دکمهٔ بعدی در آزمون دبستان',
  'student-secondary: Manual next cancels queued advance': 'لغو حرکت خودکار با دکمهٔ بعدی در آزمون متوسطه',
  'student-elementary: Student can submit the exam and open the report': 'ارسال آزمون و نمایش کارنامه در دبستان',
  'student-secondary: Student can submit the exam and open the report': 'ارسال آزمون و نمایش کارنامه در متوسطه',
  'Product opens by keyboard and is added to the guest cart': 'باز کردن محصول با صفحه‌کلید و افزودن به سبد مهمان',
  'manager: Changing the studio book shows the selected state': 'نمایش کتاب انتخاب‌شده در استودیوی مدیر',
  'manager: The answer sheet print dialog opens': 'باز شدن پیش‌نمایش چاپ پاسخ‌برگ استودیوی مدیر',
  'teacher: Changing the studio book shows the selected state': 'نمایش کتاب انتخاب‌شده در استودیوی معلم',
  'teacher: The answer sheet print dialog opens': 'باز شدن پیش‌نمایش چاپ پاسخ‌برگ استودیوی معلم',
  'manager-classic: Appearance can be switched from account settings': 'تغییر ظاهر کلاسیک مدیر به مینیمال',
  'teacher-minimal: Appearance can be switched from account settings': 'تغییر ظاهر مینیمال معلم به کلاسیک',
  'teacher: Chart data opens as a table with the keyboard': 'نمایش جدول گزارش تکالیف معلم با صفحه‌کلید',
  'student-secondary: Chart data opens as a table with the keyboard': 'نمایش جدول روند تحصیلی دانش‌آموز با صفحه‌کلید',
  'Teacher counselor tab renders: dashboard': 'تب داشبورد مشاورهٔ معلم',
  'Teacher counselor tab renders: studentsView': 'تب دانش‌آموزان در مشاورهٔ معلم',
  'Teacher counselor tab renders: studyView': 'تب مطالعه در مشاورهٔ معلم',
  'Teacher counselor tab renders: plansView': 'تب برنامهٔ مطالعاتی در مشاورهٔ معلم',
  'Teacher counselor tab renders: sessionsView': 'تب جلسات در مشاورهٔ معلم',
  'Teacher counselor tab renders: reportsView': 'تب گزارش‌ها در مشاورهٔ معلم',
};
for (const [phase, runs] of phases) {
  const findings = new Map();
  let errors = 0;
  for (const run of runs) {
    const result = JSON.parse(readFileSync(`${root}/${run}/results.json`, 'utf8'));
    errors += result.issues.length;
    for (const check of result.checks) flows.set(`${phase}|${check.name}`, { phase, ...check });
    if (run === runs[0]) {
      for (const entry of result.missingRoutes) missing.push({ phase, ...entry });
    }
    for (const row of result.rows) {
      const key = `${row.name}|${row.route}`;
      findings.set(`${key}|${row.width}`, row);
    }
  }
  for (const row of findings.values()) {
    const key = `${row.name}|${row.route}`;
    if (!evidence.has(key)) evidence.set(key, new Map());
    evidence.get(key).set(`${phase}|${row.width}`, row);
  }
  const counselorRun = phase === phases[0][0] ? 'teacher-counselor-base' : 'teacher-counselor-final';
  const counselor = JSON.parse(readFileSync(`${root}/${counselorRun}/results.json`, 'utf8'));
  for (const check of counselor.checks) flows.set(`${phase}|${check.name}`, { phase, ...check });
  errors += counselor.issues.length;
  metrics.push({ phase, size: findings.size, errors });
}

const score = (row) => {
  if (!row || (!row.rendered && /^\/exam\/\d+$/.test(row.route))) return '—';
  return 25 * [
    row.rendered && !row.failed && row.actual === row.route,
    row.dir === 'rtl',
    row.overflow <= 2,
    row.unlabeled === 0,
  ].filter(Boolean).length;
};
for (const [key, records] of [...evidence.entries()].sort()) {
  const [role, route] = key.split('|');
  const scores = widths.map(width => phases.map(([phase]) => score(records.get(`${phase}|${width}`))).join(' ← '));
  out.push(`| ${role} | \`${route}\` | ${scores.join(' | ')} |`);
}
out.push('', '## اجراها', '');
for (const m of metrics) out.push(`- ${m.phase}، ${m.size} مشاهدهٔ یکتا و ${m.errors} خطای جاوااسکریپت ثبت‌شده.`);
out.push('', '## گردش‌کارهای صریح مرورگر', '', '| مرحله | آزمایش | نتیجه |', '| --- | --- | --- |');
for (const flow of flows.values()) out.push(`| ${flow.phase} | ${descriptions[flow.name] || flow.name} | ${flow.passed ? 'پاس شد' : 'پاس نشد'} |`);
out.push('', '## الگوهای بدون نمونه در اجرای کامل', '');
let missingCount = 0;
for (const entry of missing) {
  const pattern = new RegExp('^' + entry.route.replace(/:\w+/g, '[^/]+') + '$');
  const covered = [...evidence].some(([key, records]) => {
    const [role, route] = key.split('|');
    return role === entry.name && pattern.test(route) && widths.some(width => records.has(`${entry.phase}|${width}`));
  });
  if (!covered) {
    missingCount++;
    out.push(`- ${entry.phase}، ${entry.name}، \`${entry.route}\``);
  }
}
if (!missingCount) out.push('برای هر الگوی مسیر در نقش‌های ممیزی‌شده، نمونه‌ای در اجرای اصلی یا اجراهای تکمیلی ثبت شد.');
out.push('', 'دادهٔ خام، تصاویر و جزئیات هر مشاهده در `scratch/ui-audit` ثبت شده‌اند.', '');
writeFileSync(target, out.join('\n'));
