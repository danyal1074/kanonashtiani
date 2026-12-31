// پنل مشاور کانون؛ تمام شاخص‌ها از اطلاعات واقعی دانش‌آموزان همین کانون محاسبه می‌شوند.
import { api, post, put, del, esc, fa, num, $, $$, on, busy, toast, modal, setHead, avatar, nameAvatar, empty, jdate, jtime, jdatetime, gradeName, dateField, readDate, ymdOf, addDays, faWeekday, WEEKDAYS, tehranIso, printOverlay, fileToData, formData, confirmBox, state } from './core.js';
import { makeStudentDbView, tierBadge } from './student-db-ui.js';
import { examBuilderView } from './exam-builder.js';
import { progressReportHtml } from './progress-ui.js';
import { classroomRoomView } from './classroom.js';
import { messagesView, accountView, announcementsView } from './common.js';
import { renderStaffNotes } from './staff-notes.js';
import { attendance as teacherAttendance } from './teacher-ui.js';

const LINES = {
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 home:'<path d="m3 11 9-8 9 8M5 9.5V21h14V9.5M9 21v-7h6v7"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 4 5"/>',
 chart:'<path d="M4 21V13h3v8M10.5 21V8h3v13M17 21V3h3v18"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5M17 3v5M3 11h18M7 15h1M12 15h1M17 15h1M7 18h1M12 18h1"/>',
 exam:'<path d="M6 3h10l4 4v14H6zM16 3v5h4M9 12h7M9 16h7"/><path d="M3 7v14"/>',
 timer:'<circle cx="12" cy="14" r="8"/><path d="M12 10v5l3 2M9 2h6M12 2v4M18 7l2-2"/>',
 message:'<path d="M4 4h16v13H10l-6 4zM8 9h8M8 13h5"/>',
 settings:'<path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',
 more:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/>',
 back:'<path d="m15 5-7 7 7 7"/>', search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
 filter:'<path d="M3 4h18l-7 8v8l-4-2v-6z"/>', plus:'<path d="M12 4v16M4 12h16"/>',
 bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 21h4"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 7 9-7"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6"/>',
 check:'<path d="m5 12 4 4L19 6"/>', trophy:'<path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 4 4M17 5h4v3a4 4 0 0 1-4 4M12 15v6M8 21h8"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 book:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1zM12 5v15"/>',
 refresh:'<path d="M20 7a9 9 0 1 0 1 8M20 2v6h-6"/>', print:'<path d="M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7zM17 11h1"/>',
 edit:'<path d="m4 17-1 4 4-1L20 7l-3-3zM14 7l3 3"/>', arrow:'<path d="M5 16 10 11l4 3 6-9M15 5h5v5"/>',
};
export const coIcon = (name, size = 22) => `<svg class="co-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LINES[name] || LINES.chart}</svg>`;
const NAV = [
 ['/home','home','داشبورد'], ['/students','users','دانش‌آموزان'], ['/databank','book','بانک دانش‌آموزان'], ['/insights','chart','دستیار تحلیل'], ['/submissions','book','گزارش‌های معلم و مشاور'], ['/study','timer','پومودورو و مطالعه'], ['/exams','exam','آزمون‌ها'], ['/progress','chart','وضعیت تحصیلی'], ['/plans','calendar','برنامه‌ریزی و پیگیری'], ['/exam-builder','exam','طراحی آزمون'], ['/assignments','book','ارسال تکلیف'], ['/reports','chart','گزارش‌های تحلیلی'], ['/report-cards','book','کارنامه‌ها و تحلیل'], ['/sessions','message','جلسات مشاوره'], ['/search','search','جست‌وجو'], ['/excuses','book','توجیه غیبت‌ها'], ['/attendance','check','حضور و غیاب'], ['/calendar','calendar','تقویم جلسات'], ['/announcements','bell','پیام گروهی'], ['/online','video','جلسهٔ آنلاین'], ['/notes','edit','یادداشت'], ['/messages','mail','پیام‌رسان'], ['/account','settings','تنظیمات'],
];
const sectionLabel = (me) => me?.counselor_section === 'elementary' ? 'پنل اختصاصی مسئول مقطع ابتدایی (پایه‌های ۴ تا ۶)' : me?.counselor_section === 'middle' ? 'پنل اختصاصی مسئول مقطع متوسطه اول (پایه‌های ۷ تا ۹)' : 'پنل مشاور';
export const nav = me => NAV.map(([path, icon, label]) => ({path, icon, label, ...(path === '/messages' ? {badge:me.unread} : {})}));
export const bottomNav = () => [
 {path:'/plans',icon:'calendar',label:'برنامه‌ها'}, {path:'/students',icon:'users',label:'دانش‌آموزان'}, {path:'/home',icon:'home',label:'خانه'}, {path:'/insights',icon:'chart',label:'تحلیل'}, {path:'/more',icon:'more',label:'بیشتر'},
];
export function prepareCounselor(me, path) {
 document.body.classList.toggle('counselor-home', path === '/home');
 document.querySelectorAll('.sidebar .nav-item, .bottom-nav a[data-path]').forEach(a => {
  const span = a.querySelector('.ni,.bi');
  const n = NAV.find(n => n[0] === a.dataset.path);
  if (span) span.innerHTML = coIcon(n?.[1] || (a.dataset.path === '/more' ? 'more' : 'home'));
 });
 const more = document.querySelector('.bottom-nav #moreBtn');
 if (more) more.style.display = 'none';
}
const END = '/api/counselor';
const statusInfo = { excellent:['عالی','green'], good:['خوب','blue'], attention:['نیاز به پیگیری','orange'], risk:['در معرض افت','red'] };
const badge = s => {const [label, color] = statusInfo[s] || ['بدون داده','gray'];return `<span class="co-badge ${color}">${label}</span>`;};
const percent = value => value == null ? '—' : `${fa(Math.round(Number(value)))}٪`;
const mean = a => a.length ? a.reduce((s,n)=>s+Number(n||0),0)/a.length : null;
const sum = (a,key) => a.reduce((s,n)=>s+Number(n[key]||0),0);
const identity = s => `<span class="co-student-id">${avatar(s.avatar,'sm')}<span><strong>${esc(s.full_name)}</strong><small>پایه ${gradeName(s.grade)}${s.class_name ? ` • ${esc(s.class_name)}` : ''}</small></span></span>`;
const card = (title, content, icon='chart', cls='') => `<section class="co-card ${cls}"><h2 class="co-card-title"><span class="co-title-icon">${coIcon(icon)}</span>${title}</h2>${content}</section>`;
const noData = text => `<div class="co-empty">${coIcon('chart',30)}<span>${esc(text)}</span></div>`;
const opt = (v, current, text) => `<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(text)}</option>`;
const options = (students,id) => students.map(s=>opt(s.id,id,s.full_name+` — پایه ${gradeName(s.grade)}`)).join('');
const kpi = (label,value,ic,tone='',sub='') => `<div class="co-kpi ${tone}"><span class="co-kpi-icon">${coIcon(ic === 'tomato' ? 'timer' : ic, 29)}</span><span>${label}</span><strong>${value}</strong>${sub?`<small>${sub}</small>`:''}</div>`;
function tabs(items,current,cls='') { return `<div class="co-tabs ${cls}" role="group">${items.map(([value,label])=>`<button type="button" data-tab="${esc(value)}" class="${String(value)===String(current)?'on':''}" aria-pressed="${String(value)===String(current)}">${label}</button>`).join('')}</div>`; }
const filterBar = (students,id='',other='') => `<div class="co-filters"><label class="co-select">${coIcon('users',19)}<select class="input" id="coStudent" aria-label="انتخاب دانش‌آموز"><option value="">همه دانش‌آموزان</option>${options(students,id)}</select></label>${other}</div>`;
const loadingChart = 'هنوز داده‌ای برای نمایش نمودار ثبت نشده است';

// نمودار SVG با میله‌های آبی و خط سبز، هم‌رنگ با تصاویر مرجع.
function chart(rows,{line=false,percentages=false,height=190,labelKey='label',valueKey='value'}={}) {
 rows=rows.filter(r=>r[valueKey]!=null&&Number.isFinite(Number(r[valueKey])));
 if (!rows.length) return noData(loadingChart);
 const W=600,H=height,L=37,R=17,T=22,B=32, vals=rows.map(r=>Number(r[valueKey]||0)), max=percentages?100:Math.max(1,...vals)*1.16;
 const space=(W-L-R)/rows.length, x=i=>L+space*(i+.5), y=v=>H-B-(H-B-T)*Math.max(0,Math.min(max,v))/max;
 const uid='co'+Math.random().toString(36).slice(2,9), base=H-B;
 const title=rows.map((r,i)=>`${r[labelKey]}: ${fa(Math.round(vals[i]))}${percentages?'٪':''}`).join('، ');
 const pts=vals.map((v,i)=>`${x(i)},${y(v)}`).join(' ');
 return `<svg class="co-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}"><defs><linearGradient id="${uid}b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#26c3fc"/><stop offset="1" stop-color="#0080e8"/></linearGradient><linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#41cf65" stop-opacity=".35"/><stop offset="1" stop-color="#41cf65" stop-opacity="0"/></linearGradient></defs>${[0,1,2,3,4].map(i=>{const v=max*i/4;return `<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#cfdcf2" stroke-width="1"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${fa(Math.round(v))}</text>`;}).join('')}${line?`<polygon points="${x(0)},${base} ${pts} ${x(rows.length-1)},${base}" fill="url(#${uid}g)"/>`:vals.map((v,i)=>`<rect x="${x(i)-space*.29}" y="${y(v)}" width="${Math.max(4,space*.58)}" height="${Math.max(0,base-y(v))}" rx="6" fill="url(#${uid}b)"><title>${esc(rows[i][labelKey])}: ${fa(v)}</title></rect>`).join('')}${vals.length?`<polyline points="${pts}" fill="none" stroke="${line?'#27c951':'#31c65b'}" stroke-width="${line?4:2.5}" stroke-linecap="round" stroke-linejoin="round"/>${vals.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="${line?5:4}" fill="#37cc59" stroke="#e9fff1" stroke-width="1.5"/>`).join('')}`:''}${rows.map((r,i)=>rows.length>10&&i%Math.ceil(rows.length/7)!==0&&i!==rows.length-1?'':`<text x="${x(i)}" y="${H-9}" text-anchor="middle">${esc(r[labelKey])}</text>`).join('')}</svg>`;
}
function spark(values=[],s='good') {
 const color={excellent:'#29c85c',good:'#29c85c',attention:'#ffb744',risk:'#ff6287'}[s]||'#8ea6c2';
 if(!values.length)return '<span class="co-no-trend">—</span>';
 const list=values.map(v=>typeof v==='object'?Number(v.percent??v.value??0):Number(v));
 const points=list.map((v,i)=>`${list.length===1?50:3+i*94/(list.length-1)},${30-Math.max(0,Math.min(100,v))*.25}`).join(' ');
 return `<svg class="co-spark" width="84" height="33" viewBox="0 0 100 35" role="img" aria-label="روند نمره‌های ثبت‌شده"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function subjectBars(subjects, key='average') {
 if(!subjects.length)return noData('اطلاعات درسی ثبت نشده است');
 const max=key==='average'?100:Math.max(1,sum(subjects,key));
 return `<div class="co-subjects">${subjects.map((s,i)=>`<div class="co-subject"><span>${esc(s.subject||s.title||'بدون عنوان')}</span><div class="co-track"><i style="width:${Math.max(0,Math.min(100,Number(s[key]||0)/max*100))}%;--bar:${['#29ce79','#20adff','#a660ff','#ffc448'][i%4]}"></i></div><strong>${key==='average'?percent(s[key]):num(s[key])}</strong></div>`).join('')}</div>`;
}
function statusDonut(students) {
 const groups=[{name:'در مسیر برنامه',value:students.filter(s=>['excellent','good'].includes(s.status)).length,color:'#20d585'},{name:'نیاز به پیگیری',value:students.filter(s=>s.status==='attention').length,color:'#ffd043'},{name:'در معرض افت',value:students.filter(s=>s.status==='risk').length,color:'#ff6791'}];
 const total=students.length,c=2*Math.PI*49;let acc=0;
 return `<div class="co-donut-wrap"><div class="co-donut"><svg viewBox="0 0 130 130" role="img" aria-label="وضعیت ${fa(total)} دانش‌آموز"><circle cx="65" cy="65" r="49" fill="none" stroke="#e4edfa" stroke-width="20"/>${groups.map(g=>{const n=total?g.value/total*c:0;const e=`<circle cx="65" cy="65" r="49" fill="none" stroke="${g.color}" stroke-width="20" stroke-dasharray="${n} ${c-n}" stroke-dashoffset="${-acc}"/>`;acc+=n;return e;}).join('')}</svg><span><b>${num(total)}</b><small>دانش‌آموز</small></span></div><div class="co-donut-legend">${groups.map(g=>`<span><i style="background:${g.color}"></i>${g.name} <small>(${num(g.value)} نفر)</small></span>`).join('')}</div></div>`;
}
function studentTable(students,{compact=false}={}) {
 if (!students.length)return noData('دانش‌آموزی برای نمایش وجود ندارد');
 return `<div class="co-table-wrap"><table class="co-table"><thead><tr><th>#</th><th>دانش‌آموز</th><th>کلاس</th><th>پومودورو</th><th>میانگین آزمون‌ها</th><th>روند پیشرفت</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>${students.slice(0,compact?5:students.length).map((s,i)=>`<tr><td>${fa(i+1)}</td><td><a href="#/students/${s.id}">${identity(s)}</a></td><td>${esc(s.class_name||gradeName(s.grade))}</td><td><b>${num(s.pomodoros)}</b> ${coIcon('timer', 14)}</td><td>${percent(s.exam_average)}</td><td>${spark(s.trend,s.status)}</td><td>${badge(s.status)}</td><td><a class="co-detail" href="#/students/${s.id}">جزئیات ${coIcon('back',13)}</a></td></tr>`).join('')}</tbody></table></div>`;
}
function studentCards(students) {
 return students.length?`<div class="co-student-cards">${students.map(s=>`<a class="co-student-card" href="#/students/${s.id}">${identity(s)}${spark(s.trend,s.status)}<span class="co-score ${statusInfo[s.status]?.[1]||'gray'}">${percent(s.exam_average)}</span></a>`).join('')}</div>`:noData('دانش‌آموزی با این مشخصات پیدا نشد');
}
const trendRows = trend => trend.map(t=>({label:WEEKDAYS[faWeekday(t.date)],value:t.pomodoros||0}));
function periodControls(days) {return tabs([['1','امروز'],['7','۷ روز اخیر'],['30','۳۰ روز اخیر']],days,'co-period');}
function bindPeriod(el,callback){on(el,'click','.co-period [data-tab]',(_e,b)=>callback(Number(b.dataset.tab)));}
const today = () => ymdOf();
const weekStart = () => addDays(today(),-faWeekday(today()));

async function dashboard(el,_p,me) {
 setHead('داشبورد مشاور','نگاهی به مسیر رشد دانش‌آموزان');
 let days=7, data;
 const draw = async () => {
  data=await api(`${END}/dashboard?days=${days}`);
  const wl=await api(`${END}/workload`).catch(()=>null);
  const risk=await api(`${END}/risk`).catch(()=>[]);
  const focusCards = wl ? [
    kpi('جلسات امروز',fa(wl.sessions_today),'message'),
    kpi('این هفته',fa(wl.sessions_week),'calendar'),
    kpi('درخواست جلسه',fa(wl.requested),'bell',wl.requested?'orange':''),
    kpi('پیگیری عقب‌افتاده',fa(wl.overdue_followups),'target',wl.overdue_followups?'red':''),
    kpi('بدون برنامهٔ هفته',fa(wl.students_without_plan),'users',wl.students_without_plan?'orange':''),
  ].join('') : '';
  const insight = risk.length
    ? `${fa(risk.length)} دانش‌آموز نیازمند پیگیری · ${fa(wl?.overdue_followups || 0)} پیگیری عقب‌افتاده · ${fa(wl?.students_without_plan || 0)} بدون برنامه`
    : (wl ? `همه‌چیز مرتب است؛ ${fa(wl.sessions_today)} جلسهٔ امروز` : 'امروز کاری برای پیگیری ثبت نشده است');
  const insightHtml = `<section class="co-insight">
    <div class="co-insight-text"><span class="co-insight-k">امروز در یک نگاه</span><b>${insight}</b></div>
    <div class="co-quick-actions">
      <a href="#/sessions" class="co-qa primary">+ جلسه جدید</a>
      <a href="#/plans" class="co-qa">برنامهٔ هفته</a>
      <a href="#/report-cards" class="co-qa">کارنامه‌ها و تحلیل</a>
      <a href="#/students" class="co-qa">دانش‌آموزان</a>
    </div>
  </section>`;
  const focusHtml = (wl || risk.length) ? `${insightHtml}<section class="co-focus">
    ${wl ? `<div class="co-card co-focus-card"><div class="co-card-title">${coIcon('message',21)}<span>صف کار امروز</span><small class="co-muted" style="margin-inline-start:auto;font-weight:600">${sectionLabel(me)}</small></div><div class="co-focus-kpis">${focusCards}</div></div>` : ''}
    ${risk.length ? `<div class="co-card co-focus-card"><div class="co-card-title">${coIcon('target',21)}<span>هشدارهای ریسک</span><a href="#/students" class="co-muted" style="margin-inline-start:auto;font-size:10.5px;text-decoration:none">همه (${fa(risk.length)})</a></div><div class="co-student-list">${risk.slice(0,5).map(r=>{const n=r.reasons.length;return `<a class="co-student-row co-risk-row" href="#/students/${r.id}"><span class="co-risk-dot ${n>=3?'red':n>=2?'orange':''}"></span><span><b>${esc(r.full_name)}</b><br><span class="co-muted">${r.reasons.map(x=>esc(x)).join(' · ')}</span></span><span class="co-risk-act">اقدام ←</span></a>`;}).join('')}</div></div>` : ''}
  </section>` : '';
  const s=data.stats, students=data.students||[];
  const lvlText = (v) => v == null ? 'بدون داده' : Number(v) >= 75 ? 'عالی' : Number(v) >= 60 ? 'خوب' : Number(v) >= 40 ? 'متوسط' : 'نیازمند تقویت';
  el.innerHTML=`<div class="co-dashboard"><div class="co-dashboard-top"><section class="co-welcome"><div><h2>👋 سلام ${esc(me.user.full_name)}</h2><p>به <b>${sectionLabel(me)}</b> (${esc(me.center?.name||'کانون آشتیانی')}) خوش آمدید.</p><span>همراه هر دانش‌آموز، در مسیر رشد</span></div><div class="co-welcome-art" aria-hidden="true"><span class="co-art-cap">🎓</span><span class="co-art-plant">🌱</span><i class="co-art-book b1"></i><i class="co-art-book b2"></i><i class="co-art-book b3"></i></div></section><div class="co-dashboard-kpis">${kpi('تعداد دانش‌آموزان',num(s.students),'users','blue',`در ${num(new Set(students.map(x=>x.class_id).filter(Boolean)).size)} کلاس`)}${kpi('کل پومودورو',num(s.pomodoros),'tomato','pink',days===1?'امروز':`${fa(days)} روز اخیر`)}${kpi('میانگین نمرات آزمون‌ها',percent(s.exam_average),'exam','lavender',`${lvlText(s.exam_average)} • ${num(data.recent_exams?.length||0)} آزمون اخیر`)}${kpi('میانگین پیشرفت',percent(s.progress),'trophy','lavender',`${lvlText(s.progress)} • برآیند آزمون و مطالعه`)}</div></div>${focusHtml}<nav class="co-shortcuts" aria-label="دسترسی سریع">${[['/submissions','book','گزارش‌های معلم و مشاور'],['/exams','exam','تحلیل آزمون‌ها'],['/study','timer','پومودورو و مطالعه'],['/plans','target','برنامه مطالعاتی'],['/sessions','calendar','جلسات مشاوره'],['/attendance','check','حضور و غیاب']].map(([href,ic,label])=>`<a href="#${href}">${coIcon(ic,28)}<b>${label}</b></a>`).join('')}</nav><div class="co-mobile-period">${periodControls(days)}</div><div class="co-dashboard-middle">${card('نتایج آزمون‌های اخیر',data.recent_exams?.length?subjectBars(data.recent_exams.slice(0,3).map(x=>({subject:x.title,average:x.average}))):noData('هنوز آزمونی ثبت نشده است'),'exam','co-recent')}${card(`روند مطالعه (پومودورو) ${days===1?'امروز':fa(days)+' روز اخیر'}`,chart(trendRows(data.trend||[])),'timer','co-trend')}${card('وضعیت کلی دانش‌آموزان',statusDonut(students),'users','co-status')}</div><div class="co-dashboard-bottom">${card('عملکرد دانش‌آموزان',`<div class="co-table-tabs">${tabs([['all','عملکرد دانش‌آموزان'],['study','پومودورو'],['exams','آزمون‌ها'],['progress','وضعیت تحصیلی']],'all','co-performance-tabs')}<a class="co-detail" href="#/students">${coIcon('filter',15)} فیلتر</a></div>${studentTable(students,{compact:true})}<a class="co-see-all" href="#/students">مشاهده همه دانش‌آموزان ${coIcon('back',15)}</a>`,'chart','co-performance')}${card(`دانش‌آموزان نیازمند توجه <small>(${num(data.attention?.length||0)} نفر)</small>`,data.attention?.length?`<div class="co-attention-list">${data.attention.slice(0,3).map(s=>`<a href="#/students/${s.id}">${identity(s)}${badge(s.status)}${coIcon('back',16)}</a>`).join('')}</div><a class="co-see-all" href="#/students?status=attention">مشاهده همه ${coIcon('back',15)}</a>`:noData('موردی برای پیگیری ثبت نشده است'),'target','co-attention')}</div></div>`;
  bindPeriod(el,async n=>{days=n;await draw();});
  on(el,'click','.co-performance-tabs [data-tab]',(_e,b)=>{location.hash='#/'+({all:'students',study:'study',exams:'exams',progress:'progress'}[b.dataset.tab]);});
 };
 await draw();
}

async function studentsView(el) {
 setHead('دانش‌آموزان','همراه مسیر پیشرفت هر دانش‌آموز');
 const students=await api(`${END}/students`), query=new URLSearchParams(location.hash.split('?')[1]||'');
 let q=query.get('q')||'', filter=query.get('status')||'all', grade='';
 const sc={all:students.length,attention:students.filter(x=>['attention','risk'].includes(x.status)).length,risk:students.filter(x=>x.status==='risk').length,excellent:students.filter(x=>x.status==='excellent').length};
  el.innerHTML=`<div class="co-students-page"><div class="co-searchbox">${coIcon('search',21)}<input class="input" id="coStudentSearch" value="${esc(q)}" placeholder="جستجوی نام دانش‌آموز…" aria-label="جستجوی نام دانش‌آموز"></div><div class="co-student-toolbar">${tabs([['all','همه'],['attention','نیاز به پیگیری'],['risk','افت تحصیلی'],['excellent','پیشرو']],filter,'co-student-filter')}<select class="input" id="coGrade" aria-label="فیلتر پایه"><option value="">همه پایه‌ها</option>${[...new Set(students.map(s=>s.grade))].sort((a,b)=>a-b).map(g=>opt(g,grade,`پایه ${gradeName(g)}`)).join('')}</select></div><div class="co-summary"><span class="co-sum-chip">کل <b>${fa(sc.all)}</b></span><span class="co-sum-chip orange">نیازمند پیگیری <b>${fa(sc.attention)}</b></span><span class="co-sum-chip red">افت تحصیلی <b>${fa(sc.risk)}</b></span><span class="co-sum-chip green">پیشرو <b>${fa(sc.excellent)}</b></span></div><p class="co-result-count" id="coResultCount"></p><div id="coStudentResults"></div></div>`;
 const draw=()=>{const list=students.filter(s=>(!q||s.full_name.includes(q)||String(s.class_name||'').includes(q))&&(!grade||String(s.grade)===grade)&&(filter==='all'||(filter==='attention'?['attention','risk'].includes(s.status):s.status===filter)));$('#coResultCount',el).textContent=`${fa(list.length)} دانش‌آموز`;$('#coStudentResults',el).innerHTML=`<div class="co-desktop-list co-card">${studentTable(list)}</div><div class="co-mobile-list">${studentCards(list)}</div>`;};
 $('#coStudentSearch',el).oninput=e=>{q=e.target.value.trim();draw();};
 $('#coGrade',el).onchange=e=>{grade=e.target.value;draw();};
 on(el,'click','.co-student-filter [data-tab]',(_e,b)=>{filter=b.dataset.tab;$$('.co-student-filter [data-tab]',el).forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b));});draw();});
 draw();
}

async function profileView(el,params) {
 const d=await api(`${END}/students/${params.id}`),s=d.student;
 setHead(esc(s.full_name),`پایه ${gradeName(s.grade)}`,`<a class="btn ghost sm" href="#/students">بازگشت به دانش‌آموزان</a>`);
 let tab='overview';
 const draw=()=>{
  el.innerHTML=`<div class="co-profile"><div class="co-profile-head">${avatar(s.avatar,'lg')}<div><h2>${esc(s.full_name)}</h2><p>پایه ${gradeName(s.grade)}${s.class_name?' • '+esc(s.class_name):''}</p></div><a class="co-detail" href="#/messages/${s.id}">${coIcon('message',18)} پیام</a></div><div class="co-hero-meta">${badge(s.status)}<span class="co-hero-chip">میانگین آزمون: ${percent(s.percent ?? s.exam_average)}</span><span class="co-hero-chip">رتبهٔ پایه: ${s.rank ? fa(s.rank) : '—'}</span><span class="co-hero-chip">غیبت ۳۰ روز: ${fa(s.absences || 0)}</span><span class="co-hero-chip">امتیاز: ${fa(s.points || 0)}</span></div><div class="co-hero-actions"><button class="btn sm" id="coWeakPlan">برنامهٔ جبرانی از نقاط ضعف</button><a class="btn ghost sm" href="#/assignments?student=${s.id}">ارسال تکلیف</a><a class="btn ghost sm" href="#/exam-builder?student=${s.id}">طراحی آزمون</a></div>${tabs([['overview','نمای کلی'],['analysis','تحلیل جامع'],['study','مطالعه'],['submissions','ارسالی به معلم و مشاور'],['exams','آزمون‌ها'],['subjects','وضعیت درسی']],[tab],'co-profile-tabs')}<div id="coProfileContent">${profileContent(d,tab)}</div></div>`;
  $('#coWeakPlan',el)?.addEventListener('click',async()=>{
   if(!(await confirmBox('برنامهٔ جبرانی بر اساس دروس ضعیف این هفته ساخته/تکمیل شود؟','ساخت برنامه','green'))) return;
   try{ const r=await post(`${END}/students/${s.id}/plan-from-weakness`,{}); toast(`${fa(r.added)} فعالیت به برنامه اضافه شد`,'ok'); location.hash='#/plans'; }
   catch(err){ toast(err.message,'err'); }
  });
  if(tab==='overview') analysisCard(s).then(h=>{
   if(!h) return; el.insertAdjacentHTML('beforeend',h);
   $('#coGoalSave',el)?.addEventListener('click',async()=>{const v=Number($('#coGoal',el).value);try{await put(`${END}/students/${s.id}/goal`,{target_percent:v});toast('هدف ثبت شد','ok');draw();}catch(err){toast(err.message,'err');}});
   $('#coAiPlan',el)?.addEventListener('click',async()=>{
    try{
     const ai=await api(`${END}/students/${s.id}/ai-insight`);
     if(!(await confirmBox('برنامهٔ پیشنهادی هوش مصنوعی جایگزین برنامهٔ این هفته شود؟ (پیشنهاد فقط با تأیید شما اعمال می‌شود)','اعمال پیشنهاد','green'))) return;
     const r=await post(`${END}/students/${s.id}/ai-plan`,{week_start:weekStart(),tasks:ai.suggested_tasks,confirm:true});
     toast(`${r.count} فعالیت به برنامه اضافه شد`,'ok');
    }catch(err){toast(err.message,'err');}
   });
  });
  if(tab==='analysis'){
   const box=$('#coProfileContent',el);
   if(box){ box.innerHTML='<div class="co-empty">در حال تهیهٔ تحلیل جامع…</div>';
     api(`${END}/students/${s.id}/progress`).then(pr=>{box.innerHTML=progressReportHtml(pr);}).catch(err=>{box.innerHTML='<div class="co-empty">'+esc(err.message||'تحلیل در دسترس نیست')+'</div>';});
   }
  }
  on(el,'click','.co-profile-tabs [data-tab]',(_e,b)=>{tab=b.dataset.tab;draw();});
  $('#coAddNote',el)?.addEventListener('click',()=>modal({title:'یادداشت پیگیری',body:'<div class="field"><label>یادداشت مشاور</label><textarea class="input" name="body" maxlength="2000" rows="5" placeholder="موضوع پیگیری و اقدام بعدی…" required></textarea></div>',actions:[{label:'ذخیره یادداشت',onClick:async m=>{const body=$('[name=body]',m).value.trim();if(!body)throw Error('یادداشت را وارد کنید');await post(`${END}/students/${s.id}/notes`,{body});const fresh=await api(`${END}/students/${s.id}`);d.notes=fresh.notes;draw();toast('یادداشت ذخیره شد','ok');}}]}));
 };
 draw();
}
function profileContent(d,tab) {
 const s=d.stats;
 if(tab==='study')return `${studyContent({stats:s,trend:d.pomodoros||[],subjects:aggregateSubjects(d.pomodoros||[])},true)}${manualReportsCard(d.manual_reports||[],true)}`;
 if(tab==='submissions')return `${manualReportsCard(d.manual_reports||[],true)}${assignmentsCard(d.submissions||[],true)}${qbAttemptsCard(d.qb_attempts||[],true)}`;
 if(tab==='exams')return examList(d.exams||[],true);
 if(tab==='subjects')return card('وضعیت دروس',subjectBars(d.subjects||[]),'users');
 return `<div class="co-profile-summary">${card('رتبه در پایه',`<div class="co-rank">${coIcon('trophy',45)}<strong>${s.rank?num(s.rank):'—'}</strong><small>بر اساس میانگین آزمون‌ها</small></div>`,'trophy')}${card('وضعیت کلی',`<div class="co-single-ring" style="--p:${Math.max(0,Math.min(100,s.progress||0))}"><span>${percent(s.progress)}</span></div>`,'chart')}</div>${card('روند پیشرفت تحصیلی',chart((d.trend||[]).map(t=>({label:jdate(t.date,{year:false}),value:t.percent})),{line:true,percentages:true}),'chart')}<div class="co-three-kpis">${kpi('روزهای فعال',num(s.active_days),'calendar','pink','روز')}${kpi('میانگین روزانه',num(s.daily_average),'timer','blue','دقیقه')}${kpi('کل پومودورو',num(s.pomodoros),'tomato','pink')}</div>${card('وضعیت دروس',subjectBars(d.subjects||[]),'users')}${card('یادداشت‌های پیگیری',`<button class="btn sm" id="coAddNote">${coIcon('plus',17)} افزودن یادداشت</button>${d.notes?.length?`<div class="co-notes">${d.notes.map(n=>`<article><p>${esc(n.body)}</p><small>${esc(n.author||'مشاور')} • ${jdate(n.created_at)}</small></article>`).join('')}</div>`:noData('یادداشتی برای این دانش‌آموز ثبت نشده است')}`,'message')}`;
}
function aggregateSubjects(pomodoros){const map=new Map();pomodoros.forEach(p=>{const v=map.get(p.subject)||{subject:p.subject,pomodoros:0,minutes:0};v.pomodoros+=Number(p.pomodoros||1);v.minutes+=Number(p.minutes||0);map.set(p.subject,v);});return [...map.values()];}

function manualReportsCard(reports, individual=false){
 return card('گزارش‌های دستی مطالعه روزانه (ارسالی دانش‌آموزان)', reports?.length ? `<div class="stack" style="gap:10px">${reports.map(r=>`
   <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fafcfb">
     <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
       <div>${!individual?`<b><a href="#/students/${r.student_id}">${esc(r.student_name)}</a></b> <small style="color:#64748b">(${esc(r.class_name||gradeName(r.grade))})</small> · `:''}<span>${jdate(r.report_date)}</span></div>
       <strong style="color:#0b6b70">${fa(r.total_minutes)} دقیقه مطالعه</strong>
     </div>
     <div style="display:flex;flex-wrap:wrap;gap:6px">${(r.items||[]).map(it=>`<span style="background:#eef7f5;border:1px solid #cde4df;border-radius:8px;padding:4px 10px;font-size:12.5px"><b>${esc(it.subject)}:</b> ${fa(it.minutes)} دقیقه${it.tests?` · ${fa(it.tests)} تست`:''}${it.note?` (${esc(it.note)})`:''}</span>`).join('')}</div>
     ${r.note?`<p style="margin:8px 0 0;font-size:12.5px;color:#475569">یادداشت: ${esc(r.note)}</p>`:''}
   </div>`).join('')}</div>` : noData('هنوز گزارش دستی مطالعه‌ای ثبت نشده است'), 'book');
}

async function studyView(el) {
 setHead('پومودورو و مطالعه','بررسی زمان مطالعه، تمرکز و گزارش‌های دستی دانش‌آموزان');
 const students=await api(`${END}/students`);let days=7,id='';
 const draw=async()=>{const [d, reports]=await Promise.all([api(`${END}/study?days=${days}${id?'&student_id='+id:''}`), api(`${END}/study-reports?days=${days}${id?'&student_id='+id:''}`).catch(()=>[])]);el.innerHTML=`<div class="co-study-page">${filterBar(students,id)}${tabs([['1','روزانه'],['7','هفتگی'],['30','ماهانه']],days,'co-period')}${studyContent(d)}${manualReportsCard(reports,false)}</div>`;bindPeriod(el,async n=>{days=n;await draw();});$('#coStudent',el).onchange=async e=>{id=e.target.value;await draw();};};await draw();
}
function studyContent(d,individual=false) {
 const s=d.stats||{},trend=d.trend||[], grouped=new Map();
 trend.forEach(t=>{const v=grouped.get(t.date)||{date:t.date,pomodoros:0,minutes:0};v.pomodoros+=Number(t.pomodoros??1);v.minutes+=Number(t.minutes||0);grouped.set(t.date,v);});
 const rows=[...grouped.values()].sort((a,b)=>a.date.localeCompare(b.date));
 return `<div class="co-study-kpis">${kpi('مجموع پومودورو',num(s.pomodoros),'tomato','pink')}${kpi('میانگین روزانه',num(s.daily_average),'timer','lavender','دقیقه')}${!individual?kpi('مجموع زمان مطالعه',num(s.minutes),'book','blue','دقیقه'):''}</div>${card('روند مطالعه',chart(trendRows(rows)), 'calendar')}${card('جزئیات مطالعه',d.subjects?.length?`<div class="co-study-details">${d.subjects.map((x,i)=>`<div><span class="co-subject-icon c${i%3}">${coIcon(['book','refresh','target'][i%3],27)}</span><b>${esc(x.subject)}</b><small>${num(x.pomodoros)} پومودورو • ${num(x.minutes)} دقیقه</small><strong>${percent(sum(d.subjects,'minutes')?Number(x.minutes)/sum(d.subjects,'minutes')*100:0)}</strong></div>`).join('')}</div>`:noData('هنوز زمانی برای مطالعه ثبت نشده است'),'users')}`;
}

function examList(exams,individual=false){return exams.length?`<div class="co-exam-list">${exams.map(e=>`<article class="co-exam-row"><span class="co-subject-icon c2">${coIcon('exam',25)}</span><div><b>${esc(e.title)}</b><small>${esc(e.subject||'آزمون جامع')} • ${e.date?jdate(e.date):'بدون تاریخ'}${!individual?` • ${num(e.participants)} شرکت‌کننده`:''}</small></div><strong>${percent(individual?e.percent:e.average)}</strong></article>`).join('')}</div>`:noData('هنوز نتیجه آزمونی ثبت نشده است');}
async function examsView(el) {
 setHead('تحلیل آزمون‌ها','مرور نتایج آزمون‌های مدرسه و آزمون‌های جامع');
 const exams=await api(`${END}/exams`);let kind='all';
 const draw=()=>{
  const list=exams.filter(e=>kind==='all'||(kind==='school'?e.kind!=='comprehensive':e.kind===kind)), avg=mean(list.map(e=>e.average).filter(x=>x!=null));
  const scored=list.filter(e=>e.average!=null),delta=scored.length>1?Number(scored[0].average)-Number(scored.at(-1).average):null;
  const totalParticipants = list.reduce((a, e) => a + (Number(e.participants) || Number(e.results) || 0), 0);
  const best = scored.length ? scored.reduce((a, b) => Number(b.average) > Number(a.average) ? b : a) : null;
  const worst = scored.length ? scored.reduce((a, b) => Number(b.average) < Number(a.average) ? b : a) : null;
  const avgVal = avg != null ? Math.round(avg) : null;
  const tier = avgVal == null ? 'بدون دادهٔ نمره‌دار' : avgVal >= 75 ? 'عالی (تسلط بالا)' : avgVal >= 60 ? 'خوب (قابل قبول)' : avgVal >= 40 ? 'متوسط (نیازمند مرور)' : 'ضعیف (نیازمند تقویت فوری)';
  const descHtml = scored.length ? `<ul style="margin:4px 0;padding-inline-start:18px;font-size:13px;line-height:2">
    <li><b>معنای میانگین کل (${fa(avgVal)}٪):</b> میانگین درصد پاسخ‌گویی صحیح همهٔ شرکت‌کنندگان در <b>${fa(scored.length)}</b> آزمونِ نمره‌دار (مجموعاً <b>${fa(totalParticipants)}</b> شرکت‌کننده) است.</li>
    <li><b>ارزیابی سطح عملکرد:</b> وضعیت فعلی در سطح <b>${tier}</b> قرار دارد.${avgVal < 50 ? ' میانگین زیر ۵۰٪ نشان می‌دهد بخش عمدهٔ دانش‌آموزان در مباحث کلیدی یا مدیریت زمان چالش دارند و نیاز به مرور هدفمند دارند.' : ''}</li>
    ${best ? `<li><b>بهترین عملکرد:</b> «${esc(best.title)}» با میانگین <b>${fa(Math.round(best.average))}٪</b>${worst && worst !== best ? ` و ضعیف‌ترین عملکرد: «${esc(worst.title)}» با <b>${fa(Math.round(worst.average))}٪</b>` : ''}.</li>` : ''}
    ${delta != null ? `<li><b>روند تغییرات:</b> نسبت به اولین آزمونِ این بازه، میانگین نمرات <b>${delta > 0 ? '+' : ''}${fa(Math.round(delta))}٪</b> ${delta > 0 ? 'رشد' : delta < 0 ? 'افت' : 'ثبات'} داشته است.</li>` : ''}
  </ul>` : noData('هنوز آزمون نمره‌داری برای تحلیل ثبت نشده است');
  el.innerHTML=`<div class="co-exams-page">${tabs([['all','همه آزمون‌ها'],['school','آزمون‌های مدرسه'],['comprehensive','آزمون‌های جامع']],kind,'co-exam-tabs')}<div class="co-three-kpis">${kpi('تعداد آزمون',num(list.length),'exam','blue',`${fa(totalParticipants)} شرکت‌کننده`)}${kpi('روند نمره‌ها',delta==null?'—':`${delta>0?'+':''}${fa(Math.round(delta))}٪`,'arrow','green',delta==null?'نیاز به حداقل ۲ آزمون':'تغییر نسبت به آزمون اول')}${kpi('میانگین کل',percent(avg),'trophy','lavender',tier)}</div>${card('نمودار ستونی عملکرد در آزمون‌ها',chart(list.slice(0,8).reverse().map((e,i)=>({label:e.title?e.title.slice(0,18):'آزمون '+fa(i+1),value:e.average})),{percentages:true}),'chart')}${card('تحلیل توصیفی عملکرد آزمون‌ها',descHtml,'target')}${card('آخرین آزمون‌ها',examList(list),'exam')}</div>`;
  on(el,'click','.co-exam-tabs [data-tab]',(_e,b)=>{kind=b.dataset.tab;draw();});
 };draw();
}

async function plansView(el) {
 setHead('برنامه مطالعاتی','برنامه‌ریزی هفتگی، بانک مباحث و ردیاب اجرا','<button class="btn sm" id="coPlanBoard">برنامه‌ساز سریع</button> <button class="btn sm ghost" id="coPlanTools">قالب / کپی هفتهٔ قبل</button>');
 const students=await api(`${END}/students`);let id=students[0]?.id||'',week=weekStart(),tab='plans';
 const draw=async()=>{
  const plans=id?await api(`${END}/plans?student_id=${id}&week_start=${week}`):[],plan=plans[0]||{tasks:[]}, student=students.find(s=>Number(s.id)===Number(id));
  el.innerHTML=`<div class="co-plans-page">${tabs([['plans','برنامه‌ها'],['tasks','تکالیف مطالعاتی']],tab,'co-plan-tabs')}${filterBar(students,id,`<div class="co-week-nav"><button class="icon-btn" data-week="-7" aria-label="هفته قبل">${coIcon('back',17)}</button><b>هفته ${jdate(week,{year:false})}</b><button class="icon-btn" data-week="7" aria-label="هفته بعد">${coIcon('back',17)}</button></div>`)}${student?card(`برنامه هفتگی ${esc(student.full_name)}`,`<p class="co-plan-grade">پایه ${gradeName(student.grade)}</p>${plan.tasks.length?`<div class="co-plan-days">${(tab==='tasks'?plan.tasks.map((t,i)=>({...t,index:i})).filter(t=>!t.done):plan.tasks.map((t,i)=>({...t,index:i}))).map(t=>`<div class="co-plan-task"><b>${WEEKDAYS[t.weekday]||''}</b><span><strong>${esc(t.subject)}</strong>${t.title?' • '+esc(t.title):''} <small>(${fa(t.target)} پومودورو)</small></span><button class="co-task-check ${t.done?'done':''}" data-task="${t.index}" aria-label="${t.done?'انجام نشده':'انجام شد'}: ${esc(t.subject)}" aria-pressed="${!!t.done}">${coIcon(t.done?'check':'plus',17)}</button></div>`).join('')||noData('همه فعالیت‌های این هفته انجام شده‌اند')}</div>`:noData('برای این هفته برنامه‌ای ثبت نشده است')}<button class="btn block co-edit-plan" id="coEditPlan">${coIcon('edit',18)} ${plan.tasks.length?'ویرایش برنامه':'ثبت برنامه هفتگی'}</button>`,'calendar'):noData('ابتدا یک دانش‌آموز در کانون ثبت کنید')}</div>`;
  $('#coStudent',el).onchange=async e=>{id=e.target.value;await draw();};
  on(el,'click','[data-week]',async(_e,b)=>{week=addDays(week,Number(b.dataset.week));await draw();});
  on(el,'click','.co-plan-tabs [data-tab]',async(_e,b)=>{tab=b.dataset.tab;await draw();});
  on(el,'click','[data-task]',(_e,b)=>busy(b,async()=>{const tasks=plan.tasks.map((t,i)=>i===Number(b.dataset.task)?{...t,done:!t.done}:t);await put(`${END}/plans/${id}`,{week_start:week,tasks});await draw();}));
  $('#coEditPlan',el)?.addEventListener('click',()=>editPlan(student,week,plan.tasks,draw));
  $('#coPlanTools',el)?.addEventListener('click',()=>planTools(el,student,week,draw));
  $('#coPlanBoard',el)?.addEventListener('click',()=>planBoard(student,week,plan.tasks||[],draw));
  if(student) executionCard(student,week).then(h=>{ if(h) el.insertAdjacentHTML('beforeend',h); });
 };
 await draw();
}
async function editPlan(student,week,tasks,refresh){
 const list=tasks.map(t=>({...t}));
 const row=(t,i)=>`<div class="co-edit-task" data-index="${i}"><select class="input" name="weekday" aria-label="روز هفته">${WEEKDAYS.map((n,d)=>opt(d,t.weekday,n)).join('')}</select><input class="input" name="subject" value="${esc(t.subject)}" placeholder="درس" maxlength="80" required><input class="input" name="title" value="${esc(t.title||'')}" placeholder="فعالیت مطالعه" maxlength="200" required><input class="input" type="number" name="target" value="${Number(t.target)||1}" min="1" max="100" aria-label="تعداد پومودورو"><button type="button" class="icon-btn" data-remove-task aria-label="حذف فعالیت">×</button></div>`;
 const read=m=>$$('.co-edit-task',m).map(r=>({weekday:Number($('[name=weekday]',r).value),subject:$('[name=subject]',r).value.trim(),title:$('[name=title]',r).value.trim(),target:Number($('[name=target]',r).value),done:!!list[Number(r.dataset.index)]?.done}));
 await modal({title:`برنامه ${esc(student.full_name)}`,wide:true,body:`<p class="muted small">هفته ${jdate(week)} • برای هر روز، درس و تعداد پومودورو را مشخص کنید.</p><div id="coTaskEditor">${list.map(row).join('')}</div><button class="btn ghost sm" type="button" id="coAddTask">${coIcon('plus',16)} افزودن فعالیت</button>`,onOpen:m=>{let next=list.length;$('#coAddTask',m).onclick=()=>{$('#coTaskEditor',m).insertAdjacentHTML('beforeend',row({weekday:0,subject:'',title:'',target:1},next++));};on(m,'click','[data-remove-task]',(_e,b)=>b.closest('.co-edit-task').remove());},actions:[{label:'انصراف',cls:'ghost',value:false},{label:'ذخیره برنامه',onClick:async m=>{const values=read(m);if(values.some(t=>!t.subject||!t.title||!Number.isInteger(t.target)||t.target<1||t.target>100))throw Error('نام درس، عنوان فعالیت و تعداد پومودورو معتبر را وارد کنید');await put(`${END}/plans/${student.id}`,{week_start:week,tasks:values});await refresh();toast('برنامه هفتگی ذخیره شد','ok');}}]});
}

async function sessionsView(el){
 setHead('جلسات مشاوره','مدیریت قرارها، نتیجهٔ جلسه، اقدام بعدی و یادآوری', '<button class="btn sm ghost" id="coScsv">خروجی CSV</button> <button class="btn sm" id="coSnew">جلسه جدید</button>');
 const students=await api(`${END}/students`);let tab='upcoming',lastRows=[];
 const KIND={in_person:'حضوری',phone:'تلفنی',online:'آنلاین'},ATT={student:'دانش‌آموز',parent:'ولی',both:'دانش‌آموز و ولی'};
 const ST={requested:['درخواست','orange'],scheduled:['زمان‌بندی‌شده','blue'],completed:['برگزارشده','green'],cancelled:['لغوشده','red']};
 const draw=async()=>{
  const sessions=await api(`${END}/sessions`);
  const now=Date.now();
  const upcoming=sessions.filter(s=>s.status==='scheduled'&&new Date(s.starts_at).getTime()>=now);
  const past=sessions.filter(s=>['completed','cancelled'].includes(s.status)||(s.status==='scheduled'&&new Date(s.starts_at).getTime()<now));
  const list=tab==='upcoming'?upcoming:past;lastRows=list;
  el.innerHTML=`<div class="co-page">${tabs([['upcoming',`پیش‌رو (${upcoming.length})`],['past',`گذشته (${past.length})`]],tab)}
   ${list.length?`<div class="co-grid">${list.map(s=>`<section class="co-card"><div class="co-card-head"><div><b>${esc(s.title)}</b><div class="co-muted">${identity(s)}</div></div><span class="co-badge ${ST[s.status]?.[1]||'gray'}">${ST[s.status]?.[0]||s.status}</span></div>
    <div class="co-meta"><span>${jdate(s.starts_at)}</span><span>${jtime(s.starts_at)}</span><span>${KIND[s.kind]||'حضوری'} · ${fa(s.duration_min||30)} دقیقه</span><span>حاضر: ${ATT[s.attendee]||'دانش‌آموز'}</span></div>
    ${s.notes?`<p class="co-note">${esc(s.notes)}</p>`:''}
    ${s.outcome?`<p class="co-note"><b>نتیجه:</b> ${esc(s.outcome)}</p>`:''}
    ${s.next_action?`<p class="co-note"><b>اقدام بعدی:</b> ${esc(s.next_action)}${s.next_action_at?` — ${jdate(s.next_action_at)}`:''}</p>`:''}
    <div class="co-row-actions"><button class="btn sm ghost" data-edit="${s.id}">${coIcon('edit',16)} ویرایش</button>
     ${s.status!=='completed'?`<button class="btn sm soft" data-done="${s.id}">ثبت نتیجه</button>`:''}
     <button class="btn sm ghost" data-remind="${s.id}">${coIcon('bell',16)} یادآوری</button>
     <button class="btn sm ghost" data-del="${s.id}">حذف</button></div></section>`).join('')}</div>`:noData('جلسه‌ای در این بخش نیست')}</div>`;
  on(el,'click','[data-edit]',async(_e,b)=>{const s=sessions.find(x=>x.id===Number(b.dataset.edit));await sessionEditor(students,s,draw);});
  on(el,'click','[data-done]',async(_e,b)=>{const s=sessions.find(x=>x.id===Number(b.dataset.done));await sessionEditor(students,{...s,status:'completed'},draw);});
  on(el,'click','[data-del]',async(_e,b)=>{if(!confirm('این جلسه حذف شود؟'))return;await fetch(`${END}/sessions/${b.dataset.del}`,{method:'DELETE',headers:{'Content-Type':'application/json'}}).then(r=>r.json());toast('جلسه حذف شد','ok');draw();});
  on(el,'click','[data-remind]',async(_e,b)=>{busy(b,async()=>{const pre=await post(`${END}/sessions/${b.dataset.remind}/remind`,{});if(!pre.audience){toast('شماره‌ای ثبت نشده است','err');return;}const ok=await confirmBox(`برای ${fa(pre.audience)} شماره پیامک یادآوری ارسال شود؟${pre.simulated?' (شبیه‌سازی)':''}`,'ارسال پیامک');if(!ok)return;const r=await post(`${END}/sessions/${b.dataset.remind}/remind`,{confirm_send:true});toast(`پیامک: ${fa(r.sent)} ارسال${r.failed?`، ${fa(r.failed)} ناموفق`:''}`,'ok');});});
  on(el,'click','.co-tabs [data-tab]',(_e,b)=>{tab=b.dataset.tab;draw();});
 };
 await draw();
 $('#coSnew').onclick=()=>sessionEditor(students,null,draw);
 $('#coScsv')?.addEventListener('click',()=>{
  const cell=v=>`"${String(v??'').replace(/^[=+\-@\t\r]/,"'").replace(/"/g,'""')}"`;
  const rows=[['عنوان','دانش‌آموز','تاریخ','نوع','مدت','حاضر','وضعیت','نتیجه','اقدام بعدی','تاریخ اقدام']];
  for(const s of lastRows) rows.push([s.title,s.full_name,jdate(s.starts_at),KIND[s.kind]||'حضوری',s.duration_min||30,ATT[s.attendee]||'دانش‌آموز',ST[s.status]?.[0]||s.status,s.outcome||'',s.next_action||'',s.next_action_at?jdate(s.next_action_at):'']);
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`counseling-sessions-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
}

async function sessionEditor(students,session,refresh){
 if(!students.length){toast('ابتدا دانش‌آموزی در کانون ثبت کنید');return;}
 const ymd=session?.starts_at?ymdOf(new Date(session.starts_at)):today();
 const time=session?.starts_at?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'}).format(new Date(session.starts_at)):'16:00';
 await modal({title:session?'جزئیات جلسه مشاوره':'ثبت جلسه جدید',body:`<form id="coSessionForm" class="stack">
  <div class="field"><label>دانش‌آموز</label><select class="input" name="student_id" ${session?'disabled':''}>${options(students,session?.student_id)}</select></div>
  <div class="field"><label>عنوان</label><input class="input" name="title" value="${esc(session?.title||'')}" required></div>
  <div class="form-grid"><div class="field"><label>نوع</label><select class="input" name="kind">${['in_person','phone','online'].map(v=>opt(v,session?.kind||'in_person',{in_person:'حضوری',phone:'تلفنی',online:'آنلاین'}[v])).join('')}</select></div>
  <div class="field"><label>حاضر</label><select class="input" name="attendee">${['student','parent','both'].map(v=>opt(v,session?.attendee||'student',{student:'دانش‌آموز',parent:'ولی',both:'دانش‌آموز و ولی'}[v])).join('')}</select></div>
  <div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" min="10" max="180" name="duration_min" value="${session?.duration_min||30}"></div></div>
  <div class="form-grid"><div class="field"><label>تاریخ</label>${dateField('coDay',ymd,{minYear:1404,maxYear:1406})}</div><div class="field"><label>ساعت</label><input class="input ltr" type="time" name="time" value="${time}"></div>
  <div class="field"><label>وضعیت</label><select class="input" name="status">${['scheduled','requested','completed','cancelled'].map(v=>opt(v,session?.status||'scheduled',{scheduled:'زمان‌بندی‌شده',requested:'درخواست',completed:'برگزارشده',cancelled:'لغوشده'}[v])).join('')}</select></div></div>
  <div class="field"><label>یادداشت جلسه</label><textarea class="input" name="notes" rows="3">${esc(session?.notes||'')}</textarea></div>
  <div class="field"><label>نتیجهٔ جلسه</label><textarea class="input" name="outcome" rows="2" placeholder="چه تصمیمی گرفته شد؟">${esc(session?.outcome||'')}</textarea></div>
  <div class="form-grid"><div class="field"><label>اقدام بعدی</label><input class="input" name="next_action" value="${esc(session?.next_action||'')}" placeholder="مثلاً تماس با ولی"></div>
  <div class="field"><label>تاریخ اقدام بعدی</label>${dateField('coNext',session?.next_action_at?ymdOf(new Date(session.next_action_at)):'',{minYear:1404,maxYear:1406})}</div></div>
 </form>`,actions:[{label:'انصراف',cls:'ghost',value:false},{label:'ذخیره',primary:true,onClick:async m=>{
  const f=formData($('#coSessionForm',m));const day=readDate(m,'coDay');if(!day){toast('تاریخ را انتخاب کنید','err');return false;}
  const nextDay=readDate(m,'coNext');
  const payload={title:f.title,kind:f.kind,attendee:f.attendee,duration_min:Number(f.duration_min),status:f.status,notes:f.notes,outcome:f.outcome,next_action:f.next_action,starts_at:`${day}T${f.time||'16:00'}:00+03:30`,next_action_at:nextDay?`${nextDay}T09:00:00+03:30`:null};
  if(session){await put(`${END}/sessions/${session.id}`,payload);}
  else{payload.student_id=Number(f.student_id);await post(`${END}/sessions`,payload);}
  toast(session?'جلسه به‌روزرسانی شد':'جلسه ثبت شد','ok');refresh();return true;}}]});
}

async function counselorSearch(el){
 const q=new URLSearchParams(location.hash.split('?')[1]||'').get('q')||'';
 setHead('جست‌وجو','دانش‌آموز یا جلسهٔ مشاوره');
 const input=`<div class="co-card" style="margin-bottom:12px"><form id="coSearchForm" class="co-row" style="gap:8px;display:flex"><input class="input grow" id="coSearch" placeholder="نام دانش‌آموز، کلاس، عنوان جلسه…" value="${esc(q)}"><button class="btn sm" type="submit">جست‌وجو</button></form></div>`;
 if(q.trim().length<2){el.innerHTML=input+noData('حداقل دو حرف بنویسید.');}
 else{
  const d=await api(`${END}/search?q=${encodeURIComponent(q)}`);
  el.innerHTML=input+`${d.students.length?card('دانش‌آموزان',`<div class="co-student-list">${d.students.map(s=>`<div class="co-student-row"><a href="#/students/${s.id}">${identity(s)}</a><span class="co-muted">${esc(s.school||'')}</span><button class="btn sm ghost" data-qnote="${s.id}" data-qname="${esc(s.full_name)}">یادداشت</button></div>`).join('')}</div>`,'users'):''}
  ${d.sessions.length?card('جلسات',`<div class="co-student-list">${d.sessions.map(s=>`<div class="co-student-row"><span><b>${esc(s.title)}</b><small class="co-muted">${esc(s.full_name)} — ${jdate(s.starts_at)}</small></span></div>`).join('')}</div>`,'message'):''}
  ${(!d.students.length&&!d.sessions.length)?noData('چیزی پیدا نشد'):''}`;
 }
 on(el,'click','[data-qnote]',(_e,b)=>modal({title:'یادداشت برای '+b.dataset.qname,body:'<div class="field"><label>یادداشت مشاور</label><textarea class="input" name="body" maxlength="2000" rows="4" placeholder="موضوع پیگیری…"></textarea></div>',actions:[{label:'ذخیره',onClick:async m=>{const body=$('[name=body]',m).value.trim();if(!body)throw Error('یادداشت را وارد کنید');await post(`${END}/students/${b.dataset.qnote}/notes`,{body});toast('یادداشت ذخیره شد','ok');}}]}));
 const f=$('#coSearchForm',el);if(f)f.onsubmit=e=>{e.preventDefault();const v=$('#coSearch',el).value.trim();location.hash=v?`#/search?q=${encodeURIComponent(v)}`:'#/search';};
}

async function counselorAnnounce(el){
 setHead('پیام گروهی و اطلاعیه','ارسال به کلاس‌ها یا پایه‌های تحت پوشش شما');
 const [list,students]=await Promise.all([api(`${END}/announcements`).catch(()=>[]),api(`${END}/students`).catch(()=>[])]);
 const classes=[...new Map(students.map(s=>[s.class_id,{id:s.class_id,name:s.class_name,grade:s.grade}])).values()].filter(c=>c.id);
 el.innerHTML=`<div class="co-card" style="margin-bottom:12px"><h2 class="co-card-title">${coIcon('message')}اطلاعیهٔ جدید</h2>
  <form id="coAnnForm" class="stack"><div class="field"><label>عنوان</label><input class="input" name="title" required maxlength="150"></div>
  <div class="field"><label>متن</label><textarea class="input" name="body" rows="4" required maxlength="2000"></textarea></div>
  <div class="form-grid"><div class="field"><label>مخاطب</label><select class="input" name="target_type" id="coAnnType"><option value="all">همهٔ دانش‌آموزان تحت پوشش</option><option value="grade">یک پایه</option><option value="classes">کلاس‌های مشخص</option></select></div>
  <div class="field" id="coAnnValueBox" hidden></div></div>
  <div class="row" style="justify-content:flex-end"><button class="btn">ارسال اطلاعیه</button></div></form></div>
  ${list.length?card('اطلاعیه‌های ارسالی',`<div class="co-student-list">${list.map(a=>`<div class="co-student-row"><span><b>${esc(a.title)}</b><small class="co-muted">${jdate(a.created_at)}</small></span><span class="co-badge gray">${a.target_type==='all'?'همه':a.target_type==='grade'?'پایه '+gradeName(Number(a.target_value)):'کلاس‌ها'}</span></div>`).join('')}</div>`,'mail'):''}`;
 const typeSel=$('#coAnnType',el), box=$('#coAnnValueBox',el);
 const drawValue=()=>{
  if(typeSel.value==='all'){box.hidden=true;box.innerHTML='';return;}
  box.hidden=false;
  if(typeSel.value==='grade'){const grades=[...new Set(students.map(s=>s.grade))].sort();box.innerHTML=`<label>پایه</label><select class="input" name="target_value">${grades.map(g=>`<option value="${g}">${gradeName(g)}</option>`).join('')}</select>`;}
  else box.innerHTML=`<label>کلاس‌ها</label><div class="stack" style="gap:4px">${classes.map(c=>`<label class="co-check"><input type="checkbox" name="class_ids" value="${c.id}"> ${gradeName(c.grade)} — ${esc(c.name)}</label>`).join('')}</div>`;
 };
 typeSel.onchange=drawValue;drawValue();
 $('#coAnnForm',el).onsubmit=async e=>{
  e.preventDefault();const f=formData(e.target);
  const ids=[...e.target.querySelectorAll('[name="class_ids"]:checked')].map(x=>Number(x.value));
  try{await post(`${END}/announcements`,{title:f.title,body:f.body,target_type:f.target_type,target_value:f.target_value,class_ids:ids});toast('اطلاعیه ارسال شد','ok');counselorAnnounce(el);}catch(err){toast(err.message,'err');}
 };
}
async function counselorExcuses(el){
 setHead('توجیه غیبت‌ها','درخواست‌های توجیه دانش‌آموزان تحت پوشش شما');
 const list=await api(`${END}/excuses`).catch(()=>[]);
 const ST={approved:['تأیید‌شده','green'],rejected:['رد‌شده','red'],pending:['در انتظار','orange']};
 el.innerHTML=list.length?`<div class="co-grid">${list.map(x=>`<section class="co-card"><div class="co-card-head"><div><b>${esc(x.full_name)}</b><div class="co-muted">${gradeName(x.grade)} ${esc(x.class_name||'')} · ${jdate(x.date)}</div></div><span class="co-badge ${ST[x.status]?.[1]||'orange'}">${ST[x.status]?.[0]||x.status}</span></div><p class="co-note">${esc(x.reason)}</p>${x.file_path?`<a class="btn sm ghost" href="/uploads/${esc(x.file_path)}" target="_blank">مشاهدهٔ مدرک</a>`:''}${x.teacher_comment?`<p class="co-note"><b>پاسخ معلم:</b> ${esc(x.teacher_comment)}</p>`:''}</section>`).join('')}</div>`:noData('درخواست توجیهی ثبت نشده است');
}

async function planTools(el, student, week, refresh){
 const tpl=await api(`${END}/plan-templates`).catch(()=>({}));
 await modal({title:'ابزار برنامه‌ریزی',body:`<div class="stack">
  <div class="field"><label>قالب آماده</label><select class="input" id="coTplSel"><option value="">— انتخاب —</option>${Object.entries(tpl).map(([k,t])=>`<option value="${esc(k)}">${esc(t.title)}</option>`).join('')}</select></div>
  <p class="small muted" style="margin:0">قالب یا کپی هفتهٔ قبل، برنامهٔ فعلی این هفته را جایگزین می‌کند.</p>
  <div class="row" style="gap:8px;justify-content:flex-end"><button class="btn soft sm" id="coCopyPrev">کپی برنامهٔ هفتهٔ قبل</button><button class="btn sm" id="coApplyTpl">اعمال قالب</button></div></div>`,
  onOpen:(m)=>{
   $('#coCopyPrev',m).onclick=async()=>{try{const r=await post(`${END}/plans/${student.id}/copy`,{week_start:week,from_week:addDays(week,-7)});toast(`${r.count} فعالیت کپی شد`,'ok');refresh();m.close?.();}catch(err){toast(err.message,'err');}};
   $('#coApplyTpl',m).onclick=async()=>{const t=$('#coTplSel',m).value;if(!t)return toast('یک قالب انتخاب کنید','err');try{const r=await post(`${END}/plans/${student.id}/copy`,{week_start:week,template:t});toast(`${r.count} فعالیت اضافه شد`,'ok');refresh();m.close?.();}catch(err){toast(err.message,'err');}};
  }});
}
async function counselorCalendar(el){
 setHead('تقویم جلسات','نمای هفتگی جلسات مشاوره');
 let week=weekStart();
 const draw=async()=>{
  const sessions=await api(`${END}/sessions`);
  const days=Array.from({length:7},(_,i)=>addDays(week,i));
  const inWeek=sessions.filter(s=>days.includes(ymdOf(new Date(s.starts_at))));
  el.innerHTML=`<div class="co-week-nav" style="margin-bottom:12px"><button class="icon-btn" data-cal="-7" aria-label="هفته قبل">‹</button><b>${jdate(week)}</b><button class="icon-btn" data-cal="7" aria-label="هفته بعد">›</button></div>
   <div class="co-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${days.map(d=>{
    const list=inWeek.filter(s=>ymdOf(new Date(s.starts_at))===d).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at)));
    return `<section class="co-card"><b class="small">${jdate(d,{weekday:true})}</b><div class="co-student-list" style="margin-top:6px">${list.map(s=>`<a class="co-student-row" href="#/sessions"><span><b class="small">${jtime(s.starts_at)} — ${esc(s.title)}</b><small class="co-muted">${esc(s.full_name)}</small></span></a>`).join('')||'<span class="co-muted small">—</span>'}</div></section>`;
   }).join('')}</div>`;
  on(el,'click','[data-cal]',(_e,b)=>{week=addDays(week,Number(b.dataset.cal));draw();});
 };
 await draw();
}
async function planBoard(student, week, tasks, refresh) {
  const list = tasks.map((t) => ({ ...t }));
  let dragIndex = -1;
  const days = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const draw = () => {
    const m = document.getElementById('coBoard');
    if (!m) return;
    m.innerHTML = `<div class="co-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${days.map((d, wd) => `
      <div class="co-card" data-day="${wd}" style="min-height:120px">
        <b class="small">${d}</b>
        <div class="stack" style="gap:6px;margin-top:6px">${list.map((t, i) => t.weekday === wd ? `
          <div class="co-plan-chip" draggable="true" data-i="${i}" style="border:1px solid var(--line);border-radius:8px;padding:6px;cursor:grab;background:${t.done ? 'var(--green-soft,#e8f5e9)' : 'var(--bg)'}">
            <div class="row between"><span class="small bold">${esc(t.subject)}</span><button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف">×</button></div>
            <div class="tiny muted">${esc(t.title)} · ${fa(t.target)} پومودورو</div>
            <label class="tiny"><input type="checkbox" data-done="${i}" ${t.done ? 'checked' : ''}> انجام شد</label>
          </div>` : '').join('')}</div>
      </div>`).join('')}</div>`;
  };
  const modalEl = await modal({
    title: `برنامهٔ ${esc(student.full_name)} — هفته ${jdate(week)}`, wide: true,
    body: `<div class="stack"><div class="row wrap" style="gap:8px;align-items:flex-end">
      <div class="field"><label>درس</label><select class="input" id="bdSubject"></select></div>
      <div class="field grow"><label>مبحث</label><select class="input" id="bdTopic"></select></div>
      <div class="field"><label>روز</label><select class="input" id="bdDay">${days.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select></div>
      <div class="field"><label>پومودورو</label><input class="input ltr" type="number" min="1" max="10" value="2" id="bdTarget" style="width:80px"></div>
      <button type="button" class="btn sm" id="bdAdd">افزودن از بانک مباحث</button></div>
      <p class="tiny muted" style="margin:0">کارت‌ها را بکشید و روی روز دیگری رها کنید؛ برای ذخیره، دکمهٔ پایین را بزنید.</p>
      <div id="coBoard"></div></div>`,
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
      label: 'ذخیرهٔ برنامه', primary: true, onClick: async () => {
        await put(`${END}/plans/${student.id}`, { week_start: week, tasks: list });
        toast('برنامه ذخیره شد', 'ok'); refresh(); return true;
      },
    }],
    onOpen: async (m) => {
      const topics = await api(`${END}/topics?grade=${student.grade}`).catch(() => ({ subjects: {} }));
      const subjects = Object.keys(topics.subjects || {});
      const subSel = $('#bdSubject', m), topSel = $('#bdTopic', m);
      subSel.innerHTML = subjects.map((s) => `<option>${esc(s)}</option>`).join('') || '<option>عمومی</option>';
      const fillTopics = () => { topSel.innerHTML = (topics.subjects?.[subSel.value] || ['مرور']).map((t) => `<option>${esc(t)}</option>`).join(''); };
      fillTopics();
      subSel.onchange = fillTopics;
      $('#bdAdd', m).onclick = () => {
        list.push({ weekday: Number($('#bdDay', m).value), subject: subSel.value, title: topSel.value, target: Math.max(1, Math.min(10, Number($('#bdTarget', m).value) || 2)), done: false });
        draw();
      };
      m.addEventListener('change', (e) => {
        const d = e.target.closest('[data-done]');
        if (d) { list[Number(d.dataset.done)].done = d.checked; }
      });
      m.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { list.splice(Number(rm.dataset.rm), 1); draw(); }
      });
      m.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-i]'); if (c) { dragIndex = Number(c.dataset.i); e.dataTransfer.effectAllowed = 'move'; } });
      m.addEventListener('dragover', (e) => { if (e.target.closest('[data-day]')) e.preventDefault(); });
      m.addEventListener('drop', (e) => {
        const col = e.target.closest('[data-day]');
        if (col && dragIndex >= 0) { list[dragIndex].weekday = Number(col.dataset.day); dragIndex = -1; draw(); }
      });
      draw();
    },
  });
  return modalEl;
}

async function executionCard(student, week) {
  const d = await api(`${END}/plans/execution?student_id=${student.id}&week_start=${week}`).catch(() => null);
  if (!d) return '';
  const days = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const rows = Object.entries(d.days);
  return card('ردیاب اجرای برنامه', `<div class="co-table-wrap"><table class="co-table"><thead><tr><th>روز</th><th>برنامه (دقیقه)</th><th>مطالعه (دقیقه)</th><th>درصد اجرا</th><th>خارج از برنامه</th></tr></thead><tbody>${rows.map(([date, v], i) => `<tr><td>${days[i]} ${jdate(date)}</td><td>${fa(v.planned)}</td><td>${fa(v.actual)}</td><td>${fa(v.actual_pct)}٪</td><td>${v.outside ? fa(v.outside) + ' دقیقه' : '—'}</td></tr>`).join('')}</tbody></table></div>
    <div class="co-muted" style="margin-top:8px">انجام‌شده: ${fa(d.totals.done)} · جامانده: ${fa(d.totals.missed)} · در انتظار: ${fa(d.totals.pending)}</div>`, 'target');
}

async function analysisCard(student) {
  const [a, ai] = await Promise.all([api(`${END}/students/${student.id}/analysis`).catch(() => null), api(`${END}/students/${student.id}/ai-insight`).catch(() => null)]);
  if (!a) return '';
  return card('تحلیل آزمون و هدف', `<div class="co-muted">میانگین: ${a.avg == null ? '—' : fa(a.avg) + '٪'} · هدف: ${fa(a.target)}٪ · فاصله: ${a.gap == null ? '—' : fa(a.gap)}</div>
    <div class="co-student-list" style="margin-top:8px">${a.subjects.map((s) => `<div class="co-student-row"><span>${esc(s.subject)}</span><b style="color:${s.pct < 60 ? '#dc2626' : '#16a34a'}">${fa(s.pct)}٪</b></div>`).join('') || '<span class="co-muted small">نتیجه‌ای ثبت نشده</span>'}</div>
    ${a.weak.length ? `<div class="co-muted" style="margin-top:8px"><b>مباحث ضعیف:</b> ${a.weak.map((w) => esc(w.subject + ': ' + w.text)).join(' · ')}</div>` : ''}
    <div class="co-muted" style="margin-top:8px"><b>پیشنهاد اقدام:</b> ${a.suggestions.map((s) => esc(s)).join(' · ') || '—'}</div>
    <div class="row" style="gap:6px;margin-top:10px"><input class="input ltr" id="coGoal" type="number" min="0" max="100" value="${a.target}" style="width:90px" aria-label="هدف درصدی"><button class="btn sm" id="coGoalSave">ثبت هدف</button></div>
    ${ai ? `<div class="co-card" style="margin-top:10px;background:var(--bg)"><b class="small">دستیار هوشمند (قاعده‌محور)</b><ul class="small" style="margin:6px 0">${ai.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul><button class="btn sm soft" id="coAiPlan">ساخت پیشنهاد برنامه (با تأیید)</button></div>` : ''}${card('برنامهٔ جبرانی از نقاط ضعف', '<p class="small" style="margin:0 0 8px">بر اساس دروس زیر ۶۰٪، یک برنامهٔ تمرین هدفمند برای هفتهٔ جاری ساخته می‌شود.</p><button class="btn sm" id="coWeakPlan">ساخت برنامهٔ جبرانی</button>', 'target')}`, 'chart');
}

async function barpaCompareModal(studentId, apiBase = END) {
  try {
    const d = await api(`${apiBase}/students/${studentId}/barpa-compare`);
    const items = d.items || [];
    const maxPct = Math.max(10, ...items.map((x) => Number(x.pct) || 0));
    const chart = items.length ? `<div class="bc-chart">${items.map((x) => `<div class="bc-bar" title="${esc(x.title)}"><span class="bc-val">${fa(Math.round(x.pct))}٪</span><span class="bc-track"><i style="height:${Math.max(4, Math.round((Number(x.pct) || 0) / maxPct * 100))}%"></i></span><small>${x.source === 'barpa' ? 'برپا' : 'معلم'} · ${jdate(x.date)}</small></div>`).join('')}</div>` : '';
    const subjectRows = d.subject_names.map((name) => {
      const idx = d.subject_names.indexOf(name);
      const stat = (d.subject_stats || []).find((s) => s.name === name);
      return `<tr><td><b>${esc(name)}</b></td>${items.map((x) => `<td>${x.pcts[idx] == null ? '—' : fa(x.pcts[idx]) + '٪'}</td>`).join('')}<td><b>${stat?.avg == null ? '—' : fa(Math.round(stat.avg)) + '٪'}</b></td><td class="${stat?.delta < 0 ? 'bc-down' : stat?.delta > 0 ? 'bc-up' : ''}">${stat?.delta == null ? '—' : (stat.delta > 0 ? '↑ ' : stat.delta < 0 ? '↓ ' : '') + fa(Math.abs(stat.delta))}</td></tr>`;
    }).join('') || `<tr><td colspan="${items.length + 3}">داده‌ای ثبت نشده است</td></tr>`;
    const catRows = d.category_names.length ? d.category_names.map((name, idx) => `<tr><td><b>${esc(name)}</b></td>${items.map((x) => `<td>${x.catPcts[idx] == null ? '—' : fa(Math.round(x.catPcts[idx])) + '٪'}</td>`).join('')}</tr>`).join('') : '';
    await modal({
      title: `تحلیل چندآزمونی ${esc(d.student.full_name)}`,
      wide: true,
      body: `<div class="bc-wrap">
        <div class="co-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">${kpi('تعداد آزمون', fa(d.summary.count), 'exam')}${kpi('میانگین کل', d.summary.avg == null ? '—' : fa(d.summary.avg) + '٪', 'chart')}${kpi('تغییر اول تا آخر', d.summary.delta == null ? '—' : (d.summary.delta > 0 ? '+' : '') + fa(d.summary.delta) + ' واحد', 'trend')}${kpi('آخرین درصد', d.summary.last_pct == null ? '—' : fa(Math.round(d.summary.last_pct)) + '٪', 'target')}</div>
        ${card('روند آزمون‌ها', chart || noData('آزمونی برای نمایش نیست'), 'chart')}
        <div class="bc-note">این تحلیل همهٔ کارنامه‌های برپا و آزمون‌های معلم این دانش‌آموز را کنار هم می‌گذارد. خانه‌های خالی یعنی آن درس در آن آزمون ثبت نشده است.</div>
        <div class="co-table-wrap bc-table"><table class="co-table"><thead><tr><th>درس</th>${items.map((x) => `<th title="${esc(x.title)}">${x.source === 'barpa' ? 'برپا' : 'معلم'} ${jdate(x.date)}</th>`).join('')}<th>میانگین</th><th>تغییر</th></tr></thead><tbody>${subjectRows}</tbody></table></div>
        ${catRows ? `<div class="co-table-wrap bc-table"><table class="co-table"><thead><tr><th>دستهٔ درسی</th>${items.map((x) => `<th>${x.source === 'barpa' ? 'برپا' : 'معلم'} ${jdate(x.date)}</th>`).join('')}</tr></thead><tbody>${catRows}</tbody></table></div>` : ''}
        ${card('جمع‌بندی و پیشنهاد', `<ul style="margin:4px 0;padding-inline-start:16px;font-size:12px;line-height:2">${(d.suggestions || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`, 'target')}
      </div>`,
    });
  } catch (err) { toast(err.message, 'err'); }
}

export async function reportCardsView(el, _p, _me, apiBase = END){
 setHead('کارنامه‌ها و تحلیل','کارنامه‌های برپا و آزمون‌های معلم با تحلیل قوی');
 let tab=(new URLSearchParams(location.hash.split('?')[1]||'').get('tab')==='exams'?'exams':'barpa'), grade='', studentId='', q='';
 const students=await api(`${apiBase}/students`).catch(()=>[]);
 const gradeNameOf=(g)=>{ const n=Number(g); return Number.isInteger(n)&&n>0?gradeName(n):String(g??'—'); };
 const draw=async()=>{
  el.innerHTML=`<div class="co-page">
   <div class="co-card">
    <div class="co-card-title">${coIcon('book',22)}<span>کارنامه‌ها</span><small class="co-muted">برپا و آزمون‌های معلم</small></div>
    <div class="co-tabs" role="group" style="max-width:340px;margin-bottom:12px">
      <button type="button" class="${tab==='barpa'?'on':''}" data-tab="barpa">برپا</button>
      <button type="button" class="${tab==='exams'?'on':''}" data-tab="exams">آزمون معلم</button>
    </div>
    <div class="co-filters" style="margin-bottom:10px">
      <label class="co-select">${coIcon('users',18)}<select class="input" id="rcGrade"><option value="">همهٔ پایه‌ها</option>${[...new Set(students.map(s=>s.grade))].sort((a,b)=>a-b).map(g=>opt(g,grade,gradeName(g))).join('')}</select></label>
      <label class="co-select">${coIcon('user',18)}<select class="input" id="rcStudent"><option value="">همهٔ دانش‌آموزان</option>${students.map(s=>opt(s.id,studentId,s.full_name)).join('')}</select></label>
      <label class="co-select">${coIcon('search',18)}<input class="input" id="rcSearch" value="${esc(q)}" placeholder="جستجوی نام دانش‌آموز..."></label>
      <span class="co-muted" style="margin-inline-start:auto;font-size:11px" id="rcCount"></span>
    </div>
    <div id="rcBody"></div>
   </div>
  </div>`;
  const normFa = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim();
  const matchGrade = (rGrade) => !grade || Number(rGrade) === Number(grade) || normFa(rGrade) === normFa(gradeName(grade));
  const renderBody = async () => {
   const body=$('#rcBody',el);
   if(tab==='barpa'){
    const needle = normFa(q);
    const rows=(await api(`${apiBase}/barpa`).catch(()=>[])).filter(r=>matchGrade(r.grade)&&(!studentId||String(r.student_id)===String(studentId))&&(!needle||normFa(r.student_name).includes(needle)));
    $('#rcCount',el).textContent=`${fa(rows.length)} کارنامه`;
    body.innerHTML=rows.length?`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>آزمون</th><th>دانش‌آموز</th><th>پایه</th><th>تراز</th><th>درصد</th><th>رتبه در کانون</th><th>عملیات</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.exam_title)}</td><td>${esc(r.student_name)}</td><td>${gradeNameOf(r.grade)}</td><td>${r.overall_traz??'—'}</td><td>${r.overall_percentage==null?'—':fa(r.overall_percentage)+'٪'}</td><td>${r.overall_rank_center??'—'}</td><td><button class="btn sm soft" data-barpa="${r.id}">تحلیل</button> <button class="btn sm ghost" data-bcmp="${r.student_id}" title="مقایسهٔ همهٔ آزمون‌ها و دروس">چندآزمونی</button></td></tr>`).join('')}</tbody></table></div>`:noData('کارنامه‌ای با این فیلتر پیدا نشد');
   } else {
    const exams=(await api(`${apiBase}/exams`).catch(()=>[])).filter(e=>!grade||Number(e.grade)===Number(grade));
    $('#rcCount',el).textContent=`${fa(exams.length)} آزمون`;
    body.innerHTML=exams.length?`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>آزمون</th><th>پایه</th><th>نوع</th><th>تاریخ</th><th>میانگین</th><th>شرکت‌کننده</th><th>عملیات</th></tr></thead><tbody>${exams.map(e=>`<tr><td>${esc(e.title)}</td><td>${gradeNameOf(e.grade)}</td><td>${e.kind==='online'?'آنلاین':e.kind==='paper'?'کاغذی':'PDF'}</td><td>${jdate(e.date||e.created_at)}</td><td>${(e.avg??e.average)==null?'—':fa(e.avg??e.average)+'٪'}</td><td>${e.results??e.participants??0}</td><td><button class="btn sm soft" data-exrep="${e.id}">تحلیل</button></td></tr>`).join('')}</tbody></table></div>`:noData('آزمونی با این فیلتر پیدا نشد');
   }
  };
  await renderBody();
   on(el,'click','[data-barpa]',async(_e,b)=>{
    const d=await api(`${apiBase}/barpa/${b.dataset.barpa}`);
    const subj=(d.subjects||[]).map(s=>({name:s.name||s.subject,pct:Number(s.percentage??s.percent??0),avg:d.subject_avg?.[s.name||s.subject]}));
    const diff = (d.overall_percentage != null && d.peer_avg != null) ? Math.round((Number(d.overall_percentage) - Number(d.peer_avg)) * 10) / 10 : null;
    const trazVal = Number(d.overall_traz) || 0;
    const trazDesc = !trazVal ? 'ثبت نشده' : trazVal >= 6500 ? 'تراز ممتاز (جزو برترین‌ها)' : trazVal >= 5500 ? 'تراز خوب و بالاتر از میانگین' : trazVal >= 4500 ? 'تراز متوسط (نیازمند تثبیت)' : 'تراز پایین (نیازمند برنامهٔ جبرانی)';
    const defaultTasks = (d.weakest?.length ? d.weakest : subj.slice(0, 2)).map((w, idx) => ({
      weekday: idx % 7,
      subject: w.name || 'مرور آزمون',
      title: `رفع اشکال و تست زمان‌دار ${w.name || ''}`.trim(),
      target: 2,
    }));
    const planRowHtml = (t, i) => `<div class="co-edit-task" data-bplan-row="${i}"><select class="input" name="weekday">${WEEKDAYS.map((n, wd) => opt(wd, t.weekday, n)).join('')}</select><input class="input" name="subject" value="${esc(t.subject)}" placeholder="درس" required><input class="input" name="title" value="${esc(t.title)}" placeholder="فعالیت پیشنهادی" required><input class="input" type="number" name="target" value="${Number(t.target) || 1}" min="1" max="50"><button type="button" class="icon-btn" data-bplan-del>×</button></div>`;
    const m = await modal({title:`کارنامهٔ ${esc(d.student_name)} — ${esc(d.exam_title)}`,wide:true,body:`<div class="co-report-page">
      <div class="co-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        ${kpi('تراز کل',d.overall_traz??'—','trophy','',trazDesc)}
        ${kpi('درصد کل',d.overall_percentage==null?'—':fa(d.overall_percentage)+'٪','chart','',diff==null?'':`اختلاف با گروه: ${diff>0?'+':''}${fa(diff)}٪`)}
        ${kpi('رتبه کانون / کشوری',`${d.overall_rank_center??'—'} / ${d.overall_rank_all??'—'}`,'target','',`از ${fa(d.total_attendees||0)} نفر`)}
      </div>
      <div class="co-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-top:8px">
        ${kpi('کل سؤالات',fa(d.total_questions||0),'book')}
        ${kpi('درست',fa(d.overall_correct||0),'check','green')}
        ${kpi('غلط',fa(d.overall_wrong||0),'x','red')}
        ${kpi('نزده',fa(d.overall_unanswered||0),'clock','orange')}
      </div>
      ${card('درصد دروس و مقایسه با میانگین گروه',`<div class="co-student-list">${subj.map(s=>{const g=s.avg==null?null:Math.round((s.pct-s.avg)*10)/10;return `<div class="co-student-row"><span>${esc(s.name)}</span><span style="flex:none;display:flex;gap:10px;align-items:center"><span class="co-muted">${s.avg==null?'':'میانگین '+fa(s.avg)+'٪'}${g==null?'':` (<b style="color:${g>=0?'#0b8a57':'#d04a3a'}">${g>0?'+':''}${fa(g)}٪</b>)`}</span><b style="color:${s.pct<50?'#d04a3a':'#0b8a57'}">${fa(s.pct)}٪</b></span></div>`;}).join('')}</div>`,'chart')}
      ${d.categories?.length?card('دسته‌بندی دروس',`<div class="co-student-list">${d.categories.map(c=>`<div class="co-student-row"><span>${esc(c.label||c.name)}</span><b style="flex:none">${c.percentage==null?'—':fa(c.percentage)+'٪'}</b></div>`).join('')}</div>`,'chart'):''}
      ${card('تحلیل جامع و پیشنهادهای اجرایی',`<ul style="margin:4px 0;padding-inline-start:16px;font-size:12.5px;line-height:2">
        <li><b>ارزیابی تراز و رتبه:</b> ${trazDesc}${diff!=null?` (اختلاف <b>${diff>0?'+':''}${fa(diff)}٪</b> نسبت به میانگین کانون)`:''}.</li>
        ${d.strongest?.length?`<li><b>نقاط قوت:</b> ${d.strongest.map(x=>`${esc(x.name)} (${fa(x.pct)}٪)`).join('، ')}</li>`:''}
        ${d.weakest?.length?`<li><b>اولویت‌های تقویت:</b> ${d.weakest.map(x=>`${esc(x.name)} (${fa(x.pct)}٪)`).join('، ')}</li>`:''}
        ${(d.suggestions||[]).map(x=>`<li>${esc(x)}</li>`).join('')}
      </ul>`,'target')}
      ${card('ثبت برنامهٔ پیشنهادی (قابل ویرایش برای این دانش‌آموز)',`<div id="bPlanRows">${defaultTasks.map(planRowHtml).join('')}</div><div class="row" style="gap:8px;margin-top:8px"><button type="button" class="btn sm ghost" id="bPlanAdd">+ افزودن فعالیت</button><button type="button" class="btn sm primary" id="bPlanSave">ثبت برنامه در هفتهٔ جاری</button></div>`,'calendar')}
    </div>`});
    let bNext = defaultTasks.length;
    $('#bPlanAdd', m)?.addEventListener('click', () => $('#bPlanRows', m).insertAdjacentHTML('beforeend', planRowHtml({ weekday: 0, subject: '', title: '', target: 2 }, bNext++)));
    on(m, 'click', '[data-bplan-del]', (_ev, btn) => btn.closest('[data-bplan-row]').remove());
    $('#bPlanSave', m)?.addEventListener('click', async () => {
      const tasks = $$('[data-bplan-row]', m).map((r) => ({
        weekday: Number($('[name=weekday]', r).value),
        subject: $('[name=subject]', r).value.trim(),
        title: $('[name=title]', r).value.trim(),
        target: Number($('[name=target]', r).value) || 1,
        done: false,
      })).filter((t) => t.subject && t.title);
      if (!tasks.length) { toast('حداقل یک فعالیت معتبر وارد کنید', 'err'); return; }
      await put(`${apiBase}/plans/${d.student_id}`, { week_start: weekStart(), tasks });
      toast('برنامهٔ پیشنهادی برای دانش‌آموز ثبت شد', 'ok');
    });
   });
   on(el,'click','[data-exrep]',async(_e,b)=>{
    const d=await api(`${apiBase}/exams/${b.dataset.exrep}/report`);
    await modal({title:`تحلیل ${esc(d.exam.title)}`,wide:true,body:`<div class="co-report-page">
      <div class="co-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">${kpi('شرکت‌کننده',fa(d.participants),'users')}${kpi('میانگین',d.avg==null?'—':fa(d.avg)+'٪','chart')}${kpi('میانه',d.median==null?'—':fa(d.median)+'٪','target')}${kpi('بیشترین/کمترین',d.max==null?'—':`${fa(d.max)} / ${fa(d.min)}`,'award')}</div>
      ${card('درصد دروس',`<div class="co-student-list">${d.subjects.map(s=>`<div class="co-student-row"><span>${esc(s.subject)}</span><b style="color:${s.pct<60?'#d04a3a':'#0b8a57'}">${fa(s.pct)}٪</b></div>`).join('')||'<span class="co-muted">—</span>'}</div>`,'chart')}
      ${card('سخت‌ترین سؤال‌ها',`<div class="co-student-list">${d.questions.slice(0,6).map(q=>`<div class="co-student-row"><span>${esc(q.text||('سؤال '+(q.index+1)))}</span><b>${fa(q.pct)}٪</b></div>`).join('')||'<span class="co-muted">—</span>'}</div>`,'exam')}
      ${d.weak_students.length?card('دانش‌آموزان زیر ۵۰٪',`<div class="co-student-list">${d.weak_students.map(s=>`<a class="co-student-row" href="#/students/${s.id}"><span>${esc(s.full_name)}</span><b>${fa(s.percent)}٪</b></a>`).join('')}</div>`,'target'):''}
      ${card('پیشنهاد اقدام',`<ul style="margin:4px 0;padding-inline-start:16px;font-size:12px;line-height:2">${d.suggestions.map(x=>`<li>${esc(x)}</li>`).join('')||'<li>موردی نیست</li>'}</ul>`,'timer')}
      ${card('نتایج',`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>#</th><th>دانش‌آموز</th><th>درصد</th><th>درست</th><th>غلط</th><th>نزده</th></tr></thead><tbody>${d.rows.map((r,i)=>`<tr><td>${fa(i+1)}</td><td>${esc(r.full_name||'')}</td><td>${fa(r.percent)}٪</td><td>${fa(r.correct??0)}</td><td>${fa(r.wrong??0)}</td><td>${fa(r.blank??0)}</td></tr>`).join('')}</tbody></table></div>`,'exam')}
    </div>`});
   });
  on(el,'click','[data-bcmp]',async(_e,b)=>{await barpaCompareModal(b.dataset.bcmp, apiBase);});
  on(el,'click','[data-tab]',(_e,b)=>{tab=b.dataset.tab;draw();});
  $('#rcGrade',el).onchange=e=>{grade=e.target.value;renderBody();};
  $('#rcStudent',el).onchange=e=>{studentId=e.target.value;renderBody();};
  $('#rcSearch',el).oninput=e=>{q=e.target.value;renderBody();};
 };
 await draw();
}

async function counselorExamBuilder(el){
  setHead('طراحی آزمون','ساخت آزمون آنلاین برای کلاس‌های تحت پوشش شما');
  const classes = await api(`${END}/classes`).catch(()=>[]);
  const created = await api(`${END}/exams/created`).catch(()=>[]);
  const stList = await api(`${END}/students`).catch(()=>[]);
  const hp = new URLSearchParams(location.hash.split('?')[1]||'');
  const presetSid = Number(hp.get('student'))||0;
  if (!classes.length) { el.innerHTML = noData('کلاسی در محدودهٔ شما تعریف نشده است'); return; }
  el.innerHTML = `<div class="co-page">
    <div class="co-card">
      <div class="co-card-title">${coIcon('exam',22)}<span>آزمون جدید</span><small class="co-muted">سؤالات تستی چهارگزینه‌ای</small></div>
      <form id="coExamForm" class="stack">
        <div class="form-grid">
          <div class="field"><label>عنوان آزمون</label><input class="input" name="title" required placeholder="مثلاً آزمون جبرانی ریاضی"></div>
          <div class="field"><label>درس</label><input class="input" name="subject" placeholder="ریاضی" list="coSubjList"><datalist id="coSubjList"><option>ریاضی</option><option>علوم</option><option>فارسی</option><option>عربی</option><option>مطالعات اجتماعی</option></datalist></div>
          <div class="field"><label>کلاس</label><select class="input" name="class_id">${classes.map(c=>`<option value="${c.id}">${gradeName(c.grade)} — ${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>مخاطب فردی (اختیاری)</label><select class="input" name="student_id"><option value="">— کلاس بالا —</option>${stList.map(s2=>`<option value="${s2.id}">${esc(s2.full_name)}</option>`).join('')}</select></div>
          <div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" name="duration_min" min="1" max="180" value="20"></div>
        </div>
        <div id="coExamQs" class="stack"></div>
        <div class="row" style="gap:8px;justify-content:flex-end"><button type="button" class="btn ghost sm" id="coAddQ">+ افزودن سؤال</button><button class="btn sm">ذخیرهٔ آزمون</button></div>
      </form>
    </div>
    <div class="co-card">
      <div class="co-card-title">${coIcon('file-check',22)}<span>آزمون‌های ساخته‌شده</span><small class="co-muted">${fa(created.length)} آزمون</small></div>
      ${created.length?`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>عنوان</th><th>کلاس</th><th>سؤال</th><th>شرکت‌کننده</th><th>میانگین</th><th>تاریخ</th></tr></thead><tbody>${created.map(e=>`<tr><td>${esc(e.title)}</td><td>${gradeName(e.grade)} — ${esc(e.class_name||'')}</td><td>${fa(e.qcount||0)}</td><td>${fa(e.results||0)}</td><td>${e.avg==null?'—':fa(Math.round(e.avg))+'٪'}</td><td>${jdate(e.created_at)}</td></tr>`).join('')}</tbody></table></div>`:noData('هنوز آزمونی نساخته‌اید')}
    </div>
  </div>`;
  if(presetSid){ const sel=$('[name=student_id]',el); if(sel) sel.value=String(presetSid); }
  const qs = $('#coExamQs', el);
  const row = (n) => `<div class="co-q card tight" data-q><div class="row between" style="margin-bottom:6px"><b class="small">سؤال ${fa(n)}</b><button type="button" class="icon-btn" data-rmq aria-label="حذف سؤال">×</button></div>
    <input class="input" name="qtext" placeholder="متن سؤال" required>
    <div class="form-grid" style="margin-top:6px">${[0,1,2,3].map(i=>`<input class="input" name="opt" placeholder="گزینهٔ ${fa(i+1)}" required>`).join('')}</div>
    <div class="field" style="margin-top:6px"><label>پاسخ درست</label><select class="input" name="answer">${[0,1,2,3].map(i=>`<option value="${i}">گزینهٔ ${fa(i+1)}</option>`).join('')}</select></div></div>`;
  const renumber = () => $$('.co-q', qs).forEach((r,i)=>{ const b=$('b',r); if(b) b.textContent=`سؤال ${fa(i+1)}`; });
  qs.innerHTML = row(1);
  $('#coAddQ').onclick = () => { qs.insertAdjacentHTML('beforeend', row($('[data-q]',qs).length+1)); renumber(); };
  on(el,'click','[data-rmq]',(_e,b)=>{ const r=b.closest('[data-q]'); if(r && $('[data-q]',qs).length>1){ r.remove(); renumber(); } });
  $('#coExamForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const questions = $$('[data-q]', qs).map(r=>({
      text: $('[name=qtext]',r).value.trim(),
      options: $$('[name=opt]',r).map(i=>i.value.trim()),
      answer: Number($('[name=answer]',r).value),
    }));
    if(questions.some(q=>!q.text||q.options.some(o=>!o))) return toast('متن سؤال و هر چهار گزینه را کامل کنید','err');
    const btn=e.target.querySelector('button[type=submit],button:not([type])'); if(btn) btn.disabled=true;
    try{ const r=await post(`${END}/exams`,((presetSid||Number(f.student_id))?{student_ids:[Number(f.student_id)||presetSid],title:f.title,subject:f.subject,duration_min:Number(f.duration_min),questions}:{title:f.title,subject:f.subject,class_id:Number(f.class_id),duration_min:Number(f.duration_min),questions})); toast(`آزمون با ${fa(r.count)} سؤال ساخته شد`,'ok'); counselorExamBuilder(el); }
    catch(err){ toast(err.message,'err'); if(btn) btn.disabled=false; }
  };
}

async function counselorAssignments(el){
  setHead('ارسال تکلیف','تعیین تکلیف برای کلاس‌ها و پیگیری تحویل');
  const classes = await api(`${END}/classes`).catch(()=>[]);
  const list = await api(`${END}/assignments`).catch(()=>[]);
  const stList = await api(`${END}/students`).catch(()=>[]);
  const hp = new URLSearchParams(location.hash.split('?')[1]||'');
  const presetSid = Number(hp.get('student'))||0;
  if (!classes.length) { el.innerHTML = noData('کلاسی در محدودهٔ شما تعریف نشده است'); return; }
  el.innerHTML = `<div class="co-page">
    <div class="co-card">
      <div class="co-card-title">${coIcon('book',22)}<span>تکلیف جدید</span><small class="co-muted">برای یک یا چند کلاس</small></div>
      <form id="coAsgForm" class="stack">
        <div class="field"><label>عنوان</label><input class="input" name="title" required placeholder="مثلاً تمرین فصل ۳ ریاضی"></div>
        <div class="form-grid"><div class="field"><label>درس</label><input class="input" name="subject" placeholder="ریاضی" list="coSubjList2"><datalist id="coSubjList2"><option>ریاضی</option><option>علوم</option><option>فارسی</option><option>عربی</option></datalist></div>
          <div class="field"><label>امتیاز</label><input class="input ltr" type="number" name="reward_points" min="0" max="50" value="0"></div></div>
        <div class="field"><label>کلاس‌ها</label><div class="row wrap" style="gap:8px">${classes.map(c=>`<label class="co-check"><input type="checkbox" name="class_ids" value="${c.id}"> ${gradeName(c.grade)} — ${esc(c.name)}</label>`).join('')}</div></div>
        <div class="field"><label>مخاطب فردی (اختیاری)</label><select class="input" name="student_id"><option value="">— کلاس‌های بالا —</option>${stList.map(s2=>`<option value="${s2.id}">${esc(s2.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label>توضیحات</label><textarea class="input" name="description" rows="3" placeholder="شرح تکلیف و انتظار از دانش‌آموز"></textarea></div>
        <div class="form-grid"><div class="field"><label>تاریخ مهلت</label>${dateField('coAsgDay', ymdOf(new Date()), { minYear: 1404, maxYear: 1406 })}</div><div class="field"><label>ساعت</label><input class="input ltr" type="time" name="time" value="20:00"></div></div>
        <div class="field"><label>پیوست (اختیاری)</label><input class="input" type="file" id="coAsgFile"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn sm">ارسال تکلیف</button></div>
      </form>
    </div>
    <div class="co-card">
      <div class="co-card-title">${coIcon('clipboard',22)}<span>تکالیف ارسالی</span><small class="co-muted">${fa(list.length)} تکلیف</small></div>
      ${list.length?`<div class="co-table-wrap"><table class="co-table"><thead><tr><th>عنوان</th><th>کلاس</th><th>مهلت</th><th>ارسال</th></tr></thead><tbody>${list.map(a=>`<tr><td>${esc(a.title)}</td><td>${gradeName(a.grade)} — ${esc(a.class_name||'')}</td><td>${jdate(a.deadline)} ${jtime(a.deadline)}</td><td>${fa(a.submitted||0)} از ${fa(a.total||0)}</td></tr>`).join('')}</tbody></table></div>`:noData('هنوز تکلیفی ارسال نکرده‌اید')}
    </div>
  </div>`;
  if(presetSid){ const sel=$('[name=student_id]',el); if(sel) sel.value=String(presetSid); }
  let file=null;
  on(el,'change','#coAsgFile',async (_e,inp)=>{ const f=inp.files?.[0]; if(f){ try{ file=await fileToData(f,20); }catch(err){ toast(err.message,'err'); inp.value=''; } } });
  $('#coAsgForm').onsubmit = async (e) => {
    e.preventDefault(); const f=formData(e.target);
    const classIds=$$('[name=class_ids]:checked',e.target).map(i=>Number(i.value));
    if(!(presetSid||Number(f.student_id))&&!classIds.length) return toast('حداقل یک کلاس یا دانش‌آموز انتخاب کنید','err');
    const day=readDate(e.target,'coAsgDay'); if(!day) return toast('تاریخ را کامل کنید','err');
    const deadline=new Date(`${day}T${f.time||'20:00'}:00+03:30`).toISOString();
    const btn=e.target.querySelector('button'); if(btn) btn.disabled=true;
    try{ await post(`${END}/assignments`,((presetSid||Number(f.student_id))?{student_ids:[Number(f.student_id)||presetSid],title:f.title,subject:f.subject,description:f.description,deadline,reward_points:Number(f.reward_points)||0,file:file?.data,file_name:file?.name}:{class_ids:classIds,title:f.title,subject:f.subject,description:f.description,deadline,reward_points:Number(f.reward_points)||0,file:file?.data,file_name:file?.name})); toast('تکلیف ارسال شد','ok'); counselorAssignments(el); }
    catch(err){ toast(err.message,'err'); if(btn) btn.disabled=false; }
  };
}
async function reportsView(el,_p,_me,progressOnly=false){
 setHead(progressOnly?'وضعیت تحصیلی':'گزارش‌ها و تحلیل','نمای کلی و تحلیل جامع پیشرفت آموزشی کانون');
 const d=await api(`${END}/reports`);let compare=false,groupReport=false;
 const draw=()=>{
  const s=d.stats,grades=d.grades||[],students=d.students||[];
  const good=students.filter(x=>x.status==='good').length, attn=students.filter(x=>x.status==='attention').length;
  const pVal=s.progress!=null?Math.round(s.progress):null, eVal=s.exam_average!=null?Math.round(s.exam_average):null;
  const summaryHtml=`<ul style="margin:4px 0;padding-inline-start:18px;font-size:13px;line-height:2">
    <li><b>وضعیت کلی (${fa(students.length)} دانش‌آموز):</b> ${fa(good)} نفر در مسیر مناسب و <b>${fa(attn)} نفر</b> نیازمند پیگیری و توجه ویژه هستند.</li>
    <li><b>میانگین پیشرفت (${pVal==null?'—':fa(pVal)+'٪'}) و آزمون‌ها (${eVal==null?'—':fa(eVal)+'٪'}):</b> ${eVal!=null&&eVal<50?'میانگین آزمون‌ها زیر ۵۰٪ است؛ تمرکز روی رفع اشکال مباحث پایه و مرور منظم توصیه می‌شود.':'روند کلی در محدودهٔ قابل قبول قرار دارد.'}</li>
    <li><b>فعالیت مطالعاتی:</b> مجموع <b>${num(s.pomodoros)}</b> پومودورو ثبت شده است${Number(s.pomodoros)===0?' (ثبت گزارش مطالعهٔ روزانه توسط دانش‌آموزان نیاز به پیگیری دارد).':'.'}</li>
  </ul>`;
  el.innerHTML=`<div class="co-reports-page">${progressOnly?'':`<div class="co-report-actions"><button class="co-report-action" id="coGroupReport">${coIcon('users',30)}<b>گزارش گروهی<br>کلاس‌ها</b></button><button class="co-report-action pink" id="coCompare">${coIcon('chart',30)}<b>مقایسه<br>عملکرد</b></button><button class="co-report-action" id="coDownload">${coIcon('download',30)}<b>دانلود<br>گزارش</b></button></div>`}${card(compare?'مقایسه عملکرد پایه‌ها':'وضعیت کلی پایه‌ها',chart(grades.map(g=>({label:gradeName(g.grade),value:compare?g.average:g.progress})),{percentages:true}), 'tomato')}${card('تحلیل وضعیت کانون',`<div class="co-report-metrics"><div>${coIcon('arrow',26)}<span>میانگین پیشرفت تحصیلی</span><strong>${percent(s.progress)}</strong></div><div><span class="co-tomato">🍅</span><span>مجموع پومودورو</span><strong>${num(s.pomodoros)}</strong></div><div>${coIcon('exam',26)}<span>میانگین نتیجه آزمون‌ها</span><strong>${percent(s.exam_average)}</strong></div></div>`,'chart')}${card('تحلیل توصیفی وضعیت تحصیلی',summaryHtml,'target')}${card('گزارش تفکیکی کلاس‌ها',classReports(students),'users')}<div class="co-report-details ${groupReport?'expanded':''}" id="coReportDetails">${card('عملکرد دانش‌آموزان',studentTable(students),'users')}</div><button class="btn ghost co-print" id="coPrint">${coIcon('print',18)} نسخه قابل چاپ</button></div>`;
  $('#coCompare',el)?.addEventListener('click',()=>{compare=!compare;draw();});
  $('#coGroupReport',el)?.addEventListener('click',()=>{groupReport=!groupReport;draw();$('#coReportDetails',el).scrollIntoView({behavior:'smooth',block:'start'});});
  $('#coDownload',el)?.addEventListener('click',()=>downloadReport(d));
  $('#coPrint',el).onclick=()=>printOverlay(`<div dir="rtl"><h1>${esc(state.me.center?.name||'کانون آشتیانی')} — گزارش مشاور</h1><p>${jdate(today())}</p>${studentTable(students)}</div>`,'گزارش مشاور');
 };draw();
}
function classReports(students) {
 const groups=new Map();
 for(const student of students){const key=student.class_id||`grade-${student.grade}`;if(!groups.has(key))groups.set(key,{name:student.class_name||`بدون کلاس — پایه ${gradeName(student.grade)}`,students:[]});groups.get(key).students.push(student);}
 if(!groups.size)return noData('کلاسی برای گزارش وجود ندارد');
 return `<div class="co-table-wrap"><table class="co-table"><thead><tr><th>کلاس</th><th>تعداد دانش‌آموزان</th><th>میانگین آزمون</th><th>میانگین پیشرفت</th><th>کل پومودورو</th></tr></thead><tbody>${[...groups.values()].map(g=>`<tr><td>${esc(g.name)}</td><td>${num(g.students.length)}</td><td>${percent(mean(g.students.map(s=>s.exam_average).filter(v=>v!=null)))}</td><td>${percent(mean(g.students.map(s=>s.progress).filter(v=>v!=null)))}</td><td>${num(sum(g.students,'pomodoros'))}</td></tr>`).join('')}</tbody></table></div>`;
}
function downloadReport(d){const cell=v=>`"${String(v??'').replace(/^[=+\-@\t\r]/,"'").replace(/"/g,'""')}"`;const rows=[['نام دانش‌آموز','پایه','کلاس','تعداد پومودورو','میانگین آزمون','پیشرفت','وضعیت'],...(d.students||[]).map(s=>[s.full_name,gradeName(s.grade),s.class_name,s.pomodoros,s.exam_average??'',s.progress??'',statusInfo[s.status]?.[0]||'بدون داده'])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`counselor-report-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('گزارش دانلود شد','ok');}

async function moreView(el,_p,me){setHead('بیشتر','همه امکانات پنل مشاور');el.innerHTML=`<div class="co-more-grid">${nav(me).filter(n=>n.path!=='/home').map(n=>`<a class="co-card" href="#${n.path}">${coIcon(n.icon,30)}<b>${n.label}</b>${n.badge?`<span class="co-badge red">${fa(n.badge)}</span>`:''}</a>`).join('')}<a class="co-card" href="#/announcements">${coIcon('bell',30)}<b>اطلاعیه‌ها</b></a><button type="button" class="co-card pwa-install" data-pwa-install><img src="/icons/icon-192.png" alt="" width="30" height="30"><b>نصب در موبایل</b></button></div>`;}
function assignmentsCard(list, individual=false){
 return card('تکالیف ارسالی به معلم', list?.length ? `<div class="stack" style="gap:8px">${list.map(x=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border:1px solid #e2e8f0;border-radius:10px"><div>${!individual?`<b><a href="#/students/${x.student_id}">${esc(x.student_name)}</a></b> <small class="muted">(${esc(x.class_name||gradeName(x.grade))})</small> · `:''}<b>${esc(x.title)}</b> <small class="muted">(${esc(x.subject)})</small>${x.note?`<div class="tiny muted">${esc(x.note)}</div>`:''}</div><span class="tiny">${jdate(x.submitted_at)}${x.late?' · <b style="color:#c62828">دیرکرد</b>':''}</span></div>`).join('')}</div>` : noData('تکلیفی ارسال نشده است'), 'exam');
}
function qbAttemptsCard(list, individual=false){
 return card('آزمون‌های کتاب و بانک سؤال', list?.length ? `<div class="stack" style="gap:8px">${list.map(x=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px;border:1px solid #e2e8f0;border-radius:10px"><div>${!individual?`<b><a href="#/students/${x.student_id}">${esc(x.student_name)}</a></b> · `:''}<b>${esc(x.title)}</b> <small class="muted">(${esc(x.book_title||'')})</small></div><strong>${percent(x.percent)}</strong></div>`).join('')}</div>` : noData('آزمونی ثبت نشده است'), 'trophy');
}
async function submissionsView(el,_p,me){
 setHead('گزارش‌های ارسالی به معلم و مشاور', sectionLabel(me), '<button class="btn sm ghost" id="coSubCsv">' + coIcon('download', 16) + ' خروجی گزارش</button>');
 const students=await api(`${END}/students`);let days=30,id='',subTab='all',lastData=null;
 const draw=async()=>{
  const d=await api(`${END}/student-submissions?days=${days}${id?'&student_id='+id:''}`);
  lastData=d;
  el.innerHTML=`<div class="co-study-page">${filterBar(students,id)}${tabs([['all','همه گزارش‌ها'],['study','گزارش مطالعه (مشاور)'],['assignments','تکالیف (معلم)'],['exams','آزمون‌های فصلی']],subTab,'co-sub-tabs')}${subTab==='all'||subTab==='study'?manualReportsCard(d.study_reports||[],false):''}${subTab==='all'||subTab==='assignments'?assignmentsCard(d.assignments||[],false):''}${subTab==='all'||subTab==='exams'?qbAttemptsCard(d.qb_exams||[],false):''}</div>`;
  $('#coStudent',el).onchange=async e=>{id=e.target.value;await draw();};
  on(el,'click','.co-sub-tabs [data-tab]',async(_e,b)=>{subTab=b.dataset.tab;await draw();});
 };
 await draw();
 $('#coSubCsv')?.addEventListener('click',()=>{
  const rows=[['نوع گزارش','نام دانش‌آموز','پایه','عنوان / درس','جزئیات / نتیجه','تاریخ']];
  for(const r of lastData?.study_reports||[]) rows.push(['مطالعه دستی',r.student_name,gradeName(r.grade),`${r.total_minutes} دقیقه`,(r.items||[]).map(i=>`${i.subject}:${i.minutes}د`).join(' | '),jdate(r.report_date)]);
  for(const a of lastData?.assignments||[]) rows.push(['تکلیف معلم',a.student_name,gradeName(a.grade),a.title,a.subject,jdate(a.submitted_at)]);
  for(const q of lastData?.qb_exams||[]) rows.push(['آزمون فصلی',q.student_name,gradeName(q.grade),q.title,`${q.percent ?? 0}%`,jdate(q.submitted_at)]);
  const cell=v=>`"${String(v??'').replace(/^[=+\-@\t\r]/,"'").replace(/"/g,'""')}"`;
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`section-submissions-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('خروجی گزارش آماده شد','ok');
 });
}

export const counselorViews = { dashboard, studentsView, profileView, studyView, examsView, plansView, sessionsView, reportsView, submissionsView };
async function insightsView(el) {
  setHead('دستیار تحلیل', 'تحلیل هوشمند فردی و کلاسی: در مسیر، نیاز به پیگیری، افت فاحش');
  const d = await api(`${END}/insights`);
  const students = d.students || [];
  const classes = d.classes || [];
  const counts = d.counts || {};
  const total = students.length || 1;
  const pct = (n) => Math.round((n / total) * 100);
  const colors = { decline: '#d64545', followup: '#d9912b', onTrack: '#1f8a5b' };
  const labels = { decline: 'افت فاحش', followup: 'نیاز به پیگیری', onTrack: 'در مسیر' };
  const tierOf = (t) => labels[t] || '—';
  const spark = (arr) => {
    if (!arr || !arr.length) return '<span class="ia-nodata">دادهٔ کافی نیست</span>';
    const w = 132, h = 40, n = arr.length;
    const pts = arr.map((v, i) => `${n === 1 ? w / 2 : (i * w) / (n - 1)},${h - (Math.max(0, Math.min(100, v)) / 100) * h}`).join(' ');
    return `<svg class="ia-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="روند آزمون‌های اخیر"><polyline points="${pts}" fill="none" stroke="#2f78c4" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${pts.split(' ').pop().split(',')[0]}" cy="${pts.split(' ').pop().split(',')[1]}" r="3" fill="#2f78c4"/></svg>`;
  };
  const donutStyle = `background:conic-gradient(${colors.onTrack} 0 ${pct(counts.onTrack || 0)}%, ${colors.followup} ${pct(counts.onTrack || 0)}% ${(pct(counts.onTrack || 0) + pct(counts.followup || 0))}%, ${colors.decline} ${(pct(counts.onTrack || 0) + pct(counts.followup || 0))}% 100%)`;
  let tier = '', cls = '', q = '';
  const render = () => {
    const list = students.filter((s) => (!tier || s.tier === tier) && (!cls || Number(s.class_id) === Number(cls)) && (!q || String(s.full_name).includes(q) || String(s.national_code || '').includes(q)));
    const badClasses = classes.filter((c) => c.tier === 'decline');
    const topClass = classes.filter((c) => c.tier === 'decline').slice(0, 3).map((c) => `${c.name} پایه ${fa(c.grade)}`).join('، ');
    const maxAvg = Math.max(1, ...classes.map((c) => c.avg || 0));
    const heroText = badClasses.length
      ? `${fa(counts.decline || 0)} دانش‌آموز در وضعیت افت فاحش و ${fa(counts.followup || 0)} نفر در صف پیگیری هستند. ${badClasses.length === 1 ? 'یک کلاس' : fa(badClasses.length) + ' کلاس'} وضعیت قرمز دارد${topClass ? ` (${topClass})` : ''}. پیشنهاد دستیار: شروع با کلاس‌های قرمز، یک جلسهٔ فردی برای هر دانش‌آموز افت‌فاحش، و اقدام سریع در سطح کلاس.`
      : (counts.followup ? `${fa(counts.followup || 0)} دانش‌آموز نیاز به پیگیری دارند؛ وضعیت عمومی کلاس‌ها پایدار است.` : 'همهٔ دانش‌آموزان در مسیر هستند؛ روند فعلی را حفظ کنید.');
    el.innerHTML = `<div class="ia-page">
      <section class="ia-hero">
        <div class="ia-hero-txt">
          <span class="ia-kicker">دستیار تحلیل مشاور</span>
          <h2>تصویر دقیق، تصمیم سریع</h2>
          <p>${esc(heroText)}</p>
          <div class="ia-hero-actions"><a class="ia-cta primary" href="#/databank">بانک دانش‌آموزان</a><a class="ia-cta" href="#/students">فهرست و پرونده‌ها</a><a class="ia-cta" href="#/report-cards">کارنامه‌ها</a></div>
        </div>
        <div class="ia-hero-chart">
          <div class="ia-donut" style="${donutStyle}"><div class="ia-donut-in"><b>${fa(total)}</b><small>دانش‌آموز</small></div></div>
          <div class="ia-legend">
            <span><i style="background:${colors.onTrack}"></i>در مسیر <b>${fa(counts.onTrack || 0)}</b></span>
            <span><i style="background:${colors.followup}"></i>نیاز به پیگیری <b>${fa(counts.followup || 0)}</b></span>
            <span><i style="background:${colors.decline}"></i>افت فاحش <b>${fa(counts.decline || 0)}</b></span>
          </div>
        </div>
      </section>

      <section class="ia-kpis">
        <button class="ia-kpi ${tier === 'onTrack' ? 'on' : ''}" data-tier="onTrack"><span>در مسیر</span><b>${fa(counts.onTrack || 0)}</b><small>${fa(pct(counts.onTrack || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi orange ${tier === 'followup' ? 'on' : ''}" data-tier="followup"><span>نیاز به پیگیری</span><b>${fa(counts.followup || 0)}</b><small>${fa(pct(counts.followup || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi red ${tier === 'decline' ? 'on' : ''}" data-tier="decline"><span>افت فاحش</span><b>${fa(counts.decline || 0)}</b><small>${fa(pct(counts.decline || 0))}٪ از دانش‌آموزان</small></button>
        <button class="ia-kpi blue ${tier === '' ? 'on' : ''}" data-tier=""><span>کل دانش‌آموزان</span><b>${fa(students.length)}</b><small>در ${fa(classes.length)} کلاس</small></button>
      </section>

      <div class="ia-grid">
        <section class="ia-panel">
          <header><h3>نقشهٔ کلاس‌ها</h3><span>میانگین و روند هر کلاس</span></header>
          <div class="ia-classbars">${classes.map((c) => `<button class="ia-classbar ${Number(cls) === Number(c.id) ? 'on' : ''}" data-cls="${c.id}"><span class="ia-cb-name">${esc(c.name)} <small>پایه ${fa(c.grade)}</small></span><span class="ia-cb-track"><i style="width:${Math.max(4, Math.round(((c.avg || 0) / maxAvg) * 100))}%;background:${colors[c.tier]}"></i></span><span class="ia-cb-val">${c.avg == null ? '—' : fa(c.avg) + '٪'}</span><span class="ia-cb-trend">${c.trend == null ? '' : (c.trend < 0 ? '↓ ' + fa(Math.abs(c.trend)) : c.trend > 0 ? '↑ ' + fa(c.trend) : '—')}</span><span class="ia-dot" style="background:${colors[c.tier]}"></span></button>`).join('') || empty('users', 'کلاسی برای تحلیل نیست')}</div>
        </section>
        <section class="ia-panel">
          <header><h3>خوانش دستیار</h3><span>چه چیزی بیشترین اثر را دارد؟</span></header>
          <ul class="ia-read">
            <li><b>${fa(badClasses.length)}</b> کلاس در وضعیت قرمز است${topClass ? `: ${esc(topClass)}` : ''}.</li>
            <li><b>${fa(classes.filter((c) => c.tier === 'followup').length)}</b> کلاس نیاز به پیگیری منظم دارد.</li>
            <li>بیشترین دلیل هشدار: ${esc(topReason(students))}.</li>
            <li>پیشنهاد: جلسهٔ کوتاه با دانش‌آموزان قرمز + برنامهٔ جبرانی درس‌های زیر میانگین.</li>
          </ul>
          <div class="ia-note">این تحلیل با مقایسهٔ روند خود دانش‌آموز، میانگین کلاس، حضور، مطالعه، برنامه و تکالیف ساخته می‌شود؛ سطح دانش‌آموزان با هم مقایسهٔ مطلق نمی‌شود.</div>
        </section>
      </div>

      <section class="ia-panel ia-explorer">
        <header><h3>دانش‌آموزان، دقیق و قابل اقدام</h3><span>${fa(list.length)} نفر در فیلتر فعلی</span></header>
        <div class="ia-filters">
          <input class="input" id="iaSearch" placeholder="جستجوی نام یا کد ملی…" value="${esc(q)}" aria-label="جستجو">
          <select class="input" id="iaCls" aria-label="کلاس"><option value="">همهٔ کلاس‌ها</option>${classes.map((c) => `<option value="${c.id}" ${Number(cls) === Number(c.id) ? 'selected' : ''}>${esc(c.name)} — پایه ${fa(c.grade)}</option>`).join('')}</select>
          <div class="ia-tabs"><button data-tier="" class="${tier === '' ? 'on' : ''}">همه</button><button data-tier="decline" class="${tier === 'decline' ? 'on' : ''}">افت فاحش</button><button data-tier="followup" class="${tier === 'followup' ? 'on' : ''}">نیاز به پیگیری</button><button data-tier="onTrack" class="${tier === 'onTrack' ? 'on' : ''}">در مسیر</button></div>
        </div>
        <div class="ia-cards">${list.slice(0, 80).map((s) => `<article class="ia-card ${s.tier}">
          <div class="ia-card-head"><a href="#/students/${s.id}">${avatar(s.avatar, 'sm')}<span><b>${esc(s.full_name)}</b><small>${esc(s.class_name || '')} · پایه ${fa(s.grade)}</small></span></a>${tierBadge(s.tier)}</div>
          <div class="ia-card-chart">${spark(s.series)}<div class="ia-chart-meta"><span>میانگین <b>${s.avg == null ? '—' : fa(s.avg) + '٪'}</b></span><span>کلاس <b>${s.class_avg == null ? '—' : fa(s.class_avg) + '٪'}</b></span><span>روند <b>${s.trend == null ? '—' : (s.trend < 0 ? '↓ ' : s.trend > 0 ? '↑ ' : '') + fa(Math.abs(s.trend))}</b></span></div></div>
          <p class="ia-narr">${esc(s.narrative || '')}</p>
          <div class="ia-metrics"><span>حضور ${s.attendance_rate == null ? '—' : fa(s.attendance_rate) + '٪'}</span><span>مطالعه ${fa(s.study_min)} دقیقه</span><span>${s.plan_active ? 'برنامه دارد' : 'بدون برنامه'}</span><span>تحویل تکلیف ${s.submission_rate == null ? '—' : fa(s.submission_rate) + '٪'}</span></div>
          <div class="ia-actions">${(s.suggestions || []).map((x) => `<span>${esc(x)}</span>`).join('')}<a class="ia-open" href="#/students/${s.id}">پرونده و اقدام ←</a></div>
        </article>`).join('') || empty('search', 'در این فیلتر دانش‌آموزی نیست')}</div>
      </section>
    </div>`;
    $('#iaSearch', el).oninput = (e) => { q = e.target.value.trim(); render(); };
    $('#iaCls', el).onchange = (e) => { cls = e.target.value; render(); };
    on(el, 'click', '[data-tier]', (_e, b) => { tier = b.dataset.tier; render(); });
    on(el, 'click', '[data-cls]', (_e, b) => { cls = Number(b.dataset.cls); render(); });
  };
  const topReason = (arr) => {
    const map = {};
    for (const s of arr) for (const r of s.reasons || []) { const k = r.replace(/[0-9۰-۹]+/g, '…'); map[k] = (map[k] || 0) + 1; }
    const best = Object.entries(map).sort((a, b) => b[1] - a[1])[0];
    return best ? `${best[0]} (${fa(best[1])} نفر)` : 'دادهٔ کافی نیست';
  };
  render();
}

async function counselorOnlineView(el) {
  setHead('جلسهٔ آنلاین', 'ساخت اتاق جلسه، لینک ورود و پایان جلسه', `<button class="btn sm green" id="coNewOnline">${coIcon('video',18)} شروع جلسهٔ آنلاین</button>`);
  const d = await api(`${END}/online-sessions`);
  const classes = d.classes || [];
  const stList = await api(`${END}/students`).catch(()=>[]);
  const draw = (list) => {
    el.innerHTML = list.length ? `<div class="co-page"><div class="co-card"><div class="co-card-title">${coIcon('video',22)}<span>جلسه‌های آنلاین</span><small class="co-muted">${fa(list.length)} جلسه</small></div><div class="co-student-list">${list.map((x) => {
      const start = Date.parse(x.starts_at), end = start + (Number(x.duration_min) || 60) * 60e3;
      const live = !x.ended_at && Date.now() >= start - 10 * 60e3 && Date.now() <= end;
      return `<div class="co-card tight" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div class="grow"><b>${esc(x.title)}</b> ${x.ended_at ? '<span class="badge gray">پایان‌یافته</span>' : live ? '<span class="badge green">زنده</span>' : '<span class="badge">پیش‌رو</span>'}<div class="tiny co-muted">${gradeName(x.grade)} ${esc(x.class_name || '')} · ${jdate(x.starts_at)} ساعت ${jtime(x.starts_at)} · ${fa(x.duration_min)} دقیقه · ${fa(x.attendees || 0)} حاضر${x.online_now ? ` (${fa(x.online_now)} آنلاین)` : ''}</div></div><div class="row wrap" style="gap:6px"><a class="btn sm ${live ? 'primary' : 'ghost'}" href="${esc(x.room_url)}" target="_blank" rel="noopener">${coIcon('video',14)} ورود به اتاق</a><button class="btn sm ghost" type="button" data-copy="${esc(x.room_url)}">کپی لینک</button>${x.ended_at ? '' : `<button class="btn sm soft" type="button" data-end="${x.id}">پایان جلسه</button>`}<button class="btn sm ghost" type="button" data-del-online="${x.id}" title="حذف جلسه">${coIcon('trash',14)}</button></div></div>`;
    }).join('')}</div></div></div>` : `<div class="co-page"><div class="co-card">${noData('هنوز جلسهٔ آنلاینی نساخته‌اید. با دکمهٔ «شروع جلسهٔ آنلاین» یک اتاق بسازید.')}</div></div>`;
  };
  draw(d.sessions || []);
  $('#coNewOnline').onclick = () => {
    if (!classes.length) return toast('کلاسی در محدودهٔ شما تعریف نشده است', 'err');
    modal({
      title: 'شروع جلسهٔ آنلاین',
      body: `<form class="stack" id="coOnForm"><div class="field"><label>کلاس</label><select class="input" name="class_id">${classes.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label>مخاطب فردی (اختیاری)</label><select class="input" name="student_id"><option value="">— کلاس بالا —</option>${stList.map(s2=>`<option value="${s2.id}">${esc(s2.full_name)}</option>`).join('')}</select></div><div class="field"><label>عنوان جلسه</label><input class="input" name="title" placeholder="مثلاً: جلسهٔ رفع اشکال ریاضی" maxlength="120"></div><div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" name="duration_min" value="60" min="10" max="240"></div></form>`,
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, { label: 'ساخت اتاق و شروع', primary: true, onClick: async (m) => {
        const f = formData($('#coOnForm', m));
        const sid = Number(f.student_id);
        const r = await post(`${END}/online-sessions`, { class_id: Number(f.class_id), title: f.title, duration_min: Number(f.duration_min), starts_at: new Date().toISOString(), ...(sid ? { student_ids: [sid] } : {}) });
        toast(`اتاق جلسه «${r.class_name}» ساخته شد؛ لینک را برای دانش‌آموزان بفرستید`, 'ok');
        const nd = await api(`${END}/online-sessions`);
        draw(nd.sessions || []);
        return true;
      } }],
    });
  };
  on(el, 'click', '[data-copy]', async (_e, b) => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('لینک کپی شد', 'ok'); } catch { toast('کپی نشد', 'err'); } });
  on(el, 'click', '[data-end]', async (_e, b) => { if (!(await confirmBox('این جلسه پایان یابد؟', 'پایان جلسه'))) return; busy(b, async () => { await post(`${END}/online-sessions/${b.dataset.end}/end`); toast('جلسه پایان یافت', 'ok'); const nd = await api(`${END}/online-sessions`); draw(nd.sessions || []); }); });
  on(el, 'click', '[data-del-online]', async (_e, b) => { if (!(await confirmBox('این جلسه حذف شود؟', 'حذف'))) return; busy(b, async () => { await del(`${END}/online-sessions/${b.dataset.delOnline}`); toast('حذف شد', 'ok'); const nd = await api(`${END}/online-sessions`); draw(nd.sessions || []); }); });
}

const counselorDatabank = makeStudentDbView({ base: '/api/counselor', title: 'بانک دانش‌آموزان', subtitle: 'جست‌وجو و فیلتر کامل دانش‌آموزان محدودهٔ نظارت' });

export const routes = [
 {path:'/home',view:dashboard}, {path:'/students',view:studentsView}, {path:'/databank',view:counselorDatabank}, {path:'/insights',view:insightsView}, {path:'/students/:id',view:profileView},
 {path:'/submissions',view:submissionsView}, {path:'/study',view:studyView}, {path:'/exams',view:examsView}, {path:'/plans',view:plansView}, {path:'/exam-builder',view:examBuilderView}, {path:'/assignments',view:counselorAssignments},
 {path:'/sessions',view:sessionsView}, {path:'/search',view:counselorSearch}, {path:'/announcements',view:counselorAnnounce}, {path:'/excuses',view:counselorExcuses}, {path:'/attendance',view:(el,params)=>teacherAttendance(el,params,{counselor:true})}, {path:'/attendance/:id',view:(el,params)=>teacherAttendance(el,params,{counselor:true})}, {path:'/calendar',view:counselorCalendar}, {path:'/report-cards',view:reportCardsView}, {path:'/reports',view:reportsView}, {path:'/progress',view:(el,p,me)=>reportsView(el,p,me,true)},
 {path:'/online',view:counselorOnlineView}, {path:'/notes',view:renderStaffNotes}, {path:'/messages',view:messagesView}, {path:'/messages/:id',view:messagesView}, {path:'/account',view:accountView}, {path:'/announcements',view:announcementsView}, {path:'/more',view:moreView}, {path:'/room/:id',view:classroomRoomView},
];
