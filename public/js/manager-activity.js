// نوار کوچک آمار آنلاین و بازدید روزانه/هفتگی/ماهانه دانش‌آموزان در بالای پنل مدیر
import { api, esc, fa, jtime, gradeName, modal, icon } from './core.js';

let styleInjected = false;
let timer = null;
let lastData = null;

function ensureStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const s = document.createElement('style');
  s.textContent = `
    .ad-act-slot { margin: 0 0 12px; }
    body.messenger-page .ad-act-slot { display: none; }
    .ad-act-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      width: 100%; padding: 7px 13px; border-radius: 13px;
      background: linear-gradient(90deg, #f4fbf8 0%, #f5f9ff 100%);
      border: 1px solid #d9e7ef; color: #163246;
      font-size: 12px; font-weight: 600; cursor: pointer; text-align: start;
      transition: border-color .15s, box-shadow .15s;
    }
    .ad-act-bar:hover { border-color: #82b8e8; box-shadow: 0 4px 14px -8px rgba(15, 60, 110, .25); }
    .ad-act-items { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .ad-act-pill { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
    .ad-act-pill b { font-weight: 800; color: #0c4a6e; }
    .ad-act-sep { width: 1px; height: 14px; background: #d5e2ec; }
    .ad-dot-live {
      width: 8px; height: 8px; border-radius: 50%; background: #16a34a;
      box-shadow: 0 0 0 3px rgba(22, 163, 74, .2); flex: none;
      animation: adPulse 1.8s infinite;
    }
    .ad-dot-live.is-zero { background: #94a3b8; box-shadow: none; animation: none; }
    .ad-act-more { font-size: 11px; color: #2563eb; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; }
    .ad-act-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
    .ad-act-kpi { padding: 10px 12px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .ad-act-kpi small { display: block; font-size: 11px; color: #64748b; margin-bottom: 3px; }
    .ad-act-kpi b { font-size: 18px; font-weight: 800; color: #0f172a; }
    .ad-act-kpi span { display: block; font-size: 11px; color: #64748b; margin-top: 2px; }
    .ad-act-list { max-height: 240px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 12px; }
    .ad-act-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; border-bottom: 1px solid #f1f5f9; font-size: 12.5px; }
    .ad-act-row:last-child { border-bottom: 0; }
    .ad-act-row small { color: #64748b; font-size: 11px; }
    @keyframes adPulse { 0%,100% { box-shadow: 0 0 0 3px rgba(22,163,74,.22); } 50% { box-shadow: 0 0 0 6px rgba(22,163,74,.05); } }
    @media (max-width: 720px) {
      .ad-act-bar { padding: 7px 10px; font-size: 11.5px; }
      .ad-act-items { gap: 8px; }
      .ad-act-sep { display: none; }
      .ad-act-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  document.head.append(s);
}

function renderBar(slot, d) {
  const total = Math.max(0, Number(d.total_students || 0));
  slot.innerHTML = `
    <button type="button" class="ad-act-bar" id="adActivityBtn" title="مشاهده جزئیات دانش‌آموزان آنلاین و آمار بازدید">
      <span class="ad-act-items">
        <span class="ad-act-pill">
          <span class="ad-dot-live ${d.online_now ? '' : 'is-zero'}"></span>
          <span>آنلاین الان:</span>
          <b>${fa(d.online_now)} نفر</b>
        </span>
        <span class="ad-act-sep"></span>
        <span class="ad-act-pill">
          <span>بازدید امروز:</span>
          <b>${fa(d.today.unique)}${total ? ` از ${fa(total)}` : ''}</b>
        </span>
        <span class="ad-act-sep"></span>
        <span class="ad-act-pill">
          <span>این هفته:</span>
          <b>${fa(d.week.unique)}</b>
        </span>
        <span class="ad-act-sep"></span>
        <span class="ad-act-pill">
          <span>${esc(d.month.label || 'این ماه')}:</span>
          <b>${fa(d.month.unique)}</b>
        </span>
      </span>
      <span class="ad-act-more">جزئیات ${icon('chevron-left', { size: 14 })}</span>
    </button>
  `;
  slot.querySelector('#adActivityBtn').onclick = () => openDetails();
}

async function openDetails() {
  let d = lastData;
  try { d = await api('/api/manager/activity'); lastData = d; } catch { /* use cached */ }
  if (!d) return;
  const total = Math.max(1, Number(d.total_students || 0));
  const pct = (n) => `${fa(Math.round((Number(n || 0) / total) * 100))}٪`;

  const rowHtml = (r, extra) => `
    <div class="ad-act-row">
      <div>
        <b>${esc(r.full_name)}</b>
        <small> · پایه ${r.grade ? gradeName(r.grade) : '—'}${r.class_name ? ` ${esc(r.class_name)}` : ''}</small>
      </div>
      <div style="text-align:left">
        <span class="badge" style="font-size:10.5px">${esc(r.last_page || 'پنل دانش‌آموز')}</span>
        <small style="margin-inline-start:6px">${extra}</small>
      </div>
    </div>
  `;

  await modal({
    title: 'آمار زنده و بازدید دانش‌آموزان در پنل',
    wide: true,
    body: `
      <div class="ad-act-kpis">
        <div class="ad-act-kpi"><small>آنلاین در ۵ دقیقه اخیر</small><b>${fa(d.online_now)} نفر</b><span>در حال فعالیت</span></div>
        <div class="ad-act-kpi"><small>بازدید امروز</small><b>${fa(d.today.unique)} نفر</b><span>${pct(d.today.unique)} دانش‌آموزان · ${fa(d.today.hits)} فعالیت</span></div>
        <div class="ad-act-kpi"><small>بازدید این هفته</small><b>${fa(d.week.unique)} نفر</b><span>${pct(d.week.unique)} دانش‌آموزان · ${fa(d.week.hits)} فعالیت</span></div>
        <div class="ad-act-kpi"><small>بازدید ${esc(d.month.label || 'ماه')}</small><b>${fa(d.month.unique)} نفر</b><span>${pct(d.month.unique)} دانش‌آموزان · ${fa(d.month.hits)} فعالیت</span></div>
      </div>

      <div style="margin-bottom:12px">
        <div class="bold small" style="margin-bottom:6px">دانش‌آموزان آنلاین الان (${fa(d.online_students.length)})</div>
        <div class="ad-act-list">
          ${d.online_students.length
            ? d.online_students.map((s) => rowHtml(s, jtime(s.last_seen_at))).join('')
            : '<div style="padding:14px;text-align:center;color:#64748b;font-size:12px">در ۵ دقیقه اخیر دانش‌آموزی آنلاین نبوده است.</div>'}
        </div>
      </div>

      <div>
        <div class="bold small" style="margin-bottom:6px">بازدیدکنندگان امروز (${fa(d.today_students.length)})</div>
        <div class="ad-act-list">
          ${d.today_students.length
            ? d.today_students.map((s) => rowHtml(s, `${fa(s.hits)} فعالیت · ${jtime(s.last_seen_at)}`)).join('')
            : '<div style="padding:14px;text-align:center;color:#64748b;font-size:12px">امروز هنوز بازدیدی ثبت نشده است.</div>'}
        </div>
      </div>
    `,
    actions: [{ label: 'بستن', cls: 'ghost', value: false }],
  });
}

export async function mountManagerActivity() {
  ensureStyle();
  const main = document.querySelector('main.main');
  if (!main) return;
  let slot = document.getElementById('adActivitySlot');
  if (!slot) {
    slot = document.createElement('div');
    slot.id = 'adActivitySlot';
    slot.className = 'ad-act-slot no-print';
    const view = document.getElementById('view');
    if (view) main.insertBefore(slot, view);
    else main.prepend(slot);
  }
  try {
    const d = await api('/api/manager/activity');
    lastData = d;
    if (slot.isConnected) renderBar(slot, d);
  } catch { /* silent */ }

  clearTimeout(timer);
  timer = setTimeout(() => {
    if (document.body.classList.contains('manager-ui') && !document.hidden) {
      mountManagerActivity();
    }
  }, 30_000);
}
