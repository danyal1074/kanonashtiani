// صفحه‌های قابلیت‌های تکمیلی کانون: خودسنجی، نقشه راه، مشاور، استودیوی طرح آزمون چاپی، نمرات مستمر، فاکتورها، کارنامه برپا،
// لاگ حضور و غیاب و صندوق پیامک. فقط رابط کاربری؛ منطق و دسترسی‌ها سمت سرور است.
import { api, post, del, esc, fa, num, money, pct, $, $$, on, toast, busy, modal, confirmBox, setHead, empty, loading, jdate, jdatetime, icon, progress, gradeName, fileToData, dateField, readDate, tehranIso, ymdOf, barChart } from './core.js';
import { sproutArt } from './icons.js';

const dt = (s) => (s ? jdatetime(/^\d+(\.\d+)?$/.test(String(s)) ? new Date(Number(s)).toISOString() : String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z') : '—');
const tabs = (items, cur) => `<div class="seg" style="margin-bottom:16px" role="tablist">${items.map(([k, l]) => `<button role="tab" aria-selected="${k === cur}" data-tab="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const nv = (v) => (v == null || v === '' ? '—' : num(v));
const pv = (v) => (v == null || v === '' ? '—' : pct(v));
const score20 = (v) => fa(Number(v).toLocaleString('en', { maximumFractionDigits: 2 })).replace('.', '٫');
const INV = { settled: ['تسویه‌شده', 'green'], partially_paid: ['پرداخت ناقص', 'orange'], unpaid: ['پرداخت‌نشده', 'red'] };
INV.paid = INV.settled; INV.partial = INV.partially_paid; INV.issued = INV.unpaid;
const invBadge = (st) => { const [l, c] = INV[st] || [st || '—', '']; return `<span class="badge ${c}">${esc(l)}</span>`; };
// تصویر صفحه کتاب هوش؛ سرور فقط به معلم و مدیر همان کانون می‌دهد
const bookPageUrl = (bookId, page) => `/api/exam-books/${encodeURIComponent(bookId)}/pages/${Number(page)}`;
const FEE_TYPES = { tuition: 'شهریه', membership: 'حق عضویت', camp: 'اردو', book: 'کتاب', buffet: 'بوفه (خرید نسیه)' };

// ---------- جدول‌های مشترک (دانش‌آموز، ولی، مدیر) ----------
export const scoresTable = (rows, { teacher = true, student = false } = {}) => rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>${student ? '<th>دانش‌آموز</th>' : ''}<th>درس</th><th>عنوان</th><th>نمره از ۲۰</th>${teacher ? '<th>معلم</th>' : ''}<th>تاریخ</th></tr></thead><tbody>${rows.map((m) => `<tr>${student ? `<td>${esc(m.student_name)}</td>` : ''}<td>${esc(m.subject)}</td><td>${esc(m.title)}</td><td><b class="${m.score < 10 ? 'red-t' : ''}">${score20(m.score)}</b></td>${teacher ? `<td>${esc(m.teacher_name || '')}</td>` : ''}<td class="tiny muted">${dt(m.created_at)}</td></tr>`).join('')}</tbody></table></div>` : empty('inbox', 'نمره‌ای ثبت نشده');
export const invoicesTable = (rows, { student = false, pay = false } = {}) => rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>${student ? '<th>دانش‌آموز</th>' : ''}<th>نوع</th><th>دوره</th><th>مبلغ</th><th>پرداخت‌شده</th><th>مانده</th><th>وضعیت</th>${pay ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((i) => `<tr>${student ? `<td>${esc(i.full_name)}</td>` : ''}<td>${esc(FEE_TYPES[i.fee_type] || i.fee_type)}</td><td>${esc(i.period)}</td><td>${money(i.amount)}</td><td>${money(i.paid)}</td><td><b>${money(i.remaining)}</b></td><td>${invBadge(i.status)}</td>${pay ? `<td>${i.remaining > 0 ? `<button class="btn sm" data-payinv="${i.id}" data-rem="${i.remaining}">پرداخت</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : empty('receipt', 'فاکتوری صادر نشده');
export function barpaList(rows, { student = false, nameAsTitle = false } = {}) {
  if (!rows.length) return empty('trophy', 'کارنامه‌ای صادر نشده');
  return `<div class="list">${rows.map((r) => {
    const name = r.student_name?.trim();
    const title = nameAsTitle ? (name || (r.candidate_code ? `داوطلب ${fa(r.candidate_code)}` : 'نام دانش‌آموز ثبت نشده')) : r.exam_title;
    return `<a class="list-item" href="#/barpa/${r.id}">
      <span class="ib sun">${icon('trophy', { size: 18 })}</span>
      <div class="grow"><b>${esc(title)}</b>
        ${nameAsTitle ? `<div class="small">${esc(r.exam_title)}</div>` : ''}
        <div class="tiny muted">${student ? `${esc(r.student_name || '')} · ` : ''}تراز ${nv(r.overall_traz)} · رتبه کانون ${nv(r.overall_rank_center)} · رتبه کشوری ${nv(r.overall_rank_all)}</div>
      </div>
      <span class="badge green">${pv(r.overall_percentage)}</span>
    </a>`;
  }).join('')}</div>`;
}

const shortExamTitle = (t, idx) => {
  const s = String(t || `آزمون ${fa(idx + 1)}`).replace(/^آزمون\s*(جامع)?\s*/i, '').trim();
  return s.length > 14 ? `${s.slice(0, 14)}…` : (s || `آزمون ${fa(idx + 1)}`);
};

export function singleBarpaAnalysisHtml(r) {
  if (!r) return '';
  const pctVal = Math.round(Number(r.overall_percentage ?? 0) * 10) / 10;
  const trazVal = Math.round(Number(r.overall_traz ?? 0));
  const correct = Number(r.overall_correct ?? 0);
  const wrong = Number(r.overall_wrong ?? 0);
  const blank = Number(r.overall_unanswered ?? 0);
  const totalQ = Number(r.total_questions || (correct + wrong + blank));
  const answered = correct + wrong;
  const accuracy = answered ? Math.round((correct / answered) * 100) : 0;
  const coverage = totalQ ? Math.round((answered / totalQ) * 100) : 0;
  const rawPct = totalQ ? Math.round((correct / totalQ) * 1000) / 10 : pctVal;
  const negLossPct = totalQ ? Math.round(((wrong / 3) / totalQ) * 1000) / 10 : 0;

  const subjects = (r.subjects || []).map((s) => {
    const c = Number(s.correct ?? 0), w = Number(s.wrong ?? 0), b = Number(s.unanswered ?? s.blank ?? 0);
    const tot = Number(s.total || (c + w + b));
    const ans = c + w;
    return {
      name: (s.name || s.subject || 'درس').trim(),
      pct: Math.round(Number(s.percentage ?? s.percent ?? 0) * 10) / 10,
      traz: Math.round(Number(s.traz ?? 0)),
      correct: c, wrong: w, blank: b, total: tot,
      acc: ans ? Math.round((c / ans) * 100) : 0,
    };
  });
  const sorted = [...subjects].sort((a, b) => b.pct - a.pct || b.traz - a.traz);
  const bestSub = sorted[0];
  const weakSub = sorted.length > 1 ? sorted[sorted.length - 1] : null;

  const strongSubs = sorted.filter((s) => s.pct >= 65 || s.traz >= 6300);
  const midSubs = sorted.filter((s) => !strongSubs.includes(s) && s.pct >= 40);
  const lowSubs = sorted.filter((s) => s.pct < 40);

  const cats = (r.categories || []).map((c) => ({
    name: (c.name || c.title || c.category || '').trim(),
    pct: Math.round(Number(c.percentage ?? c.percent ?? 0) * 10) / 10,
    traz: Math.round(Number(c.traz ?? 0)),
  })).filter((c) => c.name).sort((a, b) => b.pct - a.pct);

  const levelBadge = trazVal >= 6800 || pctVal >= 80
    ? ['عملکرد ممتاز و برتر', 'green']
    : trazVal >= 6000 || pctVal >= 62
      ? ['عملکرد خوب و رقابتی', 'blue']
      : trazVal >= 5200 || pctVal >= 45
        ? ['در حال رشد و متعادل', 'orange']
        : ['نیازمند تثبیت مباحث پایه', 'red'];

  const subDiagnose = (s) => {
    if (s.wrong > s.correct && s.wrong >= 3) return 'غلط بالا (تله شک‌دار)';
    if (s.total && s.blank > s.total * 0.45) return 'نزده بالا (نیاز به سرعت)';
    if (s.pct >= 70) return 'تسلط بالا';
    if (s.pct >= 45) return 'نزدیک به جهش';
    return 'مرور مفاهیم پایه';
  };

  const hasSubTraz = subjects.some((s) => s.traz > 0);
  const nextTargetTraz = trazVal ? Math.min(8500, trazVal + (trazVal < 6000 ? 450 : 300)) : 0;

  return `
    <section class="card" style="margin-bottom:16px;border:1px solid #bfe3dc;background:linear-gradient(180deg,#f2fbf8 0%,#ffffff 100%)">
      <div class="row between wrap" style="gap:10px;margin-bottom:14px">
        <div>
          <div class="card-title" style="margin:0;color:#0b6b70">${icon('sparkles', { size: 19 })} تحلیل جامع و تخصصی این کارنامه</div>
          <div class="tiny muted">بررسی دقیق تراز، دقت تست‌زنی، تأثیر نمره منفی، وضعیت درس‌ها و برنامه اقدام بعدی</div>
        </div>
        <span class="badge ${levelBadge[1]}">${levelBadge[0]}</span>
      </div>

      <div class="grid c4" style="margin-bottom:14px">
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">تراز کل آزمون</div><b style="font-size:20px;color:#0b6b70">${nv(trazVal)}</b><div class="tiny muted">${r.overall_rank_center ? `رتبه ${nv(r.overall_rank_center)} کانون` : pv(pctVal)}</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">دقت پاسخ‌گویی</div><b style="font-size:20px;color:${accuracy >= 75 ? '#059669' : accuracy >= 55 ? '#d97706' : '#dc2626'}">${fa(accuracy)}٪</b><div class="tiny muted">${nv(correct)} درست از ${nv(answered)} پاسخ</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">پوشش سؤالات</div><b style="font-size:20px;color:#2563eb">${fa(coverage)}٪</b><div class="tiny muted">${nv(blank)} سؤال نزده از ${nv(totalQ)}</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">اثر نمره منفی</div><b style="font-size:20px;color:${negLossPct > 5 ? '#dc2626' : '#475569'}">-${fa(negLossPct)}٪</b><div class="tiny muted">بدون منفی: ${pv(rawPct)}</div></div>
      </div>

      ${subjects.length ? `
        <div class="grid c3" style="margin-bottom:14px">
          <div class="card flat" style="padding:12px;border-top:3px solid #059669">
            <div class="small bold" style="color:#065f46;margin-bottom:6px">نقاط قوت پایدار (${fa(strongSubs.length)})</div>
            ${strongSubs.length ? strongSubs.map((s) => `<div class="row between tiny" style="padding:3px 0"><b>${esc(s.name)}</b><span>${pv(s.pct)}${s.traz ? ` · تراز ${nv(s.traz)}` : ''}</span></div>`).join('') : '<div class="tiny muted">هنوز درسی به سطح ۶۵٪ نرسیده است</div>'}
          </div>
          <div class="card flat" style="padding:12px;border-top:3px solid #2563eb">
            <div class="small bold" style="color:#1e40af;margin-bottom:6px">قابل جهش سریع (${fa(midSubs.length)})</div>
            ${midSubs.length ? midSubs.map((s) => `<div class="row between tiny" style="padding:3px 0"><b>${esc(s.name)}</b><span>${pv(s.pct)} · ${subDiagnose(s)}</span></div>`).join('') : '<div class="tiny muted">موردی در بازه ۴۰ تا ۶۵٪ نیست</div>'}
          </div>
          <div class="card flat" style="padding:12px;border-top:3px solid #d97706">
            <div class="small bold" style="color:#92400e;margin-bottom:6px">نیازمند تثبیت پایه (${fa(lowSubs.length)})</div>
            ${lowSubs.length ? lowSubs.map((s) => `<div class="row between tiny" style="padding:3px 0"><b>${esc(s.name)}</b><span>${pv(s.pct)} · ${subDiagnose(s)}</span></div>`).join('') : '<div class="tiny muted">عالی! هیچ درسی زیر ۴۰٪ نیست</div>'}
          </div>
        </div>
      ` : ''}

      ${subjects.length >= 2 ? `
        <div class="grid ${hasSubTraz ? 'c2' : ''}" style="margin-bottom:14px">
          <div class="card flat" style="padding:12px">
            <div class="small bold" style="margin-bottom:6px">نمودار درصد دروس این آزمون</div>
            ${barChart(subjects.map((s) => ({ label: s.name.length > 10 ? s.name.slice(0, 10) + '…' : s.name, values: [Math.max(0, Math.round(s.pct))] })), [{ name: 'درصد پاسخ‌گویی', color: '#0b6b70' }], { height: 185, fmt: (v) => `${fa(Math.round(v))}٪` })}
          </div>
          ${hasSubTraz ? `<div class="card flat" style="padding:12px">
            <div class="small bold" style="margin-bottom:6px">نمودار تراز دروس این آزمون</div>
            ${barChart(subjects.map((s) => ({ label: s.name.length > 10 ? s.name.slice(0, 10) + '…' : s.name, values: [Math.max(0, Math.round(s.traz))] })), [{ name: 'تراز درس', color: '#2563eb' }], { height: 185, fmt: (v) => fa(Math.round(v)) })}
          </div>` : ''}
        </div>
      ` : ''}

      <div class="card flat" style="padding:14px;background:#ffffff">
        <div class="small bold" style="margin-bottom:6px;color:#0b6b70">تحلیل راهبردی و نقشه اقدام آزمون بعدی</div>
        <ul style="margin:0;padding-inline-start:20px;line-height:2;font-size:13.5px;color:#1e293b">
          ${bestSub ? `<li><b>موتور تراز شما:</b> درس <b>«${esc(bestSub.name)}»</b> با ${pv(bestSub.pct)}${bestSub.traz ? ` (تراز ${nv(bestSub.traz)})` : ''} قوی‌ترین درس این آزمون بوده؛ حفظ این سطح با مرور هفتگی ضروری است.</li>` : ''}
          ${weakSub ? `<li><b>اولویت اول جبران:</b> درس <b>«${esc(weakSub.name)}»</b> با ${pv(weakSub.pct)} (${subDiagnose(weakSub)}) بیشترین ظرفیت افزایش تراز را دارد.</li>` : ''}
          <li><b>مدیریت نمره منفی و زمان:</b> با حذف گزینه‌های شک‌دار، درصد خالص شما می‌تواند تا <b>${pv(rawPct)}</b> افزایش یابد.${blank > totalQ * 0.35 ? ` همچنین ${nv(blank)} سؤال نزده نشان‌دهنده نیاز به تست‌زنی زمان‌دار است.` : ''}</li>
          ${cats.length >= 2 ? `<li><b>تحلیل حیطه‌ها:</b> بهترین عملکرد در حیطه <b>«${esc(cats[0].name)}»</b> (${pv(cats[0].pct)}) و کمترین امتیاز در <b>«${esc(cats[cats.length - 1].name)}»</b> (${pv(cats[cats.length - 1].pct)}) ثبت شده است.</li>` : ''}
          ${nextTargetTraz ? `<li><b>هدف‌گذاری پیشنهادی آزمون بعد:</b> رسیدن به تراز <b>${fa(nextTargetTraz)}</b> از طریق تحلیل غلط‌های همین کارنامه و تمرین مبحثی در <a href="#/exam-center" style="color:#0b6b70;font-weight:700">مرکز آزمون</a> و <a href="#/hoosh-studio" style="color:#0b6b70;font-weight:700">استودیوی هوش</a>.</li>` : ''}
        </ul>
      </div>
    </section>`;
}

function buildPairwiseCompareTable(a, b) {
  if (!a || !b) return '';
  const mapA = new Map((a.subjects || []).map((s) => [(s.name || s.subject || '').trim(), s]));
  const mapB = new Map((b.subjects || []).map((s) => [(s.name || s.subject || '').trim(), s]));
  const names = [...new Set([...mapA.keys(), ...mapB.keys()])].filter(Boolean);
  const dTraz = Math.round(Number(b.overall_traz || 0) - Number(a.overall_traz || 0));
  const dPct = Math.round((Number(b.overall_percentage || 0) - Number(a.overall_percentage || 0)) * 10) / 10;
  const sgnF = (v, u = '') => `<b style="color:${v > 0 ? '#059669' : v < 0 ? '#dc2626' : '#64748b'}">${v > 0 ? '+' : ''}${fa(v)}${u}</b>`;

  return `
    <div class="row between wrap" style="gap:8px;margin:10px 0">
      <div class="tiny muted">مقایسه کلی: تراز ${sgnF(dTraz)} · درصد کل ${sgnF(dPct, '٪')}</div>
    </div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>درس</th><th>${esc(shortExamTitle(a.exam_title, 0))}</th><th>${esc(shortExamTitle(b.exam_title, 1))}</th><th>تغییر درصد</th><th>تغییر تراز</th></tr></thead>
      <tbody>${names.map((nm) => {
        const sa = mapA.get(nm), sb = mapB.get(nm);
        const pa = sa ? Math.round(Number(sa.percentage ?? sa.percent ?? 0) * 10) / 10 : null;
        const pb = sb ? Math.round(Number(sb.percentage ?? sb.percent ?? 0) * 10) / 10 : null;
        const dp = pa != null && pb != null ? Math.round((pb - pa) * 10) / 10 : null;
        const dtz = sa?.traz != null && sb?.traz != null ? Math.round(Number(sb.traz) - Number(sa.traz)) : null;
        return `<tr><td><b>${esc(nm)}</b></td><td>${pa != null ? pv(pa) : '—'}</td><td>${pb != null ? pv(pb) : '—'}</td><td>${dp != null ? sgnF(dp, '٪') : '—'}</td><td>${dtz != null ? sgnF(dtz) : '—'}</td></tr>`;
      }).join('')}</tbody>
    </table></div>`;
}

const barpaReportStore = new Map();
if (typeof document !== 'undefined' && !window.__barpaCmpBound) {
  window.__barpaCmpBound = true;
  document.addEventListener('change', (e) => {
    const sel = e.target?.closest?.('[data-barpa-cmp]');
    if (!sel) return;
    const wrap = sel.closest('[data-barpa-cmp-box]');
    if (!wrap) return;
    const idA = wrap.querySelector('[data-barpa-cmp="a"]')?.value;
    const idB = wrap.querySelector('[data-barpa-cmp="b"]')?.value;
    const out = wrap.querySelector('[data-barpa-cmp-out]');
    if (out && idA && idB) out.innerHTML = buildPairwiseCompareTable(barpaReportStore.get(String(idA)), barpaReportStore.get(String(idB)));
  });
}

export function barpaComparisonHtml(reports) {
  if (!Array.isArray(reports) || !reports.length) return '';
  if (reports.length === 1) {
    return singleBarpaAnalysisHtml(reports[0]);
  }
  const chrono = [...reports].sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
  for (const r of chrono) barpaReportStore.set(String(r.id), r);

  const n = chrono.length;
  const first = chrono[0];
  const prev = chrono[n - 2];
  const last = chrono[n - 1];
  const avgTraz = Math.round(chrono.reduce((s, r) => s + Number(r.overall_traz || 0), 0) / n);
  const avgPct = Math.round((chrono.reduce((s, r) => s + Number(r.overall_percentage || 0), 0) / n) * 10) / 10;
  const trazList = chrono.map((r) => Number(r.overall_traz || 0));
  const maxTraz = Math.max(...trazList);
  const minTraz = Math.min(...trazList);
  const bestExam = chrono.find((r) => Number(r.overall_traz || 0) === maxTraz) || last;
  const deltaTrazFirst = Number(last.overall_traz || 0) - Number(first.overall_traz || 0);
  const deltaPctFirst = Math.round((Number(last.overall_percentage || 0) - Number(first.overall_percentage || 0)) * 10) / 10;
  const deltaTrazPrev = Number(last.overall_traz || 0) - Number(prev.overall_traz || 0);
  const deltaPctPrev = Math.round((Number(last.overall_percentage || 0) - Number(prev.overall_percentage || 0)) * 10) / 10;

  const subjMap = new Map();
  for (const rep of chrono) {
    for (const s of (rep.subjects || [])) {
      const name = (s.name || s.subject || '').trim();
      if (!name) continue;
      const cur = subjMap.get(name) || { name, values: [], trazs: [], lastPct: 0, maxPct: -Infinity };
      const val = Math.round(Number(s.percentage ?? s.percent ?? 0) * 10) / 10;
      cur.values.push(val);
      cur.trazs.push(Number(s.traz || 0));
      cur.lastPct = val;
      if (val > cur.maxPct) cur.maxPct = val;
      subjMap.set(name, cur);
    }
  }
  const subjStats = [...subjMap.values()].map((x) => {
    const meanPct = Math.round((x.values.reduce((a, b) => a + b, 0) / x.values.length) * 10) / 10;
    const diff = Math.round((x.lastPct - meanPct) * 10) / 10;
    return { ...x, meanPct, diff };
  });
  const byMean = [...subjStats].sort((a, b) => b.meanPct - a.meanPct);
  const strongestSub = byMean[0];
  const weakestSub = byMean.length > 1 ? byMean[byMean.length - 1] : null;
  const mostImprovedSub = [...subjStats].sort((a, b) => b.diff - a.diff)[0];
  const mostDroppedSub = [...subjStats].sort((a, b) => a.diff - b.diff)[0];

  const signFmt = (v, unit = '') => `${v > 0 ? '+' : ''}${fa(v)}${unit}`;
  const trazRange = maxTraz - minTraz;
  const stabilityText = trazRange <= 350
    ? 'ثبات عملکردی شما در آزمون‌ها بسیار عالی است و نوسان کمی داشته‌اید.'
    : trazRange <= 800
      ? 'روند نمرات شما نوسان متوسطی داشته است؛ هماهنگ کردن برنامه مرور پیش از آزمون به تثبیت تراز کمک می‌کند.'
      : `دامنه نوسان تراز شما در این ${fa(n)} آزمون برابر <b>${fa(trazRange)}</b> واحد بوده که نشان می‌دهد آمادگی شما در مباحث مختلف یکسان نیست.`;

  const accOf = (r) => {
    const c = Number(r.overall_correct || 0), w = Number(r.overall_wrong || 0);
    return (c + w) ? Math.round((c / (c + w)) * 100) : 0;
  };
  const firstAcc = accOf(first), lastAcc = accOf(last);

  return `
    <section class="card" style="margin-bottom:18px;border:1px solid #cde4df;background:linear-gradient(180deg,#f5fbf9 0%,#ffffff 100%)">
      <div class="row between wrap" style="gap:8px;margin-bottom:14px">
        <div>
          <div class="card-title" style="margin:0;color:#0b6b70">${icon('trend', { size: 19 })} تحلیل جامع و مقایسه‌ای کارنامه‌های برپا (${fa(n)} آزمون)</div>
          <div class="tiny muted">مقایسه روند تراز، درصد، ثبات عملکرد، جدول روند دروس و مقایسه دو به دو بین کارنامه‌ها</div>
        </div>
        <span class="badge ${deltaTrazFirst >= 0 ? 'green' : 'orange'}">${deltaTrazFirst >= 0 ? 'روند رو به رشد' : 'نیازمند جبران'}: ${signFmt(deltaTrazFirst, ' تراز')}</span>
      </div>

      <div class="grid c4" style="margin-bottom:16px">
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">میانگین تراز</div><b style="font-size:20px;color:#0b6b70">${fa(avgTraz)}</b><div class="tiny muted">در ${fa(n)} آزمون</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">بهترین تراز ثبت‌شده</div><b style="font-size:20px;color:#2563eb">${fa(maxTraz)}</b><div class="tiny muted">${esc(shortExamTitle(bestExam?.exam_title, 0))}</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">میانگین درصد کل</div><b style="font-size:20px;color:#7c3aed">${pv(avgPct)}</b><div class="tiny muted">آخرین: ${pv(last.overall_percentage)}</div></div>
        <div class="card flat" style="padding:12px;text-align:center"><div class="tiny muted">تغییر نسبت به آزمون اول</div><b style="font-size:20px;color:${deltaTrazFirst >= 0 ? '#059669' : '#dc2626'}">${signFmt(deltaTrazFirst)}</b><div class="tiny muted">نسبت به قبلی: ${signFmt(deltaTrazPrev)}</div></div>
      </div>

      <div class="grid c2" style="margin-bottom:16px">
        <div class="card flat" style="padding:14px">
          <div class="small bold" style="margin-bottom:8px">نمودار ستونی مقایسه درصد کل کارنامه‌ها</div>
          ${barChart(chrono.map((r, i) => ({ label: shortExamTitle(r.exam_title, i), values: [Math.max(0, Math.round(Number(r.overall_percentage || 0)))] })), [{ name: 'درصد کل', color: '#0b6b70' }], { height: 195, fmt: (v) => `${fa(Math.round(v))}٪` })}
        </div>
        <div class="card flat" style="padding:14px">
          <div class="small bold" style="margin-bottom:8px">نمودار ستونی مقایسه تراز کل کارنامه‌ها</div>
          ${barChart(chrono.map((r, i) => ({ label: shortExamTitle(r.exam_title, i), values: [Math.max(0, Math.round(Number(r.overall_traz || 0)))] })), [{ name: 'تراز کل', color: '#2563eb' }], { height: 195, fmt: (v) => fa(Math.round(v)) })}
        </div>
      </div>

      ${subjStats.length >= 2 ? `
        <div class="card flat" style="padding:14px;margin-bottom:16px">
          <div class="small bold" style="margin-bottom:8px">مقایسه درس‌به‌درس (میانگین کل آزمون‌ها در برابر آخرین آزمون)</div>
          ${barChart(byMean.map((s) => ({ label: s.name.length > 10 ? s.name.slice(0, 10) + '…' : s.name, values: [Math.max(0, Math.round(s.meanPct)), Math.max(0, Math.round(s.lastPct))] })), [{ name: 'میانگین کل', color: '#94a3b8' }, { name: 'آخرین آزمون', color: '#0E9157' }], { height: 205, fmt: (v) => `${fa(Math.round(v))}٪` })}
        </div>
        <div class="card flat" style="padding:14px;margin-bottom:16px">
          <div class="small bold" style="margin-bottom:8px">جدول جامع روند درس‌ها در کل کارنامه‌ها</div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>درس</th><th>میانگین کل</th><th>بهترین درصد</th><th>آخرین آزمون</th><th>نسبت به میانگین</th><th>وضعیت</th></tr></thead>
            <tbody>${byMean.map((s) => `<tr>
              <td><b>${esc(s.name)}</b></td>
              <td>${pv(s.meanPct)}</td>
              <td>${pv(s.maxPct)}</td>
              <td>${pv(s.lastPct)}</td>
              <td><b style="color:${s.diff > 0 ? '#059669' : s.diff < 0 ? '#dc2626' : '#64748b'}">${signFmt(s.diff, '٪')}</b></td>
              <td><span class="badge ${s.diff >= 4 ? 'green' : s.diff <= -4 ? 'orange' : 'blue'}">${s.diff >= 4 ? 'جهش مثبت' : s.diff <= -4 ? 'افت اخیر' : 'پایدار'}</span></td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>
      ` : ''}

      <div class="card flat" style="padding:14px;margin-bottom:16px" data-barpa-cmp-box>
        <div class="row between wrap" style="gap:10px;margin-bottom:8px">
          <div class="small bold" style="color:#1e3a8a">مقایسه مستقیم دو کارنامه دلخواه</div>
          <div class="row wrap" style="gap:8px;align-items:center">
            <select data-barpa-cmp="a" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border);font:inherit;font-size:12px">
              ${chrono.map((r) => `<option value="${r.id}" ${String(r.id) === String(prev.id) ? 'selected' : ''}>${esc(r.exam_title)}</option>`).join('')}
            </select>
            <span class="tiny muted">در برابر</span>
            <select data-barpa-cmp="b" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border);font:inherit;font-size:12px">
              ${chrono.map((r) => `<option value="${r.id}" ${String(r.id) === String(last.id) ? 'selected' : ''}>${esc(r.exam_title)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div data-barpa-cmp-out>${buildPairwiseCompareTable(prev, last)}</div>
      </div>

      <div class="card flat" style="padding:14px;background:#ffffff">
        <div class="small bold" style="margin-bottom:8px;color:#0b6b70">جمع‌بندی و تفسیر تحلیلی کارنامه‌ها</div>
        <ul style="margin:0;padding-inline-start:20px;line-height:2;font-size:13.5px;color:#1e293b">
          <li><b>روند پیشرفت بین آزمون‌ها:</b> از اولین آزمون («${esc(first.exam_title)}») تا آخرین آزمون («${esc(last.exam_title)}»)، تراز شما <b>${signFmt(deltaTrazFirst)}</b> واحد و درصد کل <b>${signFmt(deltaPctFirst, '٪')}</b> تغییر داشته است. همچنین نسبت به آزمون قبلی («${esc(prev.exam_title)}»)، تغییر تراز <b>${signFmt(deltaTrazPrev)}</b> (${signFmt(deltaPctPrev, '٪')}) ثبت شده است.</li>
          <li><b>ثبات و پایداری عملکرد:</b> ${stabilityText} بهترین نتیجه شما با تراز <b>${fa(maxTraz)}</b> در آزمون «${esc(bestExam?.exam_title)}» به دست آمده است.</li>
          ${strongestSub ? `<li><b>پایدارترین نقاط قوت و ضعف درسی:</b> در مجموع همه آزمون‌ها، درس <b>«${esc(strongestSub.name)}»</b> با میانگین <b>${pv(strongestSub.meanPct)}</b> قوی‌ترین نقطه اتکای شماست${weakestSub ? ` و درس <b>«${esc(weakestSub.name)}»</b> با میانگین <b>${pv(weakestSub.meanPct)}</b> بیشترین ظرفیت رشد را دارد` : ''}.${mostImprovedSub && mostImprovedSub.diff > 0 ? ` در آخرین آزمون، بیشترین جهش مثبت در درس <b>«${esc(mostImprovedSub.name)}»</b> (${signFmt(mostImprovedSub.diff, '٪')} بالاتر از میانگین خودتان)` : ''}${mostDroppedSub && mostDroppedSub.diff < -3 ? ` و بیشترین افت در درس <b>«${esc(mostDroppedSub.name)}»</b> (${signFmt(mostDroppedSub.diff, '٪')})` : ''} دیده می‌شود.</li>` : ''}
          <li><b>توصیه راهبردی برای آزمون بعدی:</b> دقت پاسخ‌گویی شما از <b>${fa(firstAcc)}٪</b> در آزمون اول به <b>${fa(lastAcc)}٪</b> در آزمون آخر رسیده است. برای جهش تراز در آزمون پیش‌رو، مرور سؤالات غلط و تست‌زنی فصلی هدفمند${weakestSub ? ` به‌ویژه در درس «${esc(weakestSub.name)}»` : ''} از بخش «مرکز آزمون» پیشنهاد می‌شود.</li>
        </ul>
      </div>
    </section>`;
}

// ---------- کارنامه تفصیلی آزمون جامع (مشترک همه نقش‌ها) ----------
const COLS = { name: 'درس', title: 'درس', subject: 'درس', percentage: 'درصد', percent: 'درصد', traz: 'تراز', rank: 'رتبه', correct: 'درست', wrong: 'غلط', unanswered: 'نزده', blank: 'نزده', total: 'تعداد' };
function objTable(rows) {
  if (!rows?.length || typeof rows[0] !== 'object') return '';
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => rows.every((r) => r[k] == null || typeof r[k] !== 'object')).slice(0, 8);
  return `<div class="table-wrap"><table class="table"><thead><tr>${keys.map((k) => `<th>${esc(COLS[k] || k)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${keys.map((k) => `<td>${typeof r[k] === 'number' ? num(r[k]) : esc(r[k] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export async function barpaDetail(el, p) {
  const [r, allReports] = await Promise.all([
    api(`/api/barpa-exams/reports/${p.id}`),
    api('/api/barpa-exams/reports').catch(() => []),
  ]);
  const peerReports = Array.isArray(allReports) ? allReports.filter((x) => Number(x.student_id) === Number(r.student_id)) : [];
  setHead(`کارنامه «${esc(r.exam_title)}»`, `${esc(r.student_name)} · کد داوطلبی: ${esc(r.candidate_code || '—')}`, '<button class="btn soft sm" id="printReportBtn">چاپ کارنامه</button>');

  const stat = (l, v, sub = '', color = '') => `
    <div class="card" style="text-align:center;padding:14px;border-top:3px solid ${color || '#2563eb'}">
      <div class="muted small">${l}</div>
      <div style="font-size:24px;font-weight:900;margin-top:4px">${v}</div>
      ${sub ? `<div class="tiny muted" style="margin-top:2px">${sub}</div>` : ''}
    </div>`;

  const subjects = r.subjects || [];
  const categories = r.categories || [];
  const answers = r.answers || [];

  const answersHtml = answers.length ? `
    <div class="card" style="margin-top:16px" id="barpaBubbleSection">
      <div class="row between" style="flex-wrap:wrap;gap:10px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border)">
        <div>
          <div class="card-title" style="margin-bottom:2px">پاسخ‌برگ ۱۲۰ تایی دیجیتال آزمون</div>
          <div class="tiny muted">تحلیل برداری گزینه‌های انتخاب‌شده توسط داوطلب و وضعیت کلید پاسخ‌ها</div>
        </div>
        <div class="seg" id="ansFilters" style="display:flex;gap:4px">
          <button class="btn sm active" data-filter="all" type="button">همه (${num(answers.length)})</button>
          <button class="btn sm soft" data-filter="correct" type="button" style="color:#047857">درست‌ها (${nv(r.overall_correct)})</button>
          <button class="btn sm soft" data-filter="wrong" type="button" style="color:#b91c1c">نادرست‌ها (${nv(r.overall_wrong)})</button>
          <button class="btn sm soft" data-filter="unanswered" type="button" style="color:#64748b">نزده‌ها (${nv(r.overall_unanswered)})</button>
        </div>
      </div>
      <div class="bubble-grid" style="display:grid;grid-template-columns:repeat(auto-fill, minmax(110px, 1fr));gap:8px" id="ansGrid">
        ${answers.map((a) => {
          const isCorrect = a.status === 'correct';
          const isWrong = a.status === 'wrong';
          const bg = isCorrect ? '#ecfdf5' : (isWrong ? '#fef2f2' : '#f8fafc');
          const border = isCorrect ? '#6ee7b7' : (isWrong ? '#fca5a5' : '#e2e8f0');
          const textCol = isCorrect ? '#065f46' : (isWrong ? '#991b1b' : '#64748b');
          const badgeBg = isCorrect ? '#047857' : (isWrong ? '#b91c1c' : '#cbd5e1');
          const badgeText = isCorrect || isWrong ? '#ffffff' : '#334155';
          const iconSymbol = isCorrect ? '✓' : (isWrong ? '✗' : '—');
          return `
            <div class="ans-bubble" data-status="${a.status}" style="background:${bg};border:1px solid ${border};border-radius:8px;padding:8px 10px;display:flex;align-items:center;justify-content:space-between;font-size:12px;color:${textCol}">
              <span style="font-weight:700;color:#64748b">#${num(a.q)}</span>
              <div style="display:flex;align-items:center;gap:6px">
                ${a.choice > 0 ? `<span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;border-radius:6px;background:${badgeBg};color:${badgeText};font-weight:900;font-size:11px">${num(a.choice)}</span>` : '<span style="font-size:11px;color:#64748b">نزده</span>'}
                <span style="font-weight:900;font-size:13px">${iconSymbol}</span>
              </div>
            </div>`;
        }).join('')}
      </div>
    </div>` : '';

  el.innerHTML = `
    <!-- Header Banner -->
    <div class="card" style="margin-bottom:16px;background:linear-gradient(135deg, #0f3d91 0%, #1e40af 50%, #031b4e 100%);color:#fff;padding:20px;border-radius:16px">
      <div class="row between" style="flex-wrap:wrap;gap:12px">
        <div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
            <span class="badge yellow" style="font-weight:900">کارنامه رسمی آزمون جامع</span>
            <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff">${esc(r.grade || 'پایه نهم')}</span>
            <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff">${nv(r.total_attendees)} داوطلب</span>
          </div>
          <div style="font-size:22px;font-weight:900">${esc(r.exam_title)}</div>
          <div class="row" style="gap:16px;margin-top:10px;font-size:13px;color:rgba(255,255,255,0.85);flex-wrap:wrap">
            <span>دانش‌آموز: <b style="color:#fff">${esc(r.student_name)}</b></span>
            <span>کد داوطلبی: <b style="color:#fff">${esc(r.candidate_code || '—')}</b></span>
            <span>مدرسه: <b style="color:#fff">${esc(r.school_name || '—')}</b></span>
          </div>
        </div>
        <button class="btn" id="printReportInnerBtn" type="button" style="background:#f59e0b;color:#0f172a;font-weight:900;align-self:flex-start">
          ${icon('printer', { size: 16 })} چاپ کارنامه
        </button>
      </div>
    </div>

    <!-- 4 Key KPI Cards -->
    <div class="grid c4" style="margin-bottom:16px">
      ${stat('تراز کل داوطلب', nv(r.overall_traz), 'شاخص هم‌ترازی نمرات', '#2563eb')}
      ${stat('رتبه در کانون', nv(r.overall_rank_center), 'بین دانش‌آموزان مرکز', '#059669')}
      ${stat('رتبه کل کشوری', nv(r.overall_rank_all), r.total_attendees ? `از بین ${num(r.total_attendees)} داوطلب` : '', '#d97706')}
      ${stat('درصد کل آزمون', pv(r.overall_percentage), `${nv(r.overall_correct)} درست از ${nv(r.total_questions)}`, '#7c3aed')}
    </div>

    <!-- 4 Breakdown Metric Cards -->
    <div class="grid c4" style="margin-bottom:16px">
      ${stat('تعداد درست', nv(r.overall_correct), 'امتیاز مثبت', '#059669')}
      ${stat('تعداد نادرست', nv(r.overall_wrong), 'نمره منفی', '#dc2626')}
      ${stat('تعداد بدون پاسخ', nv(r.overall_unanswered), 'بدون اثر', '#64748b')}
      ${stat('کل سؤال‌ها', nv(r.total_questions), '', '#3b82f6')}
    </div>

    ${r.file_path ? `
      <div class="card" style="margin-bottom:16px;border-right:4px solid #2563eb;background:#f8faff">
        <div class="row wrap between">
          <div><div class="card-title" style="margin-bottom:4px">${icon('file-text', { size: 17 })} فایل کارنامه رسمی ارسال‌شده</div><div class="tiny muted">${esc(r.file_name || 'فایل کارنامه')}</div></div>
          <a class="btn sm" href="/uploads/${esc(r.file_path)}" target="_blank">${icon('download', { size: 15 })} مشاهده / دانلود فایل کارنامه</a>
        </div>
        ${/\.(png|jpe?g|webp|gif)$/i.test(r.file_path) ? `<div style="margin-top:10px"><a href="/uploads/${esc(r.file_path)}" target="_blank"><img src="/uploads/${esc(r.file_path)}" alt="${esc(r.file_name || 'کارنامه')}" style="max-width:100%;max-height:360px;border-radius:10px;border:1px solid var(--line)"></a></div>` : ''}
      </div>
    ` : ''}

    ${singleBarpaAnalysisHtml(r)}

    <!-- Subject Breakdown Table -->
    ${subjects.length ? `
      <div class="card" style="margin-bottom:16px">
        <div class="card-title">تحلیل نتایج به تفکیک دروس آزمون</div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>نام درس</th>
                <th>تعداد سؤال</th>
                <th>درست</th>
                <th>غلط</th>
                <th>نزده</th>
                <th>درصد پاسخگویی</th>
                <th>تراز</th>
                <th>رتبه مرکز</th>
                <th>رتبه کشوری</th>
              </tr>
            </thead>
            <tbody>
              ${subjects.map((s) => `
                <tr>
                  <td class="bold">${esc(s.name || s.subject)}</td>
                  <td>${num(s.count || s.total || 0)}</td>
                  <td style="color:#047857;font-weight:700">${num(s.correct || 0)}</td>
                  <td style="color:#b91c1c;font-weight:700">${num(s.wrong || 0)}</td>
                  <td class="muted">${num(s.unanswered || s.blank || 0)}</td>
                  <td>
                    <span class="badge ${s.percentage >= 50 ? 'green' : (s.percentage >= 25 ? 'blue' : 'orange')}">
                      ${pct(s.percentage)}
                    </span>
                  </td>
                  <td class="bold">${num(s.traz || 0)}</td>
                  <td>${num(s.rank_center || s.rank || '—')}</td>
                  <td>${num(s.rank_all || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>` : ''}

    <!-- Categories Breakdown -->
    ${categories.length ? `
      <div class="card" style="margin-bottom:16px">
        <div class="card-title">تحلیل موضوعی دسته‌ها (عمومی، اختصاصی، استعداد تحلیلی)</div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>دسته</th>
                <th>تعداد</th>
                <th>درست</th>
                <th>غلط</th>
                <th>نزده</th>
                <th>درصد</th>
                <th>تراز</th>
                <th>رتبه کشوری</th>
              </tr>
            </thead>
            <tbody>
              ${categories.map((c) => `
                <tr>
                  <td class="bold">${esc(c.label || c.name)}</td>
                  <td>${num(c.count || 0)}</td>
                  <td style="color:#047857;font-weight:700">${num(c.correct || 0)}</td>
                  <td style="color:#b91c1c;font-weight:700">${num(c.wrong || 0)}</td>
                  <td class="muted">${num(c.unanswered || 0)}</td>
                  <td><span class="badge ${c.percentage >= 40 ? 'green' : 'blue'}">${pct(c.percentage)}</span></td>
                  <td class="bold">${num(c.traz || 0)}</td>
                  <td>${num(c.rank_all || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>` : ''}

    <!-- 120-bubble Digital Answer Sheet -->
    ${answersHtml}
    ${peerReports.length >= 2 ? `<div style="margin-top:16px">${barpaComparisonHtml(peerReports)}</div>` : ''}
  `;

  const doPrint = () => window.print();
  $('#printReportBtn')?.addEventListener('click', doPrint); // این دکمه در سربرگ و بیرون از el است
  $('#printReportInnerBtn', el)?.addEventListener('click', doPrint);

  // Bubble filter interactivity
  const filterBtns = $$('#ansFilters button', el);
  const bubbles = $$('.ans-bubble', el);
  filterBtns.forEach((btn) => {
    btn.onclick = () => {
      filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const filter = btn.dataset.filter;
      bubbles.forEach((b) => {
        b.style.display = (filter === 'all' || b.dataset.status === filter) ? 'flex' : 'none';
      });
    };
  });
}

// ================= دانش‌آموز: خودسنجی =================
export async function selfExams(el) {
  setHead('آزمون خودسنجی', 'آزمون شخصی بساز و بدون استرس تمرین کن');
  const list = await api('/api/student/self-exams');
  el.innerHTML = `<div class="grid c3"><section class="card" aria-labelledby="seN"><div class="card-title"><span class="ib green">${icon('sparkles', { size: 18 })}</span><span id="seN">آزمون تازه</span></div>
    <form id="seForm" class="stack"><div class="field"><label for="seSub">درس</label><select class="input" id="seSub" name="subject">${['ریاضی', 'علوم', 'فارسی', 'هوش و استعداد', 'عمومی'].map((s) => `<option>${s}</option>`).join('')}</select></div>
    <div class="field"><label for="seCnt">تعداد سؤال</label><input class="input" id="seCnt" name="count" type="number" min="3" max="30" value="5"></div>
    <div class="field"><label for="seDur">مدت (دقیقه)</label><input class="input" id="seDur" name="duration_minutes" type="number" min="5" max="60" value="15"></div>
    <label class="row" style="gap:8px"><input type="checkbox" name="negative_marking"> نمره منفی (هر سه غلط، یک درست کم می‌کند)</label>
    <button class="btn" type="submit">${icon('play', { size: 16 })} شروع آزمون</button></form></section>
    <section class="card span2" aria-labelledby="seH"><div class="card-title"><span class="ib">${icon('clipboard', { size: 18 })}</span><span id="seH">سابقه‌ی آزمون‌ها</span></div>
    ${list.length ? `<div class="list">${list.map((e) => `<a class="list-item" href="#/self-exam/${e.id}"><div class="grow"><b>${esc(e.title)}</b><div class="tiny muted">${esc(e.subject)} · ${fa(e.question_count)} سؤال · ${dt(e.created_at)}</div></div>${e.status === 'completed' ? `<span class="badge green">${pct(e.percentage)}</span><span class="badge yellow">+${fa(e.points_awarded)}</span>` : '<span class="badge orange">ادامه بده</span>'}</a>`).join('')}</div>` : empty('inbox', 'هنوز آزمونی نساخته‌ای')}</section></div>`;
  $('#seForm', el).onsubmit = (e) => { e.preventDefault(); const f = e.target; busy(e.submitter, async () => {
    const r = await post('/api/student/self-exams', { subject: f.subject.value, count: Number(f.count.value), duration_minutes: Number(f.duration_minutes.value), negative_marking: f.negative_marking.checked });
    location.hash = `#/self-exam/${r.id}`;
  }); };
}
export async function selfExam(el, p) {
  const e = await api(`/api/student/self-exams/${p.id}`);
  if (e.status === 'completed') return selfExamResult(el, e.evaluation, e);
  setHead(esc(e.title), `${fa(e.question_count)} سؤال · ${fa(e.duration_minutes)} دقیقه${e.negative_marking ? ' · نمره منفی دارد' : ''}`, '<a class="btn ghost sm" href="#/self-exams">← خودسنجی</a>');
  const ans = {};
  el.innerHTML = `<div class="card" style="position:sticky;top:8px;z-index:5;margin-bottom:12px"><div class="row between"><b id="seLeft" aria-live="off">—</b><span class="muted small" id="seDone">۰ از ${fa(e.questions.length)} پاسخ داده شد</span></div>${progress(0, 'green')}</div>
  <form id="seQ" class="stack">${e.questions.map((q, i) => `<fieldset class="card" style="border:0"><legend class="bold" style="padding:0 4px">${fa(i + 1)}. ${esc(q.text || q.q)}</legend><div class="stack" style="gap:6px;margin-top:8px">${q.options.map((o, k) => `<label class="list-item" style="cursor:pointer"><input type="radio" name="q${q.id}" value="${k}"> <span>${esc(o)}</span></label>`).join('')}</div></fieldset>`).join('')}
  <button class="btn" type="submit">${icon('check-circle', { size: 16 })} ثبت پاسخ‌ها</button></form>`;
  const submit = (btn) => busy(btn, async () => {
    const r = await post(`/api/student/self-exams/${e.id}/submit`, { answers: ans });
    clearInterval(timer); toast('پاسخ‌ها ثبت شد', 'ok'); selfExamResult(el, r, e);
  });
  on(el, 'change', 'input[type=radio]', (ev, r) => { ans[r.name.slice(1)] = Number(r.value); const n = Object.keys(ans).length; $('#seDone', el).textContent = `${fa(n)} از ${fa(e.questions.length)} پاسخ داده شد`; $('.progress i', el).style.width = `${(n / e.questions.length) * 100}%`; });
  $('#seQ', el).onsubmit = (ev) => { ev.preventDefault(); submit(ev.submitter); };
  let left = e.duration_minutes * 60;
  const tick = () => { const m = Math.floor(left / 60), s = left % 60; $('#seLeft', el).textContent = `زمان باقی‌مانده: ${fa(String(m).padStart(2, '0'))}:${fa(String(s).padStart(2, '0'))}`; if (left-- <= 0) { clearInterval(timer); toast('زمان تمام شد؛ پاسخ‌ها ثبت می‌شود'); submit($('#seQ button[type=submit]', el)); } };
  const timer = setInterval(() => { if (!document.body.contains($('#seLeft', el))) return clearInterval(timer); tick(); }, 1000); tick();
}
function selfExamResult(el, r, e) {
  setHead(`نتیجه‌ی «${esc(e.title)}»`, `${esc(e.subject)}`, '<a class="btn ghost sm" href="#/self-exams">← خودسنجی</a>');
  const st = (l, v, c = '') => `<div class="card" style="text-align:center"><div class="muted small">${l}</div><div style="font-size:26px;font-weight:900" class="${c}">${v}</div></div>`;
  el.innerHTML = `<div class="grid c4" style="margin-bottom:16px">${st('درصد', pct(r.percentage))}${st('درست', fa(r.correctCount), 'green-t')}${st('غلط', fa(r.wrongCount), 'red-t')}${st('نزده', fa(r.blankCount))}</div>
  <div class="stack">${r.analysis.map((a, i) => `<section class="card ${a.is_correct ? '' : 'tint-pink'}"><div class="row wrap" style="gap:8px"><b class="grow">${fa(i + 1)}. ${esc(a.text)}</b><span class="badge ${a.is_correct ? 'green' : a.is_blank ? 'orange' : 'red'}">${a.is_correct ? 'درست' : a.is_blank ? 'بدون پاسخ' : 'غلط'}</span></div>
  <ol class="small" style="margin:8px 0;padding-inline-start:22px">${a.options.map((o, k) => `<li style="${k === a.correct ? 'font-weight:800;color:var(--green-600)' : k === a.chosen ? 'color:var(--red,#c0392b)' : ''}">${esc(o)}${k === a.correct ? ' ✓' : k === a.chosen ? ' (انتخاب تو)' : ''}</li>`).join('')}</ol>
  ${a.explanation ? `<div class="tiny muted">${esc(a.explanation)}</div>` : ''}</section>`).join('')}</div>`;
}

// ================= دانش‌آموز: نقشه راه =================
export async function roadmap(el) {
  setHead('نقشه راه رشد', 'هشت سطح از جوانه تا نخبه');
  const d = await api('/api/student/roadmap');
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="row wrap" style="gap:16px"><div>${sproutArt(d.level.index, 90)}</div><div class="grow"><h2>سطح ${fa(d.level.index)} · ${esc(d.level.name)}</h2><div class="muted">${fa(d.current_points)} امتیاز${d.level.next ? ` · ${fa(d.level.next.need)} امتیاز تا «${esc(d.level.next.name)}»` : ''}</div>${progress(d.level.progress, 'green')}</div></div></div>
  <ol class="stack" style="list-style:none;padding:0">${d.milestones.map((m) => `<li class="card ${m.is_current ? 'tint-green' : ''}" ${m.is_current ? 'aria-current="step"' : ''} style="${m.is_unlocked ? '' : 'opacity:.62'}"><div class="row" style="gap:14px"><div>${sproutArt(m.level, 56)}</div><div class="grow"><div class="row wrap" style="gap:8px"><b>سطح ${fa(m.level)}: ${esc(m.name)}</b>${m.is_current ? '<span class="badge green">سطح فعلی</span>' : m.is_unlocked ? '<span class="badge">باز شده</span>' : `<span class="badge orange">${icon('lock', { size: 12 })} قفل</span>`}</div><div class="small muted">از ${fa(m.min_points)} امتیاز</div><div class="small">${icon('star', { size: 14 })} امتیاز ویژه: ${esc(m.privilege)}</div></div></div></li>`).join('')}</ol>
  <h3 style="margin:20px 0 10px">نشان‌ها</h3><div class="grid c4">${d.badges.map((b) => `<div class="card" style="text-align:center;${b.unlocked ? '' : 'opacity:.55'}"><div class="ib ${b.unlocked ? 'sun' : ''}" style="margin:0 auto 8px">${icon(b.unlocked ? 'award' : 'lock', { size: 22 })}</div><b class="small">${esc(b.title)}</b><div class="tiny muted">${esc(b.desc)}</div></div>`).join('')}</div>`;
}

// ================= دانش‌آموز: مشاور =================
export async function counselor(el, _p, me) {
  setHead('مشاور تحصیلی', 'سؤال درسی و برنامه‌ریزی را از مشاور کانون بپرس');
  const [c, chips, meetings] = await Promise.all([api('/api/counselor'), api('/api/counselor/quick-chips'), api('/api/student/counselor-sessions')]);
  if (!c?.id) { el.innerHTML = empty('user', 'هنوز مشاوری برای کانون تعیین نشده است'); return; }
  el.innerHTML = `<div class="card" style="margin-bottom:12px"><div class="row" style="gap:12px"><span class="ib green">${icon('user', { size: 22 })}</span><div class="grow"><b>${esc(c.full_name)}</b><div class="small muted">${esc(c.title)}</div><div class="tiny muted">${esc(c.bio)}</div></div></div></div>
  <section class="card" style="margin-bottom:12px"><div class="row between wrap"><h3>جلسات مشاوره من</h3>${c.can_request_session ? '<button class="btn sm" id="studentRequestSession">درخواست جلسه</button>' : '<span class="tiny muted">امکان درخواست جلسه پس از تعیین مشاور فعال می‌شود</span>'}</div><div class="list">${meetings.map(m => `<div class="list-item"><div class="grow"><b>${esc(m.title)}</b><div class="tiny muted">${jdatetime(m.starts_at)} · ${esc(m.counselor || '')}</div></div><span class="badge">${({requested:'در انتظار تأیید',scheduled:'تأیید شده',completed:'برگزار شده',cancelled:'لغو شده'})[m.status] || '—'}</span></div>`).join('') || empty('calendar', 'هنوز جلسه‌ای درخواست نکرده‌ای')}</div></section>
  <div class="chips" style="margin-bottom:12px">${chips.map((x) => `<button class="chip" data-chip="${esc(x.prompt)}">${esc(x.label)}</button>`).join('')}</div>
  <div class="card"><div id="cMsgs" class="stack" style="max-height:46vh;overflow:auto" aria-live="polite"></div>
  <form id="cForm" class="row" style="gap:8px;margin-top:12px"><label class="sr-only" for="cTxt">متن پیام</label><textarea class="input grow" id="cTxt" rows="2" maxlength="2000" placeholder="پیامت را بنویس…"></textarea><button class="btn" type="submit">ارسال</button></form></div>`;
  if ($('#studentRequestSession', el)) $('#studentRequestSession', el).onclick = () => modal({
    title: 'درخواست جلسه مشاوره',
    body: `<form id="studentMeetingRequest" class="stack"><div class="field"><label>موضوع جلسه</label><input class="input" name="title" required maxlength="150" placeholder="برنامه‌ریزی و پیگیری مطالعه"></div><div class="field"><label>تاریخ پیشنهادی (شمسی)</label>${dateField('studentMeetingDate', ymdOf(), { minYear:1400, maxYear:1420 })}</div><div class="field"><label>ساعت پیشنهادی</label><input class="input" type="time" name="time" value="16:00" required></div><p class="tiny muted">زمان جلسه پس از بررسی مشاور تأیید می‌شود.</p></form>`,
    actions: [{ label:'انصراف', cls:'ghost', value:false }, { label:'ارسال درخواست', onClick:async m => {
      const f=$('#studentMeetingRequest',m);
      if (!f.reportValidity()) return false;
      const date=readDate(m,'studentMeetingDate');
      if (!date) throw Error('تاریخ جلسه را انتخاب کن');
      await post('/api/student/counselor-sessions', { title:f.elements.title.value.trim(), starts_at:tehranIso(date,f.elements.time.value) });
      toast('درخواست برای مشاور ارسال شد', 'ok');
      await counselor(el,_p,me);
    }}],
  });
  const draw = async () => {
    const box = $('#cMsgs', el);
    try {
      const m = await api(`/api/messages/${c.id}`);
      box.innerHTML = m.length ? m.map((x) => `<div class="msg ${x.from_id === me.user.id ? 'me' : ''}" style="align-self:${x.from_id === me.user.id ? 'flex-start' : 'flex-end'};max-width:85%;background:${x.from_id === me.user.id ? 'var(--teal-100,#dbf6ed)' : 'var(--surface-2,#f1f6fc)'};border-radius:16px;padding:8px 12px">${esc(x.body)}<div class="tiny muted">${dt(x.created_at)}</div></div>`).join('') : '<div class="muted small">هنوز پیامی نیست. از چیپ‌های بالا شروع کن.</div>';
      box.scrollTop = box.scrollHeight;
    } catch (err) { box.innerHTML = `<div class="badge orange">${esc(err.message || 'گفت‌وگو با مشاور در دسترس نیست')}</div>`; }
  };
  on(el, 'click', '[data-chip]', (e, b) => { $('#cTxt', el).value = b.dataset.chip; $('#cTxt', el).focus(); });
  $('#cForm', el).onsubmit = (e) => { e.preventDefault(); const t = $('#cTxt', el).value.trim(); if (!t) return; busy(e.submitter, async () => { await post('/api/messages', { to: c.id, body: t }); $('#cTxt', el).value = ''; await draw(); }); };
  draw();
}

// ================= دانش‌آموز: فاکتورها، کارنامه برپا =================
export async function records(el) {
  setHead('فاکتورها و کارنامه‌ها', 'فاکتورهای دوره‌ای، خرید بوفه و کارنامه‌های آزمون جامع');
  const [i, b, fee] = await Promise.all([api('/api/student/invoices'), api('/api/barpa-exams/reports'), api('/api/student/payment').catch(() => null)]);
  el.innerHTML = `<section class="card" style="margin-bottom:16px"><div class="card-title">فاکتورهای دوره‌ای</div>${invoicesTable(i, { pay: true })}</section>
  ${b.length ? barpaComparisonHtml(b) : ''}
  <section class="card"><div class="card-title">کارنامه آزمون جامع برپا</div>${barpaList(b)}</section>`;
  on(el, 'click', '[data-payinv]', (e, btn) => modal({
    title: 'پرداخت فاکتور',
    body: `<p class="small" style="margin-top:0">مبلغ مانده: <b>${money(Number(btn.dataset.rem))}</b>${fee?.card_number ? `<br>شماره کارت: <b dir="ltr">${esc(fee.card_number)}</b> به نام ${esc(fee.card_holder || '')}` : ''}</p>
      <p class="tiny muted">پس از واریز، تصویر رسید را بارگذاری کنید. فاکتور پس از تأیید مدیر کانون تسویه می‌شود.</p>
      <div class="field"><label for="invRc">تصویر رسید</label><input class="input" type="file" id="invRc" accept="image/png,image/jpeg,image/webp" required></div>`,
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, { label: 'ارسال رسید', onClick: async (m) => {
      const f = m.querySelector('#invRc').files[0];
      if (!f) { toast('تصویر رسید را انتخاب کنید'); return false; }
      await post('/api/student/payment', { invoice_id: Number(btn.dataset.payinv), file: await fileToData(f) });
      toast('رسید ارسال شد و در صف بررسی مدیر است', 'ok');
      records(el);
    } }],
  }));
}
export const barpaView = (el, p) => barpaDetail(el, p);

// ================= معلم: نمرات مستمر و لاگ حضور =================
export async function teacherScores(el) {
  setHead('نمرات مستمر کلاسی', 'ثبت نمره از ۲۰ برای هر دانش‌آموز');
  const ov = await api('/api/teacher/overview');
  if (!ov.classes.length) { el.innerHTML = empty('users', 'کلاسی به شما اختصاص داده نشده'); return; }
  let cls = ov.classes[0].id;
  const draw = async () => {
    const [att, list] = await Promise.all([api(`/api/teacher/attendance?class_id=${cls}`), api(`/api/teacher/manual-scores?class_id=${cls}`)]);
    $('#msBody', el).innerHTML = `<form id="msForm" class="card" style="margin-bottom:16px"><div class="row wrap" style="gap:10px;margin-bottom:12px"><div class="field grow"><label for="msSub">درس</label><input class="input" id="msSub" name="subject" required maxlength="50"></div><div class="field grow"><label for="msTit">عنوان (مثلاً پرسش کلاسی)</label><input class="input" id="msTit" name="title" required maxlength="100"></div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th style="width:140px">نمره (۰ تا ۲۰)</th></tr></thead><tbody>${att.students.map((s) => `<tr><td>${esc(s.full_name)}</td><td><input class="input" type="number" min="0" max="20" step="0.25" inputmode="decimal" data-sid="${s.id}" aria-label="نمره ${esc(s.full_name)}"></td></tr>`).join('')}</tbody></table></div>
      <button class="btn" type="submit" style="margin-top:12px">${icon('check-circle', { size: 16 })} ثبت نمره‌ها</button></form>
      <section class="card"><div class="card-title">نمرات ثبت‌شده</div>${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>درس</th><th>عنوان</th><th>نمره</th><th>تاریخ</th><th></th></tr></thead><tbody>${list.map((m) => `<tr><td>${esc(m.student_name)}</td><td>${esc(m.subject)}</td><td>${esc(m.title)}</td><td><b>${score20(m.score)}</b></td><td class="tiny muted">${dt(m.created_at)}</td><td><button class="btn sm ghost" data-del="${m.id}" aria-label="حذف نمره ${esc(m.student_name)}">${icon('trash', { size: 14 })}</button></td></tr>`).join('')}</tbody></table></div>` : empty('inbox', 'نمره‌ای ثبت نشده')}</section>`;
    $('#msForm', el).onsubmit = (e) => { e.preventDefault(); const f = e.target; const records = $$('[data-sid]', f).filter((i) => i.value !== '').map((i) => ({ student_id: Number(i.dataset.sid), score: Number(i.value) }));
      if (!records.length) return toast('حداقل یک نمره وارد کن');
      busy(e.submitter, async () => { const r = await post('/api/teacher/manual-scores', { class_id: cls, subject: f.subject.value, title: f.title.value, records }); toast(`${fa(r.count)} نمره ثبت شد`, 'ok'); draw(); }); };
  };
  el.innerHTML = `<div class="row wrap" style="margin-bottom:16px;gap:10px"><label for="msCls" class="bold">کلاس:</label><select class="input" id="msCls" style="width:auto">${ov.classes.map((c) => `<option value="${c.id}">${esc(c.name)} · پایه ${gradeName(c.grade)}</option>`).join('')}</select></div><div id="msBody">${loading()}</div>`;
  $('#msCls', el).onchange = (e) => { cls = Number(e.target.value); draw(); };
  on(el, 'click', '[data-del]', async (e, b) => { if (await confirmBox('این نمره حذف شود؟')) busy(b, async () => { await del(`/api/teacher/manual-scores/${b.dataset.del}`); toast('حذف شد', 'ok'); draw(); }); });
  draw();
}
const ST = { present: 'حاضر', absent: 'غایب', excused: 'موجه' };
export async function attLog(el, _p, me) {
  setHead('لاگ تغییرات حضور و غیاب', 'هر بار که وضعیت یک دانش‌آموز عوض شود اینجا ثبت می‌شود');
  const rows = await api(`/api/${me.user.role}/attendance/changes`);
  const renderRows = (list) => list.length
    ? `<div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>کلاس</th><th>تاریخ حضور</th><th>تغییر</th><th>ویرایشگر</th><th>زمان ثبت</th></tr></thead><tbody>${list.map((c) => `<tr><td>${esc(c.student_name)}</td><td>${esc(c.class_name || '')}</td><td>${c.date ? jdate(c.date) : '—'}</td><td>${ST[c.old_status] || esc(c.old_status)} ← <b>${ST[c.new_status] || esc(c.new_status)}</b></td><td>${esc(c.actor_name)}</td><td class="tiny muted">${dt(c.changed_at || c.created_at)}</td></tr>`).join('')}</tbody></table></div>`
    : empty('inbox', 'تغییری ثبت نشده');
  el.innerHTML = `<section class="card">
    <div class="row between wrap" style="gap:10px;margin-bottom:14px;align-items:center">
      <div class="row wrap" style="gap:8px;align-items:center;flex:1 1 260px">
        <input class="input" id="attLogQ" placeholder="جستجوی دانش‌آموز، کلاس یا ویرایشگر…" style="max-width:320px">
        <span class="tiny muted" id="attLogCnt">${fa(rows.length)} مورد</span>
      </div>
      ${rows.length ? `<button class="btn sm soft" id="attLogCsv" type="button">${icon('download', { size: 15 })} خروجی CSV</button>` : ''}
    </div>
    <div id="attLogBox">${renderRows(rows)}</div>
  </section>`;
  let filtered = rows;
  const qEl = $('#attLogQ', el);
  qEl?.addEventListener('input', () => {
    const q = qEl.value.trim().toLowerCase();
    filtered = q ? rows.filter((c) => `${c.student_name || ''} ${c.class_name || ''} ${c.actor_name || ''}`.toLowerCase().includes(q)) : rows;
    $('#attLogCnt', el).textContent = `${fa(filtered.length)} مورد`;
    $('#attLogBox', el).innerHTML = renderRows(filtered);
  });
  $('#attLogCsv', el)?.addEventListener('click', () => {
    const header = ['دانش‌آموز', 'کلاس', 'تاریخ حضور', 'وضعیت قبلی', 'وضعیت جدید', 'ویرایشگر', 'زمان ثبت'];
    const lines = [header, ...filtered.map((c) => [c.student_name || '', c.class_name || '', c.date ? jdate(c.date) : '', c.old_status || '', c.new_status || '', c.actor_name || '', dt(c.changed_at || c.created_at)])];
    const csv = '\uFEFF' + lines.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'attendance-changes.csv';
    a.click();
  });
}

// ================= ولی: نمرات، فاکتورها، کارنامه فرزند =================
export async function parentRecords(el, _p, me, child) {
  setHead('نمرات و فاکتورها', `${esc(child.full_name)} · پایه ${gradeName(child.grade)}`);
  const [s, i, b] = await Promise.all([api(`/api/parent/children/${child.id}/manual-scores`), api(`/api/parent/children/${child.id}/invoices`), api(`/api/parent/children/${child.id}/barpa-reports`)]);
  el.innerHTML = `<section class="card" style="margin-bottom:16px"><div class="card-title">نمرات مستمر کلاسی</div>${scoresTable(s)}</section>
  <section class="card" style="margin-bottom:16px"><div class="card-title">فاکتورهای دوره‌ای</div>${invoicesTable(i)}</section>
  <section class="card"><div class="card-title">کارنامه آزمون جامع برپا</div>${barpaList(b)}</section>`;
}

// ================= مدیر: فاکتورها، پیامک، کارنامه برپا، نمرات =================
export async function mgrInvoices(el) {
  setHead('فاکتورهای دوره‌ای و بوفه', 'صدور بدهی برای یک دانش‌آموز (بوفه، کتاب و…) یا کل یک کلاس');
  const [meta, list] = await Promise.all([api('/api/manager/meta'), api('/api/manager/invoices')]);
  const owed = list.reduce((a, i) => a + i.remaining, 0);
  let targetStu = null;
  el.innerHTML = `<div class="grid c3"><form id="ivForm" class="card" aria-label="صدور فاکتور"><div class="card-title">صدور فاکتور</div><div class="stack">
    <div class="field"><label for="ivType">نوع فاکتور</label><select class="input" id="ivType" name="fee_type">${Object.entries(FEE_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="field"><label for="ivScope">مخاطب فاکتور</label><select class="input" id="ivScope" name="scope"><option value="class">کل یک کلاس</option><option value="student">یک دانش‌آموز خاص (مثلاً بوفه)</option></select></div>
    <div class="field" id="ivClsBox"><label for="ivCls">کلاس</label><select class="input" id="ivCls" name="class_id"><option value="">انتخاب کنید</option>${meta.classes.map((c) => `<option value="${c.id}">${esc(c.name)} · پایه ${gradeName(c.grade)} (${fa(c.students)} نفر)</option>`).join('')}</select></div>
    <div class="field" id="ivStuBox" style="display:none"><label>دانش‌آموز</label><div class="row wrap" style="gap:8px"><button type="button" class="btn sm soft" id="ivPickStu">جستجو و انتخاب دانش‌آموز</button><span id="ivStuName" class="small bold muted">انتخاب نشده</span></div></div>
    <div class="field"><label for="ivPer" id="ivPerLbl">دوره / شرح خرید</label><input class="input" id="ivPer" name="period" required maxlength="40" placeholder="مثلاً مهر ۱۴۰۵ یا ساندویچ بوفه"></div>
    <div class="field"><label for="ivAmt">مبلغ به تومان</label><input class="input" id="ivAmt" name="amount" type="number" min="1000" step="500" inputmode="numeric" required></div>
    <button class="btn" type="submit" id="ivSubmit">صدور فاکتور</button></div></form>
    <section class="card span2">
      <div class="row between wrap" style="gap:10px;margin-bottom:12px;align-items:center">
        <div class="card-title" style="margin:0">مانده بدهی کل: <b>${money(owed)}</b></div>
        <div class="row wrap" style="gap:8px">
          <input class="input" id="ivFilterQ" placeholder="جستجوی دانش‌آموز یا شرح…" style="width:190px">
          <select class="input" id="ivFilterSt" style="width:145px">
            <option value="">همه وضعیت‌ها</option>
            <option value="unpaid">بدهکار / پرداخت‌نشده</option>
            <option value="paid">تسویه‌شده</option>
          </select>
        </div>
      </div>
      <div id="ivListBox">${invoicesTable(list, { student: true })}</div>
    </section></div>`;
  const paintIvList = () => {
    const q = ($('#ivFilterQ', el)?.value || '').trim().toLowerCase();
    const st = $('#ivFilterSt', el)?.value || '';
    const sub = list.filter((i) => {
      if (st === 'unpaid' && !(i.remaining > 0)) return false;
      if (st === 'paid' && i.remaining > 0) return false;
      if (q && !`${i.student_name || ''} ${i.period || ''} ${FEE_TYPES[i.fee_type] || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    $('#ivListBox', el).innerHTML = invoicesTable(sub, { student: true });
  };
  $('#ivFilterQ', el)?.addEventListener('input', paintIvList);
  $('#ivFilterSt', el)?.addEventListener('change', paintIvList);
  const syncScope = () => {
    const isStu = $('#ivScope', el).value === 'student';
    $('#ivClsBox', el).style.display = isStu ? 'none' : '';
    $('#ivStuBox', el).style.display = isStu ? '' : 'none';
    $('#ivCls', el).required = !isStu;
    $('#ivSubmit', el).textContent = isStu ? 'صدور فاکتور برای دانش‌آموز' : 'صدور برای همه‌ی دانش‌آموزان کلاس';
  };
  $('#ivScope', el).onchange = syncScope;
  $('#ivType', el).onchange = (e) => {
    if (e.target.value === 'buffet') {
      $('#ivScope', el).value = 'student';
      syncScope();
      $('#ivPerLbl', el).textContent = 'شرح خرید بوفه (مثلاً ساندویچ و آبمیوه)';
      if (!$('#ivPer', el).value) $('#ivPer', el).placeholder = 'مثلاً ساندویچ و آبمیوه';
    } else {
      $('#ivPerLbl', el).textContent = 'دوره / شرح خرید';
    }
  };
  $('#ivPickStu', el).onclick = async () => {
    const s = await pickStudent('انتخاب دانش‌آموز برای صدور فاکتور');
    if (s) { targetStu = s; $('#ivStuName', el).textContent = s.name; $('#ivStuName', el).classList.remove('muted'); }
  };
  $('#ivForm', el).onsubmit = (e) => { e.preventDefault(); const f = e.target; const isStu = f.scope.value === 'student';
    if (isStu && !targetStu) return toast('لطفاً ابتدا دانش‌آموز را انتخاب کنید', 'err');
    busy(e.submitter, async () => {
      const msg = isStu ? `برای «${targetStu.name}» فاکتور ${money(Number(f.amount.value))} صادر شود؟` : `برای همه‌ی دانش‌آموزان این کلاس فاکتور ${money(Number(f.amount.value))} صادر شود؟`;
      if (!(await confirmBox(msg))) return;
      const payload = isStu ? { student_id: targetStu.id, fee_type: f.fee_type.value, period: f.period.value, amount: Number(f.amount.value) } : { class_id: Number(f.class_id.value), fee_type: f.fee_type.value, period: f.period.value, amount: Number(f.amount.value) };
      const r = await post('/api/manager/invoices', payload);
      toast(`${fa(r.count)} فاکتور صادر شد`, 'ok'); mgrInvoices(el);
    });
  };
}
const SMS = { sent: ['ارسال شد', 'green'], failed: ['ناموفق', 'red'], pending: ['در صف', 'orange'] };

// انتخاب دانش‌آموز با جست‌وجوی سرور؛ نتیجه { id, name } یا null
const pickStudent = (title, hint = '') => modal({
  title,
  body: `${hint ? `<p class="small" style="margin-top:0">${hint}</p>` : ''}<div class="field"><label for="psQ">نام یا کد ملی دانش‌آموز</label><input class="input" id="psQ" autocomplete="off" placeholder="حداقل ۲ حرف"></div><div id="psList" class="list" style="margin-top:10px;max-height:46vh;overflow:auto" aria-live="polite"></div>`,
  actions: [{ label: 'انصراف', cls: 'ghost', value: null }],
  onOpen: (m, close) => {
    const q = m.querySelector('#psQ'), box = m.querySelector('#psList');
    let t;
    q.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
      const v = q.value.trim();
      if (v.length < 2) { box.innerHTML = ''; return; }
      const r = await api(`/api/manager/students?${new URLSearchParams({ q: v, limit: 20 })}`);
      box.innerHTML = r.rows.length ? r.rows.map((x) => `<button type="button" class="list-item" data-ps="${x.id}" style="width:100%;text-align:start;border:0;background:none;cursor:pointer;font:inherit"><div class="grow"><b>${esc(x.full_name)}</b><div class="tiny muted">${esc(gradeName(x.grade))} ${esc(x.class_name || '')} · <span dir="ltr">${esc(x.national_code || '—')}</span></div></div></button>`).join('') : '<div class="muted small">دانش‌آموزی پیدا نشد</div>';
    }, 250); };
    on(box, 'click', '[data-ps]', (e, b) => close({ id: Number(b.dataset.ps), name: b.querySelector('b').textContent }));
  },
}).then((v) => (v && v.id ? v : null));

export async function openSmsModal(prefill = {}) {
  const md = await api('/api/manager/meta');
  return modal({
    title: '✉️ ارسال پیامک جدید',
    wide: true,
    body: `
      <div class="stack" style="gap:14px">
        <div class="field">
          <label>گروه هدف مخاطبان</label>
          <select class="input" id="smsTargetType">
            <option value="all" ${prefill.target_type === 'all' ? 'selected' : ''}>همه دانش‌آموزان کانون</option>
            <option value="debtors" ${prefill.target_type === 'debtors' ? 'selected' : ''}>⚠️ بدهکاران حق عضویت (پرداخت‌نشده)</option>
            <option value="grade" ${prefill.target_type === 'grade' ? 'selected' : ''}>پایه تحصیلی خاص</option>
            <option value="class" ${prefill.target_type === 'class' ? 'selected' : ''}>کلاس خاص</option>
            <option value="student" ${prefill.target_type === 'student' ? 'selected' : ''}>دانش‌آموز خاص</option>
          </select>
        </div>

        <div class="field" id="boxGrade" style="display:none">
          <label>انتخاب پایه</label>
          <select class="input" id="smsGrade">
            ${md.grades.map(g => `<option value="${g}">${gradeName(g)}</option>`).join('')}
          </select>
        </div>

        <div class="field" id="boxClass" style="display:none">
          <label>انتخاب کلاس</label>
          <select class="input" id="smsClass">
            ${md.classes.map(c => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)} (${fa(c.students)} نفر)</option>`).join('')}
          </select>
        </div>

        <div class="field" id="boxStudent" style="display:none">
          <label>دانش‌آموز منتخب</label>
          <div class="row" style="gap:8px">
            <input class="input grow" id="smsStudentName" readonly value="${esc(prefill.student_name || '')}" placeholder="روی دکمه انتخاب کلیک کنید">
            <input type="hidden" id="smsStudentId" value="${esc(prefill.student_id || '')}">
            <button type="button" class="btn soft sm" id="btnPickStu">انتخاب دانش‌آموز</button>
          </div>
        </div>

        <div class="field">
          <label>گیرنده پیامک</label>
          <select class="input" id="smsRecipient">
            <option value="parent" ${prefill.recipient === 'parent' ? 'selected' : ''}>تلفن اولیا (والدین)</option>
            <option value="student" ${prefill.recipient === 'student' ? 'selected' : ''}>موبایل خود دانش‌آموز</option>
            <option value="both" ${prefill.recipient === 'both' ? 'selected' : ''}>هر دو (اولیا و دانش‌آموز)</option>
          </select>
        </div>

        <div class="field">
          <label>قالب‌های پیامک آماده (جهت درج سریع)</label>
          <select class="input" id="smsTemplate">
            <option value="">-- انتخاب متن آماده یا تایپ آزاد --</option>
            <option value="fee">یادآوری پرداخت حق عضویت کانون</option>
            <option value="meeting">اطلاع‌رسانی جلسه اولیا و مربیان</option>
            <option value="exam">یادآوری برگزاری آزمون کانون</option>
            <option value="encourage">پیام تشویقی و تقدیر از پیشرفت تحصیلی</option>
          </select>
        </div>

        <div class="field">
          <div class="row between"><label for="smsText">متن پیامک</label><span class="tiny muted" id="smsCharCount">۰ کاراکتر (۱ پیامک)</span></div>
          <textarea class="input" id="smsText" rows="4" placeholder="متن پیامک را بنویسید... برای درج نام دانش‌آموز می‌توانید از عبارت {نام} استفاده کنید.">${esc(prefill.text || '')}</textarea>
          <div class="tiny muted" style="margin-top:4px">نکته: عبارت {نام} به‌صورت خودکار با نام هر دانش‌آموز جایگزین می‌شود.</div>
        </div>
      </div>
    `,
    actions: [
      { label: 'انصراف', cls: 'ghost', value: false },
      {
        label: 'ارسال پیامک',
        onClick: async (m) => {
          const target_type = m.querySelector('#smsTargetType').value;
          const recipient = m.querySelector('#smsRecipient').value;
          const text = m.querySelector('#smsText').value.trim();
          if (!text) { toast('لطفاً متن پیامک را وارد کنید', 'err'); return false; }

          let target_value = null;
          if (target_type === 'grade') target_value = m.querySelector('#smsGrade').value;
          else if (target_type === 'class') target_value = m.querySelector('#smsClass').value;
          else if (target_type === 'student') {
            target_value = m.querySelector('#smsStudentId').value;
            if (!target_value) { toast('لطفاً دانش‌آموز را انتخاب کنید', 'err'); return false; }
          }

          const r = await post('/api/manager/sms/send', { target_type, target_value, recipient, text });
          if (r.ok) {
            toast(r.simulated ? `ارسال شبیه‌سازی شد (${fa(r.sent)} پیامک)` : `${fa(r.sent)} پیامک ارسال شد`, 'ok');
            return true;
          } else {
            toast(`ارسال نشد: ${r.errors?.[0] || 'خطا در درگاه'}`, 'err');
            return false;
          }
        }
      }
    ],
    onOpen: (m) => {
      const tt = m.querySelector('#smsTargetType');
      const bg = m.querySelector('#boxGrade'), bc = m.querySelector('#boxClass'), bs = m.querySelector('#boxStudent');
      const updateBoxes = () => {
        bg.style.display = tt.value === 'grade' ? '' : 'none';
        bc.style.display = tt.value === 'class' ? '' : 'none';
        bs.style.display = tt.value === 'student' ? '' : 'none';
      };
      tt.onchange = updateBoxes;
      updateBoxes();

      const ta = m.querySelector('#smsText'), cc = m.querySelector('#smsCharCount');
      const updateCount = () => {
        const len = ta.value.length;
        const parts = len <= 70 ? 1 : Math.ceil(len / 67);
        cc.textContent = `${fa(len)} کاراکتر (${fa(parts)} پیامک)`;
      };
      ta.oninput = updateCount;
      updateCount();

      const tmpl = m.querySelector('#smsTemplate');
      const templates = {
        fee: 'ولی گرامی دانش‌آموز {نام}، با سلام؛ لطفاً نسبت به پرداخت حق عضویت کانون نخبه‌پروری اقدام فرمایید. با تشکر، مدیریت کانون',
        meeting: 'ولی گرامی دانش‌آموز {نام}، بدین‌وسیله از جنابعالی دعوت می‌شود در جلسه اولیا و مربیان کانون در روز چهارشنبه شرکت فرمایید.',
        exam: 'دانش‌آموز گرامی {نام}، آزمون بعدی کانون روز جمعه ساعت ۹ صبح برگزار خواهد شد. لطفاً به‌موقع حضور داشته باشید.',
        encourage: 'ولی گرامی، از تلاش و پیشرفت چشمگیر تحصیلی فرزندتان {نام} در آزمون‌ها و فعالیت‌های کانون تقدیر می‌گردد.'
      };
      tmpl.onchange = () => {
        if (templates[tmpl.value]) {
          ta.value = templates[tmpl.value];
          updateCount();
        }
      };

      m.querySelector('#btnPickStu').onclick = async () => {
        const p = await pickStudent('انتخاب دانش‌آموز برای ارسال پیامک');
        if (p) {
          m.querySelector('#smsStudentId').value = p.id;
          m.querySelector('#smsStudentName').value = p.name;
        }
      };
    }
  });
}

export async function smsOutbox(el) {
  setHead('صندوق خروجی پیامک', 'وضعیت همه‌ی پیامک‌های کانون و ارسال پیامک جدید به دانش‌آموزان و اولیا', `<button class="btn sm" id="btnNewSms">${icon('send', { size: 16 })} ارسال پیامک جدید</button>`);
  const rows = await api('/api/manager/sms-outbox');
  const renderSmsTable = (list) => list.length ? `
    <div class="table-wrap"><table class="table"><thead><tr><th>گیرنده</th><th>دانش‌آموز</th><th>متن</th><th>وضعیت</th><th>زمان</th><th></th></tr></thead><tbody>
    ${list.map((m) => `<tr><td dir="ltr">${esc(m.recipient_phone)}</td><td>${esc(m.student_name || '—')}</td><td class="small">${esc(m.content)}${m.error_message ? `<div class="tiny red-t">${esc(m.error_message)}</div>` : ''}</td><td><span class="badge ${(SMS[m.status] || ['', ''])[1]}">${(SMS[m.status] || [m.status])[0]}</span></td><td class="tiny muted">${dt(m.sent_at || m.created_at)}</td><td>${m.status === 'failed' ? `<button class="btn sm soft" data-retry="${m.id}">ارسال مجدد</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
  ` : empty('inbox', 'پیامکی ثبت نشده');
  el.innerHTML = `
    <section class="card">
      <div class="row between" style="margin-bottom:14px;flex-wrap:wrap;gap:8px;align-items:center">
        <div><b>تاریخچه پیامک‌های ارسالی</b> <span class="tiny muted" id="smsCnt">(${fa(rows.length)} پیام)</span></div>
        <div class="row wrap" style="gap:8px;align-items:center">
          <input class="input" id="smsFilterQ" placeholder="جستجوی شماره، نام یا متن…" style="width:200px">
          <select class="input" id="smsFilterSt" style="width:135px">
            <option value="">همه وضعیت‌ها</option>
            <option value="sent">ارسال شد</option>
            <option value="failed">ناموفق</option>
            <option value="pending">در صف</option>
          </select>
          <button class="btn sm" id="btnNewSmsInCard">${icon('send', { size: 16 })} ارسال پیامک جدید</button>
        </div>
      </div>
      <div id="smsTableBox">${renderSmsTable(rows)}</div>
    </section>
  `;
  const paintSms = () => {
    const q = ($('#smsFilterQ', el)?.value || '').trim().toLowerCase();
    const st = $('#smsFilterSt', el)?.value || '';
    const sub = rows.filter((m) => {
      if (st && m.status !== st) return false;
      if (q && !`${m.recipient_phone || ''} ${m.student_name || ''} ${m.content || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    $('#smsCnt', el).textContent = `(${fa(sub.length)} پیام)`;
    $('#smsTableBox', el).innerHTML = renderSmsTable(sub);
  };
  $('#smsFilterQ', el)?.addEventListener('input', paintSms);
  $('#smsFilterSt', el)?.addEventListener('change', paintSms);
  on(el, 'click', '[data-retry]', (e, b) => busy(b, async () => { const r = await post(`/api/manager/sms-outbox/${b.dataset.retry}/retry`); toast(r.ok ? 'پیامک ارسال شد' : `ناموفق: ${r.error}`, r.ok ? 'ok' : ''); smsOutbox(el); }));

  const triggerNewSms = () => openSmsModal().then((res) => { if (res) smsOutbox(el); });
  const topBtn = document.getElementById('btnNewSms');
  if (topBtn) topBtn.onclick = triggerNewSms;
  $('#btnNewSmsInCard', el)?.addEventListener('click', triggerNewSms);
}

export async function mgrBarpa(el) {
  setHead('کارنامه‌های آزمون جامع برپا', 'صدور دستی یا تفکیک خودکار کارنامه با آپلود PDF نتایج');
  const [rows, unmatched, exams] = await Promise.all([api('/api/barpa-exams/reports'), api('/api/manager/barpa-exams/unmatched').catch(() => []), api('/api/manager/barpa-exams').catch(() => [])]);
  const f = (id, l, extra = '') => `<div class="field"><label for="${id}">${l}</label><input class="input" id="${id}" name="${id}" type="number" step="any" inputmode="decimal" required ${extra}></div>`;

  el.innerHTML = `
    <!-- PDF Auto-Split Upload Card -->
    <section class="card" style="margin-bottom:16px;background:linear-gradient(135deg, #f0f7ff 0%, #e6efff 100%);border:1.5px dashed #2563eb;padding:18px">
      <div class="row between" style="flex-wrap:wrap;gap:12px;align-items:center">
        <div>
          <div style="font-weight:900;font-size:16px;color:#1e40af;display:flex;align-items:center;gap:8px">
            <span class="ib blue">${icon('upload', { size: 20 })}</span>
            <span>آپلود و تفکیک خودکار کارنامه آزمون جامع برپا (PDF)</span>
          </div>
          <div class="small" style="margin-top:4px;color:#3b82f6;max-width:700px;line-height:1.6">
            فایل PDF چندصفحه‌ای نتایج آزمون برپا را بارگذاری کنید. سیستم با هوش مصنوعی و PyMuPDF به صورت خودکار کارنامه هر دانش‌آموز را تفکیک، اطلاعات دروس، تراز و پاسخ‌برگ ۱۲۰ تایی را استخراج و برای هر داوطلب در پنل ثبت می‌کند.
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input type="file" id="barpaPdfInput" accept=".pdf" multiple style="display:none">
          <button class="btn soft" id="barpaPickBtn" type="button" style="background:#fff">
            ${icon('file-text', { size: 16 })} انتخاب فایل PDF نتایج
          </button>
          <button class="btn" id="barpaStartUploadBtn" type="button" disabled style="background:#2563eb;color:#fff;font-weight:900">
            ${icon('upload', { size: 16 })} شروع تفکیک و ثبت در پنل‌ها
          </button>
        </div>
      </div>
      <div class="row wrap" style="gap:10px;margin-top:12px">
        <div class="field" style="flex:2 1 220px"><label for="bpUpTitle">عنوان آزمون</label><input class="input" id="bpUpTitle" maxlength="120" placeholder="مثلاً مرحله اول برپا"></div>
        <div class="field" style="flex:1 1 120px"><label for="bpUpGrade">پایه</label><select class="input" id="bpUpGrade">${['چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم'].map((g) => `<option${g === 'نهم' ? ' selected' : ''}>${g}</option>`).join('')}</select></div>
        <div class="field" style="flex:1 1 100px"><label for="bpUpStage">مرحله</label><input class="input" id="bpUpStage" type="number" min="1" max="20" inputmode="numeric"></div>
      </div>
      <div class="tiny muted" style="margin-top:6px">کارنامه‌ها اول با کد ملی یا نام کاربری و در صورت نبودن با نام و نام خانوادگی دانش‌آموز تطبیق داده می‌شوند و حساب جدیدی ساخته نمی‌شود. <b>می‌توانید چند فایل PDF را هم‌زمان انتخاب کنید؛ پایه و مرحلهٔ هر فایل از نام آن تشخیص داده می‌شود.</b></div>
      <div id="barpaUploadStatus" class="small bold" style="margin-top:10px;display:none;color:#1e40af"></div>
    </section>

    <!-- Single Student File Upload Card (Fallback for failed/unmatched reports) -->
    <section class="card" id="bpSingleUploadCard" style="margin-bottom:16px;border:1.5px solid #0b6b70;background:#f6fbfa">
      <div class="row between wrap" style="gap:10px;margin-bottom:10px">
        <div>
          <div style="font-weight:900;font-size:15px;color:#0b6b70;display:flex;align-items:center;gap:8px">
            <span class="ib">${icon('upload', { size: 18 })}</span>
            <span>ارسال فردی کارنامه با انتخاب فایل (برای موارد خطادار)</span>
          </div>
          <div class="tiny muted" style="margin-top:4px">اگر ارسال کارنامهٔ دانش‌آموزی در آپلود گروهی خطا داد یا تطبیق نخورد، می‌توانید دانش‌آموز را انتخاب کرده و فایل PDF یا تصویر کارنامهٔ او را به‌صورت فردی مستقیماً در پنلش ثبت کنید.</div>
        </div>
      </div>
      <div class="row wrap" style="gap:10px;align-items:flex-end">
        <div class="field" style="flex:1.4 1 200px">
          <label for="bpSingleStBtn">دانش‌آموز</label>
          <input type="hidden" id="bpSingleSt">
          <button type="button" class="btn soft" id="bpSingleStBtn" style="width:100%;justify-content:flex-start">${icon('search', { size: 16 })} <span id="bpSingleStName">انتخاب دانش‌آموز</span></button>
        </div>
        ${exams.length ? `<div class="field" style="flex:1.4 1 200px"><label for="bpSingleExamPick">انتخاب از آزمون‌های ثبت‌شده (اختیاری)</label><select class="input" id="bpSingleExamPick"><option value="">آزمون جدید / دلخواه</option>${exams.map((x) => `<option value="${esc(x.exam_id)}" data-title="${esc(x.exam_title)}" data-grade="${esc(x.grade || 'نهم')}">${esc(x.exam_title)}</option>`).join('')}</select></div>` : ''}
        <div class="field" style="flex:1.5 1 200px"><label for="bpSingleTitle">عنوان آزمون</label><input class="input" id="bpSingleTitle" maxlength="120" value="آزمون جامع طرح برپا"></div>
        <div class="field" style="flex:0.8 1 110px"><label for="bpSingleGrade">پایه</label><select class="input" id="bpSingleGrade">${['چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم'].map((g) => `<option${g === 'نهم' ? ' selected' : ''}>${g}</option>`).join('')}</select></div>
        <div class="field" style="flex:0.6 1 90px"><label for="bpSingleStage">مرحله</label><input class="input" id="bpSingleStage" type="number" min="1" max="20" inputmode="numeric"></div>
      </div>
      <div class="row wrap" style="gap:8px;margin-top:12px;align-items:center">
        <input type="file" id="bpSingleFileInput" accept=".pdf,image/*" style="display:none">
        <button class="btn soft" id="bpSinglePickBtn" type="button">${icon('file-text', { size: 16 })} انتخاب فایل کارنامه (PDF یا تصویر)</button>
        <button class="btn" id="bpSingleSendBtn" type="button" disabled>${icon('upload', { size: 16 })} ارسال فردی کارنامه</button>
        <span id="bpSingleStatus" class="small muted"></span>
      </div>
    </section>

    ${exams.length ? `<section class="card" id="bpExams" style="margin-bottom:16px">
      <div class="card-title">${icon('database', { size: 18 })} آزمون‌های ثبت‌شده (${num(exams.length)})</div>
      <p class="small muted" style="margin-top:0">اگر فایل اشتباه آپلود شده، آزمون را حذف کنید و فایل درست را دوباره آپلود کنید. حذف، کارنامه همه‌ی دانش‌آموزان آن آزمون را از پنل‌هایشان برمی‌دارد.</p>
      <div class="table-wrap"><table class="table"><thead><tr><th>آزمون</th><th>پایه</th><th>کارنامه</th><th>تطبیق‌نشده</th><th></th></tr></thead><tbody>${exams.map((x) => `<tr><td><b>${esc(x.exam_title)}</b></td><td>${esc(x.grade || '—')}</td><td>${num(x.reports)}</td><td>${num(x.unmatched)}</td><td><button class="btn sm red" data-delexam="${esc(x.exam_id)}" data-title="${esc(x.exam_title)}" data-n="${x.reports}">${icon('trash', { size: 16 })} حذف و آپلود دوباره</button></td></tr>`).join('')}</tbody></table></div>
    </section>` : ''}

    ${unmatched.length ? `<section class="card" id="bpUnmatched" style="margin-bottom:16px;border:1.5px solid var(--sun-400,#f5b041)">
      <div class="card-title">${icon('alert', { size: 18 })} کارنامه‌های تطبیق‌نشده (${num(unmatched.length)})</div>
      <p class="small muted" style="margin-top:0">این کارنامه‌ها با کد ملی یا نام کاربری هیچ دانش‌آموزی تطبیق نخوردند و در پنل کسی ثبت نشده‌اند. دانش‌آموز درست را انتخاب کنید.</p>
      <div class="table-wrap"><table class="table"><thead><tr><th>آزمون</th><th>صفحه</th><th>نام در کارنامه</th><th>کد داوطلبی</th><th></th></tr></thead><tbody>${unmatched.map((u) => `<tr><td class="tiny">${esc(u.exam_id)}</td><td>${fa(u.page ?? '—')}</td><td><b>${esc(u.full_name || '—')}</b></td><td dir="ltr">${esc(u.candidate_code || '—')}</td><td><div class="row" style="gap:4px"><button class="btn sm" data-match="${u.id}" data-name="${esc(u.full_name || '')}">تطبیق با دانش‌آموز</button><button class="btn sm ghost" data-delun="${u.id}" aria-label="حذف این مورد" title="حذف این مورد">${icon('trash', { size: 16 })}</button></div></td></tr>`).join('')}</tbody></table></div>
    </section>` : ''}

    <div class="grid c3">
      <form id="bpForm" class="card" aria-label="ثبت دستی کارنامه">
        <div class="card-title">ثبت دستی تک‌کارنامه</div>
        <div class="stack">
          <div class="field">
            <label for="bpStBtn">دانش‌آموز</label>
            <input type="hidden" id="bpSt">
            <button type="button" class="btn soft" id="bpStBtn" style="justify-content:flex-start">${icon('search', { size: 16 })} <span id="bpStName">انتخاب دانش‌آموز</span></button>
          </div>
          <div class="field">
            <label for="bpTi">عنوان آزمون</label>
            <input class="input" id="bpTi" value="آزمون جامع طرح برپا" required maxlength="120">
          </div>
          ${f('overall_traz', 'تراز کل')}
          ${f('overall_rank_all', 'رتبه کشوری')}
          ${f('overall_rank_center', 'رتبه در کانون')}
          ${f('total_attendees', 'تعداد شرکت‌کنندگان کشوری')}
          ${f('overall_percentage', 'درصد کل', 'min="0" max="100"')}
          ${f('overall_correct', 'تعداد درست')}
          ${f('overall_wrong', 'تعداد غلط')}
          ${f('overall_unanswered', 'تعداد نزده')}
          ${f('total_questions', 'کل سؤال‌ها')}
          <div class="tiny muted">همه‌ی مقدارها را از کارنامه‌ی رسمی وارد کنید؛ فیلد خالی ثبت نمی‌شود.</div>
          <button class="btn" type="submit">ثبت و صدور دستی</button>
        </div>
      </form>

      <section class="card span2">
        <div class="card-title">کارنامه‌های صادرشده آزمون جامع (${num(rows.length)})</div>
        ${barpaList(rows, { student: true })}
      </section>
    </div>
  `;

  // PDF Upload Handlers
  const fileInput = $('#barpaPdfInput', el);
  const pickBtn = $('#barpaPickBtn', el);
  const uploadBtn = $('#barpaStartUploadBtn', el);
  const statusDiv = $('#barpaUploadStatus', el);
  let selectedFiles = [];
  const STAGE_WORDS = { 'اول': 1, 'دوم': 2, 'سوم': 3, 'چهارم': 4, 'پنجم': 5, 'ششم': 6, 'هفتم': 7, 'هشتم': 8, 'نهم': 9, 'دهم': 10 };
  const GRADE_WORDS = ['چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم'];
  const fileMeta = (file) => {
    const name = String(file.name || '').replace(/\.pdf$/i, '').replace(/[_\-]+/g, ' ');
    const grade = GRADE_WORDS.find((g) => name.includes(g)) || $('#bpUpGrade', el).value || 'نهم';
    let stage = '';
    const m = name.match(/(?:مرحله|stage)\s*([0-9۰-۹]+|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم)/i);
    if (m) {
      const raw = m[1];
      stage = STAGE_WORDS[raw] || raw.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    }
    const globalStage = $('#bpUpStage', el).value.trim();
    return { grade, stage: String(stage || globalStage || ''), title: $('#bpUpTitle', el).value.trim() || undefined };
  };

  pickBtn.onclick = () => fileInput.click();

  fileInput.onchange = () => {
    selectedFiles = Array.from(fileInput.files || []).slice(0, 30);
    if (!selectedFiles.length) { uploadBtn.disabled = true; statusDiv.style.display = 'none'; return; }
    statusDiv.style.display = 'block';
    statusDiv.innerHTML = `<div>${fa(selectedFiles.length)} فایل انتخاب شد:</div><div style="font-weight:500;margin-top:4px">${selectedFiles.map((f) => {
      const m = fileMeta(f);
      return `${esc(f.name)} <span class="muted">(${Math.round(f.size / 1024)} کیلوبایت · پایه ${esc(m.grade)}${m.stage ? ` · مرحله ${fa(m.stage)}` : ''})</span>`;
    }).join('<br>')}</div>`;
    uploadBtn.disabled = false;
  };

  uploadBtn.onclick = () => busy(uploadBtn, async () => {
    if (!selectedFiles.length) return;
    const files = selectedFiles.slice();
    let total = 0, byName = 0, unmatched = 0, failed = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const meta = fileMeta(file);
      statusDiv.textContent = `در حال ارسال فایل ${fa(i + 1)} از ${fa(files.length)}: ${file.name} — لطفاً شکیبا باشید...`;
      try {
        const filePayload = await fileToData(file, 50);
        const res = await post('/api/manager/barpa-exams/upload', {
          file: filePayload,
          exam_title: meta.title,
          grade: meta.grade,
          stage: meta.stage || undefined,
        });
        total += Number(res.count || 0);
        byName += Number(res.matched_by_name || 0);
        unmatched += Number(res.unmatched_count || 0);
      } catch (err) {
        failed++;
        console.error('barpa upload failed', file.name, err);
      }
    }
    toast(`${fa(total)} کارنامه از ${fa(files.length - failed)} فایل ثبت شد${byName ? ` (${fa(byName)} مورد با نام تطبیق خورد)` : ''}${unmatched ? ` · ${fa(unmatched)} مورد تطبیق داده نشد` : ''}${failed ? ` · ${fa(failed)} فایل خطا داشت` : ''}`, unmatched || failed ? 'error' : 'ok');
    await mgrBarpa(el);
    if (unmatched) $('#bpUnmatched', el)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  on(el, 'click', '[data-delexam]', async (e, b) => {
    if (!(await confirmBox(`آزمون «${b.dataset.title}» با ${fa(b.dataset.n)} کارنامه از پنل همه‌ی دانش‌آموزان حذف شود؟ این کار برگشت‌پذیر نیست (فقط از پشتیبان شبانه می‌شود برگرداند).`, 'حذف'))) return;
    await busy(b, async () => { await del(`/api/manager/barpa-exams?exam_id=${encodeURIComponent(b.dataset.delexam)}`); });
    toast('آزمون حذف شد؛ حالا فایل درست را آپلود کنید', 'ok');
    await mgrBarpa(el);
    const t = $('#bpUpTitle', el); if (t) t.value = b.dataset.title;
    $('#barpaPickBtn', el)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  on(el, 'click', '[data-delun]', async (e, b) => {
    if (await confirmBox('این مورد تطبیق‌نشده حذف شود؟', 'حذف')) busy(b, async () => { await del(`/api/manager/barpa-exams/unmatched/${b.dataset.delun}`); mgrBarpa(el); });
  });

  on(el, 'click', '[data-match]', async (e, b) => {
    const st = await pickStudent('تطبیق کارنامه با دانش‌آموز', `نام در کارنامه: <b>${esc(b.dataset.name || '—')}</b>`);
    if (!st) return;
    await post(`/api/manager/barpa-exams/unmatched/${b.dataset.match}/match`, { student_id: st.id });
    toast(`کارنامه برای ${st.name} ثبت شد`, 'ok');
    mgrBarpa(el);
  });
  $('#bpStBtn', el).onclick = async () => {
    const st = await pickStudent('انتخاب دانش‌آموز');
    if (!st) return;
    $('#bpSt', el).value = st.id;
    $('#bpStName', el).textContent = st.name;
  };

  // Single-student Barpa file upload handlers
  let selectedSingleFile = null;
  const sPickBtn = $('#bpSinglePickBtn', el);
  const sFileIn = $('#bpSingleFileInput', el);
  const sSendBtn = $('#bpSingleSendBtn', el);
  const sStatus = $('#bpSingleStatus', el);
  const sExamPick = $('#bpSingleExamPick', el);
  if (sExamPick) {
    sExamPick.onchange = () => {
      const opt = sExamPick.selectedOptions[0];
      if (opt && opt.value) {
        $('#bpSingleTitle', el).value = opt.dataset.title || '';
        $('#bpSingleGrade', el).value = opt.dataset.grade || 'نهم';
      }
    };
  }
  $('#bpSingleStBtn', el).onclick = async () => {
    const st = await pickStudent('انتخاب دانش‌آموز برای ارسال فردی کارنامه');
    if (!st) return;
    $('#bpSingleSt', el).value = st.id;
    $('#bpSingleStName', el).textContent = st.name;
  };
  sPickBtn.onclick = () => sFileIn.click();
  sFileIn.onchange = () => {
    if (sFileIn.files && sFileIn.files[0]) {
      selectedSingleFile = sFileIn.files[0];
      sStatus.textContent = `فایل انتخاب‌شده: ${selectedSingleFile.name} (${Math.round(selectedSingleFile.size / 1024)} کیلوبایت)`;
      sSendBtn.disabled = false;
    }
  };
  sSendBtn.onclick = () => busy(sSendBtn, async () => {
    const sid = Number($('#bpSingleSt', el).value);
    if (!sid) return toast('ابتدا دانش‌آموز را انتخاب کنید', 'err');
    if (!selectedSingleFile) return toast('فایل کارنامه را انتخاب کنید', 'err');
    sStatus.textContent = 'در حال ارسال و ثبت کارنامه فردی...';
    const file = await fileToData(selectedSingleFile);
    const examPickVal = sExamPick ? sExamPick.value : '';
    const res = await post('/api/manager/barpa-exams/upload-single', {
      student_id: sid,
      file,
      exam_id: examPickVal || undefined,
      exam_title: $('#bpSingleTitle', el).value.trim() || undefined,
      grade: $('#bpSingleGrade', el).value,
      stage: $('#bpSingleStage', el).value || undefined,
    });
    toast(`کارنامه فردی برای «${res.student_name}» ثبت شد${res.parsed ? ' (استخراج کامل خودکار انجام شد)' : ' (فایل کارنامه پیوست شد)'}`, 'ok');
    await mgrBarpa(el);
  });

  // Manual Form Submit Handler
  $('#bpForm', el).onsubmit = (e) => {
    e.preventDefault();
    const g = e.target;
    if (!$('#bpSt', g).value) { toast('دانش‌آموز را انتخاب کنید'); return; }
    busy(e.submitter, async () => {
      const rec = { student_id: Number($('#bpSt', g).value) };
      for (const k of ['overall_traz', 'overall_rank_all', 'overall_rank_center', 'total_attendees', 'overall_percentage', 'overall_correct', 'overall_wrong', 'overall_unanswered', 'total_questions']) {
        rec[k] = Number(g[k].value);
      }
      await post('/api/manager/barpa-exams/reports', { exam_title: $('#bpTi', g).value, grade: 'نهم', records: [rec] });
      toast('کارنامه ثبت شد', 'ok');
      mgrBarpa(el);
    });
  };
}

// ================= استودیوی جامع طرح آزمون هوش و استعداد تحلیلی =================
// سبد آزمون باید بعد از بارگذاری مجدد صفحه هم باقی بماند (قبلاً با رفرش صفر می‌شد)
const HOOSH_BASKET_KEY = 'roshd.hoosh.basket.v1';
function readHooshBasket() {
  try {
    const raw = localStorage.getItem(HOOSH_BASKET_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => x && x.bookId && Number(x.pageNum) > 0) : [];
  } catch { return []; }
}
function saveHooshBasket() {
  try { localStorage.setItem(HOOSH_BASKET_KEY, JSON.stringify(window._examBasket || [])); } catch { /* حافظه مرورگر در دسترس نیست */ }
}
if (!window._examBasket) window._examBasket = readHooshBasket();

export async function hooshStudio(el) {
  setHead('استودیوی طرح آزمون هوش و استعداد تحلیلی', 'طراحی دفترچه آزمون چاپی A4 و صدور پاسخ‌برگ ۴ گزینه‌ای');

  const books = await api('/api/exam-books');
  let activeBookId = books[0]?.id || 'hoosh_6';
  let activeBook = books.find((b) => b.id === activeBookId) || books[0];
  let topics = await api(`/api/exam-books/${activeBookId}/topics`);
  let activeTopic = topics[0] || null;
  let activeSection = 'all';
  let activeChapter = 'all';
  let searchWord = '';
  let bookRequest = 0;

  const examConfig = {
    title: 'آزمون هوش و استعداد تحلیلی',
    grade: activeBook?.grade || 'ششم',
    duration: 45,
    hasNegativeScore: true,
    answerSheetCount: 60,
    teacher: 'استاد کانون نخبه‌پروری',
    date: jdate(new Date())
  };

  function renderStudio() {
    const sections = [...new Set(topics.map((t) => t.sectionTitle || 'سایر'))];
    const availableChapters = [...new Set(
      topics.filter((t) => activeSection === 'all' || t.sectionTitle === activeSection)
            .map((t) => t.chapterTitle || 'سایر')
    )];

    const filteredTopics = topics.filter((t) => {
      if (activeSection !== 'all' && t.sectionTitle !== activeSection) return false;
      if (activeChapter !== 'all' && t.chapterTitle !== activeChapter) return false;
      if (searchWord && !t.title.includes(searchWord) && !(t.chapterTitle || '').includes(searchWord)) return false;
      return true;
    });

    if (!activeTopic || !filteredTopics.includes(activeTopic)) {
      activeTopic = filteredTopics[0] || null;
    }

    const basket = window._examBasket;

    el.innerHTML = `
      <section class="card roshd-studio-tools" aria-labelledby="studioBookTitle">
        <h2 id="studioBookTitle">کتاب منبع</h2>
        <div class="row wrap roshd-studio-books" role="group" aria-labelledby="studioBookTitle">
          ${books.map((b) => `
            <button class="btn sm ${b.id === activeBookId ? '' : 'ghost'}" data-book="${b.id}" type="button" aria-pressed="${b.id === activeBookId}">
              ${esc(b.title)} (${esc(b.grade)})
            </button>
          `).join('')}
        </div>
        <div class="row wrap roshd-studio-actions" role="group" aria-label="ابزارهای آزمون">
            <button class="btn" id="openPrintBookletBtn" type="button" ${basket.length === 0 ? 'disabled' : ''}>
              ${icon('printer', { size: 16 })} چاپ دفترچه آزمون (${num(basket.length)} برگه)
            </button>
            <button class="btn ghost" id="openPrintAnswerSheetBtn" type="button">
              ${icon('file-check', { size: 16 })} چاپ پاسخ‌برگ ۴ گزینه‌ای
            </button>
            <button class="btn soft" id="openAiPromptBtn" type="button">
              ${icon('sparkles', { size: 16 })} پرامپت هوش مصنوعی
            </button>
        </div>
      </section>

      <!-- Studio 2-Column Layout -->
      <div class="grid c3" style="gap:16px">
        
        <!-- Left Column: Topics Syllabus & Filters -->
        <div class="card" style="height:fit-content">
          <div class="card-title" style="margin-bottom:12px">فهرست مباحث کتاب (${num(filteredTopics.length)} مبحث)</div>
          
          <div class="stack" style="gap:8px;margin-bottom:12px">
            <input class="input" id="topicSearchInput" placeholder="جستجوی عنوان مبحث..." value="${esc(searchWord)}" style="font-size:12px">
            
            <div class="row" style="gap:6px">
              <select class="input" id="sectionSelect" style="font-size:12px">
                <option value="all">همه بخش‌ها</option>
                ${sections.map((s) => `<option value="${esc(s)}" ${activeSection === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
              </select>
              <select class="input" id="chapterSelect" style="font-size:12px">
                <option value="all">همه فصل‌ها</option>
                ${availableChapters.map((c) => `<option value="${esc(c)}" ${activeChapter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Topics List -->
          <div class="list" style="max-height:550px;overflow-y:auto;padding-left:4px" id="topicsContainer">
            ${filteredTopics.length ? filteredTopics.map((t) => {
              const isSelected = activeTopic && activeTopic.id === t.id;
              return `
                <div class="list-item topic-item" data-id="${t.id}" style="cursor:pointer;background:${isSelected ? '#eff6ff' : ''};border:1px solid ${isSelected ? '#3b82f6' : 'transparent'};border-radius:8px;padding:8px 10px;margin-bottom:4px">
                  <div class="grow">
                    <div style="font-weight:${isSelected ? '900' : '700'};font-size:12px;color:${isSelected ? '#1d4ed8' : 'inherit'}">
                      ${num(t.id)}. ${esc(t.title)}
                    </div>
                    <div class="tiny muted" style="margin-top:2px">
                      ${esc(t.sectionTitle || '')} › ${esc(t.chapterTitle || '')}
                    </div>
                  </div>
                  <span class="badge sm" style="background:#f1f5f9;color:#475569">${num(t.pageCount || 2)} برگه</span>
                </div>
              `;
            }).join('') : empty('book', 'مبحثی یافت نشد')}
          </div>
        </div>

        <!-- Right Column: Question Pages Slide Preview & Exam Basket -->
        <div class="span2 stack" style="gap:16px">
          
          <!-- Active Topic Header Card -->
          ${activeTopic ? `
            <div class="card">
              <div class="row between" style="flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border)">
                <div>
                  <div style="display:flex;align-items:center;gap:6px">
                    <span class="badge blue">مبحث ${num(activeTopic.id)}</span>
                    <span class="tiny muted">${esc(activeTopic.sectionTitle || '')} › ${esc(activeTopic.chapterTitle || '')}</span>
                  </div>
                  <div style="font-size:18px;font-weight:900;color:#0f172a;margin-top:4px">${esc(activeTopic.title)}</div>
                  <div class="tiny muted" style="margin-top:2px">
                    برگه‌های منبع: صفحه ${num(activeTopic.bookStartPage || activeTopic.pdfStartPage)} تا ${num(activeTopic.bookEndPage || activeTopic.pdfEndPage)} کتاب
                  </div>
                </div>

                <div style="display:flex;gap:6px">
                  <button class="btn sm soft" id="addAllTopicPagesBtn" type="button">
                    ${icon('plus', { size: 14 })} افزودن همه برگه‌های این مبحث به سبد
                  </button>
                </div>
              </div>

              <!-- Question Pages Grid Preview -->
              <div class="grid c2" style="gap:16px" id="pagesPreviewGrid">
                ${Array.from({ length: (activeTopic.pdfEndPage - activeTopic.pdfStartPage + 1) || 1 }).map((_, idx) => {
                  const pageNum = (activeTopic.pdfStartPage || 1) + idx;
                  const imgUrl = bookPageUrl(activeBookId, pageNum);
                  const inBasket = basket.some((b) => b.bookId === activeBookId && b.pageNum === pageNum);

                  return `
                    <div class="card" style="padding:10px;border:1.5px solid ${inBasket ? '#2563eb' : 'var(--border)'};background:${inBasket ? '#f8faff' : '#fff'};border-radius:12px">
                      <div class="row between" style="margin-bottom:8px;align-items:center">
                        <span class="small bold">برگه شماره ${num(pageNum)}</span>
                        <button class="btn sm ${inBasket ? 'soft' : ''}" data-page="${pageNum}" data-toggle-page style="${inBasket ? 'color:#b91c1c;border-color:#fca5a5' : 'background:#2563eb;color:#fff'}">
                          ${inBasket ? 'حذف از سبد' : '+ افزودن به آزمون'}
                        </button>
                      </div>
                      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;height:380px;display:flex;align-items:center;justify-content:center;cursor:pointer" data-zoom-img="${imgUrl}">
                        <img src="${imgUrl}" alt="صفحه ${pageNum}" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain" onerror="this.hidden=true;this.nextElementSibling.hidden=false" /><div hidden role="status" style="padding:20px;text-align:center;color:#475569"><b>تصویر صفحه بارگذاری نشد</b><p>دوباره تلاش کنید؛ در صورت تکرار، به مدیر اطلاع دهید.</p><button type="button" class="btn sm soft" onclick="event.stopPropagation();const box=this.parentElement;const img=box.previousElementSibling;box.hidden=true;img.hidden=false;img.src=img.src">تلاش دوباره</button></div>
                      </div>
                      <div class="row between tiny muted" style="margin-top:8px">
                        <span>کیفیت اسکن: استاندارد ۳۰۰DPI</span>
                        <span style="color:#2563eb;font-weight:700;cursor:pointer" data-zoom-img="${imgUrl}">بزرگ‌نمایی</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          <!-- Exam Basket & Settings Drawer -->
          <div class="card" style="border:1.5px solid #2563eb">
            <div class="card-title row between" style="align-items:center">
              <div style="display:flex;align-items:center;gap:8px">
                <span class="ib blue">${icon('clipboard', { size: 18 })}</span>
                <span>سبد برگه‌های آزمون انتخابی (${num(basket.length)} برگه انتخاب‌شده)</span>
              </div>
              ${basket.length ? `<button class="btn sm soft" id="clearBasketBtn" style="color:#b91c1c">خالی‌کردن سبد</button>` : ''}
            </div>

            ${basket.length ? `
              <!-- Basket Items Chips -->
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;padding:10px;background:#f8fafc;border-radius:8px">
                ${basket.map((item, idx) => `
                  <div style="display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;font-size:11px">
                    <span style="font-weight:700">برگه ${num(item.pageNum)}</span>
                    <span class="tiny muted">(${esc(item.topicTitle)})</span>
                    <button class="icon-btn" data-remove-basket="${idx}" style="cursor:pointer;color:#b91c1c;border:0;background:none;padding:0;margin-right:4px">✕</button>
                  </div>
                `).join('')}
              </div>

              <!-- Exam Configuration Fields -->
              <div class="grid c3" style="gap:10px;margin-bottom:16px">
                <div class="field">
                  <label class="tiny muted">عنوان آزمون</label>
                  <input class="input" id="cfgTitle" value="${esc(examConfig.title)}" style="font-size:12px">
                </div>
                <div class="field">
                  <label class="tiny muted">پایه تحصیلی</label>
                  <input class="input" id="cfgGrade" value="${esc(examConfig.grade)}" style="font-size:12px">
                </div>
                <div class="field">
                  <label class="tiny muted">مدت پاسخگویی (دقیقه)</label>
                  <input class="input" id="cfgDuration" type="number" value="${examConfig.duration}" style="font-size:12px">
                </div>
                <div class="field">
                  <label class="tiny muted">تعداد سؤال پاسخ‌برگ</label>
                  <input class="input" id="cfgAnswerCount" type="number" min="10" max="200" step="5" value="${Number(examConfig.answerSheetCount) || 60}" style="font-size:12px">
                </div>
              </div>

              <div class="row between" style="flex-wrap:wrap;gap:8px;padding-top:12px;border-top:1px solid var(--border)">
                <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                  <input type="checkbox" id="cfgNegative" ${examConfig.hasNegativeScore ? 'checked' : ''}> نمره منفی لحاظ شود (یک سوم غلط)
                </label>

                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button class="btn" id="extractTextExamBtn" type="button" style="background:#7c3aed;color:#fff;font-weight:800">
                    ${icon('sparkles', { size: 16 })} استخراج آزمون متنی (بدون شکل)
                  </button>
                  <button class="btn" id="publishVisualExamBtn" type="button" style="background:#059669;color:#fff;font-weight:800">
                    ${icon('file-check', { size: 16 })} تعریف آزمون تصویری برای کلاس‌ها
                  </button>
                  <button class="btn" id="basketPrintBtn" type="button" style="background:#2563eb;color:#fff;font-weight:900">
                    ${icon('printer', { size: 16 })} پیش‌نمایش و چاپ آزمون (A4)
                  </button>
                </div>
              </div>
            ` : `
              <div style="text-align:center;padding:24px 0" class="muted small">
                هنوز برگه‌ای به سبد آزمون اضافه نشده است. از مباحث سمت راست، برگه‌های سوال مورد نظر را انتخاب و دکمه «+ افزودن به آزمون» را بزنید.
              </div>
            `}
          </div>

        </div>
      </div>
    `;

    bindStudioEvents();
  }

  function bindStudioEvents() {
    // Book selection
    $$('button[data-book]', el).forEach((b) => {
      b.onclick = async () => {
        const nextBook = b.dataset.book;
        const request = ++bookRequest;
        if (nextBook === activeBookId) return;
        let nextTopics;
        try {
          nextTopics = await api(`/api/exam-books/${nextBook}/topics`);
        } catch (error) {
          if (request === bookRequest && el.isConnected) toast(error.message, 'err');
          return;
        }
        if (request !== bookRequest || !el.isConnected) return;
        activeBookId = nextBook;
        activeBook = books.find((x) => x.id === activeBookId) || books[0];
        examConfig.grade = activeBook?.grade || 'ششم';
        topics = nextTopics;
        activeTopic = topics[0] || null;
        activeSection = 'all';
        activeChapter = 'all';
        renderStudio();
        $('button[data-book][aria-pressed="true"]', el)?.focus({ preventScroll: true });
      };
    });

    // Topic search and filters
    const searchInput = $('#topicSearchInput', el);
    if (searchInput) {
      searchInput.oninput = () => {
        searchWord = searchInput.value.trim();
        // بازسازی کامل نما نباید تمرکز، مکان‌نما و موقعیت اسکرول فهرست را از بین ببرد
        const caret = searchInput.selectionStart ?? searchInput.value.length;
        const listScroll = $('#topicsContainer', el)?.scrollTop || 0;
        renderStudio();
        const nextInput = $('#topicSearchInput', el);
        if (nextInput) {
          nextInput.focus({ preventScroll: true });
          const pos = Math.min(caret, nextInput.value.length);
          try { nextInput.setSelectionRange(pos, pos); } catch { /* برخی مرورگرها اجازه نمی‌دهند */ }
        }
        const nextList = $('#topicsContainer', el);
        if (nextList) nextList.scrollTop = listScroll;
      };
    }

    const secSel = $('#sectionSelect', el);
    if (secSel) {
      secSel.onchange = () => {
        activeSection = secSel.value;
        activeChapter = 'all';
        renderStudio();
      };
    }

    const chpSel = $('#chapterSelect', el);
    if (chpSel) {
      chpSel.onchange = () => {
        activeChapter = chpSel.value;
        renderStudio();
      };
    }

    // Select topic
    $$('.topic-item', el).forEach((ti) => {
      ti.onclick = () => {
        const tid = Number(ti.dataset.id);
        activeTopic = topics.find((t) => t.id === tid) || null;
        renderStudio();
      };
    });

    // Toggle page in basket
    $$('button[data-toggle-page]', el).forEach((btn) => {
      btn.onclick = () => {
        const pageNum = Number(btn.dataset.page);
        const idx = window._examBasket.findIndex((b) => b.bookId === activeBookId && b.pageNum === pageNum);
        if (idx !== -1) {
          window._examBasket.splice(idx, 1);
        } else {
          const imgUrl = bookPageUrl(activeBookId, pageNum);
          window._examBasket.push({
            bookId: activeBookId,
            bookTitle: activeBook?.title || 'هوش کمپلکس',
            topicId: activeTopic?.id || 1,
            topicTitle: activeTopic?.title || 'مبحث هوش',
            pageNum,
            imageUrl: imgUrl
          });
        }
        saveHooshBasket();
        renderStudio();
      };
    });

    // Add all pages of active topic
    const addAllBtn = $('#addAllTopicPagesBtn', el);
    if (addAllBtn && activeTopic) {
      addAllBtn.onclick = () => {
        const start = activeTopic.pdfStartPage || 1;
        const end = activeTopic.pdfEndPage || start;
        for (let p = start; p <= end; p++) {
          if (!window._examBasket.some((b) => b.bookId === activeBookId && b.pageNum === p)) {
            const imgUrl = bookPageUrl(activeBookId, p);
            window._examBasket.push({
              bookId: activeBookId,
              bookTitle: activeBook?.title || 'هوش کمپلکس',
              topicId: activeTopic.id,
              topicTitle: activeTopic.title,
              pageNum: p,
              imageUrl: imgUrl
            });
          }
        }
        toast(`همه برگه‌های مبحث «${activeTopic.title}» به سبد اضافه شد`, 'ok');
        saveHooshBasket();
        renderStudio();
      };
    }

    // Remove single basket item
    $$('button[data-remove-basket]', el).forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.removeBasket);
        window._examBasket.splice(idx, 1);
        saveHooshBasket();
        renderStudio();
      };
    });

    // Clear basket
    const clearBtn = $('#clearBasketBtn', el);
    if (clearBtn) {
      clearBtn.onclick = () => {
        window._examBasket = [];
        saveHooshBasket();
        renderStudio();
      };
    }

    // Image Zoom Modal
    $$('[data-zoom-img]', el).forEach((item) => {
      item.onclick = (e) => {
        if (e.target.tagName === 'BUTTON') return;
        const url = item.dataset.zoomImg;
        modal({
          title: 'پیش‌نمایش باکیفیت برگه سؤال',
          wide: true,
          body: `<div style="text-align:center"><img src="${url}" style="max-width:100%;max-height:80vh;object-fit:contain;border:1px solid #cbd5e1;border-radius:8px" /></div>`,
          actions: [{ label: 'بستن', onClick: () => {} }]
        });
      };
    });

    // Config updates
    const tInput = $('#cfgTitle', el);
    if (tInput) tInput.onchange = () => { examConfig.title = tInput.value.trim(); };
    const gInput = $('#cfgGrade', el);
    if (gInput) gInput.onchange = () => { examConfig.grade = gInput.value.trim(); };
    const dInput = $('#cfgDuration', el);
    if (dInput) dInput.onchange = () => { examConfig.duration = Number(dInput.value) || 45; };
    const acInput = $('#cfgAnswerCount', el);
    if (acInput) acInput.onchange = () => {
      const v = Math.floor(Number(acInput.value));
      examConfig.answerSheetCount = v >= 10 && v <= 200 ? v : 60;
      acInput.value = examConfig.answerSheetCount;
    };
    const nInput = $('#cfgNegative', el);
    if (nInput) nInput.onchange = () => { examConfig.hasNegativeScore = nInput.checked; };

    // Print & Publish Actions
    $('#openPrintBookletBtn', el)?.addEventListener('click', () => openPrintModal('exam'));
    $('#basketPrintBtn', el)?.addEventListener('click', () => openPrintModal('exam'));
    $('#openPrintAnswerSheetBtn', el)?.addEventListener('click', () => openPrintModal('answers'));
    $('#openAiPromptBtn', el)?.addEventListener('click', openAiPromptModal);
    $('#extractTextExamBtn', el)?.addEventListener('click', openExtractTextExamModal);
    $('#publishVisualExamBtn', el)?.addEventListener('click', openPublishVisualExamModal);
  }

  async function fetchTeacherClassesForExam() {
    try {
      const d = await api('/api/teacher/overview');
      return d.classes || [];
    } catch {
      try {
        const md = await api('/api/manager/meta');
        return md.classes || [];
      } catch { return []; }
    }
  }

  async function openExtractTextExamModal() {
    const basket = window._examBasket;
    if (!basket.length) return toast('ابتدا برگه‌های کتاب را به سبد اضافه کنید', 'err');
    const teacherCls = await fetchTeacherClassesForExam();
    if (!teacherCls.length) return toast('کلاسی برای تعریف آزمون یافت نشد', 'err');

    let extracted = [];
    const btn = $('#extractTextExamBtn', el);
    await busy(btn, async () => {
      const r = await post('/api/teacher/exams/extract-hoosh', {
        book_id: basket[0].bookId,
        pages: basket.map((b) => b.pageNum),
        subject: 'هوش و استعداد',
        count: 20,
      });
      extracted = r.questions || [];
    });

    if (!extracted.length) {
      return toast('در صفحات انتخابی، سؤال کاملاً متنی (بدون شکل) پیدا نشد؛ می‌توانید از گزینه «تعریف آزمون تصویری» استفاده کنید.', 'err', 6000);
    }

    modal({
      title: `آزمون متنی استخراج‌شده (${fa(extracted.length)} سؤال بدون شکل)`,
      wide: true,
      body: `<form id="hxTextForm" class="stack">
        <div class="form-grid">
          <div class="field"><label>عنوان آزمون</label><input class="input" name="title" value="${esc(examConfig.title)} (متنی)" required></div>
          <div class="field"><label>مدت (دقیقه)</label><input class="input" type="number" name="duration_min" value="${examConfig.duration || 30}" min="1" max="180"></div>
          <div class="field"><label>تاریخ مهلت (شمسی، اختیاری)</label>${dateField('hxTextDl', null, { minYear: 1404, maxYear: 1406 })}</div>
          <div class="field"><label>ساعت مهلت</label><input class="input ltr" type="time" name="dl_time" value="23:59"></div>
        </div>
        <div class="field">
          <label>انتخاب کلاس‌های هدف (هر کلاسی که می‌خواهید تیک بزنید)</label>
          <div class="row wrap" style="gap:8px;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px">
            ${teacherCls.map((c, idx) => `<label class="row" style="gap:5px;cursor:pointer;font-size:12px"><input type="checkbox" name="cls_pick" value="${c.id}" ${idx === 0 ? 'checked' : ''}> ${gradeName(c.grade)} ${esc(c.name)}</label>`).join('')}
          </div>
        </div>
        <div id="hxTextQs" class="stack" style="max-height:420px;overflow-y:auto"></div>
      </form>`,
      onOpen: (m) => {
        const drawQs = () => {
          $('#hxTextQs', m).innerHTML = extracted.map((q, i) => `
            <div class="card flat" style="padding:10px;border:1px solid #e2e8f0">
              <div class="row between"><b class="small">سؤال ${fa(i + 1)}${q.sourcePage ? ` (صفحه ${fa(q.sourcePage)})` : ''}</b><button type="button" class="btn ghost sm" data-hx-rm="${i}">${icon('trash', { size: 14 })}</button></div>
              <textarea class="input" data-hx-qt="${i}" style="min-height:55px;margin:6px 0">${esc(q.text)}</textarea>
              <div class="form-grid">${q.options.map((o, j) => `<label class="row" style="gap:5px"><input type="radio" name="hxans${i}" data-hx-qa="${i}" value="${j}" ${q.answer === j ? 'checked' : ''}><input class="input sm" data-hx-qo="${i},${j}" value="${esc(o)}"></label>`).join('')}</div>
            </div>`).join('');
        };
        drawQs();
        on(m, 'input', '[data-hx-qt]', (e, t) => { extracted[t.dataset.hxQt].text = t.value; });
        on(m, 'input', '[data-hx-qo]', (e, t) => { const [i, j] = t.dataset.hxQo.split(',').map(Number); extracted[i].options[j] = t.value; });
        on(m, 'change', '[data-hx-qa]', (e, t) => { extracted[t.dataset.hxQa].answer = Number(t.value); });
        on(m, 'click', '[data-hx-rm]', (e, b) => { extracted.splice(Number(b.dataset.hxRm), 1); drawQs(); });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'انتشار آزمون متنی برای کلاس‌ها',
          onClick: async (m) => {
            const f = $('#hxTextForm', m);
            const classIds = [...m.querySelectorAll('input[name=cls_pick]:checked')].map((x) => Number(x.value));
            if (!classIds.length) { toast('حداقل یک کلاس انتخاب کنید', 'err'); return false; }
            if (!extracted.length) { toast('سؤالی باقی نمانده است', 'err'); return false; }
            const title = f.title.value.trim();
            if (!title) { toast('عنوان آزمون را وارد کنید', 'err'); return false; }
            const dlDate = readDate(m, 'hxTextDl');
            const r = await post('/api/teacher/exams', {
              title,
              kind: 'online',
              subject: 'هوش و استعداد',
              class_ids: classIds,
              duration_min: Number(f.duration_min.value) || 30,
              deadline: dlDate ? tehranIso(dlDate, f.dl_time?.value || '23:59') : null,
              questions: extracted,
            });
            toast(`آزمون متنی با موفقیت برای ${fa(classIds.length)} کلاس منتشر شد`, 'ok');
            location.hash = `#/exams/${r.id}`;
            return true;
          }
        }
      ]
    });
  }

  async function openPublishVisualExamModal() {
    const basket = window._examBasket;
    if (!basket.length) return toast('ابتدا برگه‌های کتاب را به سبد اضافه کنید', 'err');
    const teacherCls = await fetchTeacherClassesForExam();
    if (!teacherCls.length) return toast('کلاسی برای تعریف آزمون یافت نشد', 'err');

    const visualQs = basket.map((item, idx) => ({
      image: bookPageUrl(item.bookId, item.pageNum),
      text: `سؤال تصویری صفحه ${fa(item.pageNum)} (${item.topicTitle || 'هوش کمپلکس'}) — گزینهٔ صحیح را انتخاب کنید:`,
      options: ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'],
      answer: 0,
      subject: 'هوش و استعداد',
      pageNum: item.pageNum,
      idx,
    }));

    modal({
      title: `تعریف آزمون تصویری (${fa(visualQs.length)} صفحه)`,
      wide: true,
      body: `<form id="hxVisForm" class="stack">
        <div class="form-grid">
          <div class="field"><label>عنوان آزمون تصویری</label><input class="input" name="title" value="${esc(examConfig.title)} (تصویری)" required></div>
          <div class="field"><label>مدت (دقیقه)</label><input class="input" type="number" name="duration_min" value="${examConfig.duration || 30}" min="1" max="180"></div>
          <div class="field"><label>تاریخ مهلت (شمسی، اختیاری)</label>${dateField('hxVisDl', null, { minYear: 1404, maxYear: 1406 })}</div>
          <div class="field"><label>ساعت مهلت</label><input class="input ltr" type="time" name="dl_time" value="23:59"></div>
        </div>
        <div class="field">
          <label>انتخاب کلاس‌های هدف (هر کلاسی که می‌خواهید تیک بزنید)</label>
          <div class="row wrap" style="gap:8px;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px">
            ${teacherCls.map((c, idx) => `<label class="row" style="gap:5px;cursor:pointer;font-size:12px"><input type="checkbox" name="cls_pick" value="${c.id}" ${idx === 0 ? 'checked' : ''}> ${gradeName(c.grade)} ${esc(c.name)}</label>`).join('')}
          </div>
        </div>
        <div class="stack" style="max-height:380px;overflow-y:auto;gap:10px">
          ${visualQs.map((q, i) => `
            <div class="card flat row wrap" style="gap:12px;padding:10px;border:1px solid #e2e8f0;align-items:center">
              <img src="${esc(q.image)}" alt="صفحه ${q.pageNum}" style="width:90px;height:110px;object-fit:contain;border-radius:6px;border:1px solid #cbd5e1;background:#fff">
              <div class="grow stack" style="gap:6px">
                <b class="small">برگه شماره ${fa(q.pageNum)}</b>
                <input class="input sm" data-vis-txt="${i}" value="${esc(q.text)}" placeholder="متن راهنمای سؤال">
                <div class="row wrap" style="gap:8px">
                  <span class="tiny muted">پاسخ صحیح:</span>
                  ${[0, 1, 2, 3].map((o) => `<label class="row" style="gap:4px;font-size:12px;cursor:pointer"><input type="radio" name="visans${i}" data-vis-ans="${i}" value="${o}" ${o === 0 ? 'checked' : ''}> گزینه ${fa(o + 1)}</label>`).join('')}
                </div>
              </div>
            </div>`).join('')}
        </div>
      </form>`,
      onOpen: (m) => {
        on(m, 'input', '[data-vis-txt]', (e, t) => { visualQs[t.dataset.visTxt].text = t.value; });
        on(m, 'change', '[data-vis-ans]', (e, t) => { visualQs[t.dataset.visAns].answer = Number(t.value); });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'انتشار آزمون تصویری برای کلاس‌ها',
          onClick: async (m) => {
            const f = $('#hxVisForm', m);
            const classIds = [...m.querySelectorAll('input[name=cls_pick]:checked')].map((x) => Number(x.value));
            if (!classIds.length) { toast('حداقل یک کلاس انتخاب کنید', 'err'); return false; }
            const title = f.title.value.trim();
            if (!title) { toast('عنوان آزمون را وارد کنید', 'err'); return false; }
            const dlDate = readDate(m, 'hxVisDl');
            const r = await post('/api/teacher/exams', {
              title,
              kind: 'online',
              subject: 'هوش و استعداد',
              class_ids: classIds,
              duration_min: Number(f.duration_min.value) || 30,
              deadline: dlDate ? tehranIso(dlDate, f.dl_time?.value || '23:59') : null,
              questions: visualQs,
            });
            toast(`آزمون تصویری با موفقیت برای ${fa(classIds.length)} کلاس منتشر شد`, 'ok');
            location.hash = `#/exams/${r.id}`;
            return true;
          }
        }
      ]
    });
  }

  function openPrintModal(mode) {
    const basket = window._examBasket;
    if (mode === 'exam' && !basket.length) {
      return toast('لطفاً حداقل یک برگه به سبد آزمون اضافه کنید', 'error');
    }
    // تعداد شماره‌های پاسخ‌برگ از تنظیم آزمون می‌آید (پیش‌فرض ۶۰) نه عدد ثابت
    const sheetTotal = Math.max(10, Math.min(200, Math.floor(Number(examConfig.answerSheetCount)) || 60));
    const sheetPerCol = Math.ceil(sheetTotal / 4);

    const printHtml = mode === 'exam' ? `
      <div class="hoosh-print-wrap" style="background:#fff;color:#0f172a;direction:rtl">
        ${basket.map((item, index) => `
          <div class="hoosh-print-sheet" style="min-height:280mm;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;padding:15mm;box-sizing:border-box">
            <!-- Header -->
            <div style="border-bottom:2px solid #1e40af;padding-bottom:10px;margin-bottom:12px">
              <div style="text-align:center;font-size:13px;margin-bottom:4px">بسم الله الرحمن الرحیم</div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div style="display:flex;align-items:center;gap:10px">
                  <div style="width:40px;height:40px;border-radius:8px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:16px">رشد</div>
                  <div>
                    <div style="font-size:15px;font-weight:900;color:#0f172a">کانون نخبه‌پروری دانشمند شهید دکتر سعید کاظمی آشتیانی</div>
                    <div style="font-size:10px;color:#475569">پایگاه علمی تربیتی مسجد ائمه بقیع (ع) تربت حیدریه | سامانه آزمون تیزهوشان</div>
                  </div>
                </div>
                <div style="text-align:left;font-size:11px;line-height:1.5;color:#334155">
                  <div>تاریخ آزمون: <b>${examConfig.date}</b></div>
                  <div>مدت پاسخگویی: <b>${examConfig.duration} دقیقه</b></div>
                  <div>صفحه: <b>${num(index + 1)} از ${num(basket.length)}</b></div>
                </div>
              </div>
              <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:11px;background:#f8fafc;padding:5px 8px;border-radius:6px">
                <div style="font-weight:900;color:#1e40af">${esc(examConfig.title)} | ${esc(examConfig.grade)}</div>
                <div style="color:#475569">
                  طراح: <b>${esc(examConfig.teacher)}</b>
                  ${examConfig.hasNegativeScore ? '<span style="color:#b91c1c;font-weight:700;margin-right:8px">| دارای نمره منفی</span>' : ''}
                </div>
              </div>
              ${index === 0 ? `
                <div style="margin-top:8px;display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;font-size:11px;padding:6px;border:1px dashed #cbd5e1;border-radius:6px;background:#fff">
                  <div>نام و نام خانوادگی داوطلب: ...........................</div>
                  <div>شماره داوطلبی: ...........................</div>
                  <div>نام آموزشگاه: ...........................</div>
                </div>
              ` : ''}
            </div>

            <!-- Image -->
            <div style="flex:1;display:flex;align-items:center;justify-content:center;margin:6px 0">
              <img src="${item.imageUrl}" style="max-width:100%;max-height:220mm;object-fit:contain;border:1px solid #e2e8f0;border-radius:6px" />
            </div>

            <!-- Footer -->
            <div style="border-top:1px solid #e2e8f0;padding-top:6px;display:flex;justify-content:space-between;font-size:10px;color:#64748b">
              <div>کانون نخبه‌پروری شهید دکتر سعید کاظمی آشتیانی</div>
              <div>صفحه ${num(index + 1)} از ${num(basket.length)}</div>
              <div>سامانه آزمون تیزهوشان رشد</div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : `
      <div class="hoosh-print-wrap" style="background:#fff;color:#0f172a;direction:rtl;padding:15mm;box-sizing:border-box">
        <div style="text-align:center;font-size:13px;margin-bottom:4px">بسم الله الرحمن الرحیم</div>
        <div style="border-bottom:2px solid #1e40af;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center">
          <div>
            <div style="font-size:18px;font-weight:900;color:#0f172a">پاسخ‌برگ اختصاصی ۴ گزینه‌ای آزمون (${num(sheetTotal)} سؤال)</div>
            <div style="font-size:11px;color:#475569;margin-top:2px">کانون نخبه‌پروری دانشمند شهید دکتر سعید کاظمی آشتیانی تربت حیدریه</div>
            <div style="font-size:12px;color:#1e40af;font-weight:700;margin-top:4px">${esc(examConfig.title)} - ${esc(examConfig.grade)}</div>
          </div>
          <div style="text-align:left;font-size:11px;line-height:1.5;color:#334155">
            <div>تاریخ: <b>${examConfig.date}</b></div>
            <div>مدت: <b>${examConfig.duration} دقیقه</b></div>
            <div>طراح: <b>${esc(examConfig.teacher)}</b></div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;font-size:11px;padding:8px;border:2px dashed #cbd5e1;border-radius:8px;margin-bottom:16px;background:#f8fafc">
          <div>نام و نام خانوادگی: .......................................</div>
          <div>کلاس / شعبه: .......................................</div>
          <div>شماره داوطلبی: .......................................</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:12px;font-size:11px">
          ${Array.from({ length: 4 }).map((_, col) => `
            <div style="border:1px solid #e2e8f0;border-radius:6px;padding:6px;display:flex;flex-direction:column;gap:5px">
              <div style="display:flex;justify-content:space-between;font-weight:900;color:#475569;padding-bottom:4px;border-bottom:1px solid #e2e8f0;font-size:10px">
                <span>سؤال</span>
                <span style="display:flex;gap:6px"><span>۱</span><span>۲</span><span>۳</span><span>۴</span></span>
              </div>
              ${Array.from({ length: sheetPerCol }).map((_, row) => {
                const qNum = col * sheetPerCol + row + 1;
                if (qNum > sheetTotal) return '';
                return `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:1px 0">
                    <span style="font-weight:700;color:#64748b;width:20px">${num(qNum)}</span>
                    <div style="display:flex;gap:6px">
                      <span style="display:inline-block;width:13px;height:13px;border:1.5px solid #64748b;border-radius:50%"></span>
                      <span style="display:inline-block;width:13px;height:13px;border:1.5px solid #64748b;border-radius:50%"></span>
                      <span style="display:inline-block;width:13px;height:13px;border:1.5px solid #64748b;border-radius:50%"></span>
                      <span style="display:inline-block;width:13px;height:13px;border:1.5px solid #64748b;border-radius:50%"></span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `).join('')}
        </div>
        <div style="border-top:1px solid #e2e8f0;padding-top:8px;margin-top:20px;display:flex;justify-content:space-between;font-size:10px;color:#64748b">
          <div>لطفاً دایره مربوط به گزینه صحیح را کاملاً با مداد سیاه نرم پررنگ نمایید.</div>
          <div>کانون شهید کاظمی آشتیانی</div>
        </div>
      </div>
    `;

    modal({
      title: mode === 'exam' ? 'پیش‌نمایش دفترچه آزمون چاپی A4' : 'پیش‌نمایش پاسخ‌برگ ۴ گزینه‌ای',
      wide: true,
      body: printHtml,
      actions: [
        { label: 'چاپ مستقیم (یا ذخیره PDF)', primary: true, onClick: () => window.print() },
        { label: 'بستن', onClick: () => {} }
      ]
    });
  }

  function openAiPromptModal() {
    const topicTitle = activeTopic?.title || 'هوش و استعداد تحلیلی';
    const promptText = `System Prompt:
شما طراح ارشد آزمون‌های تیزهوشان و سمپاد در زمینه هوش و استعداد تحلیلی هستید.
وظیفه شما طراحی سوالات استاندارد ۴ گزینه‌ای از مباحث کتاب هوش کمپلکس است.
خروجی باید صرفاً یک آرایه معتبر JSON شامل فیلدهای زیر باشد:
[
  {
    "question_number": 1,
    "topic": "${topicTitle}",
    "difficulty": "hard",
    "question_text": "متن فارسی سوال",
    "options": ["گزینه ۱", "گزینه ۲", "گزینه ۳", "گزینه ۴"],
    "correct_option": 1,
    "detailed_solution": "توضیح کامل پاسخ تشریحی"
  }
]`;

    modal({
      title: 'پرامپت هوش مصنوعی جهت طراحی سوالات تالیفی جدید',
      body: `
        <div class="stack" style="gap:10px">
          <div class="small muted">
            این پرامپت اختصاصی جهت تولید خودکار سوالات تالیفی جدید با هوش مصنوعی از مبحث «<b>${esc(topicTitle)}</b>» آماده شده است. می‌توانید آن را کپی کرده و در Claude یا ChatGPT قرار دهید:
          </div>
          <textarea id="aiPromptTextArea" class="input" style="height:220px;font-family:monospace;font-size:11px;direction:ltr" readonly>${promptText}</textarea>
        </div>
      `,
      actions: [
        {
          label: 'کپی پرامپت در حافظه',
          primary: true,
          onClick: () => {
            navigator.clipboard.writeText(promptText);
            toast('پرامپت استاندارد طراحی سوال در حافظه کپی شد', 'ok');
          }
        },
        { label: 'بستن', onClick: () => {} }
      ]
    });
  }

  renderStudio();
}

export async function mgrScores(el) {
  setHead('نمرات مستمر کلاسی', 'همه‌ی نمرات ثبت‌شده‌ی معلمان کانون');
  el.innerHTML = `<section class="card">${scoresTable(await api('/api/manager/manual-scores'), { student: true })}</section>`;
}

// ================= همایش‌های والدین و امتیاز حضور =================
export async function mgrSeminars(el) {
  setHead('همایش‌های والدین', 'ثبت همایش و امتیاز حضور والدین (هر حضور برای دانش‌آموز امتیاز مثبت دارد)');
  let seminars = [];
  let activeId = null;
  let activeData = null;

  const statusBtn = (sid, cur, val, label) => `<button class="btn sm ${cur === val ? '' : 'ghost'}" type="button" data-mark="${val}" data-sid="${sid}">${label}</button>`;

  const studentRow = (s) => `
    <tr data-student-row data-name="${esc(s.full_name)} ${esc(s.class_name || '')}">
      <td>${esc(s.full_name)}</td>
      <td class="small muted">${esc(s.class_name || '—')}${s.grade ? ` · پایه ${gradeName(s.grade)}` : ''}</td>
      <td><div class="row" style="gap:6px;flex-wrap:wrap">
        ${statusBtn(s.id, s.status, 'present', 'حاضر')}
        ${statusBtn(s.id, s.status, 'absent', 'غایب')}
        ${statusBtn(s.id, s.status, 'excused', 'موجه')}
      </div></td>
    </tr>`;

  function paint() {
    const list = seminars || [];
    const cur = list.find((s) => s.id === activeId) || null;
    const students = activeData?.students || [];
    const visible = students.filter((s) => s.status);
    const presentN = students.filter((s) => s.status === 'present').length;
    const absentN = students.filter((s) => s.status === 'absent').length;
    const excusedN = students.filter((s) => s.status === 'excused').length;

    el.innerHTML = `
      <section class="card">
        <div class="card-title"><span class="ib">${icon('megaphone', { size: 18 })}</span>ثبت همایش جدید</div>
        <div class="grid c3" style="gap:10px">
          <div class="field"><label class="tiny muted">عنوان همایش</label><input class="input" id="semTitle" placeholder="مثلاً همایش نقش خانواده در موفقیت تحصیلی"></div>
          <div class="field"><label class="tiny muted">تاریخ برگزاری</label>${dateField('semDate', ymdOf(new Date()))}</div>
          <div class="field"><label class="tiny muted">مکان</label><input class="input" id="semPlace" placeholder="سالن کانون"></div>
          <div class="field"><label class="tiny muted">امتیاز هر حضور</label><input class="input" id="semPoints" type="number" min="1" max="50" value="10"></div>
        </div>
        <div class="row" style="margin-top:10px"><button class="btn" id="addSeminar" type="button">${icon('plus', { size: 16 })} ثبت همایش</button></div>
      </section>

      <section class="card" style="margin-top:16px">
        <div class="card-title"><span class="ib">${icon('clipboard', { size: 18 })}</span>همایش‌های ثبت‌شده (${num(list.length)})</div>
        <div class="table-wrap"><table class="table"><thead><tr><th>عنوان</th><th>تاریخ</th><th>مکان</th><th>امتیاز</th><th>حاضر / غایب / موجه</th><th></th></tr></thead><tbody>
          ${list.map((s) => `<tr>
            <td><b>${esc(s.title)}</b></td>
            <td class="small">${s.held_at ? jdate(s.held_at) : '—'}</td>
            <td class="small muted">${esc(s.location || '—')}</td>
            <td><span class="badge yellow">${num(s.points)}</span></td>
            <td class="small"><span class="pos">${num(s.present || 0)}</span> / <span class="neg">${num(s.absent || 0)}</span> / ${num(s.excused || 0)}</td>
            <td><div class="row" style="gap:6px">
              <button class="btn sm ${s.id === activeId ? '' : 'ghost'}" type="button" data-open="${s.id}">ثبت حضور</button>
              <button class="btn ghost sm" type="button" data-del-sem="${s.id}" aria-label="حذف همایش">${icon('trash', { size: 14 })}</button>
            </div></td>
          </tr>`).join('') || `<tr><td colspan="6">${empty('megaphone', 'هنوز همایشی ثبت نشده است')}</td></tr>`}
        </tbody></table></div>
      </section>

      ${cur ? `<section class="card" style="margin-top:16px">
        <div class="card-title"><span class="ib green">${icon('user-check', { size: 18 })}</span>حضور والدین در «${esc(cur.title)}»</div>
        <div class="row between wrap" style="gap:8px;margin-bottom:10px">
          <div class="small muted">حاضر: <b class="pos">${num(presentN)}</b> · غایب: <b class="neg">${num(absentN)}</b> · موجه: <b>${num(excusedN)}</b> · ثبت‌شده: ${num(visible.length)} از ${num(students.length)}</div>
          <input class="input" id="semSearch" placeholder="جستجوی نام یا کلاس..." style="max-width:260px">
        </div>
        <div class="table-wrap" style="max-height:520px;overflow:auto"><table class="table"><thead><tr><th>دانش‌آموز</th><th>کلاس</th><th>وضعیت حضور والدین</th></tr></thead><tbody>
          ${students.map(studentRow).join('') || `<tr><td colspan="3">${empty('users', 'دانش‌آموزی ثبت نشده')}</td></tr>`}
        </tbody></table></div>
        <p class="tiny muted" style="margin-top:8px">هر تغییر بلافاصله ذخیره می‌شود؛ با انتخاب «حاضر» امتیاز این همایش برای دانش‌آموز ثبت می‌شود و با تغییر وضعیت، امتیاز قبلی برداشته می‌شود.</p>
      </section>` : ''}
    `;
    bind();
  }

  function bind() {
    $('#addSeminar', el).onclick = async () => {
      const title = $('#semTitle', el).value.trim();
      if (!title) return toast('عنوان همایش را وارد کنید', 'err');
      const body = {
        title,
        held_at: readDate(el, 'semDate') || undefined,
        location: $('#semPlace', el).value.trim(),
        points: Number($('#semPoints', el).value) || 10,
      };
      const btn = $('#addSeminar', el);
      await busy(btn, async () => {
        const r = await post('/api/manager/seminars', body);
        toast('همایش ثبت شد', 'ok');
        await load(r.id);
      });
    };
    $$('[data-open]', el).forEach((b) => { b.onclick = () => load(Number(b.dataset.open)); });
    $$('[data-del-sem]', el).forEach((b) => {
      b.onclick = async () => {
        if (!(await confirmBox('همایش و امتیازهای ثبت‌شده برای آن حذف شود؟', 'حذف'))) return;
        await del(`/api/manager/seminars/${b.dataset.delSem}`);
        toast('همایش حذف شد', 'ok');
        activeId = null;
        await load(null);
      };
    });
    const search = $('#semSearch', el);
    if (search) search.oninput = () => {
      const q = search.value.trim();
      $$('[data-student-row]', el).forEach((r) => { r.style.display = !q || r.dataset.name.includes(q) ? '' : 'none'; });
    };
    on(el, 'click', '[data-mark]', async (ev, btn) => {
      const sid = Number(btn.dataset.sid);
      const status = btn.dataset.mark;
      btn.disabled = true;
      try {
        await post(`/api/manager/seminars/${activeId}/attendance`, { student_id: sid, status });
        const row = btn.closest('[data-student-row]');
        row.querySelectorAll('[data-mark]').forEach((b2) => b2.classList.toggle('ghost', b2.dataset.mark !== status));
        toast(status === 'present' ? 'حضور والدین ثبت شد و امتیاز اعمال شد' : 'وضعیت ثبت شد', 'ok');
        activeData = await api(`/api/manager/seminars/${activeId}/attendance`);
      } catch (e) {
        toast(e.message || 'ثبت نشد', 'err');
      }
      btn.disabled = false;
    });
  }

  async function load(selectId) {
    seminars = await api('/api/manager/seminars');
    activeId = selectId ?? activeId ?? seminars[0]?.id ?? null;
    activeData = activeId ? await api(`/api/manager/seminars/${activeId}/attendance`) : null;
    paint();
  }

  await load(null);
}
