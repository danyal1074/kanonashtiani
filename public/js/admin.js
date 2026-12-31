// پنل مدیریت کل سامانه: دسترسی یک‌کلیکی به پنل همه نقش‌ها، مدیریت کامل کاربران، مانیتورینگ زنده، اعلان و پیامک، تنظیمات و پشتیبان‌گیری
import { classroomRoomView } from './classroom.js';
import {
  api, post, put, del, esc, fa, num, $, on, toast, busy, modal, confirmBox,
  setHead, empty, jdate, jdatetime, jshort, logoHtml, formData, ROLE_NAMES, fileToData,
  icon, money, gradeName,
} from './core.js';
import { accountView, messagesView } from './common.js';
import { pointRulesView } from './point-rules.js';

export const nav = () => [
  { path: '/home', icon: 'dashboard', label: 'نمای کلی سامانه' },
  { path: '/users', icon: 'users', label: 'کاربران و ورود به پنل' },
  { path: '/messages', icon: 'message', label: 'پیام‌رسان کانون' },
  { path: '/online', icon: 'video', label: 'کلاس‌های آنلاین' },
  { path: '/monitor', icon: 'chart', label: 'مانیتورینگ و لاگ' },
  { path: '/support', icon: 'message', label: 'پشتیبانی آنلاین' },
  { path: '/comms', icon: 'megaphone', label: 'اعلان و پیامک' },
  { path: '/point-rules', icon: 'award', label: 'تنظیمات امتیازها و برپا' },
  { path: '/settings', icon: 'settings', label: 'تنظیمات و فایل‌ها' },
  { path: '/backup', icon: 'database', label: 'پشتیبان‌گیری' },
  { path: '/account', icon: 'key', label: 'حساب کاربری' },
];

const kb = (b) => {
  const v = Number(b || 0);
  if (v > 1048576) return `${fa((v / 1048576).toFixed(1))} مگابایت`;
  return `${fa(Math.max(1, Math.round(v / 1024)))} کیلوبایت`;
};

const fmtUptime = (sec) => {
  const s = Number(sec || 0);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${fa(d)} روز و ${fa(h)} ساعت`;
  if (h > 0) return `${fa(h)} ساعت و ${fa(m)} دقیقه`;
  return `${fa(m)} دقیقه`;
};

const AUDIT_LABELS = {
  'user.impersonate': ['ورود به پنل', 'imp'],
  'user.create': ['کاربر جدید', 'imp'],
  'user.update': ['ویرایش کاربر', ''],
  'user.reset_password': ['تغییر رمز', 'sec'],
  'user.force_password': ['اجبار رمز', 'sec'],
  'user.disable': ['غیرفعال‌سازی', 'del'],
  'user.enable': ['فعال‌سازی', 'imp'],
  'user.archive': ['آرشیو کاربر', 'del'],
  'user.restore': ['بازیابی کاربر', 'imp'],
  'manager.create': ['مدیر جدید', 'imp'],
  'manager.update': ['ویرایش مدیر', ''],
  'announcement.create': ['اعلان سراسری', 'imp'],
  'announcement.delete': ['حذف اعلان', 'del'],
  'settings.update': ['تنظیمات سامانه', 'sec'],
  'backup.create': ['پشتیبان‌گیری', 'imp'],
  'backup.restore': ['بازیابی دیتابیس', 'del'],
  'uploads.cleanup': ['پاک‌سازی فایل‌ها', 'sec'],
  'center.update': ['ویرایش کانون', ''],
  'online.join': ['ورود به کلاس آنلاین', 'imp'],
  'online.end': ['پایان کلاس آنلاین', 'del'],
};

async function impersonateUser(uid, btn) {
  const runImp = async () => {
    await post(`/api/admin/impersonate/${uid}`);
    location.hash = '#/home';
    location.reload();
  };
  if (btn) return busy(btn, runImp);
  return runImp();
}

// ================= ۱. نمای کلی سامانه =================
async function home(el) {
  const [d, stats] = await Promise.all([api('/api/admin/overview'), api('/api/admin/stats')]);
  const c = d.centers[0] || { name: 'کانون آشتیانی', slug: 'kanonashtiani', color: '#0f766e', logo: '🌟' };
  const st = stats[0] || { students: 0, teachers: 0, counselors: 0, managers: 0, classes: 0, exams: 0, questions: 0, textbooks: 0, balance: 0, payments: { approved: { n: 0, sum: 0 }, pending: 0 }, attendance: { records: 0, present: 0 }, byGrade: [] };
  const act = d.activity || { online_now: 0, today_unique: 0, today_hits: 0, week_unique: 0, month_unique: 0, online_users: [] };
  const attPct = st.attendance.records ? `${fa(Math.round((st.attendance.present / st.attendance.records) * 100))}٪` : '—';

  setHead('پنل مدیریت کل سامانه', `کنترل کامل ${c.name}، دسترسی به پنل همه کاربران و پایش زنده`);

  el.innerHTML = `
    <section class="adm-hero">
      <div class="adm-hero-copy">
        <div class="adm-hero-kicker"><span class="adm-live-dot"></span> ${fa(act.online_now || 0)} کاربر آنلاین همین الان</div>
        <h2>${esc(c.name)} — مرکز فرماندهی سامانه</h2>
        <p>دسترسی مستقیم به پنل مدیران، معلمان، مشاوران و دانش‌آموزان • پایش زنده و پشتیبان‌گیری</p>
      </div>
      <div class="adm-hero-actions">
        <a class="adm-hero-btn primary" href="#/users">${icon('users', { size: 16 })} ورود به پنل کاربران</a>
        <a class="adm-hero-btn" href="#/messages">${icon('message', { size: 16 })} پیام‌رسان</a>
        <a class="adm-hero-btn" href="#/online">${icon('video', { size: 16 })} کلاس‌های آنلاین</a>
        <a class="adm-hero-btn" href="#/comms">${icon('megaphone', { size: 16 })} اعلان سراسری</a>
        <a class="adm-hero-btn" href="#/monitor">${icon('chart', { size: 16 })} مانیتورینگ زنده</a>
        <button class="adm-hero-btn" id="admQuickBk">${icon('database', { size: 16 })} بکاپ فوری</button>
      </div>
    </section>

    <div class="adm-kpi-grid">
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">دانش‌آموزان فعال</div>
          <div class="adm-kpi-val">${num(st.students)}</div>
          <div class="adm-kpi-sub">در ${fa(st.classes)} کلاس فعال</div>
        </div>
        <span class="adm-kpi-ic blue">${icon('backpack', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">کادر آموزشی و مدیریت</div>
          <div class="adm-kpi-val">${num(st.teachers + st.counselors + st.managers)}</div>
          <div class="adm-kpi-sub">${fa(st.teachers)} معلم • ${fa(st.counselors)} مشاور • ${fa(st.managers)} مدیر</div>
        </div>
        <span class="adm-kpi-ic violet">${icon('shield', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">شهریه تأییدشده</div>
          <div class="adm-kpi-val" style="font-size:19px">${money(st.payments.approved.sum)}</div>
          <div class="adm-kpi-sub">${fa(st.payments.approved.n)} پرداخت • ${fa(st.payments.pending)} رسید در انتظار</div>
        </div>
        <span class="adm-kpi-ic emerald">${icon('wallet', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">مانده صندوق کانون</div>
          <div class="adm-kpi-val" style="font-size:19px">${money(st.balance)}</div>
          <div class="adm-kpi-sub">حضور در کلاس‌ها: ${attPct}</div>
        </div>
        <span class="adm-kpi-ic amber">${icon('chart', { size: 22 })}</span>
      </div>
    </div>

    <div class="adm-live-strip">
      <div class="adm-live-nums">
        <div class="adm-live-stat"><b><span class="adm-live-dot" style="margin-left:6px"></span>${fa(act.online_now || 0)} نفر</b><span>آنلاین الان (همه نقش‌ها)</span></div>
        <div class="adm-live-stat"><b>${fa(act.today_unique || 0)} نفر</b><span>فعال امروز (${fa(act.today_hits || 0)} فعالیت)</span></div>
        <div class="adm-live-stat"><b>${fa(act.week_unique || 0)} نفر</b><span>فعال این هفته</span></div>
        <div class="adm-live-stat"><b>${fa(act.month_unique || 0)} نفر</b><span>فعال ${esc(act.month_label || 'این ماه')}</span></div>
      </div>
      <a class="btn sm soft" href="#/monitor">مشاهده گزارش زنده فعالیت‌ها</a>
      ${(act.online_users || []).length ? `
        <div class="adm-online-pills">
          ${act.online_users.slice(0, 14).map((s) => `
            <button type="button" class="adm-online-pill" data-imp="${s.id}" title="ورود به پنل ${esc(s.full_name)}">
              <span class="adm-live-dot"></span>${esc(s.full_name)} <span class="adm-role ${s.role === 'teacher' && s.is_counselor ? 'counselor' : s.role}" style="font-size:10px;padding:1px 6px">${esc(ROLE_NAMES[s.role] || s.role)}</span> <span class="tiny muted">${esc(s.last_action || s.last_page || 'آنلاین')}</span>
            </button>
          `).join('')}
        </div>` : ''}
    </div>

    <div class="grid c2" style="margin-top:16px">
      <div class="card">
        <div class="card-title"><span class="ib">${icon('book', { size: 18 })}</span>آمار آموزشی و محتوا</div>
        <div class="grid c2" style="gap:10px">
          <div class="card flat" style="padding:12px"><div class="tiny muted">آزمون‌ها و نتایج ثبت‌شده</div><b style="font-size:18px">${fa(st.exams)} آزمون • ${num(d.totals.results)} نتیجه</b></div>
          <div class="card flat" style="padding:12px"><div class="tiny muted">بانک سوال و کتاب‌های درسی</div><b style="font-size:18px">${num(st.questions)} سوال • ${fa(st.textbooks)} کتاب</b></div>
          <div class="card flat" style="padding:12px"><div class="tiny muted">پومودوروهای مطالعه‌شده</div><b style="font-size:18px">${num(d.totals.pomodoros)}</b></div>
          <div class="card flat" style="padding:12px"><div class="tiny muted">فضای دیتابیس و فایل‌ها</div><b style="font-size:16px">${kb(d.dbSize)} / ${kb(d.uploadsSize)}</b></div>
        </div>
        <div class="row wrap" style="margin-top:12px;gap:6px">
          <span class="small bold">تفکیک پایه‌ها:</span>
          ${st.byGrade.map((g) => `<a href="#/users?role=student&grade=${g.grade}" class="badge">پایه ${gradeName(g.grade)}: ${fa(g.n)} نفر</a>`).join('') || '<span class="tiny muted">دانش‌آموزی ثبت نشده</span>'}
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span class="ib green">${icon('building', { size: 18 })}</span>دسترسی سریع به نقش‌ها و کانون</div>
        <div class="row" style="gap:12px;margin-bottom:14px">
          <div class="brand-logo" style="background:${esc(c.color)}">${logoHtml(c.logo)}</div>
          <div class="grow">
            <b>${esc(c.name)}</b>
            <div class="tiny muted">شناسه: /${esc(c.slug)} • مدیر: ${esc(c.manager || '—')}</div>
          </div>
          <a class="btn sm ghost" href="#/c/${esc(c.slug)}" target="_blank">صفحه عمومی</a>
        </div>
        <div class="grid c2" style="gap:8px">
          <a class="btn soft" href="#/users?role=manager">${icon('shield', { size: 16 })} پنل مدیران (${fa(st.managers)})</a>
          <a class="btn soft" href="#/users?role=teacher">${icon('board', { size: 16 })} پنل معلمان (${fa(st.teachers)})</a>
          <a class="btn soft" href="#/users?role=counselor">${icon('users', { size: 16 })} پنل مشاوران (${fa(st.counselors)})</a>
          <a class="btn soft" href="#/users?role=student">${icon('backpack', { size: 16 })} پنل دانش‌آموزان (${fa(st.students)})</a>
        </div>
      </div>
    </div>
  `;

  $('#admQuickBk', el).onclick = (e) => busy(e.currentTarget, async () => {
    const r = await post('/api/admin/backup');
    toast(`پشتیبان جدید تهیه شد: ${r.name}`, 'ok');
  });
  on(el, 'click', '[data-imp]', (e, b) => impersonateUser(b.dataset.imp, b));
}

// ================= ۲. مدیریت کامل کاربران و ورود به پنل همه نقش‌ها =================
async function users(el, _params) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = {
    role: qs.get('role') || 'all',
    status: qs.get('status') || 'active',
    grade: qs.get('grade') || '',
    class_id: qs.get('class_id') || '',
    q: qs.get('q') || '',
    page: 1,
    classes: [],
    lastItems: [],
  };

  setHead(
    'کاربران و ورود به پنل',
    'دسترسی یک‌کلیکی به پنل دانش‌آموزان، معلمان، مشاوران و مدیران • ساخت، ویرایش و امنیت حساب‌ها',
    '<div class="row" style="gap:8px"><a class="btn sm ghost" id="admExportCsv" href="/api/admin/users/export.csv">' + icon('download', { size: 15 }) + ' خروجی اکسل</a><button class="btn sm" id="admNewUser">' + icon('plus', { size: 15 }) + ' کاربر جدید</button></div>'
  );

  el.innerHTML = `
    <div class="adm-tabs" id="admRoleTabs"></div>
    <div class="adm-filter-bar">
      <input class="input grow" id="admQ" type="search" value="${esc(state.q)}" placeholder="جستجو بر اساس نام، نام کاربری، کد ملی، موبایل یا مدرسه…" style="min-width:220px">
      <select class="input" id="admGrade" style="width:auto">
        <option value="">همه پایه‌ها</option>
        ${[4, 5, 6, 7, 8, 9].map((g) => `<option value="${g}" ${String(state.grade) === String(g) ? 'selected' : ''}>پایه ${gradeName(g)}</option>`).join('')}
      </select>
      <select class="input" id="admClass" style="width:auto"><option value="">همه کلاس‌ها</option></select>
      <select class="input" id="admStatus" style="width:auto">
        <option value="active" ${state.status === 'active' ? 'selected' : ''}>کاربران فعال</option>
        <option value="inactive" ${state.status === 'inactive' ? 'selected' : ''}>غیرفعال‌ها</option>
        <option value="all" ${state.status === 'all' ? 'selected' : ''}>همه وضعیت‌ها</option>
      </select>
    </div>
    <div class="card" style="padding:14px">
      <div id="admUserList"><div class="empty"><div class="spinner"></div>در حال بارگذاری…</div></div>
    </div>
  `;

  const renderTabs = (counts) => {
    const tabs = [
      ['all', 'active', 'همه کاربران', counts.all],
      ['student', 'active', 'دانش‌آموزان', counts.student],
      ['teacher', 'active', 'معلمان', counts.teacher],
      ['counselor', 'active', 'مشاوران', counts.counselor],
      ['manager', 'active', 'مدیران', counts.manager],
      ['archived', 'archived', 'آرشیوشده‌ها', counts.archived],
    ];
    $('#admRoleTabs', el).innerHTML = tabs.map(([key, st, label, cnt]) => {
      const isAct = (key === 'archived' && state.status === 'archived') || (key !== 'archived' && state.status !== 'archived' && state.role === key);
      return `<button type="button" class="adm-tab ${isAct ? 'active' : ''}" data-tab="${key}" data-st="${st}">${label}<span class="adm-tab-cnt">${fa(cnt || 0)}</span></button>`;
    }).join('');
  };

  const load = async () => {
    const params = new URLSearchParams({
      role: state.status === 'archived' ? 'all' : state.role,
      status: state.status,
      q: state.q,
      grade: state.grade,
      class_id: state.class_id,
      page: String(state.page),
      limit: '40',
    });
    const d = await api(`/api/admin/users/directory?${params}`);
    state.classes = d.classes || [];
    state.lastItems = d.items || [];
    renderTabs(d.counts || {});

    const csvLink = document.getElementById('admExportCsv');
    if (csvLink) csvLink.href = `/api/admin/users/export.csv?role=${encodeURIComponent(state.role)}`;

    const clsSel = $('#admClass', el);
    const filteredClasses = state.grade ? state.classes.filter((c) => String(c.grade) === String(state.grade)) : state.classes;
    const multiCenter = new Set(state.classes.map((c) => c.center_id).filter(Boolean)).size > 1;
    clsSel.innerHTML = `<option value="">همه کلاس‌ها</option>${filteredClasses.map((c) => `<option value="${c.id}" ${String(state.class_id) === String(c.id) ? 'selected' : ''}>${gradeName(c.grade)} — ${esc(c.name)}${multiCenter && c.center_name ? ` (${esc(c.center_name)})` : ''}</option>`).join('')}`;

    const showStudentFilters = state.role === 'student' || state.role === 'all';
    $('#admGrade', el).style.display = showStudentFilters ? '' : 'none';
    clsSel.style.display = showStudentFilters ? '' : 'none';

    $('#admUserList', el).innerHTML = `
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>کاربر</th>
              <th>نقش</th>
              <th>نام کاربری و رمز عبور</th>
              <th>کلاس / موبایل</th>
              <th>وضعیت</th>
              <th style="text-align:left">دسترسی و مدیریت</th>
            </tr>
          </thead>
          <tbody>
            ${d.items.map((u) => {
              const roleKey = u.role === 'teacher' && u.is_counselor ? 'counselor' : u.role;
              const roleLabel = u.role === 'teacher' && u.is_counselor ? 'معلم و مشاور' : (ROLE_NAMES[u.role] || u.role);
              const subInfo = u.role === 'student'
                ? `${u.grade ? `پایه ${gradeName(u.grade)}` : ''}${u.class_name ? ` • ${esc(u.class_name)}` : ''}<div class="tiny" style="color:#0f766e;font-weight:700;margin-top:2px">⭐ ${fa(u.total_points || 0)} امتیاز</div>${u.parent_phone ? `<div class="tiny muted ltr" style="text-align:right">${fa(u.parent_phone)}</div>` : ''}`
                : (u.mobile ? `<span class="num">${fa(u.mobile)}</span>` : '<span class="tiny muted">—</span>');
              const loginId = u.username || u.national_code || '—';
              const isArch = !!u.archived_at;
              const pwHtml = u.role === 'admin' ? '' : (u.known_password
                ? `<div class="row" style="gap:4px;margin-top:3px;align-items:center"><span class="tiny muted">رمز:</span><code class="ltr tiny" data-pw-val="${esc(u.known_password)}" data-shown="0" style="background:#f1f5f9;padding:1px 6px;border-radius:6px">••••••</code><button type="button" class="adm-ic-btn" style="width:22px;height:22px" data-reveal title="نمایش/مخفی کردن رمز">${icon('eye', { size: 12 })}</button>${u.password_source === 'initial' ? '<span class="tiny" style="color:#0369a1">(اولیه)</span>' : ''}</div>`
                : `<div class="tiny muted" style="margin-top:3px">رمز: <button type="button" class="btn ghost sm" style="padding:1px 6px;font-size:11px" data-pw="${u.id}">تعیین رمز</button></div>`);
              return `<tr>
                <td>
                  <div class="adm-user-cell">
                    <div class="adm-av ${roleKey}">${esc((u.full_name || '؟')[0])}${u.is_online ? '<span class="adm-on-dot" title="آنلاین الان"></span>' : ''}</div>
                    <div>
                      <div class="bold small">${esc(u.full_name)}</div>
                      ${u.school ? `<div class="tiny muted">${esc(u.school)}</div>` : ''}
                    </div>
                  </div>
                </td>
                <td><span class="adm-role ${roleKey}">${roleLabel}</span></td>
                <td>
                  <div class="row" style="gap:4px;align-items:center">
                    <span class="tiny muted">کاربری:</span>
                    <code class="ltr tiny" style="background:#f1f5f9;padding:1px 6px;border-radius:6px">${esc(loginId)}</code>
                  </div>
                  ${u.national_code && u.username && u.username !== u.national_code ? `<div class="tiny muted ltr" style="text-align:right">کد ملی: ${fa(u.national_code)}</div>` : ''}
                  ${pwHtml}
                </td>
                <td class="small">${subInfo}</td>
                <td>
                  ${isArch ? '<span class="badge red">آرشیو</span>' : (u.active ? '<span class="badge green">فعال</span>' : '<span class="badge red">غیرفعال</span>')}
                  ${u.must_change_password ? '<div class="tiny" style="color:#b45309;margin-top:2px">تغییر رمز الزامی</div>' : ''}
                </td>
                <td>
                  <div class="adm-actions">
                    ${u.role !== 'admin' ? `
                      ${!isArch ? `<button class="adm-imp-btn" data-imp="${u.id}" ${!u.active ? 'disabled title="ابتدا کاربر را فعال کنید"' : ''}>${icon('eye', { size: 14 })} ورود به پنل</button>` : ''}
                      ${u.role === 'student' ? `<button class="adm-ic-btn" data-pts="${u.id}" title="افزایش یا کاهش امتیاز">${icon('award', { size: 15 })}</button>` : ''}
                      <button class="adm-ic-btn" data-edit="${u.id}" title="ویرایش کامل">${icon('edit', { size: 15 })}</button>
                      <button class="adm-ic-btn" data-pw="${u.id}" title="ویرایش نام کاربری و رمز عبور">${icon('key', { size: 15 })}</button>
                      <button class="adm-ic-btn" data-fpw="${u.id}" title="اجبار به تغییر رمز در ورود بعدی">${icon('shield', { size: 15 })}</button>
                      ${isArch
                        ? `<button class="adm-ic-btn" data-restore="${u.id}" title="بازیابی از آرشیو">${icon('refresh', { size: 15 })}</button>`
                        : `<button class="adm-ic-btn" data-tg="${u.id}" title="${u.active ? 'غیرفعال کردن' : 'فعال کردن'}">${icon(u.active ? 'lock' : 'check', { size: 15 })}</button>
                           <button class="adm-ic-btn danger" data-arch="${u.id}" title="آرشیو کاربر">${icon('trash', { size: 15 })}</button>`}
                    ` : '<span class="tiny muted">مدیر کل</span>'}
                  </div>
                </td>
              </tr>`;
            }).join('') || `<tr><td colspan="6">${empty('search', 'کاربری با این فیلتر یافت نشد')}</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="adm-pager">
        <span class="small muted">نمایش ${fa(d.items.length)} از ${fa(d.total)} کاربر (صفحه ${fa(d.page)} از ${fa(d.pages)})</span>
        <div class="row" style="gap:6px">
          <button class="btn sm ghost" id="admPrev" ${d.page <= 1 ? 'disabled' : ''}>صفحه قبل</button>
          <button class="btn sm ghost" id="admNext" ${d.page >= d.pages ? 'disabled' : ''}>صفحه بعد</button>
        </div>
      </div>
    `;

    const prev = $('#admPrev', el), next = $('#admNext', el);
    if (prev) prev.onclick = () => { if (state.page > 1) { state.page--; load(); } };
    if (next) next.onclick = () => { if (state.page < d.pages) { state.page++; load(); } };
  };

  const openUserModal = (u = null) => {
    const isEdit = !!u;
    const roleVal = u?.role || (['student', 'teacher', 'counselor', 'manager'].includes(state.role) ? state.role : 'student');
    modal({
      title: isEdit ? `ویرایش ${esc(u.full_name)}` : 'افزودن کاربر جدید به سامانه',
      wide: true,
      body: `<form id="admUserForm" class="stack">
        <div class="grid c2" style="gap:10px">
          ${!isEdit ? `<div class="field"><label>نقش کاربری *</label><select class="input" name="role" id="auRole">
            <option value="student" ${roleVal === 'student' ? 'selected' : ''}>دانش‌آموز</option>
            <option value="teacher" ${roleVal === 'teacher' ? 'selected' : ''}>معلم</option>
            <option value="counselor" ${roleVal === 'counselor' ? 'selected' : ''}>مشاور</option>
            <option value="manager" ${roleVal === 'manager' ? 'selected' : ''}>مدیر کانون</option>
          </select></div>` : `<div class="field"><label>نقش</label><input class="input" value="${esc(ROLE_NAMES[u.role] || u.role)}" disabled></div>`}
          <div class="field"><label>نام و نام خانوادگی *</label><input class="input" name="full_name" value="${esc(u?.full_name || '')}" required maxlength="80"></div>
          <div class="field"><label>نام کاربری *</label><input class="input ltr" name="username" value="${esc(u?.username || '')}" maxlength="40" placeholder="مثلاً ali1403"></div>
          ${!isEdit ? `<div class="field"><label>رمز عبور *</label><input class="input ltr" name="password" minlength="4" maxlength="64" placeholder="حداقل ۴ کاراکتر (کادر ۶)" required></div>` : ''}
          <div class="field"><label>کد ملی (۱۰ رقم - اختیاری)</label><input class="input ltr num" name="national_code" value="${esc(u?.national_code || '')}" maxlength="10"></div>
          <div class="field"><label>شماره موبایل</label><input class="input ltr num" name="mobile" value="${esc(u?.mobile || '')}" maxlength="11" placeholder="09123456789"></div>
          <div class="field"><label>جنسیت</label><select class="input" name="gender"><option value="m" ${u?.gender !== 'f' ? 'selected' : ''}>پسر / آقا</option><option value="f" ${u?.gender === 'f' ? 'selected' : ''}>دختر / خانم</option></select></div>
        </div>
        <div id="auStudentFields" class="grid c2" style="gap:10px;${roleVal === 'student' ? '' : 'display:none'}">
          <div class="field"><label>کلاس</label><select class="input" name="class_id">${state.classes.map((c) => `<option value="${c.id}" ${Number(u?.class_id) === c.id ? 'selected' : ''}>پایه ${gradeName(c.grade)} — ${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>مدرسه</label><input class="input" name="school" value="${esc(u?.school || '')}" maxlength="100"></div>
          <div class="field"><label>موبایل والدین</label><input class="input ltr num" name="parent_phone" value="${esc(u?.parent_phone || '')}" maxlength="11"></div>
          <div class="field"><label>تاریخ تولد (مثلاً 1390/05/12)</label><input class="input ltr" name="birth_date" value="${esc(u?.birth_date ? jshort(u.birth_date) : '')}"></div>
          <div class="field"><label>نام پدر</label><input class="input" name="father_name" value="${esc(u?.father_name || '')}" maxlength="80"></div>
          <div class="field"><label>نام مادر</label><input class="input" name="mother_name" value="${esc(u?.mother_name || '')}" maxlength="80"></div>
        </div>
        <label id="auCounselorFlag" class="row" style="gap:8px;${roleVal === 'teacher' ? '' : 'display:none'}">
          <input type="checkbox" name="is_counselor" ${u?.is_counselor ? 'checked' : ''}>
          <span class="small">دسترسی هم‌زمان به پنل مشاور (معلم-مشاور)</span>
        </label>
        ${!isEdit ? `<label class="row" style="gap:8px"><input type="checkbox" name="must_change_password" checked><span class="small">اجبار به تغییر رمز در اولین ورود</span></label>` : ''}
      </form>`,
      onOpen: (m) => {
        const rSel = $('#auRole', m);
        if (rSel) {
          rSel.onchange = () => {
            $('#auStudentFields', m).style.display = rSel.value === 'student' ? '' : 'none';
            $('#auCounselorFlag', m).style.display = rSel.value === 'teacher' ? '' : 'none';
          };
        }
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: isEdit ? 'ذخیره تغییرات' : 'ایجاد کاربر',
          onClick: async (m) => {
            const f = $('#admUserForm', m);
            const data = formData(f);
            data.is_counselor = !!f.is_counselor?.checked;
            data.must_change_password = !!f.must_change_password?.checked;
            try {
              if (isEdit) {
                await put(`/api/admin/users/${u.id}`, data);
                toast('اطلاعات کاربر ذخیره شد', 'ok');
              } else {
                const res = await post('/api/admin/users', data);
                toast(`کاربر ایجاد شد (نام کاربری: ${res.username})`, 'ok');
              }
              load();
              return true;
            } catch (err) {
              toast(err.message || 'خطا در ذخیره', 'err');
              return false;
            }
          },
        },
      ],
    });
  };

  const newBtn = document.getElementById('admNewUser');
  if (newBtn) newBtn.onclick = () => openUserModal(null);

  on(el, 'click', '[data-tab]', (e, b) => {
    const key = b.dataset.tab;
    state.page = 1;
    if (key === 'archived') {
      state.status = 'archived';
      state.role = 'all';
    } else {
      state.role = key;
      if (state.status === 'archived') state.status = 'active';
      $('#admStatus', el).value = state.status;
    }
    load();
  });

  let timer;
  $('#admQ', el).oninput = (e) => { clearTimeout(timer); state.q = e.target.value; state.page = 1; timer = setTimeout(load, 220); };
  $('#admGrade', el).onchange = (e) => { state.grade = e.target.value; state.class_id = ''; state.page = 1; load(); };
  $('#admClass', el).onchange = (e) => { state.class_id = e.target.value; state.page = 1; load(); };
  $('#admStatus', el).onchange = (e) => { state.status = e.target.value; state.page = 1; load(); };

  on(el, 'click', '[data-imp]', (e, b) => impersonateUser(b.dataset.imp, b));
  on(el, 'click', '[data-edit]', (e, b) => {
    const u = state.lastItems.find((x) => x.id === Number(b.dataset.edit));
    if (u) openUserModal(u);
  });
  on(el, 'click', '[data-reveal]', (e, b) => {
    const code = b.previousElementSibling;
    if (!code) return;
    const shown = code.dataset.shown === '1';
    code.dataset.shown = shown ? '0' : '1';
    code.textContent = shown ? '••••••' : code.dataset.pwVal;
  });
  on(el, 'click', '[data-pw]', (e, b) => {
    const u = state.lastItems.find((x) => x.id === Number(b.dataset.pw));
    modal({
      title: `نام کاربری و رمز عبور — ${esc(u?.full_name || '')}`,
      body: `<div class="stack">
        <div class="field"><label>نام کاربری</label><input class="input ltr" id="credUser" value="${esc(u?.username || u?.national_code || '')}" placeholder="حداقل ۳ کاراکتر"></div>
        <div class="field"><label>رمز عبور جدید (اگر نمی‌خواهید عوض شود خالی بگذارید)</label><input class="input ltr" id="npw" type="text" value="${esc(u?.known_password || '')}" placeholder="دانش‌آموز ۴+ / کادر ۶+ کاراکتر"></div>
        <label class="row" style="gap:8px"><input type="checkbox" id="npwForce"><span class="small">کاربر در ورود بعدی مجبور به تغییر رمز شود</span></label>
      </div>`,
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ذخیره نام کاربری و رمز',
          onClick: async (m) => {
            try {
              const payload = {
                username: $('#credUser', m).value.trim(),
                password: $('#npw', m).value,
                must_change_password: $('#npwForce', m).checked,
              };
              await put(`/api/admin/users/${b.dataset.pw}/credentials`, payload);
              toast('نام کاربری و رمز عبور ذخیره شد', 'ok');
              load();
              return true;
            } catch (err) { toast(err.message || 'خطا', 'err'); return false; }
          },
        },
      ],
    });
  });
  on(el, 'click', '[data-fpw]', (e, b) => busy(b, async () => {
    await post(`/api/admin/users/${b.dataset.fpw}/force-password`);
    toast('تغییر رمز در ورود بعدی برای این کاربر فعال شد', 'ok');
    load();
  }));
  on(el, 'click', '[data-pts]', async (e, b) => {
    const uid = b.dataset.pts;
    let info;
    try { info = await api(`/api/admin/students/${uid}/points`); } catch (err) { return toast(err.message || 'خطا در دریافت امتیازها', 'err'); }
    const ledgerHtml = (rows) => (rows || []).map((r) => `
      <div class="list-item" style="padding:7px 10px">
        <div class="grow">
          <div class="small bold">${esc(r.reason || r.category || 'امتیاز')}</div>
          <div class="tiny muted">${esc(r.category || '')} • ${jdate(r.created_at)}</div>
        </div>
        <b dir="ltr" style="color:${r.amount >= 0 ? '#047857' : '#b91c1c'}">${r.amount >= 0 ? '+' : ''}${fa(r.amount)}</b>
      </div>
    `).join('') || '<div class="tiny muted" style="padding:8px">هنوز امتیازی ثبت نشده است</div>';

    modal({
      title: `مدیریت امتیاز: ${esc(info.student?.full_name || '')}`,
      wide: true,
      body: `
        <div class="stack" style="gap:12px">
          <div class="card" style="padding:12px 14px;background:#f0fdfa;border:1px solid #99f6e4;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <div class="small muted">مجموع امتیاز فعلی دانش‌آموز</div>
              <div style="font-size:22px;font-weight:900;color:#0f766e" id="admPtsTotal">${fa(info.total || 0)} امتیاز</div>
            </div>
            <div class="row wrap" style="gap:6px">
              ${[5, 10, 20, 50, -5, -10, -20].map((v) => `<button type="button" class="btn sm ${v > 0 ? 'soft' : 'ghost'}" data-preset="${v}" style="${v < 0 ? 'color:#b91c1c;border:1px solid #fecaca' : ''}">${v > 0 ? '+' : ''}${fa(v)}</button>`).join('')}
            </div>
          </div>
          <form id="admPtsForm" class="form-grid">
            <div class="field"><label>مقدار امتیاز (مثبت برای افزایش، منفی برای کسر)</label><input class="input ltr" type="number" name="amount" min="-1000" max="1000" step="1" required placeholder="مثلاً 10 یا -5"></div>
            <div class="field"><label>توضیح / دلیل (نمایش در تاریخچهٔ دانش‌آموز)</label><input class="input" name="reason" maxlength="160" placeholder="مثلاً تشویق فعالیت کلاسی یا کسر امتیاز انضباطی"></div>
            <div class="field" style="justify-content:flex-end"><button class="btn primary" type="submit">${icon('check', { size: 15 })} ثبت امتیاز</button></div>
          </form>
          <div>
            <div class="small bold" style="margin-bottom:6px">آخرین امتیازهای ثبت‌شده</div>
            <div class="list" id="admPtsLedger" style="max-height:240px;overflow:auto">${ledgerHtml(info.rows)}</div>
          </div>
        </div>
      `,
      actions: [{ label: 'بستن', cls: 'ghost', value: false }],
      onOpen: (m) => {
        const amtInp = m.querySelector('input[name="amount"]');
        m.querySelectorAll('[data-preset]').forEach((pb) => {
          pb.onclick = () => { amtInp.value = pb.dataset.preset; amtInp.focus(); };
        });
        m.querySelector('#admPtsForm').onsubmit = async (ev) => {
          ev.preventDefault();
          const f = ev.target;
          const amount = Math.trunc(Number(f.amount.value));
          if (!amount) return toast('مقدار امتیاز نباید صفر باشد', 'err');
          await busy(f.querySelector('button[type="submit"]'), async () => {
            const res = await post(`/api/admin/students/${uid}/points`, { amount, reason: f.reason.value.trim() });
            toast(`امتیاز ثبت شد (مجموع جدید: ${fa(res.total)})`, 'ok');
            const fresh = await api(`/api/admin/students/${uid}/points`);
            m.querySelector('#admPtsTotal').textContent = `${fa(fresh.total || 0)} امتیاز`;
            m.querySelector('#admPtsLedger').innerHTML = ledgerHtml(fresh.rows);
            f.reset();
            load();
          });
        };
      }
    });
  });

  on(el, 'click', '[data-tg]', (e, b) => busy(b, async () => {
    await post(`/api/admin/users/${b.dataset.tg}/toggle`);
    toast('وضعیت کاربر تغییر کرد', 'ok');
    load();
  }));
  on(el, 'click', '[data-arch]', async (e, b) => {
    if (await confirmBox('این کاربر آرشیو و غیرفعال شود؟ (سوابقش حفظ می‌شود و بعداً قابل بازیابی است)', 'آرشیو')) {
      busy(b, async () => { await post(`/api/admin/users/${b.dataset.arch}/archive`); toast('کاربر آرشیو شد', 'ok'); load(); });
    }
  });
  on(el, 'click', '[data-restore]', (e, b) => busy(b, async () => {
    await post(`/api/admin/users/${b.dataset.restore}/restore`);
    toast('کاربر از آرشیو بازیابی شد', 'ok');
    load();
  }));

  load();
}

// ================= ۳. مانیتورینگ زنده و لاگ ممیزی =================
async function monitor(el) {
  const d = await api('/api/admin/monitor');
  const s = d.server;
  const m = d.metrics || {};
  const act = d.activity || { online_now: 0, today_unique: 0, today_hits: 0, week_unique: 0, month_unique: 0, online_users: [], today_users: [], recent_events: [] };
  const ramPct = Number(s.ram_pct || 0);
  const ramCls = ramPct > 88 ? 'danger' : (ramPct > 72 ? 'warn' : '');
  const diskPct = Number(s.disk_pct || 0);
  const diskCls = diskPct > 88 ? 'danger' : (diskPct > 72 ? 'warn' : '');
  const ramUsedGb = ((s.ram_used_mb || 0) / 1024).toFixed(1);
  const ramTotalGb = ((s.ram_total_mb || 0) / 1024).toFixed(1);

  setHead('مانیتورینگ زنده و فعالیت کاربران', 'پایش لحظه‌ای کارهایی که کاربران در پنل‌ها انجام می‌دهند + وضعیت واقعی منابع سرور', '<button class="btn sm soft" id="monRefresh">' + icon('refresh', { size: 15 }) + ' بروزرسانی زنده</button>');

  el.innerHTML = `
    <div class="adm-kpi-grid" style="margin-top:0">
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">آپتایم و پردازنده سرور</div>
          <div class="adm-kpi-val" style="font-size:18px">${fmtUptime(s.uptime_s)}</div>
          <div class="adm-kpi-sub">${fa(s.cpu_cores || 1)} هسته CPU • بار سیستم: ${fa(s.load_1m ?? 0)} • بدون محدودیت</div>
        </div>
        <span class="adm-kpi-ic emerald">${icon('check', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div class="grow">
          <div class="adm-kpi-label">حافظه واقعی سرور (RAM)</div>
          <div class="adm-kpi-val" style="font-size:18px">${fa(ramUsedGb)} از ${fa(ramTotalGb)} گیگابایت</div>
          <div class="adm-kpi-sub">مصرف برنامه رشد: ${fa(s.rss_mb)} مگابایت (${fa(ramPct)}٪ کل سرور)</div>
          <div class="adm-bar-track"><div class="adm-bar-fill ${ramCls}" style="width:${ramPct}%"></div></div>
        </div>
        <span class="adm-kpi-ic blue">${icon('chart', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">درخواست‌ها و سلامت</div>
          <div class="adm-kpi-val" style="font-size:18px">${num(m.requests || 0)}</div>
          <div class="adm-kpi-sub">خطای ۵۰۰: ${fa(m.errors || 0)} • میانگین پاسخ: ${fa(m.avg_ms || 0)}ms</div>
        </div>
        <span class="adm-kpi-ic violet">${icon('shield', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div class="grow">
          <div class="adm-kpi-label">فضای دیسک واقعی سرور</div>
          <div class="adm-kpi-val" style="font-size:18px">${s.disk_total_gb ? `${fa(s.disk_free_gb)} از ${fa(s.disk_total_gb)} گیگ آزاد` : kb(s.db_size)}</div>
          <div class="adm-kpi-sub">دیتابیس: ${kb(s.db_size)} • آپلودها: ${kb(s.uploads_size)} (${fa(s.uploads_count)} فایل)</div>
          ${s.disk_total_gb ? `<div class="adm-bar-track"><div class="adm-bar-fill ${diskCls}" style="width:${diskPct}%"></div></div>` : ''}
        </div>
        <span class="adm-kpi-ic amber">${icon('database', { size: 22 })}</span>
      </div>
    </div>

    <div class="grid c2" style="margin-top:16px">
      <div class="card">
        <div class="card-title"><span class="ib green">${icon('users', { size: 18 })}</span>افراد آنلاین همین الان (${fa(act.online_now || 0)} نفر)</div>
        <div class="row wrap" style="gap:8px;margin-bottom:12px">
          <span class="badge green">فعال امروز: ${fa(act.today_unique || 0)} نفر (${fa(act.today_hits || 0)} فعالیت)</span>
          <span class="badge blue">این هفته: ${fa(act.week_unique || 0)} نفر</span>
          <span class="badge">${esc(act.month_label || 'این ماه')}: ${fa(act.month_unique || 0)} نفر</span>
        </div>
        <div class="list" style="max-height:360px;overflow:auto">
          ${(act.online_users || []).map((u) => {
            const rk = u.role === 'teacher' && u.is_counselor ? 'counselor' : u.role;
            return `<div class="list-item">
              <span class="adm-live-dot"></span>
              <div class="grow">
                <div class="row wrap" style="gap:6px">
                  <b class="small">${esc(u.full_name)}</b>
                  <span class="adm-role ${rk}" style="font-size:10px">${esc(ROLE_NAMES[u.role] || u.role)}</span>
                  ${u.class_name ? `<span class="tiny muted">${esc(u.class_name)}</span>` : ''}
                </div>
                <div class="tiny" style="color:#0f766e;margin-top:2px">در حال انجام: <b>${esc(u.last_action || u.last_page || 'آنلاین')}</b> • ${fa(u.hits_today || 1)} فعالیت امروز</div>
              </div>
              <button class="adm-imp-btn" data-imp="${u.id}">${icon('eye', { size: 14 })} ورود</button>
            </div>`;
          }).join('') || empty('users', 'در ۵ دقیقه اخیر کاربری آنلاین نبوده است')}
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span class="ib">${icon('chart', { size: 18 })}</span>جریان لحظه‌ای کارهای کاربران در پنل‌ها</div>
        <div style="max-height:400px;overflow:auto">
          ${(act.recent_events || []).map((ev) => {
            const rk = ev.role === 'teacher' && ev.is_counselor ? 'counselor' : ev.role;
            return `<div class="adm-audit-item">
              <span class="adm-role ${rk}">${esc(ROLE_NAMES[ev.role] || ev.role)}</span>
              <div class="grow">
                <div class="small"><b>${esc(ev.full_name)}</b>: ${esc(ev.action_label)}</div>
                <div class="tiny muted">${ev.class_name ? `${esc(ev.class_name)} • ` : ''}${jdatetime(ev.created_at)}</div>
              </div>
              <button class="adm-ic-btn" data-imp="${ev.user_id}" title="ورود به پنل ${esc(ev.full_name)}">${icon('eye', { size: 14 })}</button>
            </div>`;
          }).join('') || empty('chart', 'به‌محض فعالیت کاربران در پنل‌ها، جزئیات لحظه‌ای اینجا ثبت می‌شود')}
        </div>
      </div>
    </div>

    <div class="grid c2" style="margin-top:16px">
      <div class="card">
        <div class="card-title"><span class="ib blue">${icon('users', { size: 18 })}</span>افراد فعال امروز (${fa((act.today_users || []).length)} نفر)</div>
        <div class="table-wrap" style="max-height:360px;overflow:auto">
          <table class="table">
            <thead><tr><th>کاربر</th><th>نقش</th><th>آخرین فعالیت</th><th>تعداد</th><th></th></tr></thead>
            <tbody>
              ${(act.today_users || []).map((u) => {
                const rk = u.role === 'teacher' && u.is_counselor ? 'counselor' : u.role;
                return `<tr>
                  <td class="small bold">${esc(u.full_name)}${u.class_name ? `<div class="tiny muted">${esc(u.class_name)}</div>` : ''}</td>
                  <td><span class="adm-role ${rk}">${esc(ROLE_NAMES[u.role] || u.role)}</span></td>
                  <td class="tiny">${esc(u.last_action || u.last_page || '—')}<div class="muted">${jdatetime(u.last_seen_at)}</div></td>
                  <td class="num small">${fa(u.hits_today || 1)}</td>
                  <td><button class="adm-ic-btn" data-imp="${u.id}" title="ورود به پنل">${icon('eye', { size: 14 })}</button></td>
                </tr>`;
              }).join('') || `<tr><td colspan="5">${empty('users', 'امروز هنوز فعالیتی ثبت نشده است')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span class="ib slate">${icon('shield', { size: 18 })}</span>لاگ فعالیت‌های حساس مدیر کل (Audit Log)</div>
        <div style="max-height:360px;overflow:auto">
          ${(d.logs || []).map((l) => {
            const [lbl, cls] = AUDIT_LABELS[l.action] || [l.action, ''];
            return `<div class="adm-audit-item">
              <span class="adm-audit-badge ${cls}">${esc(lbl)}</span>
              <div class="grow">
                <div class="small bold">${esc(l.details || l.action)}</div>
                <div class="tiny muted">توسط: ${esc(l.actor_name || 'سامانه')} • ${jdatetime(l.created_at)}${l.ip ? ` • IP: ${esc(l.ip)}` : ''}</div>
              </div>
            </div>`;
          }).join('') || empty('shield', 'هنوز رویدادی ثبت نشده است')}
        </div>
      </div>
    </div>
  `;

  document.getElementById('monRefresh').onclick = () => monitor(el);
  on(el, 'click', '[data-imp]', (e, b) => impersonateUser(b.dataset.imp, b));
}

// ================= ۴. اعلان سراسری و نظارت پیامک =================
async function comms(el) {
  const [d, annStats] = await Promise.all([
    api('/api/admin/comms'),
    api('/api/admin/announcements/stats').catch(() => ({ items: [] }))
  ]);
  setHead('اعلان سراسری و نظارت پیامک', 'ارسال اطلاعیه فوری به کل سامانه یا نقش‌ها، آمار بازدید اطلاعیه‌ها و پایش صندوق پیامک');

  el.innerHTML = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-title"><span class="ib">${icon('chart', { size: 18 })}</span>آمار بازدید اطلاعیه‌ها</div>
      <div style="display:grid;gap:8px;margin-top:8px;">
        ${(annStats.items || []).length ? (annStats.items || []).map((a) => `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
            <div>
              <strong>${esc(a.emoji || '📢')} ${esc(a.title)}</strong>
              <div style="font-size:11.5px;color:#64748b;">#${a.id} • ${a.created_at ? jdatetime(a.created_at) : '—'}</div>
            </div>
            <div style="display:flex;gap:8px;font-size:12px;">
              <span style="background:#dbeafe;color:#1e40af;padding:3px 10px;border-radius:999px;font-weight:700;">کل بازدید: ${fa(a.seen_count || 0)} نفر</span>
              <span style="background:#dcfce7;color:#166534;padding:3px 10px;border-radius:999px;font-weight:700;">دانش‌آموزان: ${fa(a.student_seen_count || 0)} نفر</span>
            </div>
          </div>
        `).join('') : '<div style="color:#64748b;font-size:13px;">اطلاعیه‌ای ثبت نشده است.</div>'}
      </div>
    </div>
    <div class="grid c2">
      <div class="card">
        <div class="card-title"><span class="ib">${icon('megaphone', { size: 18 })}</span>ارسال اعلان سراسری جدید</div>
        <form id="admAnnForm" class="stack">
          <div class="field"><label>عنوان اعلان *</label><input class="input" name="title" required maxlength="120" placeholder="مثلاً اطلاعیه مهم کانون"></div>
          <div class="grid c2" style="gap:10px">
            <div class="field"><label>مخاطبان</label><select class="input" name="target_type" id="annTargetType">
              <option value="all">همه کاربران سامانه</option>
              <option value="role">یک نقش خاص</option>
              <option value="grade">یک پایه خاص</option>
            </select></div>
            <div class="field" id="annTargetValWrap" style="display:none"><label>انتخاب گروه</label><select class="input" name="target_value" id="annTargetVal"></select></div>
          </div>
          <div class="field"><label>متن اطلاعیه *</label><textarea class="input" name="body" rows="4" required maxlength="2000" placeholder="متن پیام را بنویسید…"></textarea></div>
          <button class="btn">${icon('send', { size: 16 })} انتشار اعلان سراسری</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title"><span class="ib green">${icon('bell', { size: 18 })}</span>اعلان‌های اخیر (${fa(d.announcements.length)})</div>
        <div class="list" style="max-height:380px;overflow:auto">
          ${d.announcements.map((a) => `
            <div class="list-item">
              <div class="grow">
                <b class="small">${esc(a.emoji || '📢')} ${esc(a.title)}</b>
                <div class="tiny muted" style="margin-top:2px">${esc(a.body.slice(0, 140))}${a.body.length > 140 ? '…' : ''}</div>
                <div class="tiny muted" style="margin-top:4px">${esc(a.author_name || 'مدیر')} • ${jdatetime(a.created_at)}</div>
              </div>
              <button class="adm-ic-btn danger" data-del-ann="${a.id}" title="حذف اعلان">${icon('trash', { size: 15 })}</button>
            </div>
          `).join('') || empty('bell', 'اعلانی ثبت نشده است')}
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="row between wrap" style="margin-bottom:12px">
        <div class="card-title" style="margin:0"><span class="ib sun">${icon('message', { size: 18 })}</span>صندوق پیامک‌های ارسالی (SMS Outbox)</div>
        <div class="row wrap" style="gap:6px">
          <span class="badge">کل: ${fa(d.smsStats.total)}</span>
          <span class="badge green">ارسال‌شده: ${fa(d.smsStats.sent)}</span>
          <span class="badge orange">در انتظار: ${fa(d.smsStats.pending)}</span>
          <span class="badge red">ناموفق: ${fa(d.smsStats.failed)}</span>
        </div>
      </div>
      <div class="table-wrap" style="max-height:420px;overflow:auto">
        <table class="table">
          <thead><tr><th>گیرنده</th><th>شماره</th><th>متن پیامک</th><th>وضعیت</th><th>زمان</th></tr></thead>
          <tbody>
            ${d.sms.map((s) => `
              <tr>
                <td class="small bold">${esc(s.student_name || '—')}</td>
                <td class="num small">${fa(s.recipient_phone || '—')}</td>
                <td class="small">${esc((s.content || '').slice(0, 120))}${s.error_message ? `<div class="tiny" style="color:#dc2626">خطا: ${esc(s.error_message)}</div>` : ''}</td>
                <td><span class="badge ${s.status === 'sent' ? 'green' : s.status === 'failed' ? 'red' : 'orange'}">${s.status === 'sent' ? 'ارسال شد' : s.status === 'failed' ? 'ناموفق' : 'در انتظار'}</span></td>
                <td class="tiny">${jdatetime(s.sent_at || s.created_at)}</td>
              </tr>
            `).join('') || `<tr><td colspan="5">${empty('message', 'هنوز پیامکی در صندوق ثبت نشده است')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const tType = $('#annTargetType', el), tWrap = $('#annTargetValWrap', el), tVal = $('#annTargetVal', el);
  tType.onchange = () => {
    if (tType.value === 'role') {
      tWrap.style.display = '';
      tVal.innerHTML = [['student', 'همه دانش‌آموزان'], ['teacher', 'همه معلمان'], ['counselor', 'همه مشاوران'], ['manager', 'مدیران']].map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    } else if (tType.value === 'grade') {
      tWrap.style.display = '';
      tVal.innerHTML = [4, 5, 6, 7, 8, 9].map((g) => `<option value="${g}">پایه ${gradeName(g)}</option>`).join('');
    } else {
      tWrap.style.display = 'none';
      tVal.innerHTML = '';
    }
  };

  $('#admAnnForm', el).onsubmit = (e) => {
    e.preventDefault();
    busy(e.submitter, async () => {
      await post('/api/admin/announcements', formData(e.target));
      toast('اعلان سراسری با موفقیت منتشر شد', 'ok');
      comms(el);
    });
  };

  on(el, 'click', '[data-del-ann]', async (e, b) => {
    if (await confirmBox('این اعلان حذف شود؟', 'حذف')) {
      busy(b, async () => { await del(`/api/admin/announcements/${b.dataset.delAnn}`); toast('اعلان حذف شد', 'ok'); comms(el); });
    }
  });
}

// ================= ۵. تنظیمات سراسری و مدیریت فایل‌ها =================
async function settings(el) {
  const [c, up] = await Promise.all([api('/api/admin/settings'), api('/api/admin/uploads')]);
  setHead('تنظیمات سامانه و فایل‌ها', 'پیکربندی کانون، اطلاعات پرداخت و مدیریت فضای فایل‌های آپلودشده');

  el.innerHTML = `
    <div class="grid c2">
      <div class="card">
        <div class="card-title"><span class="ib">${icon('settings', { size: 18 })}</span>تنظیمات عمومی و مالی کانون</div>
        <form id="admSetForm" class="stack">
          <div class="grid c2" style="gap:10px">
            <div class="field"><label>نام کانون *</label><input class="input" name="name" value="${esc(c.name || '')}" required maxlength="100"></div>
            <div class="field"><label>رنگ برند</label><input class="input" type="color" name="color" value="${esc(c.color || '#0f766e')}" style="height:42px;padding:4px"></div>
          </div>
          <div class="field"><label>شعار یا زیرعنوان کانون</label><input class="input" name="tagline" value="${esc(c.tagline || '')}" maxlength="150"></div>
          <div class="field"><label>درباره کانون / پیام خوشامد</label><textarea class="input" name="about" rows="3" maxlength="1000">${esc(c.about || '')}</textarea></div>
          <div class="grid c2" style="gap:10px">
            <div class="field"><label>شماره کارت پرداخت (۱۶ رقم)</label><input class="input ltr num" name="card_number" value="${esc(c.card_number || '')}" maxlength="16"></div>
            <div class="field"><label>نام صاحب حساب / کارت</label><input class="input" name="card_holder" value="${esc(c.card_holder || '')}" maxlength="100"></div>
            <div class="field"><label>حداقل مطالعه روزانه (دقیقه)</label><input class="input ltr num" type="number" name="min_daily_study" value="${esc(c.min_daily_study || 0)}" min="0" max="600"></div>
            <div class="field"><label>مبلغ اشتراک سامانه (تومان)</label><input class="input ltr num" type="number" name="system_fee" value="${esc(c.system_fee || 0)}" min="0"></div>
          </div>
          <label class="row" style="gap:8px"><input type="checkbox" name="system_fee_enabled" ${c.system_fee_enabled ? 'checked' : ''}><span class="small">دریافت اشتراک سامانه همراه با حق عضویت فعال باشد</span></label>
          <button class="btn">${icon('check', { size: 16 })} ذخیره تنظیمات سامانه</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title"><span class="ib sun">${icon('database', { size: 18 })}</span>مدیریت فایل‌های آپلودشده</div>
        <div class="grid c2" style="gap:10px;margin-bottom:14px">
          <div class="card flat" style="padding:12px"><div class="tiny muted">کل فایل‌ها</div><b style="font-size:18px">${fa(up.count)} فایل (${kb(up.size)})</b></div>
          <div class="card flat" style="padding:12px"><div class="tiny muted">فایل‌های بدون مرجع در دیتابیس</div><b style="font-size:18px">${fa(up.orphanCount)} فایل (${kb(up.orphanSize)})</b></div>
        </div>
        <button class="btn soft" id="admCleanUp" ${!up.orphanCount ? 'disabled' : ''}>${icon('trash', { size: 16 })} پاک‌سازی فایل‌های بلااستفاده (قدیمی‌تر از ۷ روز)</button>
        <div class="small bold" style="margin:16px 0 8px">حجیم‌ترین فایل‌ها:</div>
        <div class="list" style="max-height:280px;overflow:auto">
          ${(up.largest || []).map((f) => `
            <div class="list-item">
              <div class="grow tiny ltr" style="text-align:right;overflow:hidden;text-overflow:ellipsis">${esc(f.name)}</div>
              <span class="badge">${kb(f.size)}</span>
            </div>
          `).join('') || empty('database', 'فایلی در پوشه آپلود نیست')}
        </div>
      </div>
    </div>
  `;

  $('#admSetForm', el).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const data = formData(f);
    data.system_fee_enabled = !!f.system_fee_enabled?.checked;
    busy(e.submitter, async () => {
      await put('/api/admin/settings', data);
      toast('تنظیمات سامانه ذخیره شد', 'ok');
    });
  };

  $('#admCleanUp', el).onclick = async (e) => {
    if (await confirmBox('فایل‌های بلااستفاده‌ای که بیش از ۷ روز از آپلودشان گذشته حذف شوند؟', 'پاک‌سازی')) {
      busy(e.currentTarget, async () => {
        const r = await post('/api/admin/uploads/cleanup');
        toast(`${fa(r.removed)} فایل حذف و ${kb(r.freed)} آزاد شد`, 'ok');
        settings(el);
      });
    }
  };
}

// ================= ۶. پشتیبان‌گیری و بازیابی =================
async function backup(el) {
  const d = await api('/api/admin/overview');
  setHead('پشتیبان‌گیری و بازیابی', `حجم فعلی پایگاه داده: ${kb(d.dbSize)}`, '<button class="btn sm" id="mk">' + icon('database', { size: 15 }) + ' تهیه پشتیبان جدید</button>');
  el.innerHTML = `<div class="grid c2">
    <div class="card">
      <div class="card-title"><span class="ib">${icon('database', { size: 18 })}</span>نسخه‌های پشتیبان</div>
      <div class="list">${d.backups.map((b) => `<div class="list-item"><span>${icon('check', { size: 16 })}</span><div class="grow"><b class="small ltr" style="direction:ltr;display:inline-block">${esc(b.name)}</b><div class="tiny muted">${kb(b.size)}</div></div><a class="btn sm ghost" href="/api/admin/backup/${encodeURIComponent(b.name)}">${icon('download', { size: 16 })} دانلود</a><button class="btn sm red" data-rs="${esc(b.name)}">${icon('refresh', { size: 16 })} بازیابی</button></div>`).join('') || empty('check', 'هنوز پشتیبانی تهیه نشده')}</div>
    </div>
    <div class="card tint-orange">
      <div class="card-title"><span class="ib sun">${icon('upload', { size: 18 })}</span>بازیابی از فایل</div>
      <p class="small">فایل پشتیبان (.db) را انتخاب کنید. پیش از بازیابی، یک پشتیبان ایمنی خودکار از وضعیت فعلی گرفته می‌شود.</p>
      <input class="input" type="file" id="rf" aria-label="فایل پشتیبان" accept=".db">
      <button class="btn red" id="rfBtn" style="margin-top:10px">بازیابی از فایل</button>
    </div>
  </div>`;

  $('#mk').onclick = (e) => busy(e.target, async () => { await post('/api/admin/backup'); toast('پشتیبان تهیه شد', 'ok'); backup(el); });
  on(el, 'click', '[data-rs]', async (e, b) => { if (await confirmBox(`پایگاه داده به نسخه «${esc(b.dataset.rs)}» برگردانده شود؟ تغییرات بعد از آن از بین می‌رود.`, 'بازیابی')) busy(b, async () => { await post('/api/admin/restore', { name: b.dataset.rs }); toast('بازیابی انجام شد؛ دوباره وارد شوید', 'ok'); setTimeout(() => location.reload(), 1200); }); });
  $('#rfBtn', el).onclick = async (e) => {
    const f = $('#rf', el).files[0];
    if (!f) return toast('فایل را انتخاب کنید', 'err');
    if (await confirmBox('پایگاه داده با فایل انتخابی جایگزین شود؟', 'بازیابی')) busy(e.target, async () => { await post('/api/admin/restore', { file: await fileToData(f, 200) }); toast('بازیابی انجام شد', 'ok'); setTimeout(() => location.reload(), 1200); });
  };
}

// ================= کلاس‌های آنلاین (بومی داخل پنل رشد) =================
const VIRTUAL_SUBJECTS = { MATH: 'ریاضی', SCIENCE: 'علوم', IQ: 'هوش و استعداد', ENGLISH: 'زبان انگلیسی', PERSIAN: 'فارسی و نگارش' };

async function onlineClasses(el) {
  const d = await api('/api/admin/online-classes');
  const classes = d.classes || [];
  const teachers = d.teachers || [];
  const panelClasses = d.panel_classes || [];

  setHead(
    'کلاس‌های آنلاین',
    'ایجاد، مشاهده تمام کلاس‌های معلمان و ورود مستقیم به کلاس آنلاین داخل پنل رشد',
    '<button class="btn sm green" id="admNewOnline">' + icon('plus', { size: 15 }) + ' ایجاد کلاس آنلاین</button>'
  );

  el.innerHTML = `
    <div class="adm-kpi-grid" style="margin-top:0;grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">کل کلاس‌های فعال آنلاین</div>
          <div class="adm-kpi-val">${fa(classes.length)}</div>
          <div class="adm-kpi-sub">کلاس‌های مدیر و معلمان</div>
        </div>
        <span class="adm-kpi-ic emerald">${icon('video', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">وضعیت سرور کلاس آنلاین</div>
          <div class="adm-kpi-val" style="font-size:18px">${d.enabled ? 'متصل و فعال' : 'قطع'}</div>
          <div class="adm-kpi-sub">اجرای مستقیم داخل پنل</div>
        </div>
        <span class="adm-kpi-ic ${d.enabled ? 'blue' : 'rose'}">${icon('check', { size: 22 })}</span>
      </div>
      <div class="adm-kpi">
        <div>
          <div class="adm-kpi-label">معلمان و مدرسان فعال</div>
          <div class="adm-kpi-val">${fa(teachers.length)}</div>
          <div class="adm-kpi-sub">آماده برگزاری کلاس آنلاین</div>
        </div>
        <span class="adm-kpi-ic violet">${icon('board', { size: 22 })}</span>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-title"><span class="ib green">${icon('video', { size: 18 })}</span>همه کلاس‌های آنلاین تعریف‌شده</div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>عنوان و درس</th>
              <th>کلاس و معلم</th>
              <th>دانش‌آموزان</th>
              <th>زمان و مدت</th>
              <th style="text-align:left">ورود و مدیریت</th>
            </tr>
          </thead>
          <tbody>
            ${classes.map((c) => {
              const rk = c.room_key || `oc-${c.id}`;
              return `<tr>
              <td>
                <div class="bold small">${esc(c.title || VIRTUAL_SUBJECTS[c.subject] || c.subject)}</div>
                <div class="tiny muted">${esc(VIRTUAL_SUBJECTS[c.subject] || c.subject)}${c.center_name ? ` · ${esc(c.center_name)}` : ''}</div>
              </td>
              <td class="small">
                پایه ${gradeName(c.grade)} ${esc(c.class_name || '')}
                <div class="tiny muted">معلم: ${esc(c.teacher_name || '—')}</div>
              </td>
              <td class="num small">${fa(c.students || 0)} نفر</td>
              <td class="tiny">
                ${c.starts_at ? jdatetime(c.starts_at) : 'زمان آزاد'}
                <div class="muted">${fa(c.duration_min || 60)} دقیقه</div>
              </td>
              <td>
                <div class="adm-actions">
                  <button class="adm-imp-btn" data-join-vc="${esc(rk)}">${icon('video', { size: 14 })} ورود به کلاس</button>
                  <button class="adm-ic-btn danger" data-del-vc="${esc(rk)}" title="حذف کلاس">${icon('trash', { size: 14 })}</button>
                </div>
              </td>
            </tr>`;
            }).join('') || `<tr><td colspan="5">${empty('video', 'هنوز کلاس آنلاینی فعال نیست؛ با دکمه «ایجاد کلاس آنلاین» بسازید.')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const newBtn = document.getElementById('admNewOnline');
  if (newBtn) newBtn.onclick = () => {
    if (!panelClasses.length) return toast('کلاسی در سامانه ثبت نشده است', 'err');
    modal({
      title: 'ایجاد کلاس آنلاین جدید',
      body: `<form class="stack" id="admVcForm">
        <div class="field"><label>کلاس</label><select class="input" name="class_id">${panelClasses.map((c) => `<option value="${c.id}">پایه ${gradeName(c.grade)} — ${esc(c.name)}${c.center_name ? ` (${esc(c.center_name)})` : ''}</option>`).join('')}</select></div>
        <div class="field"><label>معلم / مدرس</label><select class="input" name="teacher_id">${teachers.map((t) => `<option value="${t.id}">${esc(t.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label>درس</label><select class="input" name="subject"><option value="MATH">ریاضی</option><option value="SCIENCE">علوم</option><option value="IQ">هوش و استعداد</option><option value="ENGLISH">زبان انگلیسی</option><option value="PERSIAN">فارسی و نگارش</option></select></div>
        <div class="field"><label>عنوان کلاس</label><input class="input" name="title" placeholder="مثلاً: رفع اشکال ریاضی" maxlength="120"></div>
        <div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" name="duration_min" value="60" min="10" max="240"></div>
      </form>`,
      onOpen: (m) => {
        $('#admVcForm', m)?.addEventListener('submit', (e) => { e.preventDefault(); m.querySelector('[data-act="1"]')?.click(); });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ساخت کلاس آنلاین', cls: 'primary',
          onClick: async (m) => {
            const f = formData($('#admVcForm', m));
            await post('/api/admin/online-classes', {
              class_id: Number(f.class_id),
              teacher_id: Number(f.teacher_id),
              subject: f.subject,
              title: f.title,
              duration_min: Number(f.duration_min) || 60,
              starts_at: new Date().toISOString(),
            });
            toast('کلاس آنلاین با موفقیت ساخته شد', 'ok');
            onlineClasses(el);
            return true;
          },
        },
      ],
    });
  };

  on(el, 'click', '[data-join-vc]', (e, b) => busy(b, async () => {
    const r = await post(`/api/admin/online-classes/${encodeURIComponent(b.dataset.joinVc)}/join`);
    if (r?.url) location.assign(r.url);
    else toast('لینک ورود دریافت نشد', 'err');
  }));

  on(el, 'click', '[data-del-vc]', async (e, b) => {
    if (await confirmBox('این کلاس آنلاین حذف شود؟', 'حذف کلاس')) {
      busy(b, async () => {
        await del(`/api/admin/online-classes/${encodeURIComponent(b.dataset.delVc)}`);
        toast('کلاس آنلاین حذف شد', 'ok');
        onlineClasses(el);
      });
    }
  });
}

export async function supportTicketsView(el, { apiBase = '/api/admin/support/tickets', title = 'پشتیبانی آنلاین و چت زنده' } = {}) {
  setHead(title, 'پاسخگویی مستقیم به دانش‌آموزان، معلمان و کاربران به همراه اسکرین‌شات و مشخصات پایه و کلاس');
  let currentStatus = '';
  let searchQuery = '';
  let selectedId = null;
  let adminFileObj = null;
  let pollId = null;

  const stopPoll = () => { if (pollId) { clearInterval(pollId); pollId = null; } };
  const GRADE_NAMES = { 1: 'اول', 2: 'دوم', 3: 'سوم', 4: 'چهارم', 5: 'پنجم', 6: 'ششم', 7: 'هفتم', 8: 'هشتم', 9: 'نهم', 10: 'دهم', 11: 'یازدهم', 12: 'دوازدهم' };
  const CAT_LABELS = { bug: 'خطای فنی / باگ', ui: 'مشکل ظاهری', access: 'ورود و دسترسی', question: 'سؤال', other: 'سایر' };
  const routeName = (url) => {
    const base = String(url || '').split('?')[0];
    const map = {
      '#/home': 'خانه / داشبورد', '#/assignments': 'تکالیف', '#/exams': 'آزمون‌ها',
      '#/messages': 'پیام‌رسان کانون', '#/online': 'کلاس آنلاین', '#/lessons': 'درس‌ها',
      '#/progress': 'مسیر پیشرفت', '#/study': 'مطالعه و پومودورو', '#/challenges': 'چالش‌ها',
      '#/games': 'بازی آموزشی', '#/profile': 'پروفایل من', '#/students': 'دانش‌آموزان',
      '#/staff': 'معلمان و کلاس‌ها', '#/more': 'موارد بیشتر', '#/exam-center': 'مرکز آزمون',
      '#/barpa': 'کارنامه برپا', '#/users': 'کاربران', '#/monitor': 'مانیتورینگ', '#/support': 'پشتیبانی آنلاین'
    };
    return map[base] || '';
  };
  const statusBadge = (s) => {
    if (s === 'open') return '<span style="background:#fef3c7;color:#92400e;border:1px solid #fde68a;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;">در انتظار پاسخ</span>';
    if (s === 'in_progress') return '<span style="background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;">در حال گفتگو</span>';
    return '<span style="background:#dcfce7;color:#166534;border:1px solid #bbf7d0;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;">حل‌شده</span>';
  };
  const studentTag = (t) => {
    const g = t.resolved_grade ? `پایه ${GRADE_NAMES[t.resolved_grade] || fa(t.resolved_grade)}` : '';
    const c = t.resolved_class ? `کلاس ${t.resolved_class}` : '';
    return [g, c].filter(Boolean).join(' • ');
  };

  async function renderThread(ticketId, scrollToBottom = true) {
    const pane = el.querySelector('#admSupThread');
    if (!pane) return;
    if (!ticketId) {
      pane.innerHTML = '<div style="padding:48px 20px;text-align:center;color:#64748b;">یک گفتگو را از فهرست انتخاب کنید تا پیام‌ها، اسکرین‌شات‌ها و مشخصات کامل کاربر نمایش داده شود.</div>';
      return;
    }
    const data = await api(`${apiBase}/${ticketId}/messages`);
    const t = data.ticket;
    const msgs = data.messages || [];
    const stuInfo = studentTag(t);
    const locFa = routeName(t.page_url) || t.page_title || 'نامشخص';

    pane.innerHTML = `
      <div style="padding:14px 16px;border-bottom:1px solid #e2e8f0;background:#f8fafc;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <div style="font-size:15px;font-weight:800;color:#0f172a;">#${t.id} — ${esc(t.title)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${statusBadge(t.status)}
            <button class="btn sm ${t.status === 'open' ? '' : 'soft'}" data-stset="open">در انتظار</button>
            <button class="btn sm ${t.status === 'in_progress' ? '' : 'soft'}" data-stset="in_progress">در حال گفتگو</button>
            <button class="btn sm primary" data-stset="resolved">حل‌شده ✓</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px 14px;font-size:12px;color:#334155;">
          <span>👤 <strong>${esc(t.user_name || t.user_username || '-')}</strong> (${esc(ROLE_NAMES[t.user_role] || t.user_role)})</span>
          ${t.user_username ? `<span>🆔 <code dir="ltr">${esc(t.user_username)}</code></span>` : ''}
          ${stuInfo ? `<span style="background:#eff6ff;color:#1d4ed8;padding:1px 8px;border-radius:999px;font-weight:700;">🎓 ${esc(stuInfo)}</span>` : ''}
          ${t.center_name ? `<span>🏫 ${esc(t.center_name)}</span>` : ''}
          <span>🏷️ ${esc(CAT_LABELS[t.category] || t.category)}</span>
          <span>📍 <strong>محل ثبت مشکل:</strong> ${esc(locFa)}${t.page_url ? ` (<code dir="ltr">${esc(t.page_url)}</code>)` : ''}</span>
        </div>
      </div>
      <div id="admSupMsgs" style="flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f1f5f9;min-height:280px;max-height:460px;">
        ${msgs.map((m) => `
          <div style="max-width:82%;align-self:${m.is_staff ? 'flex-start' : 'flex-end'};background:${m.is_staff ? '#2563eb' : '#fff'};color:${m.is_staff ? '#fff' : '#0f172a'};border:${m.is_staff ? 'none' : '1px solid #e2e8f0'};padding:10px 13px;border-radius:14px;font-size:13px;line-height:1.65;box-shadow:0 1px 3px rgba(15,23,42,0.06);">
            <div style="font-size:11px;opacity:0.8;margin-bottom:3px;font-weight:700;">${esc(m.sender_name || (m.is_staff ? 'پشتیبانی' : 'کاربر'))} • ${m.created_at ? jdatetime(m.created_at) : '—'}</div>
            ${m.body ? `<div style="white-space:pre-wrap;">${esc(m.body)}</div>` : ''}
            ${m.attachment_url ? `<a href="${esc(m.attachment_url)}" target="_blank" rel="noopener" style="display:block;margin-top:8px;"><img src="${esc(m.attachment_url)}" alt="اسکرین‌شات" style="max-width:100%;max-height:240px;border-radius:10px;border:1px solid rgba(0,0,0,0.12);display:block;"></a>` : ''}
          </div>
        `).join('')}
      </div>
      <div style="padding:12px;border-top:1px solid #e2e8f0;background:#fff;">
        <div id="admSupImgPrev" style="margin-bottom:6px;"></div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="file" id="admSupFile" accept="image/*" style="display:none;">
          <button type="button" class="btn soft" id="admSupAttach" title="ارسال تصویر / اسکرین‌شات">📷</button>
          <input type="text" id="admSupInput" class="input" placeholder="پاسخ به کاربر را بنویسید..." style="flex:1;margin:0;">
          <button type="button" class="btn primary" id="admSupSend">ارسال پاسخ</button>
        </div>
      </div>
    `;

    const msgsEl = pane.querySelector('#admSupMsgs');
    if (scrollToBottom && msgsEl) msgsEl.scrollTop = msgsEl.scrollHeight;

    pane.querySelectorAll('button[data-stset]').forEach((b) => {
      b.addEventListener('click', async () => {
        await api(`${apiBase}/${ticketId}`, { method: 'PUT', body: { status: b.dataset.stset } });
        toast('وضعیت گفتگو تغییر کرد', 'ok');
        await load(true);
      });
    });

    const fileInput = pane.querySelector('#admSupFile');
    const prevBox = pane.querySelector('#admSupImgPrev');
    const renderPrev = () => {
      if (!adminFileObj) { prevBox.innerHTML = ''; return; }
      prevBox.innerHTML = `<div style="display:inline-flex;align-items:center;gap:8px;background:#eff6ff;padding:4px 8px;border-radius:8px;font-size:12px;"><img src="${adminFileObj.data}" style="height:36px;border-radius:6px;"><span>${esc(adminFileObj.name)}</span><button type="button" id="admSupClrImg" style="border:none;background:#ef4444;color:#fff;border-radius:6px;padding:2px 6px;cursor:pointer;">✕</button></div>`;
      prevBox.querySelector('#admSupClrImg').addEventListener('click', () => { adminFileObj = null; fileInput.value = ''; renderPrev(); });
    };
    pane.querySelector('#admSupAttach').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      if (!f) return;
      if (!f.type.startsWith('image/')) return toast('فقط فایل تصویر مجاز است', 'err');
      const r = new FileReader();
      r.onload = () => { adminFileObj = { data: r.result, name: f.name }; renderPrev(); };
      r.readAsDataURL(f);
    });

    const sendReply = async () => {
      const inp = pane.querySelector('#admSupInput');
      const body = inp.value.trim();
      if (!body && !adminFileObj) return;
      const sendBtn = pane.querySelector('#admSupSend');
      sendBtn.disabled = true;
      try {
        await api(`${apiBase}/${ticketId}/messages`, {
          method: 'POST',
          body: { body, file: adminFileObj }
        });
        inp.value = '';
        adminFileObj = null;
        renderPrev();
        await renderThread(ticketId, true);
        await load(false);
      } catch (e) {
        toast(e.message || 'خطا در ارسال پاسخ', 'err');
      } finally {
        sendBtn.disabled = false;
      }
    };
    pane.querySelector('#admSupSend').addEventListener('click', sendReply);
    pane.querySelector('#admSupInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply(); }
    });
  }

  async function load(alsoReloadThread = true) {
    const q = currentStatus ? `?status=${encodeURIComponent(currentStatus)}` : '';
    const data = await api(`${apiBase}${q}`);
    const c = data.counts || {};
    let items = data.items || [];
    if (searchQuery) {
      const sq = searchQuery.toLowerCase();
      items = items.filter((t) =>
        `${t.title} ${t.user_name} ${t.user_username} ${t.resolved_class} ${t.description}`.toLowerCase().includes(sq)
      );
    }
    if (!selectedId && items.length) selectedId = items[0].id;

    el.innerHTML = `
      <div class="card" style="padding:16px;margin-bottom:14px;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn sm ${currentStatus === '' ? 'primary' : 'soft'}" data-st="">همه (${fa(c.total || 0)})</button>
            <button class="btn sm ${currentStatus === 'open' ? 'primary' : 'soft'}" data-st="open">در انتظار (${fa(c.open_count || 0)})</button>
            <button class="btn sm ${currentStatus === 'in_progress' ? 'primary' : 'soft'}" data-st="in_progress">در حال گفتگو (${fa(c.in_progress_count || 0)})</button>
            <button class="btn sm ${currentStatus === 'resolved' ? 'primary' : 'soft'}" data-st="resolved">حل‌شده (${fa(c.resolved_count || 0)})</button>
          </div>
          <input type="text" id="admSupSearch" class="input" value="${esc(searchQuery)}" placeholder="جستجو نام، کلاس یا موضوع..." style="width:100%;max-width:260px;margin:0;">
        </div>
      </div>
      <style>
        .adm-sup-grid { display:grid; grid-template-columns:minmax(260px,340px) 1fr; gap:14px; align-items:start; }
        .adm-sup-list { padding:10px; max-height:620px; overflow-y:auto; }
        @media (max-width: 820px) {
          .adm-sup-grid { grid-template-columns:1fr; }
          .adm-sup-list { max-height:280px; }
          #admSupThread { min-height:420px !important; }
        }
      </style>
      <div class="adm-sup-grid">
        <div class="card adm-sup-list">
          ${items.length ? items.map((t) => {
            const stu = studentTag(t);
            const active = t.id === selectedId;
            return `
              <div data-pick="${t.id}" style="padding:11px;border-radius:12px;margin-bottom:8px;cursor:pointer;border:1px solid ${active ? '#2563eb' : '#e2e8f0'};background:${active ? '#eff6ff' : '#fff'};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                  <strong style="font-size:13px;color:#0f172a;">#${t.id} ${esc(t.title)}</strong>
                  ${statusBadge(t.status)}
                </div>
                <div style="font-size:11.5px;color:#334155;margin-bottom:3px;">
                  ${esc(t.user_name || t.user_username || '-')} (${esc(ROLE_NAMES[t.user_role] || t.user_role)})
                  ${stu ? ` • <strong style="color:#1d4ed8;">${esc(stu)}</strong>` : ''}
                </div>
                <div style="font-size:11px;color:#64748b;display:flex;justify-content:space-between;">
                  <span>${t.attachment_url ? '📷 اسکرین‌شات دارد • ' : ''}${esc(routeName(t.page_url) || t.page_title || '')}</span>
                  <span>💬 ${fa(t.messages_count || 1)}</span>
                </div>
              </div>
            `;
          }).join('') : '<div style="padding:24px;text-align:center;color:#64748b;font-size:13px;">تیکتی یافت نشد.</div>'}
        </div>
        <div class="card" id="admSupThread" style="padding:0;overflow:hidden;display:flex;flex-direction:column;min-height:540px;"></div>
      </div>
    `;

    el.querySelectorAll('button[data-st]').forEach((b) => {
      b.addEventListener('click', () => { currentStatus = b.dataset.st; selectedId = null; load(true); });
    });
    const sInp = el.querySelector('#admSupSearch');
    sInp.addEventListener('input', () => { searchQuery = sInp.value.trim(); load(false); });
    el.querySelectorAll('[data-pick]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedId = Number(card.dataset.pick);
        load(true);
      });
    });

    if (alsoReloadThread) await renderThread(selectedId, true);
    stopPoll();
    pollId = setInterval(async () => {
      if (!document.body.contains(el)) { stopPoll(); return; }
      if (!selectedId) return;
      try {
        const data = await api(`${apiBase}/${selectedId}/messages`);
        const msgsEl = el.querySelector('#admSupMsgs');
        if (!msgsEl) return;
        const msgs = data.messages || [];
        const wasAtBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
        msgsEl.innerHTML = msgs.map((m) => `
          <div style="max-width:82%;align-self:${m.is_staff ? 'flex-start' : 'flex-end'};background:${m.is_staff ? '#2563eb' : '#fff'};color:${m.is_staff ? '#fff' : '#0f172a'};border:${m.is_staff ? 'none' : '1px solid #e2e8f0'};padding:10px 13px;border-radius:14px;font-size:13px;line-height:1.65;box-shadow:0 1px 3px rgba(15,23,42,0.06);">
            <div style="font-size:11px;opacity:0.8;margin-bottom:3px;font-weight:700;">${esc(m.sender_name || (m.is_staff ? 'پشتیبانی' : 'کاربر'))} • ${m.created_at ? jdatetime(m.created_at) : '—'}</div>
            ${m.body ? `<div style="white-space:pre-wrap;">${esc(m.body)}</div>` : ''}
            ${m.attachment_url ? `<a href="${esc(m.attachment_url)}" target="_blank" rel="noopener" style="display:block;margin-top:8px;"><img src="${esc(m.attachment_url)}" alt="اسکرین‌شات" style="max-width:100%;max-height:240px;border-radius:10px;border:1px solid rgba(0,0,0,0.12);display:block;"></a>` : ''}
          </div>
        `).join('');
        if (wasAtBottom) msgsEl.scrollTop = msgsEl.scrollHeight;
      } catch {}
    }, 6000);
  }

  await load(true);
}

export const routes = [
  { path: '/home', view: home },
  { path: '/managers', view: (el, p) => { location.hash = '#/users?role=manager'; return users(el, p); } },
  { path: '/users', view: users },
  { path: '/messages', view: messagesView },
  { path: '/messages/:id', view: messagesView },
  { path: '/online', view: onlineClasses },
  { path: '/monitor', view: monitor },
  { path: '/support', view: supportTicketsView },
  { path: '/comms', view: comms },
  { path: '/point-rules', view: (el) => pointRulesView(el, { isAdmin: true }) },
  { path: '/settings', view: settings },
  { path: '/backup', view: backup },
  { path: '/account', view: accountView },
  { path: '/room/:id', view: classroomRoomView },
];
