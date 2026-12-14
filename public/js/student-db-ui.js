// نمای مشترک «بانک دانش‌آموزان» برای پنل معلم و مشاور
import { api, esc, fa, icon, setHead, empty, on, nameAvatar, $, $$ } from './core.js';

export const TIER_LABEL = { decline: 'افت فاحش', followup: 'نیاز به پیگیری', onTrack: 'در مسیر' };
export const TIER_BADGE = { decline: 'red', followup: 'orange', onTrack: 'green' };
export const tierBadge = (t) => `<span class="badge ${TIER_BADGE[t] || ''}">${TIER_LABEL[t] || '—'}</span>`;

export function makeStudentDbView({ base, title, subtitle }) {
  return async function studentDbView(el) {
    setHead(title || 'بانک دانش‌آموزان', subtitle || 'جست‌وجو و فیلتر کامل دانش‌آموزان');
    const q = { q: '', grade: '', class_id: '', school: '', gender: '', tier: '', plan: '', attendance: '', study: '', avg: '', limit: 50, offset: 0 };
    let ready = false;
    const qs = () => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    const load = async (first = false) => {
      const r = await api(`${base}/students-db?${qs()}`);
      if (first || !ready) {
        ready = true;
        el.innerHTML = shell(r);
        $('#dbSearch', el).value = q.q;
        bind();
      }
      $('#dbBody', el).innerHTML = (r.rows || []).map(rowHtml).join('') || `<tr><td colspan="7">${empty('users', 'دانش‌آموزی با این فیلترها پیدا نشد')}</td></tr>`;
      $('#dbCount', el).textContent = `${fa(r.total || 0)} دانش‌آموز`;
      $('#dbRange', el).textContent = r.total ? `نمایش ${fa(r.offset + 1)} تا ${fa(r.offset + (r.rows || []).length)}` : '';
      const pages = Math.max(1, Math.ceil((r.total || 0) / q.limit));
      const page = Math.floor(q.offset / q.limit) + 1;
      $('#dbPager', el).innerHTML = (r.total || 0) > q.limit
        ? `<span>صفحهٔ ${fa(page)} از ${fa(pages)}</span><span class="row" style="gap:6px"><button class="btn ghost sm" data-dbpage="${page - 2}" ${page <= 1 ? 'disabled' : ''}>قبلی</button><button class="btn ghost sm" data-dbpage="${page}" ${page >= pages ? 'disabled' : ''}>بعدی</button></span>` : '';
      // خلاصهٔ سه طبقه
      const c = r.counts || {};
      $('#dbTiers', el).innerHTML = `<span class="co-sum-chip green">در مسیر <b>${fa(c.onTrack || 0)}</b></span><span class="co-sum-chip orange">نیاز به پیگیری <b>${fa(c.followup || 0)}</b></span><span class="co-sum-chip red">افت فاحش <b>${fa(c.decline || 0)}</b></span>`;
    };
    const bind = () => {
      let tmr;
      $('#dbSearch', el).oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { q.q = e.target.value.trim(); q.offset = 0; load(); }, 250); };
      const bindSel = (id, key, resetOffset = true) => { const s = $(id, el); if (s) s.onchange = (e) => { q[key] = e.target.value; if (resetOffset) q.offset = 0; load(); }; };
      bindSel('#dbGrade', 'grade'); bindSel('#dbClass', 'class_id'); bindSel('#dbSchool', 'school'); bindSel('#dbGender', 'gender');
      bindSel('#dbTier', 'tier'); bindSel('#dbPlan', 'plan'); bindSel('#dbAtt', 'attendance'); bindSel('#dbStudy', 'study'); bindSel('#dbAvg', 'avg');
      $('#dbGrade', el).addEventListener('change', () => {
        const g = q.grade;
        $('#dbClass', el).innerHTML = `<option value="">همهٔ کلاس‌ها</option>${(el._classes || []).filter((c) => !g || Number(c.grade) === Number(g)).map((c) => `<option value="${c.id}">${esc(c.gradeName || '')} ${esc(c.name)}</option>`).join('')}`;
      });
      $('#dbClear', el).onclick = () => { Object.assign(q, { q: '', grade: '', class_id: '', school: '', gender: '', tier: '', plan: '', attendance: '', study: '', avg: '', offset: 0 }); load(); };
      on(el, 'click', '[data-dbpage]', (_e, b) => { q.offset = Math.max(0, Number(b.dataset.dbpage)) * q.limit; load(); });
    };
    const shell = (r) => {
      const classes = r.classes || [];
      el._classes = classes.map((c) => ({ ...c, gradeName: c.gradeName || `پایه ${c.grade}` }));
      const grades = [...new Set(classes.map((c) => Number(c.grade)))].sort((a, b) => a - b);
      return `<div class="co-page">
        <div class="co-card">
          <div class="co-card-title">${icon('users', { size: 22 })}<span>${esc(title || 'بانک دانش‌آموزان')}</span><small class="co-muted">${esc(subtitle || '')}</small></div>
          <div class="row wrap" style="gap:8px;margin-bottom:10px">
            <input class="input" id="dbSearch" placeholder="جستجوی نام یا کد ملی…" aria-label="جستجو" style="flex:1;min-width:220px">
            <select class="input" id="dbGrade" aria-label="پایه"><option value="">همهٔ پایه‌ها</option>${grades.map((g) => `<option value="${g}">پایه ${fa(g)}</option>`).join('')}</select>
            <select class="input" id="dbClass" aria-label="کلاس"><option value="">همهٔ کلاس‌ها</option>${classes.map((c) => `<option value="${c.id}">${esc(c.name)} — پایه ${fa(c.grade)}</option>`).join('')}</select>
            <select class="input" id="dbSchool" aria-label="مدرسه"><option value="">همهٔ مدارس</option>${(r.schools || []).map((s) => `<option>${esc(s)}</option>`).join('')}</select>
            <select class="input" id="dbGender" aria-label="جنسیت"><option value="">همهٔ جنسیت‌ها</option><option value="m">پسر</option><option value="f">دختر</option></select>
          </div>
          <div class="row wrap" style="gap:8px;margin-bottom:10px">
            <select class="input" id="dbTier" aria-label="وضعیت مسیر"><option value="">همهٔ وضعیت‌ها</option><option value="decline">افت فاحش</option><option value="followup">نیاز به پیگیری</option><option value="onTrack">در مسیر</option></select>
            <select class="input" id="dbPlan" aria-label="برنامه"><option value="">برنامه: همه</option><option value="yes">برنامه دارد</option><option value="no">بدون برنامه</option></select>
            <select class="input" id="dbAtt" aria-label="حضور"><option value="">حضور: همه</option><option value="low">زیر ۸۰٪</option><option value="mid">۸۰ تا ۹۲٪</option><option value="high">بالای ۹۲٪</option></select>
            <select class="input" id="dbStudy" aria-label="مطالعه"><option value="">مطالعهٔ ۱۴ روز: همه</option><option value="low">کمتر از ۶۰ دقیقه</option><option value="mid">۶۰ تا ۱۸۰ دقیقه</option><option value="high">بیش از ۱۸۰ دقیقه</option></select>
            <select class="input" id="dbAvg" aria-label="میانگین"><option value="">میانگین: همه</option><option value="low">زیر ۵۰٪</option><option value="mid">۵۰ تا ۷۰٪</option><option value="high">بالای ۷۰٪</option></select>
            <button class="btn ghost sm" id="dbClear" type="button">پاک‌کردن فیلترها</button>
          </div>
          <div class="co-summary" id="dbTiers"></div>
          <div class="row" style="justify-content:space-between;margin:8px 0"><b id="dbCount"></b><span class="small co-muted" id="dbRange"></span></div>
          <div class="co-table-wrap"><table class="co-table"><thead><tr><th>دانش‌آموز</th><th>پایه و کلاس</th><th>وضعیت مسیر</th><th>میانگین / کلاس</th><th>مطالعهٔ ۱۴ روز</th><th>حضور ۳۰ روز</th><th>برنامه و تکلیف</th></tr></thead><tbody id="dbBody"></tbody></table></div>
          <div class="row" style="justify-content:space-between;margin-top:10px" id="dbPager"></div>
        </div></div>`;
    };
    const rowHtml = (s) => `<tr>
      <td><a class="row" href="#/students/${s.id}" style="gap:8px;text-decoration:none;color:inherit">${nameAvatar(s.full_name)}<span><b>${esc(s.full_name)}</b><br><small class="co-muted">${fa(s.national_code || '')}</small></span></a></td>
      <td>پایه ${fa(s.grade)}${s.class_name ? ` · ${esc(s.class_name)}` : ''}</td>
      <td>${tierBadge(s.tier)}${s.reasons?.length ? `<div class="tiny co-muted" style="margin-top:4px">${esc(s.reasons[0])}</div>` : ''}</td>
      <td>${s.avg == null ? '—' : fa(s.avg) + '٪'}${s.class_avg == null ? '' : `<small class="co-muted"> / ${fa(s.class_avg)}٪</small>`}</td>
      <td>${fa(s.study_min)} دقیقه</td>
      <td>${s.attendance_rate == null ? '—' : fa(s.attendance_rate) + '٪'}</td>
      <td>${s.plan_active ? '<span class="badge green">برنامه دارد</span>' : '<span class="badge">بدون برنامه</span>'}<div class="tiny co-muted" style="margin-top:4px">تحویل تکلیف: ${s.submission_rate == null ? '—' : fa(s.submission_rate) + '٪'}</div></td>
    </tr>`;
    await load(true);
  };
}
