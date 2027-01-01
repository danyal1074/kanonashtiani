import {ymd,addDays} from './util.js';
// تنظیمات قابل ویرایش امتیازهای مثبت، منفی، جریمه‌های خودکار و امتیاز رتبه‌های آزمون برپا
import { all, get, run, tx } from './db.js';
import { fail } from './util.js';

export const DEFAULT_POINT_RULES = {
  // امتیازهای مثبت (+)
  pomodoro: 2,
  manual_study_per_25: 2,
  manual_study_daily_cap: 0,
  assignment_default: 5,
  exam_max_percent_points: 10,
  exam_perfect_bonus: 5,
  learning_path_step: 3,
  game_math_rush: 3,
  game_story: 5,
  seminar_attendance: 10,
  teacher_multiplier: 2,

  // امتیاز رتبه‌های آزمون برپا (+)
  barpa_participation: 5,
  barpa_country_1_9: 100,
  barpa_country_10_50: 60,
  barpa_country_51_100: 40,
  barpa_country_101_300: 20,
  barpa_center_1: 50,
  barpa_center_2_3: 35,
  barpa_center_4_10: 20,

  // امتیازهای منفی (-) — همیشه به‌صورت عدد منفی یا صفر ذخیره می‌شوند
  class_absence: -5,
  exam_absence: -10,
  penalty_late_assignment: -5,
  penalty_low_study: -3,
  penalty_missed_plan: -10,
  penalty_unpaid_fee: -20,
  auto_penalties_enabled: process.env.ROSHD_ENABLE_PENALTIES === 'true',

  // هزینهٔ تبدیل امتیاز به کد تخفیف
  reward_discount10: 500,
  reward_discount15: 1000,
  reward_discount20: 2000,
};

export const POINT_RULE_SCHEMA = [
  {
    group: 'positive',
    title: 'امتیازهای مثبت فعالیت‌ها',
    subtitle: 'مقادیر زیر هنگام انجام فعالیت‌های روزانه به امتیاز دانش‌آموز اضافه می‌شوند.',
    items: [
      { key: 'assignment_default', label: 'امتیاز پیش‌فرض ارسال به‌موقع تکلیف', min: 0, max: 100, kind: 'pos', hint: 'مقدار پیش‌فرض هنگام ساخت تکلیف جدید' },
      { key: 'exam_max_percent_points', label: 'سقف امتیاز درصد آزمون آنلاین/تشریحی', min: 0, max: 100, kind: 'pos', hint: 'به‌تناسب درصد آزمون محاسبه می‌شود (مثلاً ۱۰ یعنی از ۰ تا ۱۰ امتیاز)' },
      { key: 'exam_perfect_bonus', label: 'پاداش نمرهٔ ۱۰۰٪ در آزمون', min: 0, max: 100, kind: 'pos', hint: 'علاوه بر امتیاز درصد آزمون برای نمرهٔ کامل' },
      { key: 'learning_path_step', label: 'انجام هر گام مسیر یادگیری', min: 0, max: 50, kind: 'pos', hint: 'یک بار برای هر گام تکمیل‌شده' },
      { key: 'game_math_rush', label: 'بازی «مسابقه ذهن سریع» (امتیاز ≥ ۵۰)', min: 0, max: 50, kind: 'pos', hint: 'حداکثر روزی یک بار' },
      { key: 'game_story', label: 'پایان داستان تعاملی «راز رصدخانه»', min: 0, max: 50, kind: 'pos', hint: 'یک بار پس از اتمام داستان' },
      { key: 'seminar_attendance', label: 'حضور والدین در همایش', min: 0, max: 100, kind: 'pos', hint: 'مقدار پیش‌فرض برای همایش‌های والدین' },
      { key: 'teacher_multiplier', label: 'ضریب امتیاز دستی معلم (مثبت و منفی)', min: 1, max: 10, kind: 'mult', hint: 'عدد واردشده توسط معلم در این ضریب ضرب می‌شود' },
    ],
  },
  {
    group: 'barpa',
    title: 'امتیاز آزمون برپا (کشوری و کانون)',
    subtitle: 'برای هر کارنامهٔ برپا، امتیاز شرکت + بالاترین رتبهٔ کشوری + بالاترین رتبهٔ پایه در کانون محاسبه و جمع می‌شود.',
    items: [
      { key: 'barpa_participation', label: 'امتیاز پایهٔ شرکت در آزمون برپا', min: 0, max: 100, kind: 'pos', hint: 'برای هر کارنامهٔ ثبت‌شده در آزمون برپا' },
      { key: 'barpa_country_1_9', label: 'پاداش رتبهٔ تک‌رقمی کشوری (۱ تا ۹)', min: 0, max: 500, kind: 'pos', hint: 'ویژهٔ رتبه‌های ۱ تا ۹ کشوری برپا' },
      { key: 'barpa_country_10_50', label: 'پاداش رتبهٔ کشوری ۱۰ تا ۵۰', min: 0, max: 500, kind: 'pos', hint: 'برای رتبه‌های ۱۰ تا ۵۰ کشوری' },
      { key: 'barpa_country_51_100', label: 'پاداش رتبهٔ کشوری ۵۱ تا ۱۰۰', min: 0, max: 500, kind: 'pos', hint: 'برای رتبه‌های ۵۱ تا ۱۰۰ کشوری' },
      { key: 'barpa_country_101_300', label: 'پاداش رتبهٔ کشوری ۱۰۱ تا ۳۰۰', min: 0, max: 500, kind: 'pos', hint: 'برای رتبه‌های ۱۰۱ تا ۳۰۰ کشوری' },
      { key: 'barpa_center_1', label: 'پاداش رتبهٔ اول پایه در کانون', min: 0, max: 500, kind: 'pos', hint: 'رتبهٔ ۱ پایه در کارنامهٔ برپا' },
      { key: 'barpa_center_2_3', label: 'پاداش رتبهٔ ۲ و ۳ پایه در کانون', min: 0, max: 500, kind: 'pos', hint: 'رتبه‌های دوم و سوم پایه در کانون' },
      { key: 'barpa_center_4_10', label: 'پاداش رتبهٔ ۴ تا ۱۰ پایه در کانون', min: 0, max: 500, kind: 'pos', hint: 'جزو ۱۰ نفر برتر پایه در کانون' },
    ],
  },
  {
    group: 'negative',
    title: 'امتیازهای منفی و جریمه‌ها',
    subtitle: 'اعداد زیر به‌صورت منفی از امتیاز دانش‌آموز کسر می‌شوند (عدد صفر یعنی بدون جریمه).',
    items: [
      { key: 'class_absence', label: 'غیبت بدون اطلاع در کلاس', min: -100, max: 0, kind: 'neg', hint: 'در صورت تغییر به حاضر یا موجه، امتیاز منفی حذف می‌شود' },
      { key: 'exam_absence', label: 'غیبت در آزمون کانون', min: -100, max: 0, kind: 'neg', hint: 'با شرکت در آزمون یا حذف غیبت، امتیاز منفی حذف می‌شود' },
      { key: 'penalty_late_assignment', label: 'جریمهٔ ارسال‌نکردن به‌موقع تکلیف (خودکار)', min: -100, max: 0, kind: 'neg', hint: 'فقط در صورت فعال بودن جریمه‌های خودکار اعمال می‌شود' },
      { key: 'penalty_low_study', label: 'جریمهٔ مطالعهٔ کمتر از حداقل روزانه (خودکار)', min: -100, max: 0, kind: 'neg', hint: 'برای ۳ روز گذشته به‌جز جمعه (در صورت فعال بودن)' },
      { key: 'penalty_missed_plan', label: 'جریمهٔ اجرا نکردن برنامه مطالعه هفتگی (خودکار)', min: -100, max: 0, kind: 'neg', hint: 'در صورت نرسیدن به هدف پومودوروی هفته قبل' },
      { key: 'penalty_unpaid_fee', label: 'جریمهٔ پرداخت نشدن حق عضویت پس از مهلت (خودکار)', min: -200, max: 0, kind: 'neg', hint: 'با ثبت پرداخت، جریمه به‌صورت خودکار حذف می‌شود' },
    ],
  },
  {
    group: 'rewards',
    title: 'تبدیل امتیاز به کد تخفیف',
    subtitle: 'میزان امتیازی که دانش‌آموز برای دریافت هر کد تخفیف خرج می‌کند.',
    items: [
      { key: 'reward_discount10', label: 'امتیاز لازم برای کد تخفیف ۱۰٪', min: 50, max: 10000, kind: 'pos', hint: 'با دریافت کد تخفیف از امتیاز دانش‌آموز کسر می‌شود' },
      { key: 'reward_discount15', label: 'امتیاز لازم برای کد تخفیف ۱۵٪', min: 50, max: 10000, kind: 'pos', hint: 'با دریافت کد تخفیف از امتیاز دانش‌آموز کسر می‌شود' },
      { key: 'reward_discount20', label: 'امتیاز لازم برای کد تخفیف ۲۰٪', min: 50, max: 10000, kind: 'pos', hint: 'با دریافت کد تخفیف از امتیاز دانش‌آموز کسر می‌شود' },
    ],
  },
];

let tableReady = false;
export function ensurePointRulesTable() {
  if (tableReady) return;
  run(`CREATE TABLE IF NOT EXISTS point_rules (
    center_id INTEGER PRIMARY KEY REFERENCES centers(id) ON DELETE CASCADE,
    rules_json TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  )`);
  tableReady = true;
}

const ALL_ITEMS = POINT_RULE_SCHEMA.flatMap((s) => s.items);
const ITEM_BY_KEY = Object.fromEntries(ALL_ITEMS.map((i) => [i.key, i]));

export function normalizePointRules(raw = {}) {
  const out = { ...DEFAULT_POINT_RULES };
  for (const item of ALL_ITEMS) {
    if (raw[item.key] === undefined || raw[item.key] === null || raw[item.key] === '') continue;
    let n = Math.round(Number(raw[item.key]));
    if (!Number.isFinite(n)) continue;
    if (item.kind === 'neg') n = -Math.abs(n);
    if (n < item.min) n = item.min;
    if (n > item.max) n = item.max;
    out[item.key] = n;
  }
  if (raw.auto_penalties_enabled !== undefined && raw.auto_penalties_enabled !== null) {
    out.auto_penalties_enabled = Boolean(raw.auto_penalties_enabled);
  }
  return out;
}

export function getStudentCenterId(studentId) {
  return get('SELECT center_id FROM users WHERE id=?', studentId)?.center_id || 1;
}

export function getPointRules(centerId = 1) {
  ensurePointRulesTable();
  const cid = Number(centerId) || 1;
  const row = get('SELECT rules_json, updated_at, updated_by FROM point_rules WHERE center_id=?', cid);
  if (!row) return { ...DEFAULT_POINT_RULES };
  try {
    return normalizePointRules(JSON.parse(row.rules_json || '{}'));
  } catch {
    return { ...DEFAULT_POINT_RULES };
  }
}

export function getPointRulesMeta(centerId = 1) {
  ensurePointRulesTable();
  const cid = Number(centerId) || 1;
  const row = get(`SELECT pr.updated_at, u.full_name updated_by_name
    FROM point_rules pr LEFT JOIN users u ON u.id=pr.updated_by WHERE pr.center_id=?`, cid);
  const rules = getPointRules(cid);
  const barpaStats = get(`SELECT COUNT(*) total_reports,
      SUM(CASE WHEN overall_rank_all BETWEEN 1 AND 9 THEN 1 ELSE 0 END) country_1_9,
      SUM(CASE WHEN overall_rank_all BETWEEN 10 AND 50 THEN 1 ELSE 0 END) country_10_50,
      SUM(CASE WHEN overall_rank_all BETWEEN 51 AND 100 THEN 1 ELSE 0 END) country_51_100,
      SUM(CASE WHEN overall_rank_all BETWEEN 101 AND 300 THEN 1 ELSE 0 END) country_101_300,
      SUM(CASE WHEN overall_rank_center = 1 THEN 1 ELSE 0 END) center_1,
      SUM(CASE WHEN overall_rank_center BETWEEN 2 AND 3 THEN 1 ELSE 0 END) center_2_3,
      SUM(CASE WHEN overall_rank_center BETWEEN 4 AND 10 THEN 1 ELSE 0 END) center_4_10
    FROM comprehensive_exam_reports WHERE center_id=?`, cid) || {};
  return {
    center_id: cid,
    rules,
    defaults: DEFAULT_POINT_RULES,
    schema: POINT_RULE_SCHEMA,
    updated_at: row?.updated_at || null,
    updated_by_name: row?.updated_by_name || null,
    barpa_stats: barpaStats,
  };
}

function ensureStudyHistory() {
  run('CREATE TABLE IF NOT EXISTS study_rule_history(center_id INTEGER, effective_date TEXT, unit INTEGER NOT NULL, cap INTEGER NOT NULL, PRIMARY KEY(center_id,effective_date))');
}
export function manualRulesForDate(cid,date) {
  if(date >= "2026-12-31") return {unit:2,cap:Infinity};
  ensureStudyHistory();
  const row=get('SELECT unit,cap FROM study_rule_history WHERE center_id=? AND effective_date<=? ORDER BY effective_date DESC LIMIT 1',cid,date);
  if(row) return row;
  const rules=getPointRules(cid);
  return {unit:2,cap:20};
}
export function savePointRules(centerId, input, updatedBy = null) {
  ensurePointRulesTable();
  const cid = Number(centerId) || 1;
  if (!get('SELECT id FROM centers WHERE id=?', cid)) fail(404, 'کانون یافت نشد');
  const current = getPointRules(cid);
  const merged = normalizePointRules({ ...current, ...(input || {}) });
  run('SAVEPOINT save_rules');
  try {
    ensureStudyHistory();
    run('INSERT OR IGNORE INTO study_rule_history VALUES(?,?,?,?)',cid,'0001-01-01',current.manual_study_per_25,current.manual_study_daily_cap);
    run('INSERT OR REPLACE INTO study_rule_history VALUES(?,?,?,?)',cid,addDays(ymd(),1),merged.manual_study_per_25,merged.manual_study_daily_cap);
  run(`INSERT INTO point_rules (center_id, rules_json, updated_at, updated_by)
    VALUES (?, ?, datetime('now'), ?)
    ON CONFLICT(center_id) DO UPDATE SET rules_json=excluded.rules_json, updated_at=datetime('now'), updated_by=excluded.updated_by`,
  cid, JSON.stringify(merged), updatedBy);
    run('RELEASE save_rules');
    return merged;
  } catch(e) {run('ROLLBACK TO save_rules');run('RELEASE save_rules');throw e;}
}

export function calculateBarpaPoints(report, rules) {
  const r = rules || DEFAULT_POINT_RULES;
  const participation = Math.max(0, Number(r.barpa_participation) || 0);
  const rankAll = Number(report?.overall_rank_all) || 0;
  const rankCenter = Number(report?.overall_rank_center) || 0;

  let countryBonus = 0;
  let countryLabel = '';
  if (rankAll >= 1 && rankAll <= 9) { countryBonus = Math.max(0, Number(r.barpa_country_1_9) || 0); countryLabel = `رتبه ${rankAll} کشوری`; }
  else if (rankAll >= 10 && rankAll <= 50) { countryBonus = Math.max(0, Number(r.barpa_country_10_50) || 0); countryLabel = `رتبه ${rankAll} کشوری`; }
  else if (rankAll >= 51 && rankAll <= 100) { countryBonus = Math.max(0, Number(r.barpa_country_51_100) || 0); countryLabel = `رتبه ${rankAll} کشوری`; }
  else if (rankAll >= 101 && rankAll <= 300) { countryBonus = Math.max(0, Number(r.barpa_country_101_300) || 0); countryLabel = `رتبه ${rankAll} کشوری`; }

  let centerBonus = 0;
  let centerLabel = '';
  if (rankCenter === 1) { centerBonus = Math.max(0, Number(r.barpa_center_1) || 0); centerLabel = 'رتبه ۱ پایه در کانون'; }
  else if (rankCenter >= 2 && rankCenter <= 3) { centerBonus = Math.max(0, Number(r.barpa_center_2_3) || 0); centerLabel = `رتبه ${rankCenter} پایه در کانون`; }
  else if (rankCenter >= 4 && rankCenter <= 10) { centerBonus = Math.max(0, Number(r.barpa_center_4_10) || 0); centerLabel = `رتبه ${rankCenter} پایه در کانون`; }

  const total = participation + countryBonus + centerBonus;
  const parts = [];
  if (countryBonus > 0) parts.push(`${countryLabel} (+${countryBonus})`);
  if (centerBonus > 0) parts.push(`${centerLabel} (+${centerBonus})`);
  if (participation > 0) parts.push(`شرکت در آزمون (+${participation})`);
  const title = report?.exam_title || report?.exam_id || 'برپا';
  const reason = `آزمون برپا «${title}»${parts.length ? ' — ' + parts.join('، ') : ''}`;
  return { total, participation, countryBonus, centerBonus, reason };
}

export function awardBarpaReportPoints(centerId, examId, studentId) {
  const report = get(`SELECT id, center_id, exam_id, exam_title, student_id, overall_rank_all, overall_rank_center
    FROM comprehensive_exam_reports WHERE center_id=? AND exam_id=? AND student_id=?`, centerId, examId, studentId);
  const ref = `barpa:${examId}`;
  if (!report) {
    run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, ref);
    return { total: 0 };
  }
  const rules = getPointRules(centerId);
  const calc = calculateBarpaPoints(report, rules);
  const prev = get('SELECT id FROM points WHERE student_id=? AND ref=?', studentId, ref);
  if (calc.total <= 0) {
    if (prev) run('DELETE FROM points WHERE id=?', prev.id);
  } else if (prev) {
    run('UPDATE points SET amount=?, category=?, reason=? WHERE id=?', calc.total, 'آزمون برپا', calc.reason, prev.id);
  } else {
    run('INSERT INTO points (student_id, amount, category, reason, ref) VALUES (?,?,?,?,?)',
      studentId, calc.total, 'آزمون برپا', calc.reason, ref);
  }
  return calc;
}

export function removeBarpaPoints(examId, studentId = null) {
  const ref = `barpa:${examId}`;
  if (studentId) {
    run('DELETE FROM points WHERE student_id=? AND ref=?', studentId, ref);
  } else {
    run('DELETE FROM points WHERE ref=?', ref);
  }
}

export function syncAllBarpaPoints(centerId) {
  const cid = Number(centerId) || 1;
  const rules = getPointRules(cid);
  const reports = all(`SELECT r.id, r.center_id, r.exam_id, r.exam_title, r.student_id, r.student_name, r.overall_rank_all, r.overall_rank_center
    FROM comprehensive_exam_reports r WHERE r.center_id=?`, cid);
  let awardedCount = 0;
  let totalPoints = 0;
  const top = [];
  tx(() => {
    for (const rep of reports) {
      const ref = `barpa:${rep.exam_id}`;
      const calc = calculateBarpaPoints(rep, rules);
      const prev = get('SELECT id FROM points WHERE student_id=? AND ref=?', rep.student_id, ref);
      if (calc.total <= 0) {
        if (prev) run('DELETE FROM points WHERE id=?', prev.id);
      } else {
        awardedCount++;
        totalPoints += calc.total;
        if (prev) {
          run('UPDATE points SET amount=?, category=?, reason=? WHERE id=?', calc.total, 'آزمون برپا', calc.reason, prev.id);
        } else {
          run('INSERT INTO points (student_id, amount, category, reason, ref) VALUES (?,?,?,?,?)',
            rep.student_id, calc.total, 'آزمون برپا', calc.reason, ref);
        }
        top.push({
          student_name: rep.student_name,
          exam_title: rep.exam_title,
          rank_all: rep.overall_rank_all,
          rank_center: rep.overall_rank_center,
          points: calc.total,
        });
      }
    }
  });
  top.sort((a, b) => b.points - a.points);
  return { reports: reports.length, awarded_count: awardedCount, total_points: totalPoints, top_awards: top.slice(0, 10) };
}
