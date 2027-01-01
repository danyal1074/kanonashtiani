import { nextLevelText, eliteRuleText } from './level-progress.js';
import { studentAvatarAsset } from './student-avatars.js';
import { studentArt, studentIcon, studentLogo, studentCenterTitle } from './student-icons.js';
import { api, post, esc, fa, num, pct, sgn, $, $$, on, toast, setHead, icon, isProfilePhoto, gradeName, WEEKDAYS, faWeekday, ymdOf, dateField, readDate, fileToData, formData, jdate, jshort, empty, modal } from './core.js';

export const art = studentArt;
export { studentLogo };
export const navIcon = (name, size=24) => studentIcon(name,{size,cls:'student-line'});
const counter = n => n ? `<span class="student-counter">${num(n)}</span>` : '';
export function shellHeader(me) {
  return `<header class="student-masthead no-print">
    <a class="student-points" href="#/roadmap" aria-label="امتیازهای من">${art('coin')}<span><b data-student-points>${num(me.student.points)}</b><small>امتیاز</small></span></a>
    <a class="student-brand" href="#/home">${studentLogo(me.center)}<span><b>کانون نخبه‌پروری</b><small>${esc(studentCenterTitle(me.center))}</small></span></a>
    <div class="student-header-actions"><a class="student-round" href="#/messages" aria-label="پیام‌ها">${navIcon('mail')}${counter(me.unread)}</a><a class="student-round" href="#/announcements" aria-label="اعلان‌ها">${navIcon('bell')}${counter(me.unseen?.length)}</a></div>
  </header>`;
}
export function prepareStudentPage(path) {
  document.body.classList.toggle('student-home', path === '/home');
  const top = document.querySelector('.theme-student .topbar');
  if (top && !top.querySelector('.student-back')) {
    const back = document.createElement('a'); back.className = 'student-back student-round'; back.href = '#/home'; back.setAttribute('aria-label', 'بازگشت به خانه'); back.innerHTML = navIcon('back'); top.prepend(back);
  }
}
const shortcuts = [
  ['/lessons','books','درس‌ها','blue'], ['/assignments','clipboard','تکلیف‌ها','purple'],
  ['/exams','exam','آزمون‌ها','purple'], ['/classes','online','کلاس آنلاین','blue'],
  ['/schedule','calendar','برنامه هفتگی','purple'], ['/results','chart','پیشرفت من','blue'],
  ['/challenges','trophy','چالش‌ها','gold'], ['/games','gamepad','بازی آموزشی','purple'],
  ['/exam-center','exam','مرکز آزمون','blue']
];
const tile = ([href, image, label, tint], badge = '') => `<a class="student-feature ${tint}" href="#${href}">${href==='/absence-notice'?'<img src="/icons/absence-notice.svg" width="42" height="42" alt="">':art(image)}<b>${label}</b>${badge}</a>`;
const levelCard = (d) => `<a class="student-level student-panel" href="#/roadmap"><div class="student-level-copy"><h2>سطح پیشرفت من</h2><div class="student-progress" role="progressbar" aria-label="پیشرفت سطح" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${d.level.progress}"><i style="width:${d.level.progress}%"></i></div><small>${d.level.next ? `${num(d.level.next.min - d.level.next.need)} از ${num(d.level.next.min)} امتیاز` : `${num(d.points)} امتیاز · بالاترین سطح`}</small></div><div class="student-level-medal">${art('crown')}<small>سطح</small><b>${esc(d.level.name)}</b></div></a>`;

const MOTIVATION_QUOTES = [
  'هر قهرمانی از همین‌جا شروع کرده! با چند دقیقه مطالعهٔ منظم‌تر و انجام به‌موقع تکالیف و آزمون‌ها، هفتهٔ آینده اسم خودت را در صدر جدول می‌بینی 💪',
  'تفاوت رتبهٔ اول با بقیه فقط در پیوستگی است؛ هر روز یک پومودورو و یک تمرین بیشتر تو را به قله نزدیک‌تر می‌کند 🌟',
  'مهم نیست الان کجای جدول هستی؛ مهم این است که امروز از دیروزت یک قدم جلوتر باشی 🚀'
];

export function weeklyTopGradesHtml(groups, myGrade, myId) {
  if (!Array.isArray(groups) || !groups.length) return '';
  const activeGrade = groups.some((g) => g.grade === myGrade) ? myGrade : groups[0].grade;
  return `<section class="student-panel" id="weeklyTopSection" style="margin-top:16px">
    <div class="row wrap between" style="margin-bottom:10px"><h2 style="margin:0">${art('trophy')}نفرات برتر هفتگی هر پایه</h2><span class="tiny muted">به‌روزرسانی لحظه‌ای بر اساس امتیاز این هفته</span></div>
    <div class="row wrap" style="gap:6px;margin-bottom:10px">${groups.map((g) => `<button type="button" class="btn sm ${g.grade === activeGrade ? '' : 'soft'}" data-wtop-grade="${g.grade}">پایه ${gradeName(g.grade)}</button>`).join('')}</div>
    <div class="row wrap" style="gap:6px;margin-bottom:12px">
      <button type="button" class="btn sm" data-wtop-gender="all">🏆 ترکیبی (همه)</button>
      <button type="button" class="btn sm soft" data-wtop-gender="boys">👦 پسرها</button>
      <button type="button" class="btn sm soft" data-wtop-gender="girls">👧 دخترها</button>
    </div>
    <div class="stack" id="weeklyTopRows" style="gap:8px"></div>
    <div id="weeklyTopMotiv" style="margin-top:12px"></div>
  </section>`;
}

export function bindWeeklyTopTabs(el, groups, myId) {
  if (!Array.isArray(groups) || !groups.length) return;
  let curGrade = Number(el.querySelector('[data-wtop-grade]:not(.soft)')?.dataset.wtopGrade || groups[0].grade);
  let curGender = 'all';

  const draw = () => {
    const grp = groups.find((g) => g.grade === curGrade) || groups[0];
    const box = $('#weeklyTopRows', el);
    const motBox = $('#weeklyTopMotiv', el);
    if (!box || !grp) return;
    const list = curGender === 'boys' ? (grp.boys || []) : curGender === 'girls' ? (grp.girls || []) : (grp.students || []);
    box.innerHTML = list.length ? list.map((s) => {
      const medal = s.rank === 1 ? 'background:#fef3c7;color:#b45309' : s.rank === 2 ? 'background:#f1f5f9;color:#475569' : s.rank === 3 ? 'background:#ffedd5;color:#c2410c' : 'background:var(--bg);color:var(--muted)';
      const isMe = s.id === myId;
      return `<div class="row between wrap" style="padding:9px 12px;border-radius:12px;background:${isMe ? 'rgba(11,107,112,.09)' : 'var(--bg,#f8fafc)'};border:${isMe ? '1px solid rgba(11,107,112,.3)' : '1px solid transparent'}">
        <div class="row" style="gap:10px"><span class="badge" style="${medal};min-width:28px;justify-content:center;font-weight:700">${num(s.rank)}</span><div><b>${esc(s.full_name)}</b>${isMe ? ' <span class="badge green">شما</span>' : ''}<div class="tiny muted">${s.class_name ? `کلاس ${esc(s.class_name)}` : `پایه ${gradeName(curGrade)}`}</div></div></div>
        <div style="text-align:left"><span class="badge yellow">${num(s.weekly_points)} امتیاز هفته</span><div class="tiny muted" style="margin-top:2px">کل: ${num(s.total_points)}</div></div>
      </div>`;
    }).join('') : '<div class="small muted" style="padding:8px 0">هنوز امتیازی در این بخش ثبت نشده است</div>';

    const myEntry = list.find((s) => s.id === myId);
    if (motBox) {
      if (!myEntry || myEntry.rank > 3) {
        const quote = MOTIVATION_QUOTES[curGrade % MOTIVATION_QUOTES.length];
        motBox.innerHTML = `<div style="padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,#eff6ff 0%,#f0fdf4 100%);border:1px solid #bfdbfe;color:#1e3a8a;font-size:13px;line-height:1.7"><strong>✨ پیام انگیزشی برای تو:</strong> ${quote}</div>`;
      } else {
        motBox.innerHTML = `<div style="padding:10px 14px;border-radius:14px;background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;font-size:13px;font-weight:700">🎉 آفرین! جزو ۳ نفر برتر این جدول هستی؛ همین روند عالی را حفظ کن!</div>`;
      }
    }
  };

  draw();

  on(el, 'click', '[data-wtop-grade]', (_e, btn) => {
    curGrade = Number(btn.dataset.wtopGrade);
    $$('[data-wtop-grade]', el).forEach((b) => b.classList.toggle('soft', Number(b.dataset.wtopGrade) !== curGrade));
    draw();
  });
  on(el, 'click', '[data-wtop-gender]', (_e, btn) => {
    curGender = btn.dataset.wtopGender;
    $$('[data-wtop-gender]', el).forEach((b) => b.classList.toggle('soft', b.dataset.wtopGender !== curGender));
    draw();
  });
}

export async function home(el, _p, me) {
  const [d, announcements] = await Promise.all([api('/api/student/dashboard'), api('/api/announcements').catch(() => [])]);
  setHead('خانه', 'یک قدم نزدیک‌تر به رویاهای تو');
  const points = document.querySelector('[data-student-points]'); if (points) points.textContent = num(d.points);
  const goal = d.study.goal > 0 ? Math.min(100, Math.round(d.study.today / d.study.goal * 100)) : 100;
  const upcoming = d.upcoming.slice(0, 2);
  const first = me.user.full_name.trim().split(/\s+/)[0];
  const notice = announcements[0];
  el.innerHTML = `<div class="student-dashboard"><div class="student-first-screen">
    <section class="student-welcome" aria-labelledby="studentHello"><div class="student-welcome-copy"><span class="student-welcome-kicker">${art('sparkles')} امروز، نوبت درخشیدن توست</span><h1 id="studentHello">سلام <span>${esc(first)}</span> جان!</h1><p>هر روز، یک قدم<br><strong>نزدیک‌تر به رویاهایت</strong></p><a class="student-welcome-cta" href="#/study">بزن بریم یاد بگیریم ${navIcon('chevron-left',16)}</a></div><a class="student-portrait ${isProfilePhoto(me.student.avatar) ? 'has-own-photo' : ''}" href="#/profile" aria-label="پروفایل من"><span class="student-portrait-halo" aria-hidden="true"></span><img class="student-character" src="${isProfilePhoto(me.student.avatar) ? esc(me.student.avatar) : studentAvatarAsset(me)}" alt="${isProfilePhoto(me.student.avatar) ? 'عکس پروفایل شما' : 'دانش‌آموز آماده یادگیری'}" width="400" height="480" fetchpriority="high"><span class="student-portrait-star" aria-hidden="true">${art('star')}</span></a></section>
    <div class="student-status-grid"><a class="student-rank" href="#/roadmap"><div><h2>رتبه من در پایه</h2><strong>${num(d.rank.rank)}</strong><small>از ${num(d.rank.of)} دانش‌آموز (پایه ${gradeName(d.grade)})</small><span class="student-rank-caption">هر قدمت، یک فرصت برای رشد</span></div>${art('podium')}</a>${levelCard(d)}</div>
    <nav class="student-features" aria-label="دسترسی سریع">${shortcuts.map((item, i) => tile(item, i === 1 ? counter(d.upcoming.length) : '')).join('')}</nav>
    <section class="student-panel student-today"><h2>${art('target')}کارهای امروز من</h2><div class="student-tasks-art">${art('tasks')}</div><div class="student-today-list"><a href="#/study" class="student-today-row ${goal >= 100 ? 'done' : ''}"><span class="student-task-check">${goal >= 100 ? navIcon('check', 16) : ''}</span><b>مطالعه روزانه</b><span>${num(d.study.today)} از ${num(d.study.goal)} دقیقه</span></a>${upcoming.map(a => `<a href="#/assignments" class="student-today-row"><span class="student-task-check"></span><b>${esc(a.title)}</b>${icon(a.subject === 'علوم' ? 'flask' : 'book', {size:26})}</a>`).join('')}${!upcoming.length ? '<a href="#/assignments" class="student-today-row done"><span class="student-task-check">'+navIcon('check',16)+'</span><b>تکلیف انجام‌نشده‌ای نداری</b></a>' : ''}</div></section>
    </div><section class="student-panel student-events"><h2>${art('calendar')}رویدادهای کانون</h2><a class="student-event-banner" href="#/${notice ? 'announcements' : 'games'}"><div><b>${notice ? esc(notice.title) : 'با یادگیری، به اوج برس!'}</b><span class="student-yellow-button">مشاهده جزئیات ${navIcon('back',16)}</span></div>${art('rocket')}</a><div class="student-event-dots" aria-hidden="true"><i class="active"></i><i></i><i></i><i></i></div></section>
  </div>`;
}

export async function weeklyTopView(el, _p, me) {
  setHead('نفرات برتر هفتگی هر پایه', 'به‌روزرسانی لحظه‌ای بر اساس امتیاز این هفته');
  const d = await api('/api/student/dashboard');
  el.innerHTML = weeklyTopGradesHtml(d.weeklyTopGrades, d.grade, me.user.id) || empty('trophy', 'هنوز رتبه‌بندی هفتگی ثبت نشده است');
  bindWeeklyTopTabs(el, d.weeklyTopGrades, me.user.id);
}

export async function challenges(el) {
  setHead('چالش‌ها و جوایز', 'مأموریت‌های روزانه را کامل کن و نشان‌های افتخار بگیر');
  const [rm, study, asgs, results] = await Promise.all([
    api('/api/student/roadmap'),
    api('/api/student/study'),
    api('/api/student/assignments'),
    api('/api/student/results'),
  ]);
  const doneAsgs = asgs.filter((a) => a.sub_id && !a.late).length;
  const highExams = results.filter((r) => Number(r.percent) >= 80).length;
  const missions = [
    ['/study', 'هدف مطالعه امروز', `${num(study.today)} از ${num(study.goal)} دقیقه`, study.goal > 0 ? Math.min(100, Math.round((study.today / study.goal) * 100)) : 100],
    ['/assignments', 'ارسال به‌موقع تکالیف', `${num(doneAsgs)} از ${num(asgs.length)} تکلیف`, asgs.length ? Math.min(100, Math.round((doneAsgs / asgs.length) * 100)) : 100],
    ['/exams', 'آزمون‌های درخشان (۸۰٪ به بالا)', `${num(highExams)} آزمون موفق از ${num(results.length)} آزمون`, results.length ? Math.min(100, Math.round((highExams / results.length) * 100)) : 0],
  ];
  el.innerHTML = `<div class="stack" style="gap:16px">
    <section class="student-panel"><h2>${art('target')}چالش‌های فعال من</h2>
      <div class="stack" style="gap:10px">${missions.map(([href, title, sub, val]) => `
        <a href="#${href}" class="card flat" style="display:block;padding:12px 14px;text-decoration:none">
          <div class="row between wrap" style="margin-bottom:6px"><b>${esc(title)}</b><span class="badge ${val >= 100 ? 'green' : 'yellow'}">${pct(val)}</span></div>
          <div class="tiny muted" style="margin-bottom:6px">${esc(sub)}</div>
          <div class="student-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${val}"><i style="width:${val}%"></i></div>
        </a>`).join('')}</div>
    </section>
    <section class="student-panel"><h2>${art('trophy')}نشان‌ها و مدال‌های من</h2>
      <div class="student-badges">${(rm.badges || []).map((b) => `<div class="${b.unlocked ? 'unlocked' : ''}">${b.unlocked ? art('trophy') : icon('lock', { size: 40 })}<b>${esc(b.title)}</b><small>${esc(b.desc)}</small><span>${b.unlocked ? 'دریافت شده' : 'قفل'}</span></div>`).join('')}</div>
    </section>
  </div>`;
}

function subjectArt(subject) {
  const names = {'ریاضی':'calculator','علوم':'flask','انگلیسی':'languages','زبان انگلیسی':'languages','مطالعات':'globe','مطالعات اجتماعی':'globe','قرآن':'quran','فارسی':'open-book'};
  return art(names[subject] || 'open-book');
}
export function lessonAverages(results) {
  const sums = new Map();
  for (const r of results) { if (r.percent == null || !r.subject) continue; const s = sums.get(r.subject) || [0,0]; s[0] += Number(r.percent); s[1]++; sums.set(r.subject,s); }
  return [...sums].map(([subject,[sum,n]]) => ({subject,value:Math.round(sum/n)}));
}
export async function lessons(el) {
  const [profile, study, results] = await Promise.all([api('/api/student/profile'),api('/api/student/study'),api('/api/student/results')]);
  setHead('درس‌ها', 'درس‌های من، یک مسیر پر از کشف');
  const subjects = [...new Set([...study.subjects,...profile.schedule.map(s=>s.subject),...profile.materials.map(m=>m.subject)].filter(Boolean))];
  el.innerHTML = `<div class="student-lessons">${subjects.length ? `<div class="student-subjects">${subjects.map((s,i)=>`<a class="student-subject ${['purple','blue','gold'][i%3]}" href="#/library?subject=${encodeURIComponent(s)}">${subjectArt(s)}<b>${esc(s)}</b></a>`).join('')}</div>` : empty('book','هنوز درسی برای کلاس تو تعریف نشده')}<section class="student-panel"><h2>${art('chart')}پیشرفت در درس‌ها</h2>${averagesHtml(lessonAverages(results))}</section></div>`;
}
export function averagesHtml(rows) {
  return rows.length ? `<div class="student-averages">${rows.map(s=>`<div><b>${esc(s.subject)}</b><div class="student-progress" role="progressbar" aria-label="میانگین ${esc(s.subject)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.value}"><i style="width:${s.value}%"></i></div><strong>${pct(s.value)}</strong></div>`).join('')}</div>` : '<p class="muted small">بعد از اولین آزمون، میانگین درس‌ها اینجا نمایش داده می‌شود.</p>';
}
export async function schedule(el, _p, me) {
  const d = await api('/api/student/profile'); let day = faWeekday(me.today);
  setHead('برنامه هفتگی', 'برنامه کلاس‌های این هفته');
  el.innerHTML = `<div class="student-days" role="tablist" aria-label="روز هفته">${WEEKDAYS.map((w,i)=>`<button role="tab" aria-selected="${i===day}" class="${i===day?'on':''}" data-day="${i}">${w}</button>`).join('')}</div><div class="student-schedule-list" id="studentSchedule"></div><a class="student-primary-link" href="#/study">${art('calendar')} مشاهده برنامه مطالعه</a>`;
  const draw = () => { const rows=d.schedule.filter(s=>s.weekday===day); $('#studentSchedule',el).innerHTML = rows.length ? rows.map((s,i)=>`<article class="student-schedule-card ${['gold','purple','blue'][i%3]}"><span class="student-subject-icon">${subjectArt(s.subject)}</span><div><h2>${esc(s.subject)}</h2><b>${fa(s.start)} ـ ${fa(s.end)}</b><small>${esc(s.teacher || '')}${s.room ? ' · '+esc(s.room):''}</small></div></article>`).join('') : `<div class="student-panel">${empty('calendar','برای این روز کلاسی ثبت نشده است')}</div>`; };
  draw(); on(el,'click','[data-day]',(_e,b)=>{day=Number(b.dataset.day); $$('[data-day]',el).forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-selected',String(x===b));});draw();});
}
export async function classes(el, _p, me) {
  const d=await api('/api/student/profile'); const today=faWeekday(me.today);
  setHead('کلاس آنلاین','برنامه کلاس‌ها و منابع آموزشی');
  const rows=d.schedule.filter(s=>s.weekday===today);
  el.innerHTML=`<section class="student-panel"><h2>${art('online')}کلاس‌های امروز</h2>${rows.length ? rows.map(s=>`<div class="student-list-row"><span class="student-subject-icon">${subjectArt(s.subject)}</span><div><b>${esc(s.subject)}</b><small>${esc(s.teacher||'')}${s.room?' · '+esc(s.room):''}</small></div><strong>${fa(s.start)} ـ ${fa(s.end)}</strong></div>`).join(''):empty('calendar','امروز کلاسی در برنامه ثبت نشده')}</section><a class="student-primary-link" href="#/schedule">مشاهده برنامه هفتگی ${navIcon('back',18)}</a><section class="student-panel"><h2>${art('books')}ویدیوها و منابع کلاس</h2>${materialsHtml(d.materials.filter(m=>m.kind==='video'))}</section>`;
}
function materialsHtml(rows) {
  return rows.length ? rows.map(m=>`<a class="student-list-row" href="${esc(m.url)}" target="_blank" rel="noopener"><span class="student-subject-icon">${subjectArt(m.subject)}</span><div><b>${esc(m.title)}</b><small>${esc(m.subject||'')} · ${jdate(m.created_at)}</small></div>${navIcon('back',18)}</a>${m.kind==='video'?`<details style="padding:8px 12px"><summary style="cursor:pointer">پخش ویدیو</summary><video controls playsinline preload="none" style="display:block;width:100%;max-height:65vh;background:#000" src="${esc(m.url)}"></video></details>`:''}`).join('') : empty('book','هنوز منبعی برای این بخش بارگذاری نشده است');
}
export async function library(el) {
  const d=await api('/api/student/profile'); const selected=new URLSearchParams(location.hash.split('?')[1]||'').get('subject'); let filter=selected||'همه';
  setHead('کتابخانه','کتاب‌ها، جزوه‌ها و ویدیوهای آموزشی');
  const subjects=[...new Set(d.materials.map(m=>m.subject).filter(Boolean))];
  const filters=['همه',...new Set([...(selected?[selected]:[]),...subjects])];
  el.innerHTML=`<div class="student-days student-library-filters" role="tablist">${filters.map(s=>`<button role="tab" aria-selected="${s===filter}" class="${s===filter?'on':''}" data-subject="${esc(s)}">${esc(s)}</button>`).join('')}</div><section class="student-panel" id="studentMaterials"></section>`;
  const draw=()=>{$('#studentMaterials',el).innerHTML=materialsHtml(d.materials.filter(m=>filter==='همه'||m.subject===filter));};draw();
  on(el,'click','[data-subject]',(_e,b)=>{filter=b.dataset.subject; $$('[data-subject]',el).forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-selected',String(x===b));});draw();});
}
const groups=[['آموزش و یادگیری',shortcuts.slice(0,4).concat([shortcuts.find(([path]) => path === '/exam-center'),['/study','timer','مطالعه هفتگی','blue'],['/library','book','کتابخانه','purple'],['/textbooks','book','کتاب‌های درسی من','blue']])],['برنامه‌ریزی و مدیریت', [['/point-history','receipt','تاریخچه امتیازات','gold'],['/absence-notice','calendar','اطلاع رسانی غیبت','blue'],['/schedule','calendar','برنامه هفتگی','blue'],['/study','timer','برنامه مطالعه','blue'],['/announcements','bell','اعلان‌ها','gold'],['/counselor','user','گفت‌وگو با مشاور','blue']]],['گزارش و پیشرفت', [['/barpa','trophy','کارنامه برپا','gold'],['/results','exam','گزارش‌ها','blue'],['/roadmap','trophy','رتبه و جایگاه','gold'],['/weekly-top','trophy','نفرات برتر هفتگی','gold'],['/path','compass','مسیر یادگیری من','purple'],['/records','receipt','نمرات و فاکتورها','blue']]],['امکانات تکمیلی', [['/games','gamepad','بازی آموزشی','purple'],['/shop','bag','فروشگاه کانون','gold'],['/profile','user','پروفایل من','blue'],['/payment','card','حق عضویت','gold'],['/messages','message','پیام‌ها','blue']]]];
export async function more(el) {
  setHead('موارد بیشتر','همه امکانات کانون، در دسترس تو');
  el.innerHTML=`<label class="student-search">${navIcon('search',20)}<input type="search" id="studentToolSearch" placeholder="جست‌وجو در امکانات…" aria-label="جست‌وجو در امکانات"></label><div class="student-more-groups">${groups.map(([title,items])=>`<section class="student-more-group"><h2>${title}</h2><div class="student-more-grid">${items.map(item=>tile(item)).join('')}</div></section>`).join('')}</div><p class="student-no-results muted center" hidden>موردی پیدا نشد.</p><div class="student-more-footer"><button type="button" class="pwa-install" data-pwa-install><img src="/icons/icon-192.png" alt="" width="28" height="28"><span>نصب در موبایل</span></button><a href="#/profile">حساب کاربری من</a><button class="btn ghost" id="studentLogout">خروج از حساب</button></div>`;
  $('#studentLogout',el).onclick=()=>document.getElementById('logoutBtn')?.click();
  $('#studentToolSearch',el).addEventListener('input',e=>{const q=e.target.value.trim().replace(/ي/g,'ی').replace(/ك/g,'ک');let any=false;$$('.student-more-group',el).forEach(g=>{let show=false;$$('.student-feature',g).forEach(t=>{const hit=t.textContent.includes(q);t.hidden=!hit;show ||= hit;});g.hidden=!show;any ||= show;});$('.student-no-results',el).hidden=any;});
}

export async function openPointsHistoryModal() {
  const d = await api('/api/student/profile');
  const cats = {};
  (d.ledger || []).forEach((l) => { cats[l.category] = (cats[l.category] || 0) + l.amount; });
  const net = (d.positive || 0) + (d.negative || 0);
  modal({
    title: 'ترازنامه و تاریخچه امتیازها',
    wide: true,
    body: `<div class="stack" style="gap:14px">
      <div class="row" style="gap:8px">
        <div class="card flat grow center" style="padding:10px"><div class="pos" style="font-size:20px;font-weight:900">${sgn(d.positive)}</div><div class="tiny muted">امتیاز مثبت</div></div>
        <div class="card flat grow center" style="padding:10px"><div class="neg" style="font-size:20px;font-weight:900">${sgn(d.negative)}</div><div class="tiny muted">امتیاز منفی</div></div>
        <div class="card flat grow center" style="padding:10px"><div style="font-size:20px;font-weight:900;color:var(--brand-700,#1d4ed8)">${num(net)}</div><div class="tiny muted">مجموع خالص</div></div>
      </div>
      <div class="card flat" style="padding:12px">
        <div class="small bold" style="margin-bottom:8px">ترازنامه کلی به تفکیک بخش‌ها</div>
        <div class="stack" style="gap:6px">${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="row between small"><span>${esc(c)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${sgn(v)}</b></div>`).join('') || '<div class="tiny muted center">هنوز امتیازی ثبت نشده است</div>'}</div>
      </div>
      <div>
        <div class="small bold" style="margin-bottom:8px">ریز امتیازهای مثبت و منفی (${fa((d.ledger || []).length)} مورد)</div>
        <div class="table-wrap" style="max-height:340px;overflow:auto"><table class="table"><thead><tr><th>امتیاز</th><th>بابت</th><th>دسته</th><th>تاریخ</th></tr></thead><tbody>
        ${(d.ledger || []).map((l) => `<tr><td class="${l.amount > 0 ? 'pos' : 'neg'}">${sgn(l.amount)}</td><td class="small">${esc(l.reason)}</td><td><span class="badge ${l.amount > 0 ? 'green' : 'red'}">${esc(l.category)}</span></td><td class="tiny">${jshort(l.created_at)}</td></tr>`).join('') || '<tr><td colspan="4" class="tiny muted center">رکوردی وجود ندارد</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`,
    actions: [{ label: 'بستن', cls: 'ghost', value: true }],
  });
}

export async function roadmap(el) {
  const [d,dashboard] = await Promise.all([api('/api/student/roadmap'),api('/api/student/dashboard')]);
  setHead('مسیر پیشرفت','قدم به قدم تا قله موفقیت');
  const unlocked = d.badges.filter(b=>b.unlocked).length;
  const next = d.milestones.find(m=>m.level===d.level.index+1);
  el.innerHTML = `<div class="student-roadmap"><section class="student-panel student-road-hero"><div><small>سطح فعلی من</small><h2>${esc(d.level.name)}</h2><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 8px"><b>${num(d.current_points)} امتیاز</b><button type="button" id="stPointsHistoryBtn" style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;padding:6px 13px;border-radius:12px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;cursor:pointer;font-family:inherit;font-weight:800;box-shadow:0 6px 16px rgba(37,99,235,0.28)">${icon('chart', { size: 15 })} ترازنامه و تاریخچه امتیازها</button></div><div class="student-progress" role="progressbar" aria-label="پیشرفت سطح فعلی" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${d.level.progress}"><i style="width:${d.level.progress}%"></i></div></div><img src="/img/visual-refresh/learning-path.webp" alt="" aria-hidden="true"></section>
    <div class="student-road-stats">${[['trophy','رتبه در پایه',num(dashboard.rank.rank),false],['coin','امتیازهای من',num(d.current_points),true],['crown','سطح رشد',num(d.level.index),false],['target','نشان‌های من',num(unlocked),false]].map(([image,label,value,isPts])=>isPts?`<button type="button" class="student-panel" data-open-pts-hist style="cursor:pointer;border:1.5px solid #93c5fd;text-align:center;font-family:inherit">${art(image)}<b>${label}</b><strong>${value}</strong><small style="display:block;color:#1d4ed8;font-weight:700;margin-top:2px">مشاهده تاریخچه ‹</small></button>`:`<div class="student-panel">${art(image)}<b>${label}</b><strong>${value}</strong></div>`).join('')}</div>
    <a class="student-panel student-next-level" href="#/path">${art('target')}<div><h2>${next ? 'گام بعدی: '+esc(next.name) : 'به قله رسیدی!'}</h2><p>${next ? nextLevelText(d.level, num) : 'حالا وقت کشف یک مسیر تازه است'}</p><small>مشاهده مسیر یادگیری من ‹</small></div></a>
    <p class="student-panel" role="note">${esc(eliteRuleText(d.level, num))}</p>
    <details class="student-panel student-level-details"><summary>سطح‌ها و امتیازها</summary><ol class="student-milestones">${d.milestones.map(m=>`<li class="${m.is_unlocked?'unlocked':''}" ${m.is_current?'aria-current="step"':''}><span>${m.is_unlocked?navIcon('check',18):icon('lock',{size:20})}</span><div><b>${esc(m.name)} ${m.is_current?'<small>سطح فعلی</small>':''}</b><p>${esc(m.privilege)}</p></div><strong>${num(m.min_points)} امتیاز${m.min_active_days ? `<small style="display:block">و ${num(m.min_active_days)} روز فعالیت امتیازدار</small>` : ''}</strong></li>`).join('')}</ol></details>
    <section class="student-panel"><h2>${art('trophy')}نشان‌های من</h2><div class="student-badges">${d.badges.map(b=>`<div class="${b.unlocked?'unlocked':''}">${b.unlocked?art('trophy'):icon('lock',{size:44})}<b>${esc(b.title)}</b><small>${esc(b.desc)}</small><span>${b.unlocked?'دریافت شده':'قفل'}</span></div>`).join('')}</div></section></div>`;
  $('#stPointsHistoryBtn', el)?.addEventListener('click', () => openPointsHistoryModal());
  on(el, 'click', '[data-open-pts-hist]', () => openPointsHistoryModal());
}

export async function attendance(el) {
 const [a, excuses] = await Promise.all([api('/api/student/attendance'), api('/api/student/excuses').catch(() => [])]);
 setHead('حضور و غیاب', 'سوابق ۹۰ روز اخیر و درخواست توجیه غیبت', '<button class="btn sm soft" id="newExcuse">درخواست توجیه غیبت</button>');
 const status = { present: 'حاضر', late: 'تأخیر', absent: 'غایب', excused: 'غیبت موجه' };
 const badge = { approved: ['green', 'تأیید شد'], rejected: ['red', 'رد شد'], pending: ['yellow', 'در انتظار'] };
 const exHtml = excuses.length ? `<section class="student-panel"><h2>${art('receipt')}درخواست‌های توجیه</h2>${excuses.map((x) => `<div class="student-list-row"><div><b>${jdate(x.date)}</b><small>${esc(x.reason)}</small>${x.teacher_comment ? `<small>پاسخ معلم: ${esc(x.teacher_comment)}</small>` : ''}</div><span class="badge ${badge[x.status]?.[0] || 'yellow'}">${badge[x.status]?.[1] || 'در انتظار'}</span></div>`).join('')}</section>` : '';
 el.innerHTML = exHtml + `<section class="student-panel"><h2>${art('calendar')}حضور و غیاب من</h2>${a.rows.map((r) => `<div class="student-list-row"><div><b>${jdate(r.date)}</b><small>${esc(r.class_name || '')}</small></div><strong>${status[r.status] || r.status}</strong></div>`).join('') || empty('calendar', 'هنوز سابقه‌ای ثبت نشده است')}</section>`;
 const btn = $('#newExcuse', el);
 if (btn) btn.onclick = () => modal({
   title: 'درخواست توجیه غیبت',
   body: `<form class="stack" id="exForm">
     <div class="field"><label>تاریخ غیبت (شمسی)</label>${dateField('exDate', ymdOf(new Date()), { minYear: 1404, maxYear: 1406 })}</div>
     <div class="field"><label>علت</label><textarea class="input" name="reason" required maxlength="500" placeholder="مثلاً: بیماری با گواهی پزشک"></textarea></div>
     <div class="field"><label>فایل یا تصویر مدرک (اختیاری)</label><input class="input" type="file" id="exFile"></div>
   </form>`,
   onOpen: (m) => { m.__file = null; on(m, 'change', '#exFile', async (_e, inp) => { const file = inp.files && inp.files[0]; if (file) m.__file = await fileToData(file, 10); }); },
   actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
     label: 'ارسال درخواست', primary: true, onClick: async (m) => {
       const f2 = formData($('#exForm', m));
       const day = readDate(m, 'exDate');
       if (!day) { toast('تاریخ را کامل کنید', 'err'); return false; }
       if (!f2.reason || !f2.reason.trim()) { toast('علت غیبت را بنویسید', 'err'); return false; }
       await post('/api/student/excuses', { date: day, reason: f2.reason, file: m.__file || undefined });
       toast('درخواست ثبت شد؛ منتظر بررسی معلم باش', 'ok');
       attendance(el);
       return true;
     },
   }],
 });
}

