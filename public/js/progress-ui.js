// نمایش تحلیل توصیفی پیشرفت — مشترک بین پنل‌ها
import { esc, fa, jdate } from './core.js';

const styleId = 'prg-style';
function ensureStyle() {
  if (document.getElementById(styleId)) return;
  const st = document.createElement('style');
  st.id = styleId;
  st.textContent = `
  .prg{display:flex;flex-direction:column;gap:14px;direction:rtl;color:#14201c}
  .prg-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .prg-head h3{margin:0;font-size:17px;font-weight:900}
  .prg-head p{margin:4px 0 0;font-size:11.5px;color:#6c7a70}
  .prg-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
  .prg-kpi{background:#f7faf7;border:1px solid #e3ece5;border-radius:14px;padding:10px 11px;min-width:0}
  .prg-kpi b{display:block;font-size:19px;font-weight:900;color:#0e5a56;line-height:1.2}
  .prg-kpi span{display:block;font-size:10px;color:#718076;margin-top:3px;line-height:1.5}
  .prg-kpi small{font-size:10px;font-weight:700;color:#8a6a2e}
  .prg-grid{display:grid;grid-template-columns:1.1fr .9fr;gap:12px;align-items:start}
  .prg-card{background:#fff;border:1px solid #e4ece5;border-radius:16px;padding:14px 15px}
  .prg-card h4{margin:0 0 9px;font-size:12.5px;font-weight:900;display:flex;align-items:center;gap:7px;color:#143b36}
  .prg-sec{border-right:3px solid #0e5a56;background:#fbfdfb;border-radius:10px;padding:9px 12px;margin-bottom:8px}
  .prg-sec:nth-child(2n){border-right-color:#c49a52}
  .prg-sec b{display:block;font-size:11.5px;margin-bottom:3px;color:#123b37}
  .prg-sec p{margin:0;font-size:11.5px;line-height:2;color:#45544c}
  .prg-list{display:flex;flex-direction:column;gap:7px;margin:0;padding:0;list-style:none}
  .prg-list li{font-size:11.5px;line-height:1.8;padding:8px 10px;border-radius:10px;background:#f6f9f6;position:relative;padding-right:26px}
  .prg-list li:before{content:"•";position:absolute;right:10px;color:#0e5a56;font-weight:900}
  .prg-list.risk li{background:#fdf3ef}.prg-list.risk li:before{color:#c85a3f}
  .prg-list.act li{background:#fbf6e9}.prg-list.act li:before{color:#b08a3e}
  .prg-bars{display:flex;flex-direction:column;gap:8px}
  .prg-bar{display:flex;align-items:center;gap:8px;font-size:10.5px}
  .prg-bar .t{width:34%;color:#5a6a61;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .prg-bar .track{flex:1;height:8px;border-radius:9px;background:#edf2ed;overflow:hidden}
  .prg-bar .fill{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#0e5a56,#79c6b4)}
  .prg-bar b{width:38px;text-align:left;color:#0e5a56;font-size:10.5px}
  .prg-empty{font-size:11.5px;color:#7a877e;line-height:1.9}
  .prg-actions{display:flex;justify-content:flex-end}
  @media(max-width:900px){.prg-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.prg-grid{grid-template-columns:1fr}}
  @media print{.prg-actions,.no-print{display:none!important}.prg-card{break-inside:avoid}}
  `;
  document.head.appendChild(st);
}

const bar = (label, value, max = 100) => `<div class="prg-bar"><span class="t">${esc(label)}</span><span class="track"><span class="fill" style="width:${Math.max(2, Math.min(100, (Number(value) || 0) / max * 100))}%"></span></span><b>${fa(value)}٪</b></div>`;

export function progressReportHtml(d, { showActions = true } = {}) {
  ensureStyle();
  if (!d) return '<div class="prg-empty">تحلیلی برای نمایش وجود ندارد.</div>';
  const m = d.metrics || {};
  const sections = d.sections || [];
  const subjects = m.subjects || [];
  const trend = m.trend || [];
  const att = m.attendance || {};
  const kpi = (v, l, extra = '') => `<div class="prg-kpi"><b>${v}</b><span>${l}${extra ? `<br><small>${extra}</small>` : ''}</span></div>`;
  const deltaTxt = m.delta == null ? '' : `${m.delta > 0 ? '+' : ''}${fa(m.delta)} واحد`;
  return `<div class="prg">
    <div class="prg-head">
      <div><h3>تحلیل جامع پیشرفت — ${esc(d.student?.full_name || '')}</h3>
        <p>پایهٔ ${esc(d.student?.grade ?? '')}${d.student?.class_name ? ` · کلاس ${esc(d.student.class_name)}` : ''} · تولیدشده در ${jdate(d.generated_at)}</p></div>
      ${showActions ? '<div class="prg-actions no-print"><button type="button" class="btn sm soft" onclick="window.print()">چاپ تحلیل</button></div>' : ''}
    </div>
    <div class="prg-kpis">
      ${kpi(m.exam_avg == null ? '—' : fa(m.exam_avg) + '٪', 'میانگین آزمون‌ها', deltaTxt ? `روند: ${deltaTxt}` : '')}
      ${kpi(fa(m.study_minutes_30 || 0) + '′', 'مطالعهٔ ۳۰ روز', m.study_days ? `${fa(m.study_days)} روز فعال` : '')}
      ${kpi(m.attendance_total ? fa(att.absent || 0) : '—', 'غیبت در ۳۰ روز', m.attendance_total ? `${fa(att.present || 0)} حضور · ${fa(att.late || 0)} تأخیر` : '')}
      ${kpi(m.plan_pct == null ? '—' : fa(m.plan_pct) + '٪', 'اجرای برنامهٔ هفته', m.plan_total ? `${fa(m.plan_done)} از ${fa(m.plan_total)} فعالیت` : 'بدون برنامه')}
      ${kpi(m.goal == null ? '—' : fa(m.goal) + '٪', 'هدف مشاور', m.gap == null ? '' : `فاصله: ${fa(m.gap)} واحد`)}
    </div>
    <div class="prg-grid">
      <div class="prg-card">
        <h4>تحلیل توصیفی</h4>
        ${sections.map((s) => `<div class="prg-sec"><b>${esc(s.title)}</b><p>${esc(s.body)}</p></div>`).join('')}
      </div>
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="prg-card">
          <h4>روند ۶ آزمون اخیر</h4>
          ${m.class_avg != null ? `<div class="prg-empty" style="margin-bottom:6px;color:#0e5a56">میانگین کلاس: ${fa(m.class_avg)}٪ · رتبهٔ کلاس: ${fa(m.class_rank)} از ${fa(m.class_size)}</div>` : ''}
          ${trend.length ? `<div class="prg-bars">${trend.map((t) => bar(t.title || 'آزمون', t.percent)).join('')}</div>` : '<div class="prg-empty">هنوز آزمونی برای نمایش روند ثبت نشده است.</div>'}
        </div>
        <div class="prg-card">
          <h4>قوت‌ها و ضعف‌ها</h4>
          ${subjects.length ? `<div class="prg-bars">${subjects.map((s) => bar(s.name || s.subject, s.pct)).join('')}</div>` : '<div class="prg-empty">تحلیل درس‌به‌درس در دسترس نیست.</div>'}
        </div>
      </div>
    </div>
    <div class="prg-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="prg-card"><h4>نقاط قوت</h4><ul class="prg-list">${(d.strengths || []).map((x) => `<li>${esc(x)}</li>`).join('') || '<li>موردی ثبت نشده</li>'}</ul></div>
      <div class="prg-card"><h4>هشدارها</h4><ul class="prg-list risk">${(d.risks || []).map((x) => `<li>${esc(x)}</li>`).join('') || '<li>ریسک مشخصی شناسایی نشد</li>'}</ul></div>
      <div class="prg-card"><h4>پیشنهاد اقدام</h4><ul class="prg-list act">${(d.actions || []).map((x) => `<li>${esc(x)}</li>`).join('') || '<li>ادامهٔ روند فعلی</li>'}</ul></div>
    </div>
  </div>`;
}
