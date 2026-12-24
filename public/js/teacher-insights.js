// دستیار تحلیل پنل معلم — خوانش فردی و کلاسی با نمودار و اقدام
import { api, esc, fa, icon, setHead, empty, on, avatar, nameAvatar, jdate, $ } from './core.js';
import { tierBadge } from './student-db-ui.js';

export async function teacherInsightsView(el) {
  setHead('دستیار تحلیل', 'تحلیل هوشمند کلاس‌ها و دانش‌آموزان: در مسیر، نیاز به پیگیری، افت فاحش');
  const d = await api('/api/teacher/insights').catch(() => null);
  if (!d) { el.innerHTML = `<div class="sdb-card">${empty('chart', 'دادهٔ تحلیلی در دسترس نیست')}</div>`; return; }
  const students = d.students || [];
  const classes = d.classes || [];
  const counts = d.counts || {};
  const total = students.length || 1;
  const pct = (n) => Math.round((n / total) * 100);
  const colors = { decline: '#d64545', followup: '#d9912b', onTrack: '#1f8a5b' };
  const labels = { decline: 'افت فاحش', followup: 'نیاز به پیگیری', onTrack: 'در مسیر' };
  const spark = (arr) => {
    if (!arr || !arr.length) return '<span class="ia-nodata">دادهٔ کافی نیست</span>';
    const w = 132, h = 40, n = arr.length;
    const pts = arr.map((v, i) => `${n === 1 ? w / 2 : (i * w) / (n - 1)},${h - (Math.max(0, Math.min(100, v)) / 100) * h}`).join(' ');
    const last = pts.split(' ').pop().split(',');
    return `<svg class="ia-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="روند آزمون‌های اخیر"><polyline points="${pts}" fill="none" stroke="#2f78c4" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3" fill="#2f78c4"/></svg>`;
  };
  const donutStyle = `background:conic-gradient(${colors.onTrack} 0 ${pct(counts.onTrack || 0)}%, ${colors.followup} ${pct(counts.onTrack || 0)}% ${(pct(counts.onTrack || 0) + pct(counts.followup || 0))}%, ${colors.decline} ${(pct(counts.onTrack || 0) + pct(counts.followup || 0))}% 100%)`;
  let tier = '', cls = '', q = '';
  const reasonTop = (arr) => {
    const map = {};
    for (const s of arr) for (const r of s.reasons || []) { const k = r.replace(/[0-9۰-۹]+/g, '…'); map[k] = (map[k] || 0) + 1; }
    const best = Object.entries(map).sort((a, b) => b[1] - a[1])[0];
    return best ? `${best[0]} (${fa(best[1])} نفر)` : 'دادهٔ کافی نیست';
  };
  const render = () => {
    const list = students.filter((s) => (!tier || s.tier === tier) && (!cls || Number(s.class_id) === Number(cls)) && (!q || String(s.full_name).includes(q) || String(s.national_code || '').includes(q)));
    const badClasses = classes.filter((c) => c.tier === 'decline');
    const topClass = classes.filter((c) => c.tier === 'decline').slice(0, 3).map((c) => `${c.name} پایه ${fa(c.grade)}`).join('، ');
    const maxAvg = Math.max(1, ...classes.map((c) => c.avg || 0));
    const heroText = badClasses.length
      ? `${fa(counts.decline || 0)} دانش‌آموز در وضعیت افت فاحش و ${fa(counts.followup || 0)} نفر در صف پیگیری هستند. ${badClasses.length === 1 ? 'یک کلاس' : fa(badClasses.length) + ' کلاس'} وضعیت قرمز دارد${topClass ? ` (${topClass})` : ''}. پیشنهاد دستیار: شروع با کلاس‌های قرمز، جلسهٔ کوتاه با دانش‌آموزان افت‌فاحش و تمرین هدفمند روی درس‌های زیر میانگین.`
      : (counts.followup ? `${fa(counts.followup || 0)} دانش‌آموز نیاز به پیگیری دارند؛ وضعیت عمومی کلاس‌ها پایدار است.` : 'همهٔ دانش‌آموزان در مسیر هستند؛ روند فعلی را حفظ کنید.');
    el.innerHTML = `<div class="ia-page">
      <section class="ia-hero">
        <div class="ia-hero-txt">
          <span class="ia-kicker">دستیار تحلیل معلم</span>
          <h2>تصویر دقیق، تصمیم سریع</h2>
          <p>${esc(heroText)}</p>
          <div class="ia-hero-actions"><a class="ia-cta primary" href="#/databank">بانک دانش‌آموزان</a><a class="ia-cta" href="#/reports">گزارش‌ها</a><a class="ia-cta" href="#/exams/new">آزمون جدید</a></div>
        </div>
        <div class="ia-hero-chart">
          <div class="ia-donut" style="${donutStyle}"><div class="ia-donut-in"><b>${fa(total)}</b><small>دانش‌آموز</small></div></div>
          <div class="ia-legend"><span><i style="background:${colors.onTrack}"></i>در مسیر <b>${fa(counts.onTrack || 0)}</b></span><span><i style="background:${colors.followup}"></i>نیاز به پیگیری <b>${fa(counts.followup || 0)}</b></span><span><i style="background:${colors.decline}"></i>افت فاحش <b>${fa(counts.decline || 0)}</b></span></div>
        </div>
      </section>
      <section class="ia-kpis">
        <button class="ia-kpi ${tier === 'onTrack' ? 'on' : ''}" data-tier="onTrack"><span>در مسیر</span><b>${fa(counts.onTrack || 0)}</b><small>${fa(pct(counts.onTrack || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi orange ${tier === 'followup' ? 'on' : ''}" data-tier="followup"><span>نیاز به پیگیری</span><b>${fa(counts.followup || 0)}</b><small>${fa(pct(counts.followup || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi red ${tier === 'decline' ? 'on' : ''}" data-tier="decline"><span>افت فاحش</span><b>${fa(counts.decline || 0)}</b><small>${fa(pct(counts.decline || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi blue ${tier === '' ? 'on' : ''}" data-tier=""><span>کل دانش‌آموزان</span><b>${fa(students.length)}</b><small>در ${fa(classes.length)} کلاس</small></button>
      </section>
      <div class="ia-grid">
        <section class="ia-panel"><header><h3>نقشهٔ کلاس‌ها</h3><span>میانگین و روند هر کلاس</span></header>
          <div class="ia-classbars">${classes.map((c) => `<button class="ia-classbar ${Number(cls) === Number(c.id) ? 'on' : ''}" data-cls="${c.id}"><span class="ia-cb-name">${esc(c.name)} <small>پایه ${fa(c.grade)}</small></span><span class="ia-cb-track"><i style="width:${Math.max(4, Math.round(((c.avg || 0) / maxAvg) * 100))}%;background:${colors[c.tier]}"></i></span><span class="ia-cb-val">${c.avg == null ? '—' : fa(c.avg) + '٪'}</span><span class="ia-cb-trend">${c.trend == null ? '' : (c.trend < 0 ? '↓ ' + fa(Math.abs(c.trend)) : c.trend > 0 ? '↑ ' + fa(c.trend) : '—')}</span><span class="ia-dot" style="background:${colors[c.tier]}"></span></button>`).join('') || empty('users', 'کلاسی برای تحلیل نیست')}</div>
        </section>
        <section class="ia-panel"><header><h3>خوانش دستیار</h3><span>چه چیزی بیشترین اثر را دارد؟</span></header>
          <ul class="ia-read">
            <li><b>${fa(badClasses.length)}</b> کلاس در وضعیت قرمز است${topClass ? `: ${esc(topClass)}` : ''}.</li>
            <li><b>${fa(classes.filter((c) => c.tier === 'followup').length)}</b> کلاس نیاز به پیگیری منظم دارد.</li>
            <li>بیشترین دلیل هشدار: ${esc(reasonTop(students))}.</li>
            <li>پیشنهاد: برای دانش‌آموزان قرمز «آزمون فردی/تکلیف فردی» بده و در کلاس‌های قرمز یک جلسهٔ رفع اشکال برگزار کن.</li>
          </ul>
          <div class="ia-note">این تحلیل با مقایسهٔ روند خود دانش‌آموز، میانگین کلاس، حضور، مطالعه، برنامه و تکالیف ساخته می‌شود؛ سطح دانش‌آموزان با هم مقایسهٔ مطلق نمی‌شود.</div>
        </section>
      </div>
      <section class="ia-panel ia-explorer"><header><h3>دانش‌آموزان، دقیق و قابل اقدام</h3><span>${fa(list.length)} نفر در فیلتر فعلی</span></header>
        <div class="ia-filters">
          <input class="input" id="tiaSearch" placeholder="جستجوی نام یا کد ملی…" value="${esc(q)}" aria-label="جستجو">
          <select class="input" id="tiaCls" aria-label="کلاس"><option value="">همهٔ کلاس‌ها</option>${classes.map((c) => `<option value="${c.id}" ${Number(cls) === Number(c.id) ? 'selected' : ''}>${esc(c.name)} — پایه ${fa(c.grade)}</option>`).join('')}</select>
          <div class="ia-tabs"><button data-tier="" class="${tier === '' ? 'on' : ''}">همه</button><button data-tier="decline" class="${tier === 'decline' ? 'on' : ''}">افت فاحش</button><button data-tier="followup" class="${tier === 'followup' ? 'on' : ''}">نیاز به پیگیری</button><button data-tier="onTrack" class="${tier === 'onTrack' ? 'on' : ''}">در مسیر</button></div>
        </div>
        <div class="ia-cards">${list.slice(0, 80).map((s) => `<article class="ia-card ${s.tier}">
          <div class="ia-card-head"><a href="#/students/${s.id}">${avatar(s.avatar, 'sm')}<span><b>${esc(s.full_name)}</b><small>${esc(s.class_name || '')} · پایه ${fa(s.grade)}</small></span></a>${tierBadge(s.tier)}</div>
          <div class="ia-card-chart">${spark(s.series)}<div class="ia-chart-meta"><span>میانگین <b>${s.avg == null ? '—' : fa(s.avg) + '٪'}</b></span><span>کلاس <b>${s.class_avg == null ? '—' : fa(s.class_avg) + '٪'}</b></span><span>روند <b>${s.trend == null ? '—' : (s.trend < 0 ? '↓ ' : s.trend > 0 ? '↑ ' : '') + fa(Math.abs(s.trend))}</b></span></div></div>
          <p class="ia-narr">${esc(s.narrative || '')}</p>
          <div class="ia-metrics"><span>حضور ${s.attendance_rate == null ? '—' : fa(s.attendance_rate) + '٪'}</span><span>مطالعه ${fa(s.study_min)} دقیقه</span><span>${s.plan_active ? 'برنامه دارد' : 'بدون برنامه'}</span><span>تحویل تکلیف ${s.submission_rate == null ? '—' : fa(s.submission_rate) + '٪'}</span></div>
          <div class="ia-actions">${(s.suggestions || []).slice(0, 2).map((x) => `<span>${esc(x)}</span>`).join('')}<a class="ia-open" href="#/students/${s.id}">پرونده ←</a></div>
        </article>`).join('') || empty('search', 'در این فیلتر دانش‌آموزی نیست')}</div>
      </section>
    </div>`;
    $('#tiaSearch', el).oninput = (e) => { q = e.target.value.trim(); render(); };
    $('#tiaCls', el).onchange = (e) => { cls = e.target.value; render(); };
    on(el, 'click', '[data-tier]', (_e, b) => { tier = b.dataset.tier; render(); });
    on(el, 'click', '[data-cls]', (_e, b) => { cls = Number(b.dataset.cls); render(); });
  };
  render();
}
