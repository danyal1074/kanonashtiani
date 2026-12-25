// نمای مشترک «بانک دانش‌آموزان» برای پنل معلم و مشاور
import { api, put, esc, fa, icon, setHead, empty, on, nameAvatar, $, modal, toast } from './core.js';

export const TIER_LABEL = { decline: 'افت فاحش', followup: 'نیاز به پیگیری', onTrack: 'در مسیر' };
export const TIER_BADGE = { decline: 'red', followup: 'orange', onTrack: 'green' };
export const tierBadge = (t) => `<span class="badge ${TIER_BADGE[t] || ''}">${TIER_LABEL[t] || '—'}</span>`;

export function makeStudentDbView({ base, title, subtitle }) {
  return async function studentDbView(el) {
    setHead(title || 'بانک دانش‌آموزان', subtitle || 'جست‌وجو و فیلتر کامل دانش‌آموزان');
    const q = { q: '', grade: '', class_id: '', school: '', gender: '', tier: '', plan: '', attendance: '', study: '', avg: '', limit: 50, offset: 0 };
    let ready = false;
    const qs = () => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    const phoneHtml = (s) => {
      const p = s.parent_phone ? String(s.parent_phone) : '';
      const p2 = s.phone2 ? String(s.phone2) : '';
      if (!p && !p2) return '<span class="sdb-nophone">ثبت نشده</span>';
      return `${p ? `<a class="sdb-phone" href="tel:${esc(p)}" title="تماس با والدین"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z"/></svg> ${fa(p)}</a>` : ''}${p2 ? `<span class="sdb-phone2">${icon('user', { size: 13 })} ${fa(p2)}</span>` : ''}`;
    };
    let lastRows = [];
    const load = async (first = false) => {
      const r = await api(`${base}/students-db?${qs()}`);
      if (first || !ready) {
        ready = true;
        el.innerHTML = shell(r);
        $('#dbSearch', el).value = q.q;
        bind();
      }
      lastRows = r.rows || [];
      $('#dbBody', el).innerHTML = lastRows.map(rowHtml).join('') || `<tr><td colspan="8"><div class="sdb-empty">${empty('users', 'دانش‌آموزی با این فیلترها پیدا نشد')}</div></td></tr>`;
      $('#dbCount', el).textContent = `${fa(r.total || 0)} دانش‌آموز`;
      $('#dbRange', el).textContent = r.total ? `نمایش ${fa((r.offset ?? q.offset) + 1)} تا ${fa((r.offset ?? q.offset) + (r.rows || []).length)}` : '';
      const pages = Math.max(1, Math.ceil((r.total || 0) / q.limit));
      const page = Math.floor(q.offset / q.limit) + 1;
      $('#dbPager', el).innerHTML = (r.total || 0) > q.limit
        ? `<span>صفحهٔ ${fa(page)} از ${fa(pages)}</span><span class="row" style="gap:6px"><button class="btn ghost sm" data-dbpage="${page - 2}" ${page <= 1 ? 'disabled' : ''}>قبلی</button><button class="btn ghost sm" data-dbpage="${page}" ${page >= pages ? 'disabled' : ''}>بعدی</button></span>` : '';
      const c = r.counts || {};
      $('#dbTiers', el).innerHTML = `<button class="sdb-chip green" data-dbtier="onTrack"><i></i>در مسیر <b>${fa(c.onTrack || 0)}</b></button><button class="sdb-chip orange" data-dbtier="followup"><i></i>نیاز به پیگیری <b>${fa(c.followup || 0)}</b></button><button class="sdb-chip red" data-dbtier="decline"><i></i>افت فاحش <b>${fa(c.decline || 0)}</b></button><button class="sdb-chip blue ${q.tier === '' ? 'on' : ''}" data-dbtier="">همه <b>${fa((c.onTrack || 0) + (c.followup || 0) + (c.decline || 0))}</b></button>`;
    };
    const bind = () => {
      let tmr;
      $('#dbSearch', el).oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { q.q = e.target.value.trim(); q.offset = 0; load(); }, 250); };
      const bindSel = (id, key) => { const s = $(id, el); if (s) s.onchange = (e) => { q[key] = e.target.value; q.offset = 0; load(); }; };
      bindSel('#dbGrade', 'grade'); bindSel('#dbClass', 'class_id'); bindSel('#dbSchool', 'school'); bindSel('#dbGender', 'gender');
      bindSel('#dbTier', 'tier'); bindSel('#dbPlan', 'plan'); bindSel('#dbAtt', 'attendance'); bindSel('#dbStudy', 'study'); bindSel('#dbAvg', 'avg');
      $('#dbGrade', el).addEventListener('change', () => {
        const g = q.grade;
        $('#dbClass', el).innerHTML = `<option value="">همهٔ کلاس‌ها</option>${(el._classes || []).filter((c) => !g || Number(c.grade) === Number(g)).map((c) => `<option value="${c.id}">${esc(c.name)} — پایه ${fa(c.grade)}</option>`).join('')}`;
      });
      $('#dbClear', el).onclick = () => { Object.assign(q, { q: '', grade: '', class_id: '', school: '', gender: '', tier: '', plan: '', attendance: '', study: '', avg: '', offset: 0 }); load(); };
      on(el, 'click', '[data-dbcred]', (e, btn) => {
        const s = lastRows.find((x) => Number(x.id) === Number(btn.dataset.dbcred));
        if (!s) return;
        modal({
          title: `حساب و کد ملی — ${s.full_name}`,
          body: `<form id="dbCredForm" class="stack" style="gap:10px">
            <div class="tiny muted">نام کاربری: <code dir="ltr">${esc(s.username || '—')}</code> • رمز فعلی: <code dir="ltr">${esc(s.known_password || 'ثبت‌نشده')}</code></div>
            <div class="field"><label>کد ملی (۱۰ رقم)</label><input class="input" name="national_code" dir="ltr" maxlength="10" value="${esc(s.national_code || '')}" placeholder="مثلاً 0691450031"></div>
            <div class="field"><label>رمز عبور جدید (در صورت نیاز به تغییر)</label><input class="input" name="password" dir="ltr" minlength="4" placeholder="خالی بگذارید اگر تغییر نمی‌دهید"></div>
            <button class="btn primary" type="submit">ذخیره تغییرات</button>
          </form>`,
          onOpen: (m) => {
            $('#dbCredForm', m).onsubmit = async (ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.target);
              try {
                await put(`${base}/students-db/${s.id}/credentials`, {
                  national_code: fd.get('national_code'),
                  password: fd.get('password')
                });
                toast('کد ملی / رمز عبور ذخیره شد', 'ok');
                m.closest('.modal-back')?.querySelector('.x')?.click();
                load();
              } catch (err) {
                toast(err.message || 'خطا در ذخیره اطلاعات', 'err');
              }
            };
          }
        });
      });
      on(el, 'click', '[data-dbpage]', (_e, b) => { q.offset = Math.max(0, Number(b.dataset.dbpage)) * q.limit; load(); });
      on(el, 'click', '[data-dbtier]', (_e, b) => { q.tier = b.dataset.dbtier; q.offset = 0; $('#dbTier', el).value = q.tier; load(); });
    };
    const shell = (r) => {
      const classes = r.classes || [];
      el._classes = classes;
      const grades = [...new Set(classes.map((c) => Number(c.grade)))].sort((a, b) => a - b);
      return `<div class="sdb-page">
        <section class="sdb-head">
          <div class="sdb-head-txt"><span class="sdb-kicker">بانک اطلاعاتی دانش‌آموزان</span><h2>هر دانش‌آموز، یک نگاه کامل</h2><p>${esc(subtitle || '')}</p></div>
          <div class="sdb-head-stats" id="dbTiers"></div>
        </section>
        <section class="sdb-card">
          <div class="sdb-searchrow">
            <label class="sdb-search"><span>${icon('search', { size: 18 })}</span><input id="dbSearch" placeholder="جستجوی نام یا کد ملی دانش‌آموز…" aria-label="جستجو"></label>
            <button class="sdb-clear" id="dbClear" type="button">${icon('x', { size: 15 })} پاک‌کردن فیلترها</button>
          </div>
          <div class="sdb-filters">
            <div class="sdb-filter"><label>پایه</label><select id="dbGrade"><option value="">همهٔ پایه‌ها</option>${grades.map((g) => `<option value="${g}">پایه ${fa(g)}</option>`).join('')}</select></div>
            <div class="sdb-filter"><label>کلاس</label><select id="dbClass"><option value="">همهٔ کلاس‌ها</option>${classes.map((c) => `<option value="${c.id}">${esc(c.name)} — پایه ${fa(c.grade)}</option>`).join('')}</select></div>
            <div class="sdb-filter"><label>مدرسه</label><select id="dbSchool"><option value="">همهٔ مدارس</option>${(r.schools || []).map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
            <div class="sdb-filter"><label>جنسیت</label><select id="dbGender"><option value="">همه</option><option value="m">پسر</option><option value="f">دختر</option></select></div>
            <div class="sdb-filter"><label>وضعیت مسیر</label><select id="dbTier"><option value="">همهٔ وضعیت‌ها</option><option value="decline">افت فاحش</option><option value="followup">نیاز به پیگیری</option><option value="onTrack">در مسیر</option></select></div>
            <div class="sdb-filter"><label>برنامه</label><select id="dbPlan"><option value="">همه</option><option value="yes">برنامه دارد</option><option value="no">بدون برنامه</option></select></div>
            <div class="sdb-filter"><label>حضور ۳۰ روز</label><select id="dbAtt"><option value="">همه</option><option value="low">زیر ۸۰٪</option><option value="mid">۸۰ تا ۹۲٪</option><option value="high">بالای ۹۲٪</option></select></div>
            <div class="sdb-filter"><label>مطالعهٔ ۱۴ روز</label><select id="dbStudy"><option value="">همه</option><option value="low">کمتر از ۶۰ دقیقه</option><option value="mid">۶۰ تا ۱۸۰ دقیقه</option><option value="high">بیش از ۱۸۰ دقیقه</option></select></div>
            <div class="sdb-filter"><label>میانگین آزمون</label><select id="dbAvg"><option value="">همه</option><option value="low">زیر ۵۰٪</option><option value="mid">۵۰ تا ۷۰٪</option><option value="high">بالای ۷۰٪</option></select></div>
          </div>
          <div class="sdb-meta"><b id="dbCount"></b><span id="dbRange"></span></div>
          <div class="sdb-table-wrap"><table class="sdb-table"><thead><tr><th>دانش‌آموز</th><th>تماس</th><th>پایه و کلاس</th><th>حساب و رمز</th><th>وضعیت مسیر</th><th>میانگین</th><th>مطالعه و حضور</th><th>برنامه و تکلیف</th></tr></thead><tbody id="dbBody"></tbody></table></div>
          <div class="sdb-pager" id="dbPager"></div>
        </section>
      </div>`;
    };
    const rowHtml = (s) => `<tr>
      <td><a class="sdb-student" href="#/students/${s.id}">${nameAvatar(s.full_name)}<span><b>${esc(s.full_name)}</b><small>کد ملی ${fa(s.national_code || '—')}</small></span></a></td>
      <td>${phoneHtml(s)}</td>
      <td><span class="sdb-grade">پایه ${fa(s.grade)}</span><small class="sdb-class">${esc(s.class_name || 'بدون کلاس')}</small>${s.school ? `<small class="sdb-school">${esc(s.school)}</small>` : ''}</td>
      <td><div class="tiny">کاربر: <code dir="ltr">${esc(s.username || '—')}</code></div><div class="tiny muted">رمز: <code dir="ltr">${esc(s.known_password || 'ثبت‌نشده')}</code></div><button type="button" class="btn ghost sm" style="margin-top:4px;padding:2px 8px;font-size:11px" data-dbcred="${s.id}">ویرایش رمز / کد ملی</button></td>
      <td>${tierBadge(s.tier)}${s.reasons?.length ? `<div class="sdb-reason">${esc(s.reasons[0])}</div>` : ''}</td>
      <td><b class="sdb-avg">${s.avg == null ? '—' : fa(s.avg) + '٪'}</b>${s.class_avg == null ? '' : `<small class="sdb-sub">کلاس ${fa(s.class_avg)}٪</small>`}</td>
      <td><span class="sdb-mini">${fa(s.study_min)} دقیقه</span><span class="sdb-mini ${s.attendance_rate != null && s.attendance_rate < 80 ? 'bad' : ''}">${s.attendance_rate == null ? 'حضور —' : 'حضور ' + fa(s.attendance_rate) + '٪'}</span></td>
      <td><span class="sdb-mini ${s.plan_active ? 'good' : ''}">${s.plan_active ? 'برنامه دارد' : 'بدون برنامه'}</span><span class="sdb-mini">${s.submission_rate == null ? 'تکلیف —' : 'تحویل ' + fa(s.submission_rate) + '٪'}</span></td>
    </tr>`;
    await load(true);
  };
}
