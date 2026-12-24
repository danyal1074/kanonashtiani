import { startPwa } from './pwa.js';
import { decoratePageArt } from './artwork.js';
import { decorateDashboard } from './reference-ui.js';
// راه‌انداز برنامه: پوسته، منو، مسیر‌یابی نقش‌ها، اطلاعیه تمام‌صفحه، تبریک تولد و قفل پنل
import { state, api, post, put, modal, esc, fa, $, $$, on, toast, confetti, logoHtml, ROLE_NAMES, avatar, nameAvatar, jdate, loading, empty, gradeName, icon, labelControls, dateField, readDate } from './core.js';
import { loginView } from './login.js?v=20261224-login';
import { publicRoutes } from './shop.js';
import * as student from './student.js?v=20261224-pdf';
import * as teacher from './teacher.js?v=20261224-exam-edit';
import { applyLook, lookModules, lookToggleHtml } from './look.js';
import { prepareTeacher } from './teacher-ui.js';
import * as manager from './manager.js';
import * as admin from './admin.js?v=20261219m';
import * as counselor from './counselor.js';
import { withBadges as notifBadges, refresh as notifRefresh, markSeen as notifMarkSeen } from './notif.js';
import { leaveMessages } from './messenger.js';
import { mountManagerActivity } from './manager-activity.js';

const PANELS = { student, teacher, counselor, manager, admin };
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.contact, tr[data-href], tr.click, .feature-tile[onclick]')) { e.preventDefault(); e.target.click(); } });
// خطای عملیات‌های پس‌زمینه بی‌صدا نماند
window.addEventListener('unhandledrejection', (e) => { if (e.reason?.message) toast(e.reason.message, 'err'); });
let labelTimer; new MutationObserver(() => { clearTimeout(labelTimer); labelTimer = setTimeout(() => labelControls(), 60); }).observe(document.body, { childList: true, subtree: true });
const root = document.getElementById('root');
let shellEvents;

async function loadMe() {
  try { state.me = await api('/api/me'); } catch { state.me = null; }
  return state.me;
}

function shell(me) {
  shellEvents?.abort();
  shellEvents = new AbortController();
  const { signal } = shellEvents;
  const panel = PANELS[me.user.role];
  const c = me.center;
  const isCounselor = me.user.role === 'counselor';
  const coLogo = logoHtml(c?.logo || '/img/logo-ashtiani.png');
  const locked = me.fee?.locked;
  const navItems = notifBadges(panel.nav(me), me.user.role);
  const navHtml = navItems.map((n) => {
    const isLocked = locked && !n.open;
    return `<a class="nav-item ${isLocked ? 'locked' : ''}" href="#${n.path}" data-path="${n.path}" ${n.notifKey ? `data-notif="${n.notifKey}"` : ''}><span class="ni">${icon(isLocked ? 'lock' : n.icon)}</span><span>${n.label}</span>${n.badge ? `<span class="cnt">${fa(n.badge)}</span>` : ''}</a>`;
  }).join('');
  const bottom = (panel.bottomNav?.(me) || []).map((n) => `<a href="#${n.path}" data-path="${n.path}"><span class="bi">${me.user.role === 'student' ? student.navIcon(locked && !n.open ? 'more' : n.icon) : icon(locked && !n.open ? 'lock' : n.icon, { size: 22 })}</span>${n.label}${n.badge ? `<span class="cnt">${fa(n.badge)}</span>` : ''}</a>`).join('');
  const who = me.student ? avatar(me.student.avatar) : nameAvatar(me.user.full_name);
  const brandName = c ? esc(c.name) : 'مدیریت سامانه';
  root.innerHTML = me.user.role === 'teacher' && lookModules.look === 'new' ? lookModules.ui.teacherShellHtml(me, navItems, panel.bottomNav?.(me) || []) : me.user.role === 'manager' && lookModules.look === 'new' ? lookModules.ui.managerShellHtml(me, navItems, panel.bottomNav?.(me) || []) : `
    ${me.impersonator ? `<div class="imp-bar" role="status">${icon('eye', { size: 18 })} در حال مشاهده پنل «${esc(me.user.full_name)}» (${ROLE_NAMES[me.user.role]}) به‌جای ${esc(me.impersonator.full_name)} <button class="btn sm ghost" id="stopImp">بازگشت به پنل ${ROLE_NAMES[me.impersonator.role] || 'مدیر'}</button></div>` : ''}
    <div class="mobile-head no-print"><button class="icon-btn" id="menuBtn" aria-label="باز کردن منو" aria-controls="sidebar" aria-expanded="false">${icon('menu', { size: 22 })}</button><div class="brand-logo">${me.user.role === 'student' ? student.studentLogo(c) : isCounselor ? coLogo : logoHtml(c?.logo)}</div>
      <div class="grow"><div class="t1 ellipsis">${brandName}</div><div class="t2">پلتفرم رشد نخبه</div></div>${who}</div>
    ${me.user.role === 'student' ? student.shellHeader(me) : ''}
    ${isCounselor ? `<header class="co-header no-print"><a class="co-brand" href="#/home"><span class="brand-logo">${coLogo}</span><span><b>${brandName}</b><small>سامانه مشاوره تحصیلی</small></span></a><a class="co-user" href="#/account">${who}<span><b>مشاور تحصیلی</b><small>${esc(me.user.full_name)}</small></span></a><div class="co-tools"><a href="#/sessions" aria-label="جلسات مشاوره">${counselor.coIcon('bell')}</a><a href="#/messages" aria-label="پیام‌ها">${counselor.coIcon('message')}</a><button id="coMenu" aria-label="باز کردن منو" aria-controls="sidebar" aria-expanded="false">${counselor.coIcon('menu')}</button></div></header>` : ''}
    <div class="app ${me.user.role === 'student' ? 'theme-student' : 'theme-staff'}">
      <aside class="sidebar no-print" id="sidebar">
        <div class="brand"><div class="brand-logo">${me.user.role === 'student' ? student.studentLogo(c) : isCounselor ? coLogo : logoHtml(c?.logo)}</div><div class="grow"><div class="t1">${brandName}</div><div class="t2">${icon('sprout', { size: 14 })} پلتفرم رشد نخبه</div></div></div>
        <button type="button" class="pwa-install" data-pwa-install><img src="/icons/icon-192.png" alt="" width="28" height="28"><span>نصب در موبایل</span></button>
        <nav class="stack" style="gap:2px" aria-label="منوی اصلی">${navHtml}</nav>
        <div class="foot">
          ${me.user.role === 'teacher' ? lookToggleHtml('classic') : ''}
          <div class="row" style="padding:6px">${who}<div class="grow"><div class="bold small ellipsis">${esc(me.user.full_name)}</div><div class="tiny muted">${ROLE_NAMES[me.user.role]}${me.student ? ` • پایه ${gradeName(me.student.grade)}` : ''}</div></div>
          <button class="icon-btn" id="logoutBtn" title="خروج" aria-label="خروج از حساب">${icon('logout')}</button></div>
        </div>
      </aside>
      <main class="main">
        ${isCounselor ? `<div class="co-utility no-print"><div class="co-date">${counselor.coIcon('calendar')} ${jdate(me.today, { weekday: true })}</div><form class="co-search" id="coSearch"><input name="q" aria-label="جستجوی دانش‌آموز" placeholder="جستجوی دانش‌آموز…" autocomplete="off"><button aria-label="جستجو">${counselor.coIcon('search')}</button></form><a class="co-desktop-user" href="#/account">${who}<span><b>مشاور تحصیلی</b><small>${esc(me.user.full_name)}</small></span></a><a class="icon-btn" href="#/messages" aria-label="پیام‌ها">${counselor.coIcon('message')}</a><a class="icon-btn" href="#/sessions" aria-label="جلسات مشاوره">${counselor.coIcon('bell')}</a></div>` : ''}
        <div class="topbar"><div class="title"><h1></h1><div class="sub"></div></div><div class="actions"><span class="actions-slot row wrap"></span>
          <div class="me-chip" id="meChip" role="button" tabindex="0" aria-label="حساب کاربری من">${who}<div><div class="nm">${esc(me.user.full_name)}</div><div class="rl">${ROLE_NAMES[me.user.role]}</div></div></div></div></div>
        <div id="view" tabindex="-1" style="outline:none"></div>
      </main>
    </div>
    ${bottom ? `<nav class="bottom-nav no-print" aria-label="منوی پایین">${bottom}${['student', 'counselor'].includes(me.user.role) ? '' : `<a href="#" id="moreBtn" role="button" aria-controls="sidebar"><span class="bi">${icon('more', { size: 22 })}</span>بیشتر</a>`}</nav>` : ''}`;
  root.insertAdjacentHTML('afterbegin', '<button type="button" class="rs-skip-link no-print" style="position:fixed;top:12px;left:12px;z-index:90;clip-path:inset(50%);pointer-events:none">پرش به محتوای اصلی</button>');
  const skipBtn = root.querySelector('.rs-skip-link');
  if (skipBtn) {
    skipBtn.addEventListener('focus', () => { skipBtn.style.clipPath = 'none'; skipBtn.style.pointerEvents = 'auto'; });
    skipBtn.addEventListener('blur', () => { skipBtn.style.clipPath = 'inset(50%)'; skipBtn.style.pointerEvents = 'none'; });
  }
  $('.rs-skip-link').onclick = () => $('#view')?.focus();
  const sb = $('#sidebar');
  let menuTrigger;
  const toggle = (open) => {
    if (open) menuTrigger = document.activeElement;
    sb.classList.toggle('open', open);
    $$('[aria-controls="sidebar"]').forEach((button) => button.setAttribute('aria-expanded', String(open)));
    if (!open && sb.contains(document.activeElement) && menuTrigger?.isConnected) menuTrigger.focus({ preventScroll: true });
    if (open) sb.querySelector('.nav-item')?.focus();
    $('.scrim')?.remove();
    if (open) { const s = document.createElement('div'); s.className = 'scrim'; s.onclick = () => toggle(false); document.body.append(s); }
  };
  $('#menuBtn').onclick = () => toggle(true);
  $('#coMenu')?.addEventListener('click', () => toggle(true));
  $('#coSearch')?.addEventListener('submit', (e) => { e.preventDefault(); location.hash = '#/students?q=' + encodeURIComponent(e.currentTarget.elements.q.value.trim()); });
  // با بزرگ‌شدن پنجره منوی کشویی و پرده‌ی آن بسته می‌شوند
  matchMedia('(min-width: 981px)').addEventListener('change', (e) => { if (e.matches) toggle(false); }, { signal });
  $('#moreBtn')?.addEventListener('click', (e) => { e.preventDefault(); toggle(true); });
  on(sb, 'click', 'a', () => toggle(false));
  $('#logoutBtn').onclick = async () => { await post('/api/auth/logout'); state.me = null; location.hash = '#/login'; boot(); };
  const goMe = () => { location.hash = me.user.role === 'student' ? '#/profile' : '#/account'; };
  $('#meChip').onclick = goMe;
  $('#meChip').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goMe(); } };
  notifRefresh(me.user.role);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('.modal-back') && sb.classList.contains('open')) toggle(false);
  }, { signal });
  $('#stopImp')?.addEventListener('click', async () => { await post('/api/auth/stop-impersonate'); location.hash = '#/home'; boot(); });
}

function markActive(path) {
  $$('.nav-item, .bottom-nav a[data-path]').forEach((a) => {
    const p = a.dataset.path;
    const on_ = path === p || (p !== '/home' && path.startsWith(p + '/'));
    a.classList.toggle('on', on_);
    if (on_) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function matchPanel(routes, path) {
  for (const r of routes) {
    const keys = [];
    const re = new RegExp('^' + r.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    const m = re.exec(path);
    if (m) {
      try {
        return { r, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
      } catch (error) {
        if (error instanceof URIError) return null;
        throw error;
      }
    }
  }
  return null;
}

let rendering = 0;
async function render() {
  leaveMessages();
  const token = ++rendering;
  student.leavePage();
  const path = (location.hash.replace(/^#/, '') || '/home').split('?')[0];
  $('.scrim')?.remove();

  // صفحات عمومی (بدون ورود هم در دسترس)
  const pub = matchPanel(publicRoutes, path);
  document.body.classList.toggle('student-ui', !pub && path !== '/login' && state.me?.user.role === 'student');
  const elementary = !pub && path !== '/login' && student.isElementary(state.me);
  document.body.classList.toggle('student-elementary', elementary);
  document.body.classList.toggle('student-secondary', !elementary && !pub && path !== '/login' && state.me?.user.role === 'student');
  if (!elementary) document.body.classList.remove('elementary-native-page','elementary-map-page');
  document.body.classList.toggle('student-home', !pub && path === '/home' && state.me?.user.role === 'student');
  document.body.classList.toggle('manager-ui', !pub && path !== '/login' && state.me?.user.role === 'manager');
  document.body.classList.toggle('counselor-ui', !pub && path !== '/login' && state.me?.user.role === 'counselor');
  document.body.classList.toggle('teacher-ui', !pub && path !== '/login' && state.me?.user.role === 'teacher');
  if (pub || path === '/login' || state.me?.user.role !== 'teacher') document.body.classList.remove('teacher-minimal', 'teacher-home');
  if (pub || path === '/login' || !state.me || state.me?.user?.role !== 'student') document.querySelector('.profile-hint')?.remove();
  document.body.classList.toggle('login-ui', !pub && (path === '/login' || !state.me));
  if (pub) { shellEvents?.abort(); const box = document.createElement('div'); root.replaceChildren(box); return pub.r.view(box, pub.params); }
  if (path === '/login' || !state.me) {
    if (state.me) { location.hash = '#/home'; return; }
    shellEvents?.abort();
    const box = document.createElement('div'); root.replaceChildren(box);
    return loginView(box, completeLogin);
  }

  const me = state.me;
  // ظاهر شخصی پنل مدیر و معلم؛ حالت پیش‌فرض معلم همان فانتزی فعلی است.
  if (['manager', 'teacher'].includes(me.user.role)) await applyLook(me); else document.body.classList.remove('look-new', 'look-classic');
  if (token !== rendering) return;
  if (!$('#view')) shell(me);
  const panel = PANELS[me.user.role];
  let found = matchPanel(panel.routes, path);
  if (!found) { location.hash = '#/home'; return; }
  if (me.user?.role === 'student') {
    if (path === '/profile') passwordHint(me);
    $('.profile-hint')?.remove();
  }
  if (me.fee?.locked && !found.r.open) { location.hash = '#/payment'; return; }
  markActive(path);
  // باز کردن هر بخش، نشان‌های «محتوای تازه»ی همان بخش را دیده‌شده می‌کند
  notifMarkSeen(me.user.role, path);
  if (me.user.role === 'student') {
    student.prepareStudentPage(path);
    if (!me.impersonator) {
      fetch('/api/me/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: path }), credentials: 'same-origin' }).catch(() => {});
    }
  }
  if (me.user.role === 'teacher') {
    if (lookModules.look === 'new') lookModules.ui.prepareTeacher(me, path);
    else prepareTeacher(me, path);
  }
  if (me.user.role === 'manager') { lookModules.ui.prepareManager(me); mountManagerActivity(); }
  if (me.user.role === 'counselor') counselor.prepareCounselor(me, path);
  // عنصر تازه برای هر نما تا شنونده‌های نمای قبلی باقی نمانند
  const view = $('#view').cloneNode(false);
  $('#view').replaceWith(view);
  view.dataset.route = path;
  view.setAttribute('aria-busy', 'true');
  view.innerHTML = loading();
  view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter');
  window.scrollTo({ top: 0 });
  try {
    await found.r.view(view, found.params, me);
    if (token === rendering && path === '/profile' && me.user.role === 'student') profileBanner(me);
    if (token === rendering) {
      if (path === '/home' && !['student', 'teacher', 'manager', 'counselor'].includes(me.user.role)) decorateDashboard(view, me, panel.nav(me));
      if (me.user.role === 'manager') lookModules.ui.decorateManager(view, me, path, panel.nav(me));
      else if (me.user.role !== 'counselor' && !student.isElementary(me)) decoratePageArt(view, me, path);
    }
  } catch (e) {
    if (token !== rendering) return;
    view.innerHTML = empty('alert', `<b>این بخش باز نشد</b>${esc(e.message)}<div style="margin-top:12px"><button class="btn ghost sm" onclick="location.reload()">تلاش دوباره</button></div>`);
  } finally {
    view.removeAttribute('aria-busy');
  }
}

// ---------- اطلاعیه‌های دیده‌نشده (تمام‌صفحه، پشت‌سرهم) و تبریک تولد ----------
function fullscreen(html, onReady) {
  return new Promise((resolve) => {
    const fs = document.createElement('div');
    fs.className = 'fullscreen';
    fs.innerHTML = html;
    document.body.append(fs);
    fs.querySelector('[data-ok]')?.focus();
    onReady(fs, () => { fs.remove(); resolve(); });
  });
}

// یادآوری پاپ‌آپ غیراجباری در بالای صفحه: اطلاعات پروفایل که ثبت نشده‌اند
function profileBanner(me) {
  document.querySelector('.profile-hint-popup')?.remove();
  const miss = me?.student?.missing || [];
  if (me?.user?.role !== 'student' || !miss.length) return;
  try { if (sessionStorage.getItem('roshd-info-hint')) return; } catch { /* */ }
  const wrap = document.createElement('div');
  wrap.className = 'profile-hint-popup';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', 'تکمیل اطلاعات پروفایل');
  wrap.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:1200;width:min(560px,calc(100vw - 24px));background:linear-gradient(135deg,#ffffff 0%,#f0f7ff 100%);border:1.5px solid #93c5fd;box-shadow:0 14px 36px rgba(15,23,42,.18);border-radius:16px;padding:12px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap';
  wrap.innerHTML = `<span class="grow"><b>پروفایلت را کامل کن</b><div class="tiny muted">${esc(miss.map((m) => m.label).join('، '))}</div></span><div class="row" style="gap:6px"><button type="button" class="btn sm" data-fill>تکمیل اطلاعات</button><button type="button" class="btn sm ghost" data-later>بعداً</button></div>`;
  document.body.append(wrap);
  const hide = () => { try { sessionStorage.setItem('roshd-info-hint', '1'); } catch { /* */ } wrap.remove(); };
  wrap.querySelector('[data-later]').onclick = hide;
  wrap.querySelector('[data-fill]').onclick = () => { hide(); openInfoForm(me); };
}
async function openInfoForm(me) {
  const miss = me.student?.missing || [];
  const has = (k) => miss.some((m) => m.key === k);
  const inp = (name, label, extra = '') => `<div class="field"><label>${label}</label><input class="input" name="${name}" ${extra}></div>`;
  await modal({
    title: 'تکمیل اطلاعات پروفایل',
    body: `<form id="infoForm" class="stack"><p class="small muted" style="margin:0">فقط اطلاعاتی که هنوز ثبت نشده را می‌پرسیم. هر کدام را خواستی پر کن؛ اجباری نیست.</p>
      ${has('school') ? inp('school', 'نام مدرسه', 'maxlength="100"') : ''}${has('birth_date') ? `<div class="field"><label>تاریخ تولد</label>${dateField('infoBirth', null, { minYear: 1385, maxYear: 1400 })}</div>` : ''}
      ${has('address') ? `<div class="field"><label>نشانی منزل</label><textarea class="input" name="address" maxlength="300" style="min-height:60px"></textarea></div>` : ''}
      ${has('father_name') ? inp('father_name', 'نام پدر', 'maxlength="80"') : ''}${has('mother_name') ? inp('mother_name', 'نام مادر', 'maxlength="80"') : ''}
      ${has('phone2') ? inp('phone2', 'شماره تماس دوم', 'inputmode="tel" maxlength="11" dir="ltr"') : ''}</form>`,
    actions: [{ label: 'بعداً', cls: 'ghost', value: false }, { label: 'ذخیره', onClick: async (m) => {
      const f = m.querySelector('#infoForm'), body = Object.fromEntries(new FormData(f));
      const birth = has('birth_date') ? readDate(m, 'infoBirth') : null; if (birth) body.birth_date = birth;
      if (!Object.values(body).some((v) => String(v).trim())) { toast('هنوز چیزی وارد نکرده‌ای'); return false; }
      await put('/api/student/info', body);
      toast('اطلاعات ذخیره شد', 'ok');
      await loadMe(); profileBanner(state.me);
    } }],
  });
}

// اطلاعیهٔ غیراجباری: دانش‌آموزی که هنوز رمز اولیه (کد ملی) را عوض نکرده، یک‌بار در هر نشست یادآوری می‌شود
async function passwordHint(me) {
  if (me.user.role !== 'student' || !me.must_change_password) return;
  // اگر پاپ‌آپ تکمیل پروفایل نمایش داده می‌شود، پیام رمز روی آن نیفتد
  if (me.student?.missing?.length) return;
  try { if (sessionStorage.getItem('roshd-pw-hint')) return; sessionStorage.setItem('roshd-pw-hint', '1'); } catch { /* */ }
  toast('رمز عبور فعلی‌ات همان کد ملی است. برای امنیت بیشتر می‌توانی از «پروفایل من» آن را تغییر بدهی (اجباری نیست).', '', 9000);
}

async function showBirthday(me) {
  if (!me?.student?.birthday) return;
  const key = `roshd-bday-${me.user.id}-${me.today}`;
  try { if (localStorage.getItem(key)) return; } catch { /* حافظه در دسترس نیست */ }
  confetti(160);
  await fullscreen(`<div class="fs-card" role="dialog" aria-modal="true" aria-labelledby="bdT"><div class="big-emoji sun">${icon('cake', { size: 38 })}</div><h2 id="bdT">تولدت مبارک ${esc(me.user.full_name.split(' ')[0])} جان!</h2>
    <div class="body" style="text-align:center">امروز روز توست. همه اعضای ${esc(me.center.name)} برایت سالی پر از کشف، شادی و موفقیت آرزو می‌کنند.<br>نشان ویژه «ستاره تولد» هم به پروفایلت اضافه شد.</div>
    <button class="btn lg block accent" data-ok>ممنونم</button></div>`, (fs, done) => {
    fs.querySelector('[data-ok]').onclick = () => { try { localStorage.setItem(key, '1'); } catch { /* */ } done(); };
  });
}
async function showAnnouncements(me) {
  const list = me?.unseen || [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    await fullscreen(`<div class="fs-card" role="dialog" aria-modal="true" aria-labelledby="anT${i}"><div class="fs-dots" aria-hidden="true">${list.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="badge">اطلاعیه ${fa(i + 1)} از ${fa(list.length)}</div><div class="big-emoji" style="margin-top:14px">${icon('megaphone', { size: 34 })}</div>
      <h2 id="anT${i}">${esc(a.title)}</h2><div class="tiny muted">${jdate(a.created_at)}</div><div class="body">${esc(a.body)}</div>
      <button class="btn lg block" data-ok>${icon('check', { size: 20 })} دیدم</button></div>`, (fs, done) => {
      fs.querySelector('[data-ok]').onclick = async (e) => {
        e.target.disabled = true;
        try { await post(`/api/announcements/${a.id}/seen`); } catch (err) { toast(err.message, 'err'); }
        done();
      };
    });
  }
}

export async function refreshMe() {
  await loadMe();
  if (state.me) { root.innerHTML = ''; render(); }
}

// احراز هویت و بارگذاری نشست دو مرحله متفاوت‌اند. دیگر خطای /api/me
// نباید به پیام موفقیت و بازگشت بی‌صدا به فرم ورود تبدیل شود.
async function completeLogin(role) {
  let me;
  try { me = await api('/api/me'); }
  catch (err) {
    if (err.status === 401) throw new Error('رمز پذیرفته شد ولی نشست ورود برقرار نشد؛ کوکی‌های سایت را بررسی کنید و دوباره تلاش کنید.');
    throw new Error('رمز پذیرفته شد ولی اطلاعات پنل بارگذاری نشد؛ دوباره تلاش کنید. اگر مشکل ادامه داشت به پشتیبان اطلاع دهید.');
  }
  if (!me?.user || me.user.role !== role) throw new Error('نشست ورود معتبر نیست؛ دوباره تلاش کنید.');
  const oldHash = location.hash;
  state.me = me;
  let after = null;
  try { after = sessionStorage.getItem('roshd-after-login'); sessionStorage.removeItem('roshd-after-login'); } catch { /* */ }
  history.replaceState(history.state, '', after?.startsWith('#/') && after !== '#/login' ? after : '#/home');
  try {
    await render();
    if (!$('#view') || !state.me) throw new Error('panel not ready');
  } catch {
    state.me = null;
    history.replaceState(history.state, '', oldHash || '#/login');
    await render();
    throw new Error('ورود انجام شد اما نمایش پنل با خطا مواجه شد؛ صفحه را تازه‌سازی کنید و دوباره تلاش کنید.');
  }
  // اطلاعیه‌ها و تبریک تولد پس از نمایش داشبورد؛ نباید فرم ورود را معطل کنند.
  (async () => {
    await showBirthday(me);
    if (state.me !== me) return;
    await showAnnouncements(me);
    if (state.me === me) me.unseen = [];
  })().catch(() => {});
}

export async function boot() {
  await loadMe();
  root.innerHTML = '';
  if (state.me) {
    let after = null;
    try { after = sessionStorage.getItem('roshd-after-login'); sessionStorage.removeItem('roshd-after-login'); } catch { /* */ }
    if (location.hash === '#/login' || !location.hash) location.hash = after || '#/home';
    await render();
    await showBirthday(state.me);
    await showAnnouncements(state.me);
    if (state.me.unseen?.length) { state.me.unseen = []; }
  } else render();
}

window.addEventListener('hashchange', () => {
  document.querySelectorAll('.modal-back,.modal-bg').forEach((m) => m.remove());
  render();
});
window.addEventListener('roshd:locked', async () => { await loadMe(); root.innerHTML = ''; location.hash = '#/payment'; render(); });
window.roshdRefresh = refreshMe;
startPwa();
boot();


setInterval(() => {
  if (state.me?.user?.role === 'student' && !state.me.impersonator && !document.hidden) {
    const p = (location.hash.replace(/^#/, '') || '/home').split('?')[0];
    fetch('/api/me/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: p }), credentials: 'same-origin' }).catch(() => {});
  }
}, 75_000);
