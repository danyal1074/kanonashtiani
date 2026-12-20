// پنل معلم
import { teacherTimetable } from './timetable.js';
import { textbooksView, textbookView } from './textbooks.js';
import { exerciseView, attemptView, quizView, papersView, paperView } from './textbook-exercises.js';
import * as L from './legacy.js';
import { examBuilderView } from './exam-builder.js';
import { classSplitView } from './class-split.js';
import { api, post, put, del, esc, fa, num, pct, $, $$, on, toast, busy, modal, confirmBox, setHead, avatar, progress, ring, empty, cdHtml, jdate, jtime, jshort,
  timeAgo, subjIcon, gradeName, dateField, readDate, tehranIso, fileToData, barChart, lineChart, WEEKDAYS, addDays, formData, state, en, icon, kpiCard, nameAvatar, JMONTHS, jparts, printOverlay } from './core.js';
import { messagesView, announcementsView, accountView } from './common.js';
import { progressReportHtml } from './progress-ui.js';
import { openScanner, printSheet, MAX_Q } from './omr.js';
import * as UI from './teacher-ui.js?v=20261220f';
import { lookModules } from './look.js';
import { questionBankView, qbBookDetailView } from './qb-teacher.js';
import { counselorViews } from './counselor.js';
import { makeStudentDbView } from './student-db-ui.js';
import { teacherInsightsView } from './teacher-insights.js';

export const { nav, bottomNav } = UI;

let classesCache = null;
const myClasses = async () => (classesCache ??= (await api('/api/teacher/overview')).classes);
const clsLabel = (c) => `${gradeName(c.grade)} ${c.name}`;
const filterBar = (classes, q = {}) => `<div class="row wrap" style="margin-bottom:16px"><select class="input" id="fGrade" style="width:auto"><option value="">همه پایه‌ها</option>${[...new Set(classes.map((c) => c.grade))].map((g) => `<option value="${g}" ${Number(q.grade) === g ? 'selected' : ''}>پایه ${gradeName(g)}</option>`).join('')}</select>
  <select class="input" id="fClass" style="width:auto"><option value="">همه کلاس‌ها</option>${classes.filter((c) => !q.grade || c.grade === Number(q.grade)).map((c) => `<option value="${c.id}" ${Number(q.class_id) === c.id ? 'selected' : ''}>کلاس ${clsLabel(c)}</option>`).join('')}</select></div>`;
const bindFilter = (el, q, redraw) => {
  $('#fGrade', el).onchange = (e) => { q.grade = e.target.value; q.class_id = ''; redraw(); };
  $('#fClass', el).onchange = (e) => { q.class_id = e.target.value; redraw(); };
};
const qs = (q) => new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();

// ================= تکالیف =================
const tReviewBadge = (st) => st === 'approved'
  ? '<span class="badge green">تأیید شده</span>'
  : st === 'needs_revision'
    ? '<span class="badge orange">نیاز به اصلاح</span>'
    : '<span class="badge">در انتظار بررسی</span>';
const isImgFile = (p) => /\.(png|jpe?g|webp|gif|avif)$/i.test(p || '');

async function assignments(el) {
  const classes = await myClasses();
  const q = {};
  const cm = /[?&]class=(\d+)/.exec(location.hash); if (cm) q.class_id = cm[1];
  setHead('تکالیف', 'ساخت تکلیف، بررسی فایل‌های ارسالی و تأیید آن‌ها', '<a class="btn ghost sm" href="#/assignments/report"> گزارش تکالیف</a> <button class="btn sm" id="newAsg"> تکلیف جدید</button>');
  const draw = async () => {
    const [list, hw] = await Promise.all([
      api(`/api/teacher/assignments?${qs(q)}`),
      api('/api/teacher/homework-uploads').catch(() => ({ rows: [], pendingCount: 0 })),
    ]);
    const hwSection = `<div class="card" style="margin-top:18px" id="teacherHwSection">
      <div class="row wrap between" style="margin-bottom:10px"><div class="card-title" style="margin:0">${icon('image', { size: 18 })} فایل‌ها و عکس‌های ارسالی دانش‌آموزان ${hw.pendingCount ? `<span class="badge orange">${fa(hw.pendingCount)} در انتظار بررسی</span>` : ''}</div></div>
      ${hw.rows.length ? `<div class="stack">${hw.rows.map((u) => `
        <div style="background:var(--bg);border-radius:12px;padding:12px" data-hw-row="${u.id}">
          <div class="row wrap between"><div><b>${esc(u.student_name)}</b> • <span class="small muted">${u.class_name ? `کلاس ${gradeName(u.grade)} ${esc(u.class_name)}` : ''}</span><div class="small" style="margin-top:2px"><b>${esc(u.title)}</b>${u.subject ? ` (${esc(u.subject)})` : ''} • <span class="tiny muted">${jshort(u.created_at)} ${jtime(u.created_at)}</span></div></div><span data-hw-badge>${tReviewBadge(u.review_status)}</span></div>
          ${u.note ? `<div class="small" style="margin-top:6px">یادداشت دانش‌آموز: «${esc(u.note)}»</div>` : ''}
          <div class="row wrap" style="margin-top:8px;align-items:center">
            <a class="btn ghost sm" href="/uploads/${esc(u.file_path)}" target="_blank">${icon('file-text', { size: 15 })} ${esc(u.file_name || 'مشاهده فایل')}</a>
            ${isImgFile(u.file_path) ? `<a href="/uploads/${esc(u.file_path)}" target="_blank"><img src="/uploads/${esc(u.file_path)}" alt="${esc(u.file_name || 'تکلیف')}" style="max-height:96px;border-radius:8px;border:1px solid var(--line)"></a>` : ''}
          </div>
          <div class="row wrap" style="margin-top:10px;gap:8px">
            <input class="input grow" style="min-width:180px" data-hw-comment="${u.id}" placeholder="نظر یا بازخورد معلم (اختیاری)..." value="${esc(u.teacher_comment || '')}">
            <button class="btn sm" data-hw-review="${u.id}" data-st="approved">${icon('check', { size: 15 })} تأیید</button>
            <button class="btn soft sm" data-hw-review="${u.id}" data-st="needs_revision">نیاز به اصلاح</button>
          </div>
        </div>`).join('')}</div>` : empty('inbox', 'هنوز فایل تکلیف مستقیمی توسط دانش‌آموزان ارسال نشده است')}
    </div>`;

    el.innerHTML = filterBar(classes, q) + `<div class="grid c2">${list.map((a) => {
      const rate = a.total ? Math.round((a.submitted / a.total) * 100) : 0;
      return `<div class="card"><div class="row" style="align-items:flex-start"><div class="avatar" style="background:var(--orange-soft)">${subjIcon(a.subject)}</div><div class="grow"><b>${esc(a.title)}</b>
        <div class="tiny muted">کلاس ${gradeName(a.grade)} ${esc(a.class_name)} • ${esc(a.subject || '')} • ${icon('star', { size: 16 })} ${fa(a.reward_points)} امتیاز</div></div>${cdHtml(a.deadline)}</div>
        <div style="margin:12px 0 6px" class="row between small"><span>ارسال: <b>${fa(a.submitted)}</b> از ${fa(a.total)} ${a.late ? `<span class="badge orange">${fa(a.late)} با تأخیر</span>` : ''}</span><b>${pct(rate)}</b></div>${progress(rate, rate > 75 ? 'green' : rate > 40 ? 'orange' : '')}
        <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost sm" data-del="${a.id}" aria-label="حذف تکلیف" title="حذف تکلیف">${icon('trash', { size: 16 })}</button><button class="btn sm ghost" data-edit-asg="${a.id}" title="ویرایش/تمدید">${icon('edit', { size: 16 })}</button><button class="btn sm soft" data-remind-asg="${a.id}" title="یادآوری پیامکی برای ارسال‌نشده‌ها">${icon('message', { size: 16 })}</button><button class="btn soft sm" data-view="${a.id}">مشاهده و بررسی ارسال‌ها</button></div></div>`;
    }).join('') || `<div class="card">${empty('inbox', 'تکلیفی وجود ندارد')}</div>`}</div>${hwSection}`;
    bindFilter(el, q, draw);
  };
  await draw();
  on(el, 'click', '[data-hw-review]', async (e, b) => {
    const id = b.dataset.hwReview;
    const status = b.dataset.st;
    const comment = el.querySelector(`[data-hw-comment="${id}"]`)?.value.trim() || '';
    await busy(b, async () => {
      await post(`/api/teacher/homework-uploads/${id}/review`, { review_status: status, teacher_comment: comment });
      toast(status === 'approved' ? 'تکلیف تأیید شد' : 'وضعیت «نیاز به اصلاح» ثبت شد', 'ok');
      draw();
    });
  });
  on(el, 'click', '[data-view]', async (e, b) => {
    const a = await api(`/api/teacher/assignments/${b.dataset.view}`);
    modal({
      title: `${icon('inbox', { size: 16 })} ${esc(a.title)}`, wide: true,
      body: `<div class="small muted" style="margin-bottom:10px">کلاس ${gradeName(a.grade)} ${esc(a.class_name)} • مهلت ${jdate(a.deadline)} ${jtime(a.deadline)}</div>
      ${a.attachment_url ? `<div class="card flat" style="margin-bottom:10px;padding:10px"><div class="row between wrap" style="gap:8px"><b class="small">پیوست تکلیف:</b><a class="btn sm soft" href="${esc(a.attachment_url)}" target="_blank" rel="noopener">${icon('file-text', { size: 15 })} ${esc(a.attachment_name || 'دانلود پیوست')}</a></div></div>` : ''}<div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>وضعیت ارسال</th><th>فایل و یادداشت</th><th>بررسی و تأیید معلم</th></tr></thead><tbody>
      ${a.students.map((s) => `<tr data-sub-row="${s.sub_id || ''}"><td><b>${esc(s.full_name)}</b><div class="tiny muted">${s.submitted_at ? `${jshort(s.submitted_at)} ${jtime(s.submitted_at)}` : '—'}</div></td><td>${s.submitted_at ? (s.late ? '<span class="badge orange">با تأخیر</span>' : '<span class="badge green">به‌موقع</span>') : '<span class="badge red">ارسال نشده</span>'}<div style="margin-top:4px" data-sub-badge>${s.sub_id ? tReviewBadge(s.review_status) : ''}</div></td>
      <td class="small">${(() => {
        const files = Array.isArray(s.files) && s.files.length ? s.files : (s.file_path ? [{ file_path: s.file_path, file_name: s.file_name || 'فایل', note: '' }] : []);
        const noteHtml = s.note ? `<div style="margin-bottom:6px">«${esc(s.note)}»</div>` : '';
        if (!files.length) return noteHtml || '—';
        const gallery = `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">${files.map((f, idx) => `
          <div style="background:#f8fafc;border:1px solid var(--line);border-radius:10px;padding:6px;max-width:165px;display:flex;flex-direction:column;gap:4px">
            ${isImgFile(f.file_path) ? `<a href="/uploads/${esc(f.file_path)}" target="_blank" title="مشاهده تصویر کامل"><img src="/uploads/${esc(f.file_path)}" alt="${esc(f.file_name || 'تکلیف')}" style="width:148px;height:94px;object-fit:cover;border-radius:7px;border:1px solid var(--line);display:block"></a>` : ''}
            <a href="/uploads/${esc(f.file_path)}" target="_blank" class="tiny" style="word-break:break-all;display:flex;align-items:center;gap:4px">${icon('file-text', { size: 13 })}<span>${files.length > 1 ? `<b>فایل ${fa(idx + 1)}:</b> ` : ''}${esc(f.file_name || 'مشاهده فایل')}</span></a>
            ${f.note ? `<div class="tiny" style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;color:#334155;line-height:1.5">«${esc(f.note)}»</div>` : ''}
          </div>
        `).join('')}</div>`;
        return noteHtml + gallery;
      })()}</td>
      <td>${s.sub_id ? `<div class="stack" style="gap:6px;min-width:190px"><input class="input" style="padding:6px 8px;font-size:12px" data-sub-comment="${s.sub_id}" placeholder="نظر معلم..." value="${esc(s.teacher_comment || '')}"><div class="row" style="gap:6px"><button class="btn sm" data-sub-review="${s.sub_id}" data-st="approved">تأیید</button><button class="btn soft sm" data-sub-review="${s.sub_id}" data-st="needs_revision">اصلاح</button></div></div>` : '—'}</td></tr>`).join('')}</tbody></table></div>`,
      onOpen: (m) => {
        on(m, 'click', '[data-sub-review]', async (_ev, btn) => {
          const sid = btn.dataset.subReview;
          const status = btn.dataset.st;
          const comment = m.querySelector(`[data-sub-comment="${sid}"]`)?.value.trim() || '';
          await busy(btn, async () => {
            await post(`/api/teacher/submissions/${sid}/review`, { review_status: status, teacher_comment: comment });
            const row = m.querySelector(`[data-sub-row="${sid}"]`);
            if (row) row.querySelector('[data-sub-badge]').innerHTML = tReviewBadge(status);
            toast(status === 'approved' ? 'تکلیف دانش‌آموز تأیید شد' : 'نیاز به اصلاح ثبت شد', 'ok');
          });
        });
      },
    });
  });
  on(el, 'click', '[data-edit-asg]', async (e, b) => {
    e.stopPropagation();
    const a = await api('/api/teacher/assignments/' + b.dataset.editAsg);
    let attachment = null;
    modal({
      title: 'ویرایش تکلیف', wide: true,
      body: `<form class="stack" id="asgEdit"><div class="field"><label>عنوان</label><input class="input" name="title" value="${esc(a.title)}" required></div>
        <div class="field"><label>توضیحات</label><textarea class="input" name="description">${esc(a.description || '')}</textarea></div>
        <div class="form-grid"><div class="field"><label>امتیاز</label><input class="input ltr" type="number" name="reward_points" value="${a.reward_points}" min="0" max="50"></div>
        <div class="field"><label>مهلت (شمسی)</label>${dateField('asgDl', jparts(a.deadline).join('/'), { minYear: 1404, maxYear: 1406 })}</div>
        <div class="field"><label>ساعت مهلت</label><input class="input ltr" type="time" name="time" value="${jtime(a.deadline)}"></div></div>
        <div class="field"><label>پیوست جدید (اختیاری)</label><input class="input" type="file" id="asgEditFile"><div class="tiny muted" id="asgEditFileN">${a.attachment_name ? 'پیوست فعلی: ' + esc(a.attachment_name) : ''}</div></div></form>`,
      onOpen: (m) => on(m, 'change', '#asgEditFile', async (_e, inp) => {
        const file = inp.files?.[0]; if (!file) { attachment = null; return; }
        try { attachment = await fileToData(file, 20); $('#asgEditFileN', m).textContent = 'انتخاب شد: ' + attachment.name; } catch (err) { toast(err.message, 'err'); inp.value = ''; }
      }),
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
        label: 'ذخیرهٔ تغییرات', primary: true, onClick: async (m) => {
          const f2 = formData($('#asgEdit', m));
          const day = readDate(m, 'asgDl');
          if (!day) { toast('تاریخ مهلت را کامل کنید', 'err'); return false; }
          await put('/api/teacher/assignments/' + a.id, { title: f2.title, description: f2.description, reward_points: f2.reward_points, deadline: tehranIso(day, f2.time), file: attachment?.data, file_name: attachment?.name });
          toast('تکلیف ویرایش شد', 'ok'); draw(); return true;
        },
      }],
    });
  });
  on(el, 'click', '[data-remind-asg]', async (e, b) => {
    e.stopPropagation();
    const pre = await post('/api/teacher/assignments/' + b.dataset.remindAsg + '/remind', {});
    if (!pre.audience) { toast('همه ارسال کرده‌اند یا شماره‌ای ثبت نشده است', 'err'); return; }
    if (!(await confirmBox(`برای ${fa(pre.audience)} دانش‌آموز که ارسال نکرده‌اند پیامک یادآوری برود؟${pre.simulated ? ' (شبیه‌سازی)' : ''}`, 'ارسال پیامک'))) return;
    busy(b, async () => {
      const r = await post('/api/teacher/assignments/' + b.dataset.remindAsg + '/remind', { confirm_send: true });
      toast(`پیامک: ${fa(r.sent)} ارسال${r.failed ? `، ${fa(r.failed)} ناموفق` : ''}${r.simulated ? ' (شبیه‌سازی)' : ''}`, 'ok');
    });
  });
  on(el, 'click', '[data-del]', async (e, b) => { if (await confirmBox('این تکلیف و امتیازهای مرتبط حذف شود؟', 'حذف')) busy(b, async () => { await del(`/api/teacher/assignments/${b.dataset.del}`); toast('حذف شد', 'ok'); draw(); }); });
  $('#newAsg').onclick = () => {
    let attachment = null;
    const grades = [...new Set(classes.map((c) => c.grade))];
    const subjects = [...new Set(classes.flatMap((c) => c.subjects.split('، ')))];
    modal({
      title: ' تکلیف جدید', wide: true,
      body: `<form class="stack" id="asgForm"><div class="form-grid"><div class="field"><label>پایه</label><select class="input" name="grade" id="aGrade">${grades.map((g) => `<option value="${g}">${gradeName(g)}</option>`).join('')}</select></div>
        <div class="field"><label>درس</label><select class="input" name="subject">${subjects.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
        <div class="field"><label>امتیاز تشویقی ارسال به‌موقع</label><input class="input" type="number" name="reward_points" value="5" min="0" max="50"></div></div>
        <div class="field"><label>کلاس‌ها</label><div class="chips" id="aClasses"></div></div>
        <div class="field"><label>عنوان تکلیف</label><input class="input" name="title" required placeholder="مثلاً: حل تمرین‌های صفحه ۳۲"></div>
        <div class="field"><label>توضیحات</label><textarea class="input" name="description"></textarea></div>
        <div class="field"><label>پیوست فایل (اختیاری — PDF، Word، تصویر یا ZIP تا ۲۰ مگابایت)</label><input class="input" type="file" id="aFile" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.zip,.txt"><div class="tiny muted" id="aFileName"></div></div>
        <div class="form-grid"><div class="field"><label>تاریخ مهلت</label>${dateField('deadline', addDays(state.me.today, 3), { minYear: 1404, maxYear: 1406 })}</div><div class="field"><label>ساعت مهلت</label><input class="input ltr" type="time" name="time" value="22:00"></div></div></form>`,
      onOpen: (m) => {
        const drawCls = () => { const g = Number($('#aGrade', m).value); $('#aClasses', m).innerHTML = classes.filter((c) => c.grade === g).map((c, i) => `<label class="chip ${i ? '' : 'on'}"><input type="checkbox" value="${c.id}" ${i ? '' : 'checked'} hidden> کلاس ${esc(c.name)}</label>`).join(''); };
        drawCls();
        $('#aGrade', m).onchange = drawCls;
        on(m, 'change', '#aClasses input', (e, inp) => inp.parentElement.classList.toggle('on', inp.checked));
        on(m, 'change', '#aFile', async (e, inp) => {
          const file = inp.files?.[0];
          if (!file) { attachment = null; $('#aFileName', m).textContent = ''; return; }
          try {
            attachment = await fileToData(file, 20);
            $('#aFileName', m).textContent = `انتخاب شد: ${attachment.name}`;
          } catch (err) { attachment = null; inp.value = ''; $('#aFileName', m).textContent = ''; toast(err.message, 'err'); }
        });
      },
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
        label: ' انتشار تکلیف', onClick: async (m) => {
          const f = formData($('#asgForm', m));
          const day = readDate(m, 'deadline');
          if (!day) throw new Error('تاریخ مهلت را کامل کنید');
          const class_ids = $$('#aClasses input:checked', m).map((i) => Number(i.value));
          const r = await post('/api/teacher/assignments', { ...f, class_ids, deadline: tehranIso(day, f.time), file: attachment?.data, file_name: attachment?.name });
          toast(`تکلیف برای ${fa(r.count)} کلاس منتشر شد`, 'ok'); draw();
        },
      }],
    });
  };
  if (/[?&]new=1/.test(location.hash)) $('#newAsg').click();
}

async function asgReport(el) {
  const classes = await myClasses();
  const q = {};
  setHead('گزارش تکالیف', 'آمار کلی ارسال به تفکیک کلاس و دانش‌آموز', '<a class="btn ghost sm" href="#/assignments">→ تکالیف</a>');
  const draw = async () => {
    const d = await api(`/api/teacher/assignments-report?${qs(q)}`);
    const tot = d.classes.reduce((a, c) => ({ e: a.e + c.expected, o: a.o + c.onTime, l: a.l + c.late, m: a.m + c.missing }), { e: 0, o: 0, l: 0, m: 0 });
    el.innerHTML = filterBar(classes, q) + `<div class="grid c4">${kpiCard('clipboard', '', fa(tot.e), 'ارسال مورد انتظار')}${kpiCard('check-circle', 'green', fa(tot.o), 'ارسال به‌موقع')}${kpiCard('clock', 'sun', fa(tot.l), 'ارسال با تأخیر')}${kpiCard('x', 'red', fa(tot.m), 'ارسال‌نشده', 'مهلت گذشته')}</div>
      <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('chart', { size: 18 })}</span>وضعیت ارسال به تفکیک کلاس</div>${barChart(d.classes.map((c) => ({ label: clsLabel(c), values: [c.onTime, c.late, c.missing] })), [{ name: 'به‌موقع', color: '#0E9157' }, { name: 'با تأخیر', color: '#F2B33D' }, { name: 'ارسال‌نشده', color: '#D8262F' }], { stacked: true, height: 240, fmt: (v) => fa(Math.round(v)) })}</div>
      <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('users', { size: 18 })}</span>دانش‌آموزان</div><div class="table-wrap" style="max-height:520px"><table class="table"><thead><tr><th>دانش‌آموز</th><th>کلاس</th><th>به‌موقع</th><th>با تأخیر</th><th>کل تکالیف</th><th style="min-width:140px">درصد ارسال</th></tr></thead><tbody>
      ${d.students.sort((a, b) => a.rate - b.rate).map((s) => `<tr class="click" onclick="location.hash='#/students/${s.id}'"><td>${esc(s.full_name)}</td><td>${gradeName(s.grade)} ${esc(s.class_name)}</td><td class="pos">${fa(s.on_time)}</td><td style="color:#c2410c">${fa(s.late)}</td><td>${fa(s.total)}</td><td><div class="row">${progress(s.rate, s.rate > 75 ? 'green sm' : 'orange sm')}<b class="small">${pct(s.rate)}</b></div></td></tr>`).join('')}</tbody></table></div></div>`;
    bindFilter(el, q, draw);
  };
  draw();
}

// ================= آزمون‌ها =================
async function exams(el) {
  const classes = await myClasses();
  setHead('آزمون‌ها', 'آزمون آنلاین با تصحیح خودکار یا آزمون کاغذی با اسکن پاسخ‌برگ', `<div class="row" style="gap:6px"><a class="btn sm" href="#/hoosh-studio" style="background:linear-gradient(135deg,#eef2ff,#e0e7ff);color:#3730a3;border:1px solid #c7d2fe">${icon('sparkles', { size: 15 })} استودیوی هوش کمپلکس</a><a class="btn sm" id="newExam" href="#/exams/new">+ آزمون جدید</a></div>`);
  const list = await api('/api/teacher/exams');
  el.innerHTML = `<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>عنوان</th><th>نوع</th><th>پایه/کلاس</th><th>سؤال</th><th>شرکت‌کننده</th><th>میانگین</th><th>تاریخ</th></tr></thead><tbody>
    ${list.map((e) => `<tr class="click" data-href="#/exams/${e.id}"><td class="bold">${subjIcon(e.subject)} ${esc(e.title)}</td><td><span class="badge ${e.kind === 'online' ? 'blue' : 'orange'}">${e.kind === 'online' ? ' آنلاین' : ' کاغذی'}</span></td>
    <td>${gradeName(e.grade)}${e.class_name ? ` - ${esc(e.class_name)}` : ' (همه کلاس‌ها)'}</td><td>${fa(e.qcount)}</td><td>${fa(e.results)}</td><td>${e.avg == null ? '—' : pct(e.avg)}</td><td class="tiny">${jdate(e.created_at)}</td></tr>`).join('') || `<tr><td colspan="7">${empty('file-check', 'هنوز آزمونی نساخته‌اید')}</td></tr>`}</tbody></table></div></div>`;
  on(el, 'click', 'tr[data-href]', (e, tr) => { location.hash = tr.dataset.href; });
}

function examEditor(classes) {
  const grades = [...new Set(classes.map((c) => c.grade))];
  const subjects = [...new Set(classes.flatMap((c) => String(c.subjects || '').split('،').map((t) => t.trim())).filter(Boolean))];
  if (!subjects.length) subjects.push('ریاضی', 'علوم', 'هوش و استعداد');
  let kind = 'online';
  let questions = [{ text: '', options: ['', '', '', ''], answer: 0 }];
  let keyCount = 10, key = Array(10).fill(null);
  modal({
    title: ' ساخت آزمون', wide: true,
    body: `<div class="seg" style="margin-bottom:14px"><button class="on" data-kind="online"> آزمون آنلاین (تستی)</button><button data-kind="pdf">${icon('file-text', { size: 16 })} آزمون PDF + کلید</button><button data-kind="paper">${icon('printer', { size: 16 })} آزمون کاغذی + کلید</button></div>
      <form id="exForm" class="form-grid"><div class="field"><label>عنوان آزمون</label><input class="input" name="title" required placeholder="مثلاً آزمون فصل دوم"></div>
      <div class="field"><label>درس</label><select class="input" name="subject" id="exSubj">${subjects.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
      <div class="field"><label>پایه</label><select class="input" name="grade" id="exGrade">${grades.map((g) => `<option value="${g}">${gradeName(g)}</option>`).join('')}</select></div>
      <div class="field"><label>کلاس</label><select class="input" name="class_id" id="exClass"></select></div>
      <div class="field" id="durField"><label>مدت (دقیقه)</label><input class="input" type="number" name="duration_min" value="15" min="1" max="180"></div>
      <div class="field" id="stField"><label>شروع آزمون (شمسی، اختیاری)</label>${dateField('exSt', null, { minYear: 1404, maxYear: 1406 })}</div>
      <div class="field" id="stTimeField"><label>ساعت شروع</label><input class="input ltr" type="time" name="st_time" value="08:00"></div>
      <div class="field" id="dlField"><label>تاریخ مهلت (شمسی، اختیاری)</label>${dateField('exDl', null, { minYear: 1404, maxYear: 1406 })}</div>
      <div class="field" id="dlTimeField"><label>ساعت مهلت</label><input class="input ltr" type="time" name="dl_time" value="23:59"></div>
      <label class="row small" id="shufField" style="gap:6px;grid-column:1/-1;cursor:pointer"><input type="checkbox" name="shuffle_questions" value="1"> تصادفی‌سازی ترتیب سؤالات برای هر دانش‌آموز (ضد تقلب)</label></form>
      <div id="aiGenBox" class="card flat" style="margin-top:12px;padding:12px;border:1px solid #bfdbfe;background:#eff6ff">
        <div class="row wrap" style="gap:8px;align-items:flex-end">
          <div class="field grow" style="min-width:160px"><label class="tiny bold">${icon('sparkles', { size: 14 })} طرح سؤال با هوش مصنوعی (بر اساس درس شما)</label><input class="input" id="aiTopic" placeholder="مبحث دلخواه (مثلاً: کسرها، هوش کلامی، انرژی...)"></div>
          <div class="field" style="width:90px"><label class="tiny bold">تعداد</label><input class="input" type="number" id="aiCount" value="5" min="1" max="20"></div>
          <div class="field" style="width:110px"><label class="tiny bold">سطح</label><select class="input" id="aiDiff"><option value="easy">آسان</option><option value="medium" selected>متوسط</option><option value="hard">چالشی</option></select></div>
          <button type="button" class="btn sm" id="aiGenBtn" style="background:#2563eb;color:#fff">${icon('sparkles', { size: 15 })} تولید سؤال</button>
        </div>
      </div>
      <div id="qArea" style="margin-top:16px"></div>`,
    onOpen: (m) => {
      const drawCls = () => { const g = Number($('#exGrade', m).value); $('#exClass', m).innerHTML = `<option value="">همه کلاس‌های پایه</option>${classes.filter((c) => c.grade === g).map((c) => `<option value="${c.id}">کلاس ${esc(c.name)}</option>`).join('')}`; };
      drawCls(); $('#exGrade', m).onchange = drawCls;
      const drawQ = () => {
        const area = $('#qArea', m);
        if (kind === 'online') {
          area.innerHTML = questions.map((q, i) => `<div class="card flat" style="margin-bottom:10px"><div class="row"><b>سؤال ${fa(i + 1)}</b><span class="grow"></span>${questions.length > 1 ? `<button class="btn ghost sm" data-rmq="${i}">${icon('trash', { size: 16 })}</button>` : ''}</div>
            <textarea class="input" data-qt="${i}" placeholder="متن سؤال" style="min-height:60px;margin:8px 0">${esc(q.text)}</textarea>
            <div class="form-grid">${q.options.map((o, j) => `<label class="row" style="gap:6px"><input type="radio" name="ans${i}" data-qa="${i}" value="${j}" ${q.answer === j ? 'checked' : ''} title="پاسخ درست"><input class="input" data-qo="${i},${j}" value="${esc(o)}" placeholder="گزینه ${fa(j + 1)}"></label>`).join('')}</div></div>`).join('') + '<button class="btn soft" id="addQ" type="button"> افزودن سؤال</button> <span class="tiny muted">دکمه رادیویی کنار هر گزینه = پاسخ درست</span>';
        } else {
          area.innerHTML = `${kind === 'pdf' ? `<div class="card flat" style="margin-bottom:12px;padding:12px;border:1px dashed var(--brand)"><div class="field"><label class="bold">انتخاب فایل PDF سؤالات آزمون (حداکثر ۵۰ مگابایت)</label><input class="input" type="file" id="exPdfFile" accept=".pdf,application/pdf"></div><div class="tiny muted">دانش‌آموز فایل PDF را در صفحه آزمون می‌بیند و پاسخ‌ها را روی پاسخ‌برگ آنلاین ثبت می‌کند.</div></div>` : ''}
            <div class="row wrap" style="gap:10px"><label class="small bold">تعداد سؤال‌ها</label><input class="input" type="number" id="keyN" value="${keyCount}" min="1" max="${MAX_Q}" style="width:100px">
            <input class="input ltr" id="bulkKey" placeholder="ورود سریع کلید: مثلاً 132412" style="width:210px"><button type="button" class="btn ghost sm" id="applyBulkKey">اعمال کلید</button></div>
            <div class="small muted" style="margin:8px 0">کلید پاسخ را با لمس گزینه درست هر سؤال مشخص کنید:</div><div class="ans-grid">${key.map((a, q) => `<div class="ans-row"><span class="qn">${fa(q + 1)}</span>${[0, 1, 2, 3].map((o) => `<button type="button" class="${a === o ? 'on' : ''}" data-key="${q},${o}">${fa(o + 1)}</button>`).join('')}</div>`).join('')}</div>`;
        }
      };
      drawQ();
      $('#aiGenBtn', m).onclick = (e) => busy(e.currentTarget, async () => {
        const subject = $('#exSubj', m).value;
        const grade = Number($('#exGrade', m).value);
        const topic = $('#aiTopic', m).value.trim();
        const count = Number($('#aiCount', m).value) || 5;
        const difficulty = $('#aiDiff', m).value;
        const r = await post('/api/teacher/exams/ai-generate', { subject, grade, topic, count, difficulty });
        if (questions.length === 1 && !questions[0].text.trim()) questions = r.questions;
        else questions = questions.concat(r.questions);
        if (!$('#exForm [name=title]', m).value.trim()) {
          $('#exForm [name=title]', m).value = topic ? `آزمون ${subject} — ${topic}` : `آزمون ${subject}`;
        }
        toast(`${fa(r.questions.length)} سؤال برای درس «${subject}» تولید شد`, 'ok');
        drawQ();
      });
      on(m, 'click', '[data-kind]', (e, b) => {
        kind = b.dataset.kind;
        $$('[data-kind]', m).forEach((x) => x.classList.toggle('on', x === b));
        const isOnlineOrPdf = kind === 'online' || kind === 'pdf';
        $('#durField', m).style.display = isOnlineOrPdf ? '' : 'none';
        $('#stField', m).style.display = isOnlineOrPdf ? '' : 'none';
        $('#stTimeField', m).style.display = isOnlineOrPdf ? '' : 'none';
        $('#dlField', m).style.display = isOnlineOrPdf ? '' : 'none';
        $('#dlTimeField', m).style.display = isOnlineOrPdf ? '' : 'none';
        $('#shufField', m).style.display = kind === 'online' ? '' : 'none';
        $('#aiGenBox', m).style.display = kind === 'online' ? '' : 'none';
        drawQ();
      });
      on(m, 'click', '#applyBulkKey', () => {
        const digits = en($('#bulkKey', m).value).replace(/[^1-4]/g, '');
        if (!digits) return toast('اعداد ۱ تا ۴ را وارد کنید', 'err');
        keyCount = Math.min(MAX_Q, digits.length);
        key = digits.slice(0, MAX_Q).split('').map((d) => Number(d) - 1);
        drawQ();
      });
      on(m, 'input', '[data-qt]', (e, t) => { questions[t.dataset.qt].text = t.value; });
      on(m, 'input', '[data-qo]', (e, t) => { const [i, j] = t.dataset.qo.split(',').map(Number); questions[i].options[j] = t.value; });
      on(m, 'change', '[data-qa]', (e, t) => { questions[t.dataset.qa].answer = Number(t.value); });
      on(m, 'click', '#addQ', () => { questions.push({ text: '', options: ['', '', '', ''], answer: 0 }); drawQ(); });
      on(m, 'click', '[data-rmq]', (e, b) => { questions.splice(Number(b.dataset.rmq), 1); drawQ(); });
      on(m, 'click', '[data-key]', (e, b) => { const [q, o] = b.dataset.key.split(',').map(Number); key[q] = o; drawQ(); });
      on(m, 'change', '#keyN', (e, t) => { keyCount = Math.max(1, Math.min(MAX_Q, Number(en(t.value)) || 1)); key = Array.from({ length: keyCount }, (_, i) => key[i] ?? null); drawQ(); });
    },
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
      label: ' ذخیره آزمون', onClick: async (m) => {
        const f = formData($('#exForm', m));
        const subject = f.subject;
        let pdf_file = null;
        if (kind === 'pdf') {
          const file = $('#exPdfFile', m)?.files?.[0];
          if (!file) throw new Error('فایل PDF سؤالات آزمون را انتخاب کنید');
          pdf_file = await fileToData(file);
        }
        if ((kind === 'paper' || kind === 'pdf') && key.some((a) => a == null)) throw new Error('کلید پاسخ همه سؤال‌ها را مشخص کنید');
        const qs_ = kind === 'online'
          ? questions.map((q) => ({ ...q, subject }))
          : (kind === 'pdf'
            ? key.map((a, i) => ({ text: `سؤال ${fa(i + 1)} (مطابق فایل PDF)`, options: ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'], answer: a, subject }))
            : key.map((a) => ({ answer: a, subject })));
        const stDate = readDate(m, 'exSt');
        const starts_at = stDate ? tehranIso(stDate, f.st_time || '08:00') : null;
        const dlDate = readDate(m, 'exDl');
        const deadline = dlDate ? tehranIso(dlDate, f.dl_time || '23:59') : null;
        const r = await post('/api/teacher/exams', { ...f, starts_at, deadline, kind, pdf_file, shuffle_questions: !!f.shuffle_questions, questions: qs_ });
        toast('آزمون ساخته شد', 'ok');
        location.hash = `#/exams/${r.id}`;
      },
    }],
  });
}

async function examDetail(el, { id }) {
  const e = await api(`/api/teacher/exams/${id}`);
  if (e.descriptive) return descriptiveDetail(el, e, id);
  const done = new Set(e.results.map((r) => r.student_id));
  setHead(`${esc(e.title)}`, `${e.pdf_url ? 'آزمون PDF آنلاین' : (e.kind === 'online' ? 'آزمون آنلاین' : 'آزمون کاغذی')} • پایه ${gradeName(e.grade)} • ${fa(e.questions.length)} سؤال`,
    `<a class="btn ghost sm" href="#/exams">→ آزمون‌ها</a> ${e.pdf_url ? `<a class="btn ghost sm" href="${esc(e.pdf_url)}" target="_blank">${icon('file-text', { size: 16 })} فایل PDF</a>` : ''} <button class="btn soft sm" id="makeupBtn">آزمون جبرانی</button> <button class="btn ghost sm" id="posterBtn">${icon('award', { size: 16 })} پوستر نفرات برتر</button> <button class="btn ghost sm" id="printSheet">${icon('printer', { size: 16 })} پاسخ‌برگ</button> <button class="btn sm green" id="scan">${icon('camera', { size: 16 })} اسکن پاسخ‌برگ</button> <button class="btn ghost sm" id="shareBtn">${icon('send', { size: 16 })} لینک و پوستر</button> <button class="btn ghost sm" id="remindBtn">${icon('message', { size: 16 })} یادآوری پیامکی</button> <button class="btn ghost sm" id="printReports">${icon('printer', { size: 16 })} کارنامه‌های چاپی</button> <button class="btn ghost sm" id="delExam" aria-label="حذف آزمون">${icon('trash', { size: 16 })}</button>`);
  const dist = [0, 0, 0, 0, 0];
  e.results.forEach((r) => { dist[Math.min(4, Math.floor(r.percent / 20))]++; });
  const absentSet = new Set((e.absences || []).map((a) => a.student_id));
  const evMap = new Map();
  (e.events || []).forEach((x) => evMap.set(x.student_id, (evMap.get(x.student_id) || 0) + Number(x.n || 0)));
  const notDone = e.students.filter((s) => !done.has(s.id));
  const qStatsHtml = (e.question_stats || []).length ? `<div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('chart', { size: 18 })}</span>تحلیل آماری سؤال‌به‌سؤال</div><div class="table-wrap"><table class="table"><thead><tr><th>سؤال</th><th>درصد پاسخ صحیح</th><th>صحیح / غلط / نزده</th><th>پرتکرارترین گزینه خطا</th></tr></thead><tbody>
    ${e.question_stats.map((qs) => {
      let trap = '—', trapCnt = 0;
      (qs.option_counts || []).forEach((cnt, oi) => { if (oi !== qs.answer && cnt > trapCnt) { trapCnt = cnt; trap = `گزینه ${fa(oi + 1)} (${fa(cnt)} نفر)`; } });
      return `<tr><td><b>سؤال ${fa(qs.index + 1)}</b></td><td style="min-width:150px"><div class="row" style="gap:8px"><span class="badge ${qs.pct_correct >= 70 ? 'green' : qs.pct_correct >= 40 ? 'yellow' : 'red'}">${fa(qs.pct_correct)}٪</span>${progress(qs.pct_correct, qs.pct_correct >= 70 ? 'green' : qs.pct_correct >= 40 ? 'orange' : 'red')}</div></td><td><span class="pos">${fa(qs.correct)}</span> / <span class="neg">${fa(qs.wrong)}</span> / ${fa(qs.blank)}</td><td class="small muted">${trap}</td></tr>`;
    }).join('')}</tbody></table></div></div>` : '';
  el.innerHTML = `<div class="grid c3"><div class="card center tint-violet">${ring(e.avg || 0, { size: 140, label: e.avg == null ? '—' : pct(e.avg), sub: 'میانگین' })}<div class="small" style="margin-top:8px">${fa(e.results.length)} از ${fa(e.students.length)} نفر شرکت کرده‌اند</div>${e.center_avg != null ? `<div class="tiny muted" style="margin-top:4px">میانگین کانون: ${pct(e.center_avg)}</div>` : ''}${e.negative_marking ? '<div class="tiny" style="color:#b91c1c;margin-top:4px">نمرهٔ منفی فعال است</div>' : ''}</div>
    <div class="card span2"><div class="card-title"><span class="ib">${icon('chart', { size: 18 })}</span>توزیع درصدها</div>${barChart(['۰-۲۰', '۲۰-۴۰', '۴۰-۶۰', '۶۰-۸۰', '۸۰-۱۰۰'].map((l, i) => ({ label: l, values: [dist[i]] })), [{ name: 'تعداد دانش‌آموز', color: '#0B5F66' }], { height: 180, fmt: (v) => fa(Math.round(v)) })}</div></div>
    <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('award', { size: 18 })}</span>رتبه‌بندی و نتایج</div><div class="table-wrap"><table class="table"><thead><tr><th>رتبه</th><th>دانش‌آموز</th><th>کلاس</th><th>درست/غلط/نزده</th><th>درصد</th><th>روش</th><th>نظارت</th><th></th></tr></thead><tbody>
    ${e.results.map((r) => `<tr><td><b><span class="badge ${r.rank <= 3 ? 'yellow' : 'gray'}" style="min-width:28px;justify-content:center">${fa(r.rank)}</span></b></td><td>${esc(r.full_name)}</td><td>${esc(r.class_name || '')}</td><td><span class="pos">${fa(r.correct)}</span> / <span class="neg">${fa(r.wrong)}</span> / ${fa(r.blank)}</td><td><b>${pct(r.percent)}</b></td><td><span class="badge ${r.source === 'online' ? 'blue' : 'orange'}">${r.source === 'online' ? 'آنلاین' : 'اسکن'}</span></td><td>${evMap.get(r.student_id) ? `<span class="badge red">${fa(evMap.get(r.student_id))} خروج</span>` : '—'}</td><td><button class="btn sm ghost" type="button" data-report="${r.student_id}">کارنامه</button></td></tr>`).join('') || `<tr><td colspan="6">${empty('clock', 'هنوز نتیجه‌ای ثبت نشده')}</td></tr>`}</tbody></table></div></div>
    ${qStatsHtml}
    <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('clock', { size: 18 })}</span>بدون نتیجه (${fa(e.students.length - done.size)})</div><div class="chips">${e.students.filter((s) => !done.has(s.id)).map((s) => `<button class="chip" data-scan="${s.id}">${esc(s.full_name)}</button>`).join('') || '—'}</div></div>
    <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib coral">${icon('alert', { size: 18 })}</span>غیبت در آزمون (${fa(absentSet.size)})</div>
      ${notDone.length ? `<div class="chips">${notDone.map((s) => `<button class="chip ${absentSet.has(s.id) ? 'on' : ''}" data-absent="${s.id}" aria-pressed="${absentSet.has(s.id)}">${esc(s.full_name)}${absentSet.has(s.id) ? ' · غایب' : ''}</button>`).join('')}</div>` : '<p class="small muted">همهٔ دانش‌آموزان نتیجه دارند؛ غیبتی برای ثبت نمانده.</p>'}
      <p class="tiny muted" style="margin-top:8px">با انتخاب هر دانش‌آموز، غیبت او در این آزمون ثبت و امتیاز منفی اعمال می‌شود؛ انتخاب دوباره آن را برمی‌دارد.</p>
    </div>`;
  const scanner = (pre) => openScanner({ exam: e, students: e.students.map((s) => ({ ...s, done: done.has(s.id) })), preselect: pre, onSave: (sid, answers) => post(`/api/teacher/exams/${id}/result`, { student_id: sid, answers }) }).then(() => examDetail(el, { id }));
  $('#scan').onclick = () => scanner();
  on(el, 'click', '[data-scan]', (ev, b) => scanner(Number(b.dataset.scan)));
  $('#printSheet').onclick = () => printSheet({ title: e.title, subtitle: `پایه ${gradeName(e.grade)} • ${fa(e.questions.length)} سؤال`, count: e.questions.length });
  $('#makeupBtn').onclick = async (ev) => {
    const cnt = notDone.length;
    if (!cnt) return toast('همهٔ دانش‌آموزان این آزمون نتیجه دارند', 'err');
    if (!(await confirmBox(`آزمون جبرانی برای ${fa(cnt)} دانش‌آموز بدون نتیجه ساخته شود؟`, 'ساخت آزمون جبرانی', 'green'))) return;
    busy(ev.currentTarget, async () => {
      const r = await post(`/api/teacher/exams/${id}/makeup`, {});
      toast(`آزمون جبرانی برای ${fa(r.students)} دانش‌آموز ساخته شد`, 'ok');
      location.hash = '#/exams/' + r.id;
    });
  };
  $('#posterBtn').onclick = () => {
    const top3 = e.results.slice(0, 3);
    if (!top3.length) return toast('هنوز نتیجه‌ای برای ساخت پوستر ثبت نشده است', 'err');
    const c = document.createElement('canvas'); c.width = 900; c.height = 560;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 900, 560);
    grad.addColorStop(0, '#0b5f66'); grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 900, 560);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.roundRect?.(40, 40, 820, 480, 24); ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = '#0b5f66'; ctx.font = 'bold 30px Vazirmatn, sans-serif';
    ctx.fillText(`نفرات برتر ${e.title}`, 450, 110);
    ctx.fillStyle = '#64748b'; ctx.font = '20px Vazirmatn, sans-serif';
    ctx.fillText(`پایه ${gradeName(e.grade)} • میانگین کلاس: ${e.avg != null ? pct(e.avg) : '—'}`, 450, 150);
    const medals = ['🥇 نفر اول', '🥈 نفر دوم', '🥉 نفر سوم'];
    top3.forEach((r, idx) => {
      const y = 225 + idx * 88;
      ctx.fillStyle = idx === 0 ? '#fef9c3' : '#f1f5f9';
      ctx.fillRect(90, y - 40, 720, 68);
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 24px Vazirmatn, sans-serif';
      ctx.fillText(`${medals[idx]}: ${r.full_name}  —  ${pct(r.percent)}`, 450, y + 2);
    });
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `top-performers-${id}.png`; a.click();
    toast('پوستر نفرات برتر آماده و دانلود شد', 'ok');
  };
  // لینک اختصاصی و پوستر اطلاع‌رسانی آزمون
  $('#shareBtn').onclick = async () => {
    await post(`/api/teacher/exams/${id}/share`);
    const url = `${location.origin}/#/exams/${id}`;
    const W = 1080, H = 1350;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0b5f66'); grad.addColorStop(1, '#123f7a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.97)';
    g.beginPath();
    if (g.roundRect) g.roundRect(60, 60, W - 120, H - 120, 32); else g.rect(60, 60, W - 120, H - 120);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#0b5f66'; g.font = 'bold 44px Vazirmatn, sans-serif';
    g.fillText('آزمون آنلاین', W / 2, 180);
    g.fillStyle = '#0f172a'; g.font = 'bold 40px Vazirmatn, sans-serif';
    g.fillText(String(e.title || '').slice(0, 40), W / 2, 270);
    g.fillStyle = '#475569'; g.font = '30px Vazirmatn, sans-serif';
    g.fillText(`${gradeName(e.grade)} · ${e.subject || ''}`, W / 2, 340);
    g.fillStyle = '#0f172a'; g.font = 'bold 34px Vazirmatn, sans-serif';
    g.fillText(`مدت: ${fa(e.duration_min)} دقیقه`, W / 2, 430);
    if (e.starts_at) g.fillText(`شروع: ${new Date(e.starts_at).toLocaleString('fa-IR')}`, W / 2, 490);
    if (e.deadline) g.fillText(`مهلت: ${new Date(e.deadline).toLocaleString('fa-IR')}`, W / 2, 550);
    g.strokeStyle = '#cbd5e1'; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(120, 620); g.lineTo(W - 120, 620); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#1e293b'; g.font = 'bold 30px Vazirmatn, sans-serif';
    g.fillText('از لینک زیر وارد پنل شوید و آزمون را بزنید:', W / 2, 690);
    g.fillStyle = '#0b5f66'; g.font = 'bold 30px monospace';
    g.fillText(url.replace(/^https?:\/\//, '').slice(0, 48), W / 2, 750);
    g.fillStyle = '#94a3b8'; g.font = '24px Vazirmatn, sans-serif';
    g.fillText('پلتفرم رشد نخبه', W / 2, H - 140);
    const dataUrl = c.toDataURL('image/png');
    modal({
      title: 'لینک اختصاصی و پوستر آزمون', wide: true,
      body: `<div class="stack" style="gap:10px">
        <div class="field"><label>لینک آزمون</label><div class="row" style="gap:6px"><input class="input ltr grow" id="shareUrl" readonly value="${esc(url)}"><button class="btn sm soft" type="button" id="copyShare">کپی</button></div></div>
        <div class="tiny muted">لینک عمومی است، اما برای شرکت دانش‌آموز باید با حساب خودش وارد شود.</div>
        <img src="${dataUrl}" alt="پوستر آزمون" style="max-width:100%;border-radius:12px;border:1px solid var(--line)">
      </div>`,
      actions: [
        { label: 'دانلود پوستر', primary: true, onClick: () => { const a = document.createElement('a'); a.href = dataUrl; a.download = `exam-${id}-poster.png`; a.click(); return false; } },
        { label: 'بستن', cls: 'ghost', value: true },
      ],
      onOpen: (m) => {
        $('#copyShare', m).onclick = async () => {
          try { await navigator.clipboard.writeText(url); toast('لینک کپی شد', 'ok'); } catch { toast('کپی نشد؛ متن را دستی بردارید', 'err'); }
        };
      },
    });
  };
  const reportCard = (r) => {
    const stColor = { correct: '#047857', wrong: '#b91c1c', blank: '#94a3b8' };
    const stText = { correct: 'درست', wrong: 'غلط', blank: 'بی‌پاسخ' };
    const rec = r.percent >= 85 ? 'عملکرد عالی؛ حفظ این روند با تمرین‌های چالشی پیشنهاد می‌شود.'
      : r.percent >= 65 ? 'عملکرد خوب؛ با تمرکز روی سؤال‌های غلط می‌تواند به سطح عالی برسد.'
        : r.percent >= 45 ? 'پایهٔ قابل قبول؛ تمرین هدفمند روی مباحث ضعیف لازم است.'
          : 'نیاز به مرور دوبارهٔ مباحث و همراهی مشاور آموزشی دارد.';
    const subs = r.by_subject || [];
    return `<div style="border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin-bottom:14px;break-inside:avoid">
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0b5f66;padding-bottom:8px;margin-bottom:10px">
      <b style="font-size:16px">کارنامه و تحلیل آزمون ${esc(e.title)}</b><span style="font-size:12px;color:#475569">${jdate(new Date().toISOString())}</span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13px">
      <div><b>دانش‌آموز:</b> ${esc(r.full_name)}</div>
      <div><b>کلاس:</b> ${esc(r.class_name || '—')}</div>
      <div><b>روش:</b> ${r.source === 'online' ? 'آنلاین' : 'اسکن'}</div>
      <div><b>درصد:</b> ${pct(r.percent)}</div>
      <div><b>رتبه در آزمون:</b> ${fa(r.rank)} از ${fa(e.results.length)}</div>
      <div><b>رتبه در کلاس:</b> ${r.class_rank ? `${fa(r.class_rank)} از ${fa(r.class_of)}` : '—'}</div>
      <div><b>میانگین آزمون:</b> ${e.avg == null ? '—' : pct(e.avg)}</div>
      <div><b>میانگین کلاس:</b> ${r.class_avg == null ? '—' : pct(r.class_avg)}</div>
      <div><b>پاسخ درست:</b> ${fa(r.correct)}</div>
      <div><b>پاسخ غلط:</b> ${fa(r.wrong)}</div>
      <div><b>بی‌پاسخ:</b> ${fa(r.blank)}</div>
      <div><b>امتیاز این آزمون:</b> ${r.points == null ? '—' : `${Number(r.points) > 0 ? '+' : ''}${fa(r.points)}`}</div>
    </div>
    ${(r.trend || []).length ? `<div style="margin-top:10px;font-size:12px"><b>روند آزمون‌های اخیر:</b>
      <span style="display:inline-flex;align-items:flex-end;gap:4px;height:34px;vertical-align:middle;margin-inline-start:6px">${r.trend.map((p) => `<span style="display:inline-block;width:16px;border-radius:3px 3px 0 0;background:#0b5f66;height:${Math.max(3, Math.round((Number(p) / 100) * 32))}px" title="${pct(p)}"></span>`).join('')}</span>
      <span style="color:#475569">${r.trend.map((p) => fa(p) + '٪').join(' · ')}</span>
      ${r.delta == null ? '' : ` · <b style="color:${r.delta >= 0 ? '#047857' : '#b91c1c'}">${r.delta >= 0 ? '▲' : '▼'} ${fa(Math.abs(r.delta))} واحد نسبت به آزمون قبل همین درس</b>`}
    </div>` : ''}
    ${subs.length ? `<div style="margin-top:10px"><b style="font-size:12px">تحلیل درسی</b>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:4px">
        <thead><tr style="background:#f1f5f9"><th style="padding:4px;text-align:right">درس</th><th>درست</th><th>کل</th><th>درصد</th></tr></thead>
        <tbody>${subs.map((s) => `<tr><td style="padding:4px;border-top:1px solid #e2e8f0;text-align:right">${esc(s.name)}</td><td style="text-align:center">${fa(s.correct)}</td><td style="text-align:center">${fa(s.total)}</td><td style="text-align:center"><b style="color:${s.pct >= 70 ? '#047857' : s.pct >= 40 ? '#b45309' : '#b91c1c'}">${pct(s.pct)}</b></td></tr>`).join('')}</tbody>
      </table></div>` : ''}
    ${(r.statuses || []).length ? `<div style="margin-top:10px"><b style="font-size:12px">وضعیت سؤال‌ها</b><div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">${r.statuses.map((st, i) => `<span style="display:inline-flex;width:26px;height:26px;align-items:center;justify-content:center;border-radius:6px;font-size:11px;color:#fff;background:${stColor[st]}" title="سؤال ${fa(i + 1)}: ${stText[st]}">${fa(i + 1)}</span>`).join('')}</div>
      <div style="font-size:11px;color:#475569;margin-top:4px">راهنما: <span style="color:#047857">■ درست</span> · <span style="color:#b91c1c">■ غلط</span> · <span style="color:#94a3b8">■ بی‌پاسخ</span></div></div>` : ''}
    ${(r.weak_questions || []).length ? `<div style="margin-top:10px;font-size:12px"><b>برای تمرین (سؤال‌های از دست رفته):</b>
      <ul style="margin:4px 0 0;padding-inline-start:18px">${r.weak_questions.map((w) => `<li>سؤال ${fa(w.index + 1)} · ${esc(w.subject)} ${w.status === 'blank' ? '(بی‌پاسخ)' : '(غلط)'} — ${esc(w.text)}${w.text.length >= 80 ? '…' : ''}</li>`).join('')}</ul></div>` : ''}
    ${(r.strength || r.weakness) ?`<div style="margin-top:8px;font-size:12px"><b>نقطهٔ قوت:</b> ${esc(r.strength || '—')}${r.weakness ? ` · <b>نیازمند تمرین:</b> ${esc(r.weakness)}` : ''}</div>` : ''}
    <div style="margin-top:8px;font-size:12px;background:#f8fafc;border-radius:8px;padding:8px"><b>تحلیل و توصیه:</b> ${esc(rec)}${e.center_avg != null ? ` (میانگین کانون: ${pct(e.center_avg)})` : ''}</div>
    <div style="margin-top:14px;font-size:11px;color:#64748b;display:flex;justify-content:space-between"><span>امضای معلم: ....................</span><span>امضای اولیا: ....................</span></div>
  </div>`;
  };
  $('#printReports').onclick = () => {
    if (!e.results.length) return toast('هنوز نتیجه‌ای برای چاپ نیست', 'err');
    printOverlay(e.results.map(reportCard).join(''), `کارنامه‌های ${e.title}`);
  };
  on(el, 'click', '[data-report]', (ev, b) => {
    const r = e.results.find((x) => String(x.student_id) === b.dataset.report);
    if (r) printOverlay(reportCard(r), `کارنامه ${r.full_name}`);
  });
  $('#remindBtn').onclick = async (ev) => {
    if (!(await confirmBox('یادآوری آزمون برای دانش‌آموزان این آزمون پیامک شود؟', 'ارسال پیامک'))) return;
    busy(ev.currentTarget, async () => {
      const r = await post(`/api/teacher/exams/${id}/remind`, { confirm_send: true });
      toast(r.simulated ? `شبیه‌سازی: ${fa(r.sent)} پیامک در صندوق ثبت شد (بدون ارسال واقعی)` : `${fa(r.sent)} پیامک ارسال شد${r.failed ? `، ${fa(r.failed)} ناموفق` : ''}`, 'ok');
    });
  };
  $('#delExam').onclick = async () => { if (await confirmBox('آزمون و همه نتایج آن حذف شود؟', 'حذف')) { await del(`/api/teacher/exams/${id}`); toast('حذف شد', 'ok'); location.hash = '#/exams'; } };
  on(el, 'click', '[data-absent]', async (ev, b) => {
    const sid = Number(b.dataset.absent);
    b.disabled = true;
    try {
      await post(`/api/teacher/exams/${id}/absence`, { student_id: sid, absent: !absentSet.has(sid) });
      toast(absentSet.has(sid) ? 'غیبت برداشته شد' : 'غیبت ثبت و امتیاز منفی اعمال شد', 'ok');
      await examDetail(el, { id });
    } catch (err) {
      toast(err.message || 'ثبت نشد', 'err');
      b.disabled = false;
    }
  });
}

async function descriptiveDetail(el, e, id) {
  const done = new Map((e.text_answers || []).map((t) => [t.student_id, t]));
  setHead(esc(e.title), `آزمون تشریحی • ${fa((e.questions || []).length)} سؤال • ${fa(done.size)} پاسخ ثبت‌شده`, `<a class="btn ghost sm" href="#/exams">→ آزمون‌ها</a> <button class="btn ghost sm" id="shareBtn">${icon('send', { size: 16 })} لینک و پوستر</button>`);
  const rows = (e.text_answers || []).map((t) => {
    const texts = (() => { try { return JSON.parse(t.answers_json); } catch { return []; } })();
    return `<tr data-row="${t.student_id}">
      <td><b>${esc(t.full_name)}</b></td>
      <td>${e.questions.map((q, i) => `<div class="small" style="margin-bottom:6px"><b>${fa(i + 1)}.</b> ${esc(q.text)}
<div class="muted">${esc(texts[i] || '—')}</div></div>`).join('')}</td>
      <td><input class="input ltr" type="number" min="0" max="20" step="0.25" value="${t.score == null ? '' : t.score}" data-score="${t.student_id}" style="width:90px"></td>
      <td><input class="input" data-fb="${t.student_id}" value="${esc(t.feedback || '')}" placeholder="بازخورد (اختیاری)" style="min-width:160px"></td>
      <td><button class="btn sm green" data-grade="${t.student_id}">ثبت نمره</button></td>
    </tr>`;
  }).join('');
  const notAnswered = (e.students || []).filter((s) => !done.has(s.id));
  el.innerHTML = `<div class="card"><div class="card-title">${icon('file-text', { size: 18 })} پاسخ‌های تشریحی</div>
    ${rows ? `<div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>پاسخ‌ها</th><th>نمره (از ۲۰)</th><th>بازخورد</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : empty('clock', 'هنوز پاسخی ثبت نشده است')}
    ${notAnswered.length ? `<p class="tiny muted" style="margin-top:10px">پاسخ نداده‌اند: ${notAnswered.map((s) => esc(s.full_name)).join('، ')}</p>` : ''}</div>`;
  $('#shareBtn').onclick = () => { location.hash = '#/exams'; };
  on(el, 'click', '[data-grade]', (ev, b) => busy(b, async () => {
    const sid = Number(b.dataset.grade);
    const score = Number($(`[data-score="${sid}"]`, el).value);
    const feedback = $(`[data-fb="${sid}"]`, el)?.value || '';
    await post(`/api/teacher/exams/${id}/grade`, { student_id: sid, score, feedback });
    toast('نمره ثبت شد و کارنامهٔ دانش‌آموز به‌روز شد', 'ok');
    examDetail(el, { id });
  }));
}

function openClassScoreModal(sid, sname, onDone) {
  const presets = [
    ['+۱', 1, 'پاسخ یا مشارکت خوب در کلاس'],
    ['+۲', 2, 'فعالیت مثبت و حل تمرین کلاسی'],
    ['+۵', 5, 'عملکرد درخشان در فعالیت کلاسی'],
    ['-۱', -1, 'تذکر کلاسی'],
    ['-۲', -2, 'بی‌نظمی یا عدم آمادگی در کلاس'],
    ['-۵', -5, 'عدم همکاری یا بی‌نظمی جدی در کلاس'],
  ];
  const reasons = ['مشارکت فعال در کلاس', 'پاسخ صحیح در کلاس', 'نظم و آمادگی کامل', 'بی‌نظمی کلاسی', 'عدم همراهی کتاب یا تکلیف'];
  modal({
    title: `${icon('star', { size: 16 })} نمره مثبت / منفی کلاسی — ${esc(sname)}`,
    body: `<form class="stack" id="ptsForm">
      <div class="tiny muted">ثبت این نمره مستقیماً روی امتیاز کل، رتبه پایه و رتبه‌بندی هفتگی دانش‌آموز اثر می‌گذارد.</div>
      <div class="field"><label>انتخاب سریع نمره</label><div class="row wrap" style="gap:6px">${presets.map(([lbl, val, rsn]) => `<button type="button" class="btn sm ${val > 0 ? 'soft' : 'ghost'}" data-pts-preset="${val}" data-pts-reason="${esc(rsn)}" style="color:${val > 0 ? 'var(--green,#15803d)' : 'var(--red,#b91c1c)'}">${lbl}</button>`).join('')}</div></div>
      <div class="field"><label>مقدار نمره (بین ۲۰- تا ۲۰+)</label><input class="input" type="number" name="amount" value="2" min="-20" max="20" required></div>
      <div class="field"><label>علت ثبت نمره</label><div class="row wrap" style="gap:6px;margin-bottom:6px">${reasons.map((r) => `<button type="button" class="chip" data-pts-rsn-chip="${esc(r)}">${esc(r)}</button>`).join('')}</div><input class="input" name="reason" placeholder="مثلاً: مشارکت فعال در کلاس"></div>
    </form>`,
    onOpen: (m) => {
      on(m, 'click', '[data-pts-preset]', (_e, btn) => {
        m.querySelector('[name=amount]').value = btn.dataset.ptsPreset;
        if (!m.querySelector('[name=reason]').value.trim()) m.querySelector('[name=reason]').value = btn.dataset.ptsReason;
      });
      on(m, 'click', '[data-pts-rsn-chip]', (_e, btn) => {
        m.querySelector('[name=reason]').value = btn.dataset.ptsRsnChip;
      });
    },
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
      label: 'ثبت نمره کلاسی',
      onClick: async (m) => {
        const data = formData($('#ptsForm', m));
        const amt = Math.round(Number(data.amount));
        if (!amt || Math.abs(amt) > 20) throw new Error('مقدار نمره باید عددی غیرصفر بین ۲۰- تا ۲۰+ باشد');
        await post(`/api/teacher/students/${sid}/points`, { amount: amt, reason: data.reason });
        toast(amt > 0 ? `نمره مثبت (+${fa(amt)}) ثبت شد و رتبه به‌روز شد` : `نمره منفی (${fa(amt)}) ثبت شد و رتبه به‌روز شد`, 'ok');
        if (onDone) await onDone();
      },
    }],
  });
}

// ================= کلاس آنلاین معلم =================
// کلاس‌های آنلاین تعریف‌شده توسط مدیر — همه‌چیز در سامانهٔ کلاس مجازی کانون (class.kanonashtiani.ir)
async function teacherOnlineClassesView(el) {
  const d = await api('/api/teacher/online-classes');
  const rows = d.classes || [];
  const myCls = d.my_classes || [];
  setHead(
    'کلاس‌های آنلاین (کانون)',
    'ساخت و ورود مستقیم به کلاس‌های مجازی در سامانه class.kanonashtiani.ir',
    `<button class="btn sm green" id="newVirtualClass">${icon('video', { size: 16 })} ایجاد کلاس آنلاین</button>`
  );
  el.innerHTML = rows.length
    ? `<div class="stack" style="gap:10px">${rows.map((x) => `<div class="card"><div class="row between wrap" style="gap:10px">
        <div class="grow"><b>${esc(x.title || x.class_name)}</b>
          <div class="tiny muted">${gradeName(x.grade)} ${esc(x.class_name)} · ${x.starts_at ? `${jdate(x.starts_at)} ساعت ${jtime(x.starts_at)}` : 'زمان آزاد'} · ${fa(x.duration_min)} دقیقه · ${fa(x.students)} دانش‌آموز</div></div>
        <div class="row" style="gap:6px">
          <button class="btn sm green" type="button" data-start-class="${x.id}">${icon('video', { size: 16 })} ورود به کلاس</button>
          <button class="btn sm ghost" type="button" data-del-vc="${x.id}" title="حذف کلاس">${icon('trash', { size: 15 })}</button>
        </div>
      </div></div>`).join('')}</div>`
    : `<div class="card">${empty('video', 'هنوز کلاس آنلاینی در سامانه class.kanonashtiani.ir تعریف نشده است. با دکمهٔ «ایجاد کلاس آنلاین» بسازید.')}</div>`;

  const newBtn = $('#newVirtualClass');
  if (newBtn) newBtn.onclick = () => {
    if (!myCls.length) return toast('کلاسی برای شما تعریف نشده است', 'err');
    modal({
      title: 'ایجاد کلاس آنلاین در class.kanonashtiani.ir',
      body: `<form class="stack" id="vcForm">
        <div class="field"><label>کلاس</label><select class="input" name="class_id">${myCls.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>درس</label><select class="input" name="subject"><option value="MATH">ریاضی</option><option value="SCIENCE">علوم</option><option value="IQ">هوش و استعداد</option><option value="ENGLISH">زبان انگلیسی</option><option value="PERSIAN">فارسی و نگارش</option></select></div>
        <div class="field"><label>عنوان کلاس</label><input class="input" name="title" placeholder="مثلاً: رفع اشکال ریاضی" maxlength="120"></div>
        <div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" name="duration_min" value="60" min="10" max="240"></div>
      </form>`,
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ساخت کلاس در کانون', primary: true,
          onClick: async (m) => {
            const f = formData($('#vcForm', m));
            const r = await post('/api/teacher/online-classes', {
              class_id: Number(f.class_id),
              subject: f.subject,
              title: f.title,
              duration_min: Number(f.duration_min) || 60,
              starts_at: new Date().toISOString(),
            });
            toast(r.pushed ? 'کلاس آنلاین در class.kanonashtiani.ir ساخته شد' : ('کلاس ذخیره شد (همگام‌سازی: ' + (r.push_error || 'در انتظار') + ')'), r.pushed ? 'ok' : '');
            teacherOnlineClassesView(el);
            return true;
          },
        },
      ],
    });
  };

  on(el, 'click', '[data-start-class]', (e, b) => busy(b, async () => {
    try {
      const r = await post(`/api/teacher/online-classes/${b.dataset.startClass}/start`);
      if (r && r.url) location.assign(r.url);
      else toast('لینک ورود دریافت نشد', 'err');
    } catch (err) { toast(err.message, 'err'); }
  }));

  on(el, 'click', '[data-del-vc]', async (e, b) => {
    if (!(await confirmBox('این کلاس آنلاین حذف شود؟', 'حذف کلاس'))) return;
    busy(b, async () => {
      await del(`/api/teacher/online-classes/${b.dataset.delVc}`);
      toast('کلاس آنلاین حذف شد', 'ok');
      teacherOnlineClassesView(el);
    });
  });
}

async function teacherOnlineAll(el) {
  await teacherOnlineClassesView(el);
}

async function teacherOnlineView(el) {
  const d = await api('/api/teacher/online-sessions');
  const classes = d.classes || [];
  setHead('کلاس آنلاین', 'ساخت اتاق جلسه، لینک ورود و پایان کلاس', `<button class="btn sm green" id="newOnline">${icon('video', { size: 16 })} شروع کلاس آنلاین</button>`);
  const draw = (list) => {
    el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((x) => {
      const start = Date.parse(x.starts_at), end = start + (Number(x.duration_min) || 60) * 60e3;
      const live = !x.ended_at && Date.now() >= start - 10 * 60e3 && Date.now() <= end;
      return `<div class="card"><div class="row between wrap" style="gap:10px">
        <div class="grow"><b>${esc(x.title)}</b>
          ${x.ended_at ? '<span class="badge gray">پایان‌یافته</span>' : live ? '<span class="badge green">زنده</span>' : '<span class="badge">پیش‌رو</span>'}
          <div class="tiny muted">${gradeName(x.grade)} ${esc(x.class_name)} · ${jdate(x.starts_at)} ساعت ${jtime(x.starts_at)} · ${fa(x.duration_min)} دقیقه</div></div>
        <div class="row wrap" style="gap:6px">
          <a class="btn sm ${live ? 'primary' : 'ghost'}" href="${esc(x.room_url)}" target="_blank" rel="noopener">${icon('video', { size: 14 })} ورود به اتاق</a>
          <button class="btn sm ghost" type="button" data-copy="${esc(x.room_url)}">کپی لینک</button>
          ${x.ended_at ? '' : `<button class="btn sm soft" type="button" data-end="${x.id}">پایان کلاس</button>`}
          <button class="btn sm ghost" type="button" data-del-online="${x.id}" title="حذف جلسه">${icon('trash', { size: 14 })}</button>
        </div></div></div>`;
    }).join('')}</div>` : `<div class="card">${empty('video', 'هنوز جلسهٔ آنلاینی نساخته‌اید. با دکمهٔ «شروع کلاس آنلاین» یک اتاق بسازید.')}</div>`;
  };
  draw(d.sessions || []);

  $('#newOnline').onclick = () => {
    if (!classes.length) return toast('کلاسی برای شما تعریف نشده است', 'err');
    modal({
      title: 'شروع کلاس آنلاین', wide: false,
      body: `<form class="stack" id="onForm">
        <div class="field"><label>کلاس</label><select class="input" name="class_id">${classes.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>عنوان جلسه</label><input class="input" name="title" placeholder="مثلاً: رفع اشکال ریاضی" maxlength="120"></div>
        <div class="form-grid"><div class="field"><label>مدت (دقیقه)</label><input class="input ltr" type="number" name="duration_min" value="60" min="10" max="240"></div><div class="field"><label>شروع</label><div class="tiny muted" style="padding-top:8px">همین حالا (اتاق از ۱۰ دقیقه قبل باز است)</div></div></div>
      </form>`,
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
        label: 'ساخت اتاق و شروع', primary: true, onClick: async (m) => {
          const f = formData($('#onForm', m));
          const r = await post('/api/teacher/online-sessions', { class_id: Number(f.class_id), title: f.title, duration_min: Number(f.duration_min), starts_at: new Date().toISOString() });
          toast(`اتاق کلاس «${r.class_name}» ساخته شد؛ لینک را برای دانش‌آموزان بفرستید`, 'ok');
          const nd = await api('/api/teacher/online-sessions');
          draw(nd.sessions || []);
          return true;
        },
      }],
    });
  };
  on(el, 'click', '[data-copy]', async (e, b) => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('لینک کپی شد', 'ok'); } catch { toast('کپی نشد', 'err'); } });
  on(el, 'click', '[data-end]', async (e, b) => { if (!(await confirmBox('این جلسه پایان یابد؟', 'پایان کلاس'))) return; busy(b, async () => { await post(`/api/teacher/online-sessions/${b.dataset.end}/end`); toast('جلسه پایان یافت', 'ok'); const nd = await api('/api/teacher/online-sessions'); draw(nd.sessions || []); }); });
  on(el, 'click', '[data-del-online]', async (e, b) => { if (!(await confirmBox('این جلسه حذف شود؟', 'حذف'))) return; busy(b, async () => { await del(`/api/teacher/online-sessions/${b.dataset.delOnline}`); toast('حذف شد', 'ok'); const nd = await api('/api/teacher/online-sessions'); draw(nd.sessions || []); }); });
}

// ================= اطلاعیه‌های معلم =================
async function teacherAnnouncements(el) {
  const [list, classes] = await Promise.all([api('/api/teacher/announcements'), myClasses()]);
  const grades = [...new Set(classes.map((c) => Number(c.grade)))].sort((a, b) => a - b);
  const targetText = (a) => {
    if (a.target_type === 'all') return 'همهٔ دانش‌آموزان';
    let ids = [];
    try { ids = JSON.parse(a.target_value || '[]'); } catch { ids = []; }
    if (a.target_type === 'grade') return ids.map((g) => `پایه ${gradeName(g)}`).join('، ');
    return ids.map((id) => { const c = classes.find((x) => Number(x.id) === Number(id)); return c ? `${gradeName(c.grade)} — ${c.name}` : ''; }).filter(Boolean).join('، ');
  };
  setHead('اطلاعیه‌ها', 'ارسال پیام گروهی به کلاس، پایه یا همهٔ دانش‌آموزان', `<button class="btn sm" id="newAnn">${icon('megaphone', { size: 16 })} اطلاعیهٔ جدید</button>`);
  el.innerHTML = list.length ? `<div class="stack" style="gap:10px">${list.map((a) => `<div class="card"><div class="row between wrap" style="gap:8px">
      <div class="grow"><b>${esc(a.emoji || '📢')} ${esc(a.title)}</b>
        <div class="tiny muted">به: ${esc(targetText(a))} · ${jdate(a.created_at)} · دیده‌شده: ${fa(a.seen || 0)} از ${fa(a.audience || 0)}</div>
        <p class="small" style="margin:6px 0 0;white-space:pre-wrap">${esc(a.body)}</p>
        <div class="row wrap" style="gap:6px;margin-top:8px"><button type="button" class="btn sm soft" data-ann-view="${a.id}">${icon('eye', { size: 14 })} گزارش بازدید</button><button type="button" class="btn sm soft" data-ann-sms="${a.id}">${icon('message', { size: 14 })} پیامک به والدین</button></div></div></div></div>`).join('')}</div>`
    : `<div class="card">${empty('megaphone', 'هنوز اطلاعیه‌ای نفرستاده‌اید.')}</div>`;

  on(el, 'click', '[data-ann-view]', async (_e, b) => {
    const a = await api('/api/teacher/announcements/' + b.dataset.annView);
    const people = a.people || [];
    const rows = people.slice().sort((x, y) => String(y.seen_at || '').localeCompare(String(x.seen_at || ''))).map((p) => `<div class="list-item"><span class="ib ${p.seen_at ? 'green' : 'sun'}">${icon('eye', { size: 15 })}</span><div class="grow"><b class="small">${esc(p.full_name)}</b><div class="tiny muted">${p.role === 'parent' ? 'والد' : p.role === 'teacher' ? 'معلم' : 'دانش‌آموز'}${p.class_name ? ' · ' + esc(p.class_name) : ''}</div></div><span class="badge ${p.seen_at ? 'green' : 'gray'}">${p.seen_at ? 'دیده: ' + jdate(p.seen_at) : 'ندیده'}</span></div>`).join('');
    modal({ title: `${icon('eye', { size: 16 })} گزارش بازدید «${esc(a.title)}»`, wide: true, body: rows ? `<div class="list" style="max-height:65vh;overflow:auto">${rows}</div>` : '<div class="card">' + empty('users', 'مخاطبی برای این اطلاعیه پیدا نشد') + '</div>' });
  });
  on(el, 'click', '[data-ann-sms]', async (_e, b) => {
    const pre = await post('/api/teacher/announcements/' + b.dataset.annSms + '/sms', {});
    if (!pre.audience) return toast('برای مخاطبان این اطلاعیه شماره‌ای ثبت نشده است', 'err');
    if (!(await confirmBox(`برای ${fa(pre.audience)} نفر پیامک ارسال شود؟${pre.simulated ? ' (حالت شبیه‌سازی)' : ''}`, 'ارسال پیامک'))) return;
    const r = await post('/api/teacher/announcements/' + b.dataset.annSms + '/sms', { confirm_send: true });
    toast(`پیامک: ${fa(r.sent)} ارسال${r.failed ? '، ' + fa(r.failed) + ' ناموفق' : ''}${r.simulated ? ' (شبیه‌سازی)' : ''}`, r.failed ? 'error' : 'ok');
  });
  $('#newAnn').onclick = () => {
    if (!classes.length) return toast('کلاسی برای شما تعریف نشده است', 'err');
    modal({
      title: 'اطلاعیهٔ جدید', wide: true,
      body: `<form class="stack" id="annForm">
        <div class="field"><label>عنوان</label><input class="input" name="title" maxlength="150" required placeholder="مثلاً: تعطیلی کلاس فردا"></div>
        <div class="field"><label>متن اطلاعیه</label><textarea class="input" name="body" rows="4" maxlength="3000" required></textarea></div>
        <div class="field"><label>ارسال به</label><select class="input" id="annTarget">
          <option value="class">کلاس‌های مشخص (کلاس‌به‌کلاس)</option>
          <option value="grade">پایه‌ها</option>
          <option value="all">همهٔ دانش‌آموزان</option>
        </select></div>
        <div class="field" id="annClassBox"><label>کلاس‌ها</label><div class="row wrap" style="gap:8px">${classes.map((c) => `<label class="chip"><input type="checkbox" name="class_ids" value="${c.id}" hidden> ${gradeName(c.grade)} — ${esc(c.name)}</label>`).join('')}</div></div>
        <div class="field" id="annGradeBox" hidden><label>پایه‌ها</label><div class="row wrap" style="gap:8px">${grades.map((g) => `<label class="chip"><input type="checkbox" name="grades" value="${g}" hidden> پایه ${gradeName(g)}</label>`).join('')}</div></div>
        <div class="field"><label>ایموجی</label><input class="input" name="emoji" value="📢" maxlength="8" style="width:90px"></div>
      </form>`,
      onOpen: (m) => {
        const sync = () => {
          const v = $('#annTarget', m).value;
          $('#annClassBox', m).hidden = v !== 'class';
          $('#annGradeBox', m).hidden = v !== 'grade';
        };
        $('#annTarget', m).onchange = sync; sync();
        on(m, 'change', '.chip input', (_e, inp) => inp.parentElement.classList.toggle('on', inp.checked));
      },
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
        label: 'ارسال اطلاعیه', primary: true, onClick: async (m) => {
          const f = formData($('#annForm', m));
          const type = $('#annTarget', m).value;
          const body = { title: f.title, body: f.body, emoji: f.emoji, target_type: type };
          if (type === 'class') body.class_ids = $$('input[name=class_ids]:checked', m).map((i) => Number(i.value));
          if (type === 'grade') body.grades = $$('input[name=grades]:checked', m).map((i) => Number(i.value));
          if (type === 'class' && !body.class_ids.length) { toast('حداقل یک کلاس انتخاب کنید', 'err'); return false; }
          if (type === 'grade' && !body.grades.length) { toast('حداقل یک پایه انتخاب کنید', 'err'); return false; }
          await post('/api/teacher/announcements', body);
          toast('اطلاعیه ارسال شد', 'ok');
          teacherAnnouncements(el);
          return true;
        },
      }],
    });
  };
}

// ================= جست‌وجوی سراسری معلم =================
async function teacherSearch(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  setHead('جست‌وجو', 'دانش‌آموز، تکلیف، آزمون یا فایل آموزشی');
  const box = (title, rows, hrefFn, labelFn, subFn) => rows.length ? `<div class="card"><div class="card-title">${title} <span class="badge gray">${fa(rows.length)}</span></div><div class="list">${rows.map((r) => `<a class="list-item" href="${hrefFn(r)}"><div class="grow"><b class="small">${labelFn(r)}</b><div class="tiny muted">${subFn(r)}</div></div>${icon('chevron-left', { size: 16 })}</a>`).join('')}</div></div>` : '';
  const input = `<div class="card" style="margin-bottom:12px"><form id="tSearchForm" class="row" style="gap:8px"><input class="input grow" id="tSearch" placeholder="نام دانش‌آموز، عنوان تکلیف، آزمون یا فایل…" value="${esc(q)}"><button class="btn sm" type="submit">جست‌وجو</button></form></div>`;
  if (q.trim().length < 2) {
    el.innerHTML = input + `<div class="card">${empty('search', 'حداقل دو حرف بنویسید.')}</div>`;
  } else {
    const d = await api(`/api/teacher/search?q=${encodeURIComponent(q)}`);
    el.innerHTML = input + `<div class="stack" style="gap:10px">
      ${box('دانش‌آموزان', d.students, (s) => `#/students/${s.id}`, (s) => esc(s.full_name), (s) => `${gradeName(s.grade)} ${esc(s.class_name || '')}`)}
      ${box('تکالیف', d.assignments, (a) => `#/assignments?class=`, (a) => esc(a.title), (a) => `مهلت ${jdate(a.deadline)}`)}
      ${box('آزمون‌ها', d.exams, (x) => `#/exams/${x.id}`, (x) => esc(x.title), () => 'آزمون')}
      ${box('فایل‌های آموزشی', d.materials, () => `#/materials`, (m) => esc(m.title), (m) => (m.kind === 'video' ? 'ویدیو' : m.kind === 'pdf' ? 'PDF' : 'فایل'))}
      ${(!d.students.length && !d.assignments.length && !d.exams.length && !d.materials.length) ? `<div class="card">${empty('search', 'چیزی پیدا نشد.')}</div>` : ''}
    </div>`;
  }
  const f = $('#tSearchForm', el);
  if (f) f.onsubmit = (e) => { e.preventDefault(); const v = $('#tSearch', el).value.trim(); location.hash = v ? '#/search?q=' + encodeURIComponent(v) : '#/search'; };
}

// ================= دانش‌آموزان =================
async function students(el) {
  const [classes, overview] = await Promise.all([myClasses(), api('/api/teacher/overview').catch(() => ({}))]);
  const allCenterClasses = overview?.all_classes || classes;
  const q = {};
  const m = /class=(\d+)/.exec(location.hash); if (m) q.class_id = m[1];
  setHead('عملکرد دانش‌آموزان', 'امتیاز، رتبه، ثبت و انتقال کلاس دانش‌آموزان', `<button class="btn sm" id="classReportBtn">کارنامهٔ کلاسی</button> <button class="btn sm" id="tAddStudent">${icon('user-plus', { size: 16 })} ثبت دانش‌آموز جدید</button>`);
  let lastList = [];
  const draw = async () => {
    const list = await api(`/api/teacher/students?${qs(q)}`);
    lastList = list;
    el.innerHTML = filterBar(classes, q) + `<div class="card"><input class="input" id="sSearch" placeholder=" جستجوی نام…" style="margin-bottom:12px"><div class="table-wrap"><table class="table"><thead><tr><th>رتبه پایه</th><th>دانش‌آموز</th><th>کلاس</th><th>امتیاز</th><th>سطح</th><th>میانگین آزمون</th><th>غیبت ماه</th><th>مطالعه هفته</th><th>عملیات</th></tr></thead><tbody id="sBody">
      ${list.map((s) => `<tr class="click" data-href="#/students/${s.id}" data-name="${esc(s.full_name)}"><td><b>${fa(s.rank)}</b></td><td>${esc(s.full_name)}</td><td>${gradeName(s.grade)} ${esc(s.class_name)}</td><td><b>${fa(s.points)}</b></td><td>${s.level.name}</td>
      <td>${s.avg_percent == null ? '—' : `<span class="badge ${s.avg_percent >= 75 ? 'green' : s.avg_percent >= 50 ? 'yellow' : 'red'}">${pct(s.avg_percent)}</span>`}</td><td>${s.absences ? `<span class="neg">${fa(s.absences)}</span>` : '۰'}</td><td>${fa(s.week_minutes)} دقیقه</td>
      <td><div class="row wrap" style="gap:4px"><button type="button" class="btn sm soft" data-score="${s.id}" data-name="${esc(s.full_name)}" title="ثبت نمره مثبت یا منفی کلاسی" style="padding:3px 8px;font-size:11px;display:inline-flex;align-items:center;gap:4px">${icon('star', { size: 13 })} نمره کلاسی (+/-)</button><button type="button" class="btn sm soft" data-transfer="${s.id}" data-name="${esc(s.full_name)}" data-cls="${s.class_id}" title="انتقال به کلاس دیگر" style="padding:3px 8px;font-size:11px;display:inline-flex;align-items:center;gap:4px">${icon('arrow-right-left', { size: 13 })} انتقال کلاس</button><button type="button" class="btn sm ghost" data-remove-class="${s.id}" data-name="${esc(s.full_name)}" title="حذف دانش‌آموز از لیست این کلاس" style="padding:3px 8px;font-size:11px;display:inline-flex;align-items:center;gap:4px;color:#b91c1c">${icon('trash', { size: 13 })} حذف از کلاس</button></div></td></tr>`).join('')}</tbody></table></div></div>`;
    bindFilter(el, q, draw);
    $('#sSearch', el).oninput = (e) => $$('#sBody tr', el).forEach((tr) => { tr.style.display = tr.dataset.name.includes(e.target.value.trim()) ? '' : 'none'; });
  };
  await draw();

  $('#classReportBtn').onclick = () => {
    if (!lastList.length) return toast('دانش‌آموزی برای کارنامه نیست', 'err');
    printOverlay(lastList.map((st) => `<div style="border:1px solid #cbd5e1;border-radius:10px;padding:12px;margin-bottom:10px;break-inside:avoid">
      <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0b5f66;padding-bottom:6px;margin-bottom:8px"><b>${esc(st.full_name)}</b><span style="font-size:12px;color:#475569">${gradeName(st.grade)} ${esc(st.class_name || '')}</span></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:13px">
        <div><b>رتبه پایه:</b> ${fa(st.rank)}</div><div><b>امتیاز:</b> ${fa(st.points)}</div><div><b>سطح:</b> ${esc(st.level.name)}</div>
        <div><b>میانگین آزمون:</b> ${st.avg_percent == null ? '—' : pct(st.avg_percent)}</div><div><b>غیبت ماه:</b> ${fa(st.absences)}</div><div><b>مطالعه هفته:</b> ${fa(st.week_minutes)} دقیقه</div>
      </div></div>`).join(''), 'کارنامهٔ کلاسی');
  };

  const openTransferModal = (sid, sname, curCls) => {
    const targets = allCenterClasses.filter((c) => c.id !== curCls);
    if (!targets.length) return toast('کلاس مقصد دیگری برای انتقال وجود ندارد', 'err');
    modal({
      title: `انتقال «${esc(sname)}» به کلاس دیگر`,
      body: `<form id="tMoveForm" class="stack">
        <p class="small muted">کلاس مقصد را انتخاب کنید. با انتقال دانش‌آموز، کلاس و پایهٔ او به‌روزرسانی می‌شود.</p>
        <div class="field"><label for="tMvCls">کلاس مقصد</label><select class="input" id="tMvCls" name="class_id">${targets.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div>
      </form>`,
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'انتقال دانش‌آموز',
          onClick: async (m) => {
            const cid = Number($('#tMvCls', m).value);
            try {
              await post(`/api/teacher/students/${sid}/move`, { class_id: cid });
              toast(`«${sname}» با موفقیت منتقل شد`, 'ok');
              classesCache = null;
              draw();
              return true;
            } catch (err) {
              toast(err.message || 'خطا در انتقال دانش‌آموز', 'err');
              return false;
            }
          }
        }
      ]
    });
  };

  on(el, 'click', '[data-score]', (e, btn) => {
    e.stopPropagation();
    openClassScoreModal(Number(btn.dataset.score), btn.dataset.name, draw);
  });
  on(el, 'click', '[data-transfer]', (e, btn) => {
    e.stopPropagation();
    openTransferModal(Number(btn.dataset.transfer), btn.dataset.name, Number(btn.dataset.cls));
  });
  on(el, 'click', '[data-remove-class]', async (e, btn) => {
    e.stopPropagation();
    const sid = Number(btn.dataset.removeClass);
    const name = btn.dataset.name || 'این دانش‌آموز';
    const ok = await confirmBox(`«${name}» بایگانی شود؟ از فهرست فعال کلاس خارج می‌شود و در بخش بایگانی قابل مشاهده است. مدیر می‌تواند او را بازیابی کند.`, 'بایگانی دانش‌آموز', 'red');
    if (!ok) return;
    busy(btn, async () => {
      await post(`/api/teacher/students/${sid}/unassign`, {});
      toast(`«${name}» بایگانی شد`, 'ok');
      classesCache = null;
      draw();
    });
  });

  const addStBtn = document.getElementById('tAddStudent');
  if (addStBtn) addStBtn.onclick = () => {
    if (!classes.length) return toast('شما هنوز کلاسی برای ثبت دانش‌آموز ندارید', 'err');
    const knownSchools = [...new Set([...(overview?.schools || [])])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fa'));
    modal({
      title: 'ثبت دستی دانش‌آموز جدید',
      body: `<form id="tAddStForm" class="stack">
        <div class="field"><label for="tStName">نام و نام خانوادگی *</label><input class="input" id="tStName" name="full_name" required maxlength="80" placeholder="مثلاً محمد رضایی"></div>
        <div class="field"><label for="tStNc">کد ملی (۱۰ رقم) *</label><input class="input ltr num" id="tStNc" name="national_code" required maxlength="10" placeholder="0123456789"></div>
        <div class="field"><label for="tStUser">نام کاربری (اختیاری — پیش‌فرض: کد ملی)</label><input class="input ltr" id="tStUser" name="username" maxlength="40" autocomplete="off" placeholder="مثلاً student1 یا 4021"></div>
        <div class="field"><label for="tStPass">رمز عبور (اختیاری — پیش‌فرض: کد ملی)</label><input class="input ltr" id="tStPass" name="password" type="password" maxlength="100" autocomplete="new-password" placeholder="حداقل ۴ کاراکتر"></div>
        <div class="field"><label for="tStCls">کلاس *</label><select class="input" id="tStCls" name="class_id">${classes.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="tStGen">جنسیت</label><select class="input" id="tStGen" name="gender"><option value="m">پسر</option><option value="f">دختر</option></select></div>
        <div class="field"><label for="tStSchoolSel">مدرسه</label>
          <select class="input" id="tStSchoolSel" name="school_sel">
            <option value="">-- بدون انتخاب / نامشخص --</option>
            ${knownSchools.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}
            <option value="__new__">➕ سایر / افزودن مدرسه جدید...</option>
          </select>
          <input class="input" id="tStSchoolNew" name="school_new" placeholder="نام مدرسه جدید را وارد کنید" style="display:none;margin-top:6px" maxlength="100">
        </div>
        <div class="field"><label for="tStPhone">شماره موبایل والدین (اختیاری)</label><input class="input ltr num" id="tStPhone" name="parent_phone" maxlength="11" placeholder="09123456789"></div>
      </form>`,
      onOpen: (m) => {
        const sel = $('#tStSchoolSel', m), inp = $('#tStSchoolNew', m);
        if (sel && inp) {
          sel.onchange = () => {
            const isNew = sel.value === '__new__';
            inp.style.display = isNew ? '' : 'none';
            if (isNew) inp.focus();
          };
        }
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ثبت‌نام دانش‌آموز',
          onClick: async (m) => {
            const f = $('#tAddStForm', m);
            const d = formData(f);
            const school = f.school_sel ? (f.school_sel.value === '__new__' ? (f.school_new?.value || '').trim() : f.school_sel.value) : (d.school || '');
            d.school = school;
            if (!d.full_name?.trim()) { toast('نام و نام خانوادگی را وارد کنید', 'err'); return false; }
            if (!d.national_code?.trim()) { toast('کد ملی را وارد کنید', 'err'); return false; }
            try {
              const r = await post('/api/teacher/students', d);
              toast('دانش‌آموز با موفقیت ثبت شد', 'ok');
              await modal({
                title: 'ثبت‌نام با موفقیت انجام شد',
                body: `<div class="stack small"><div><b>${esc(d.full_name)}</b> در کلاس ثبت شد.</div><div class="badge green" style="padding:8px">${esc(r.credentials?.student || '')}</div></div>`,
                actions: [{ label: 'متوجه شدم', value: true }]
              });
              classesCache = null;
              draw();
              return true;
            } catch (err) {
              toast(err.message || 'خطا در ثبت دانش‌آموز', 'err');
              return false;
            }
          }
        }
      ]
    });
  };

  on(el, 'click', 'tr[data-href]', (e, tr) => {
    if (e.target.closest('button, [data-transfer], [data-score]')) return;
    location.hash = tr.dataset.href;
  });
}

export function studentDetailHtml(d) {
  const att = d.attendance;
  return `<div class="grid c3"><div class="card tint-violet"><div class="row">${avatar(d.info.avatar, 'lg')}<div><h3>${esc(d.info.full_name)}</h3><div class="small muted">پایه ${gradeName(d.info.grade)} • کلاس ${esc(d.info.class_name)}</div><div class="small">${esc(d.info.school || '')}</div></div></div>
    <div class="row" style="margin-top:14px;gap:8px"><div class="card flat grow center" style="padding:10px"><b style="font-size:20px">${fa(d.points)}</b><div class="tiny muted">امتیاز</div></div><div class="card flat grow center" style="padding:10px"><b style="font-size:20px">${fa(d.level.index)}</b><div class="tiny muted">${d.level.name}</div></div></div></div>
    <div class="card"><div class="card-title"><span class="ib green">${icon('calendar', { size: 18 })}</span>حضور</div><div class="list"><div class="list-item">${icon('check-circle', { size: 16 })} حاضر<b style="margin-inline-start:auto">${fa(att.present || 0)}</b></div><div class="list-item">${icon('user-x', { size: 16 })} غایب<b class="neg" style="margin-inline-start:auto">${fa(att.absent || 0)}</b></div><div class="list-item">${icon('message', { size: 16 })} با اطلاع<b style="margin-inline-start:auto">${fa(att.excused || 0)}</b></div></div></div>
    <div class="card"><div class="card-title"><span class="ib sun">${icon('timer', { size: 18 })}</span>برنامه این هفته</div>${d.week.plan.map((p) => `<div style="margin-bottom:8px"><div class="row between small"><span>${esc(p.subject)}</span><span>${fa(p.done)} از ${fa(p.target)}</span></div>${progress((p.done / p.target) * 100, 'orange sm')}</div>`).join('') || empty('calendar', 'برنامه‌ای تعیین نشده')}</div></div>
    <div class="grid c2" style="margin-top:18px"><div class="card"><div class="card-title"><span class="ib">${icon('trend', { size: 18 })}</span>روند پیشرفت ماهانه</div>${d.progress.length ? lineChart(d.progress.map((p) => JMONTHS[jparts(p.month + '-15')[1] - 1]), [{ name: 'میانگین درصد', color: '#0B5F66', values: d.progress.map((p) => p.avg) }], { max: 100, height: 180 }) : empty('trend', 'داده کافی نیست')}</div>
    <div class="card"><div class="card-title"><span class="ib">${icon('file-check', { size: 18 })}</span>تسلط درس‌ها (۶۰ روز اخیر)</div>${d.insights.map((x) => `<div style="margin-bottom:10px"><div class="row between small"><b>${subjIcon(x.s)} ${esc(x.s)}</b><span>${pct(x.pct)}</span></div>${progress(x.pct, x.pct >= 75 ? 'green' : x.pct >= 50 ? 'orange' : '')}</div>`).join('') || empty('file-check', 'بدون داده')}</div></div>
    <div class="card" style="margin-top:18px"><div class="card-title"><span class="ib">${icon('award', { size: 18 })}</span>آخرین آزمون‌ها</div><div class="table-wrap"><table class="table"><thead><tr><th>آزمون</th><th>تاریخ</th><th>درصد</th><th>رتبه</th></tr></thead><tbody>${d.results.map((r) => `<tr><td>${esc(r.title)}</td><td class="tiny">${jdate(r.created_at)}</td><td><b>${pct(r.percent)}</b></td><td>${fa(r.rank)} از ${fa(r.of)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function openIndividualAsg(sid, name, onDone) {
  let attachment = null;
  modal({
    title: `تکلیف فردی برای ${esc(name)}`, wide: true,
    body: `<form class="stack" id="oneAsgForm"><div class="form-grid"><div class="field"><label>عنوان تکلیف</label><input class="input" name="title" required placeholder="مثلاً: تمرین هدفمند فصل ۳"></div><div class="field"><label>درس</label><input class="input" name="subject" placeholder="ریاضی"></div></div>
      <div class="field"><label>توضیحات</label><textarea class="input" name="description" placeholder="انتظار از دانش‌آموز را بنویسید"></textarea></div>
      <div class="form-grid"><div class="field"><label>تاریخ مهلت</label>${dateField('oneAsgDay', addDays(state.me.today, 3), { minYear: 1404, maxYear: 1406 })}</div><div class="field"><label>ساعت</label><input class="input ltr" type="time" name="time" value="20:00"></div><div class="field"><label>امتیاز</label><input class="input ltr" type="number" name="reward_points" value="5" min="0" max="50"></div></div>
      <div class="field"><label>پیوست (اختیاری)</label><input class="input" type="file" id="oneAsgFile"></div></form>`,
    onOpen: (m) => { on(m, 'change', '#oneAsgFile', async (_e, inp) => { const file = inp.files?.[0]; if (!file) { attachment = null; return; } try { attachment = await fileToData(file, 20); } catch (err) { toast(err.message, 'err'); inp.value = ''; } }); },
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, { label: 'ارسال تکلیف', onClick: async (m) => {
      const f = formData($('#oneAsgForm', m)); const day = readDate(m, 'oneAsgDay'); if (!day) throw new Error('تاریخ مهلت را کامل کنید');
      await post('/api/teacher/assignments', { title: f.title, subject: f.subject, description: f.description, reward_points: Number(f.reward_points) || 0, student_ids: [sid], deadline: tehranIso(day, f.time), file: attachment?.data, file_name: attachment?.name });
      toast('تکلیف فردی ارسال شد', 'ok'); onDone?.();
    } }],
  });
}

async function studentDetail(el, { id }) {
  const d = await api(`/api/teacher/students/${id}`);
  setHead(esc(d.info.full_name), 'پرونده عملکرد، مسیر یادگیری و یادداشت مشاوره', `<button class="btn soft sm" id="tProgBtn">تحلیل جامع پیشرفت</button> <a class="btn soft sm" href="#/exams/new?student=${id}">آزمون فردی</a> <button class="btn soft sm" id="tAsgOne">تکلیف فردی</button> <a class="btn ghost sm" href="#/students">→ دانش‌آموزان</a> <button class="btn soft sm" id="tDetailMove">${icon('arrow-right-left', { size: 14 })} انتقال کلاس</button> <a class="btn soft sm" href="#/messages/${id}">${icon('message', { size: 16 })} پیام</a> <button class="btn sm" id="givePts">${icon('star', { size: 16 })} امتیاز کلاسی</button>`);
  let steps = d.path.steps.map((s) => ({ ...s }));
  let summary = d.path.summary || '';
  el.innerHTML = studentDetailHtml(d) + `
    <div class="grid c2" style="margin-top:18px"><div class="card tint-teal"><div class="card-title"><span class="ib">${icon('sparkles', { size: 18 })}</span>مسیر یادگیری هوشمند پیشنهادی<button class="btn soft sm more" id="regen">${icon('sparkles', { size: 16 })} بازتولید هوشمند</button></div>
      <textarea class="input" id="lpSummary" style="min-height:50px;margin-bottom:10px">${esc(summary)}</textarea><div id="lpSteps"></div>
      <div class="row" style="margin-top:10px"><button class="btn ghost sm" id="addStep">${icon('plus', { size: 16 })} گام جدید</button><span class="grow"></span><button class="btn green" id="savePath">${icon('check', { size: 16 })} ذخیره مسیر</button></div></div>
    <div class="card"><div class="card-title"><span class="ib sun">${icon('clipboard', { size: 18 })}</span>یادداشت مشاوره‌ای (قابل مشاهده برای والدین)</div>
      <form id="noteForm" class="stack"><textarea class="input" name="body" placeholder="مثلاً: در حل مسئله خلاق است؛ پیشنهاد می‌شود…" required></textarea><button class="btn sm" style="align-self:flex-end">افزودن یادداشت</button></form>
      <div class="list" style="margin-top:10px">${d.notes.map((n) => `<div class="list-item" style="align-items:flex-start"><span>${icon('file-text', { size: 16 })}</span><div class="grow"><div class="small">${esc(n.body)}</div><div class="tiny muted">${esc(n.teacher || '')} • ${jdate(n.created_at)}</div></div></div>`).join('') || empty('file-text', 'یادداشتی ثبت نشده')}</div></div></div>`;
  const KINDS = { review: 'مرور', practice: 'تمرین', challenge: 'چالش', habit: 'عادت' };
  const drawSteps = () => {
    $('#lpSteps', el).innerHTML = steps.map((s, i) => `<div class="card flat" style="padding:10px;margin-bottom:8px"><div class="row"><b class="small">${fa(i + 1)}.</b><input class="input" data-st="${i},title" value="${esc(s.title)}"><select class="input" data-st="${i},kind" style="width:110px">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${s.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="icon-btn" data-rm="${i}" aria-label="حذف">${icon('trash', { size: 16 })}</button></div>
      <textarea class="input" data-st="${i},detail" style="min-height:44px;margin-top:6px">${esc(s.detail || '')}</textarea>${s.done ? '<span class="badge green" style="margin-top:4px">انجام‌شده توسط دانش‌آموز</span>' : ''}</div>`).join('');
  };
  drawSteps();
  $('#tProgBtn')?.addEventListener('click',()=>busy($('#tProgBtn'),async()=>{
    try{ const pr=await api(`/api/teacher/students/${id}/progress`); modal({title:'تحلیل جامع پیشرفت',wide:true,body:progressReportHtml(pr)}); }
    catch(err){ toast(err.message,'err'); }
  }));
  on(el, 'input', '[data-st]', (e, t) => { const [i, k] = t.dataset.st.split(','); steps[i][k] = t.value; });
  on(el, 'change', 'select[data-st]', (e, t) => { const [i, k] = t.dataset.st.split(','); steps[i][k] = t.value; });
  on(el, 'click', '[data-rm]', (e, b) => { steps.splice(Number(b.dataset.rm), 1); drawSteps(); });
  $('#addStep', el).onclick = () => { steps.push({ title: '', detail: '', kind: 'practice' }); drawSteps(); };
  $('#regen', el).onclick = (e) => busy(e.target, async () => { const g = await post(`/api/teacher/students/${id}/path/regenerate`); steps = g.steps; $('#lpSummary', el).value = g.summary; drawSteps(); toast('پیشنهاد جدید ساخته شد؛ پس از بازبینی ذخیره کنید'); });
  $('#savePath', el).onclick = (e) => busy(e.target, async () => { await put(`/api/teacher/students/${id}/path`, { steps, summary: $('#lpSummary', el).value }); toast('مسیر یادگیری ذخیره شد', 'ok'); });
  $('#noteForm', el).onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await post(`/api/teacher/students/${id}/notes`, formData(e.target)); toast('یادداشت ثبت شد', 'ok'); studentDetail(el, { id }); }); };
  const moveBtn = document.getElementById('tDetailMove');
  if (moveBtn) moveBtn.onclick = async () => {
    const overview = await api('/api/teacher/overview').catch(() => ({}));
    const targets = (overview.all_classes || []).filter((c) => c.id !== d.info.class_id);
    if (!targets.length) return toast('کلاس مقصد دیگری برای انتقال وجود ندارد', 'err');
    modal({
      title: `انتقال «${esc(d.info.full_name)}» به کلاس دیگر`,
      body: `<form id="tMvDForm" class="stack">
        <p class="small muted">کلاس مقصد را انتخاب کنید. با انتقال دانش‌آموز، کلاس و پایهٔ او به‌روزرسانی می‌شود.</p>
        <div class="field"><label for="tMvDCls">کلاس مقصد</label><select class="input" id="tMvDCls" name="class_id">${targets.map((c) => `<option value="${c.id}">${gradeName(c.grade)} ${esc(c.name)}</option>`).join('')}</select></div>
      </form>`,
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'انتقال دانش‌آموز',
          onClick: async (m) => {
            const cid = Number($('#tMvDCls', m).value);
            try {
              await post(`/api/teacher/students/${id}/move`, { class_id: cid });
              toast('دانش‌آموز با موفقیت منتقل شد', 'ok');
              classesCache = null;
              studentDetail(el, { id });
              return true;
            } catch (err) {
              toast(err.message || 'خطا در انتقال دانش‌آموز', 'err');
              return false;
            }
          }
        }
      ]
    });
  };
  $('#givePts').onclick = () => openClassScoreModal(id, d.info.full_name, () => studentDetail(el, { id }));
}

// ================= برنامه پومودوروی هفتگی =================
async function plans(el) {
  const classes = await myClasses();
  let classId = classes[0]?.id, week = null, period = 'week';
  const shiftMonth = (key, delta) => { const [y, m] = key.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1 + delta, 1)); return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-01`; };
  setHead('برنامه پومودورو', 'تعیین تعداد پومودوروی هر درس به‌صورت هفتگی یا ماهانه و بررسی اجرای آن');
  if (!classes.length) { el.innerHTML = `<div class="card">${empty('users', 'کلاسی به شما اختصاص داده نشده')}</div>`; return; }
  const planRow = ({ subject, target }, index) => `<div class="row">
    <span class="grow">${subject ? subjIcon(subject) : icon('book', { size: 16 })} <input class="input" data-ps="${index}" value="${esc(subject)}" placeholder="نام درس" aria-label="نام درس ردیف ${fa(index + 1)}" style="display:inline-block;width:calc(100% - 30px)"></span>
    <input class="input" type="number" min="0" max="30" data-pt="${index}" value="${target}" aria-label="تعداد پومودورو برای ${esc(subject || 'درس ردیف ' + fa(index + 1))}" style="width:80px">
  </div>`;
  const load = async () => {
    const d = await api(`/api/teacher/study-plans?class_id=${classId}&period=${period}${week ? `&week=${week}` : ''}`);
    week = d.week_start;
    const isCurrent = period === 'month' ? week >= state.me.today.slice(0, 8) + '01' : week >= addDays(state.me.today, -6);
    setHead(period === 'month' ? 'برنامه پومودوروی ماهانه' : 'برنامه پومودوروی هفتگی', 'تعیین تعداد پومودوروی هر درس و بررسی اجرای دانش‌آموزان');
    const total = d.plan.reduce((a, p) => a + p.target, 0);
    const items = d.plan.length ? d.plan : d.subjects.map((s) => ({ subject: s, target: 0 }));
    el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="row wrap"><div class="chips">${classes.map((c) => `<button class="chip ${c.id === classId ? 'on' : ''}" data-cls="${c.id}">کلاس ${clsLabel(c)}</button>`).join('')}</div><div class="seg"><button data-period="week" class="${period === 'week' ? 'on' : ''}">هفتگی</button><button data-period="month" class="${period === 'month' ? 'on' : ''}">ماهانه</button></div><span class="grow"></span>
      <div class="row"><button class="btn ghost sm" id="prevW">→ ${period === 'month' ? 'ماه قبل' : 'هفته قبل'}</button><b class="small">${period === 'month' ? 'ماه ' : 'هفته '}${jdate(week, { year: false })}</b><button class="btn ghost sm" id="nextW" ${isCurrent ? 'disabled' : ''}>${period === 'month' ? 'ماه بعد' : 'هفته بعد'} ←</button></div></div></div>
      <div class="grid c3"><div class="card"><div class="card-title"><span class="ib sun">${icon('target', { size: 18 })}</span>برنامه هفته (${fa(total)} پومودورو)</div>
        <div class="stack" id="planItems">${items.map(planRow).join('')}</div>
        <div class="row" style="margin-top:12px"><button class="btn ghost sm" id="addP">${icon('plus', { size: 16 })} درس</button><span class="grow"></span><button class="btn" id="saveP">${icon('check', { size: 16 })} ذخیره برنامه</button></div>
        <div class="tiny muted" style="margin-top:8px">${period === 'week' ? 'در پایان هفته، دانش‌آموزانی که برنامه را کامل اجرا نکنند ۱۰ امتیاز منفی می‌گیرند.' : 'برنامهٔ ماهانه برای ثبت هدف ماهانه و پیگیری اجرای دانش‌آموزان است.'}</div></div>
      <div class="card span2"><div class="card-title"><span class="ib">${icon('search', { size: 18 })}</span>بررسی هفتگی اجرای برنامه</div><div class="table-wrap" style="max-height:520px"><table class="table"><thead><tr><th>دانش‌آموز</th>${d.plan.map((p) => `<th>${esc(p.subject)}</th>`).join('')}<th style="min-width:140px">پیشرفت</th></tr></thead><tbody>
        ${d.students.sort((a, b) => b.rate - a.rate).map((s) => `<tr><td>${esc(s.full_name)}</td>${d.plan.map((p) => `<td class="${(s.done[p.subject] || 0) >= p.target ? 'pos' : ''}">${fa(s.done[p.subject] || 0)} از ${fa(p.target)}</td>`).join('')}<td><div class="row">${progress(s.rate, s.rate >= 100 ? 'green sm' : 'orange sm')}<b class="small">${pct(s.rate)}</b></div></td></tr>`).join('')}</tbody></table></div></div></div>`;
    const read = () => $$('[data-ps]', el).map((inp, i) => ({ subject: inp.value.trim(), target: Number(en($(`[data-pt="${i}"]`, el).value)) || 0 }));
    $('#addP', el).onclick = () => {
      const index = $$('[data-ps]', el).length;
      $('#planItems', el).insertAdjacentHTML('beforeend', planRow({ subject: '', target: 1 }, index));
      $(`[data-ps="${index}"]`, el).focus();
    };
    $('#saveP', el).onclick = (e) => busy(e.currentTarget, async () => {
      await post('/api/teacher/study-plans', { class_id: classId, week, period, items: read() });
      toast('برنامه هفته ذخیره شد', 'ok');
      await load();
    });
    $('#prevW', el).onclick = () => { week = period === 'month' ? shiftMonth(week, -1) : addDays(week, -7); load(); };
    $('#nextW', el).onclick = () => { week = period === 'month' ? shiftMonth(week, 1) : addDays(week, 7); load(); };
  };
  on(el, 'click', '[data-cls]', (e, b) => { classId = Number(b.dataset.cls); load(); });
  on(el, 'click', '[data-period]', (e, b) => { period = b.dataset.period; week = null; load(); });
  await load();
}

// بارگذاری تکه‌ای فایل‌های حجیم (چند اتصال موازی + ادامه پس از قطعی)
async function uploadLargeMaterial(file, meta, onProgress) {
  const key = `roshd-upload:${file.name}:${file.size}:${file.lastModified}`;
  let uploadId = null, chunkSize = 4 * 1024 * 1024, total = Math.ceil(file.size / chunkSize), received = new Set(), bytes = 0;
  const saved = localStorage.getItem(key);
  if (saved) {
    try {
      const st = await api(`/api/teacher/materials/upload/status?uploadId=${encodeURIComponent(saved)}`);
      if (st && st.ok && Number(st.size) === file.size) {
        uploadId = saved; chunkSize = st.chunkSize || chunkSize; total = st.total || total;
        received = new Set(st.received || []); bytes = Number(st.bytes) || 0;
      }
    } catch { /* نشست قدیمی قابل استفاده نیست */ }
  }
  if (!uploadId) {
    const init = await post('/api/teacher/materials/upload/init', {
      title: meta.title, kind: meta.kind, grade: meta.grade, class_id: meta.class_id,
      subject: meta.subject, filename: file.name, size: file.size,
    });
    uploadId = init.uploadId; chunkSize = init.chunkSize || chunkSize; total = init.total || total;
    localStorage.setItem(key, uploadId);
  }
  const missing = [];
  for (let i = 0; i < total; i++) if (!received.has(i)) missing.push(i);
  let done = bytes, cursor = 0, failed = null;
  onProgress(Math.min(file.size, done));
  const sendChunk = (index, attempt = 0) => new Promise((resolve, reject) => {
    const start = index * chunkSize, end = Math.min(file.size, start + chunkSize);
    const chunk = file.slice(start, end);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/teacher/materials/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${index}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) onProgress(Math.min(file.size, done + ev.loaded)); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { done += chunk.size; onProgress(Math.min(file.size, done)); resolve(); }
      else retry();
    };
    xhr.onerror = retry;
    xhr.ontimeout = retry;
    function retry() {
      if (attempt < 3) setTimeout(() => sendChunk(index, attempt + 1).then(resolve, reject), 600 * (attempt + 1));
      else reject(new Error('ارسال تکهٔ ' + (index + 1) + ' ناموفق بود؛ دوباره تلاش کنید — بارگذاری از همان‌جا ادامه می‌یابد'));
    }
    xhr.send(chunk);
  });
  const worker = async () => {
    while (!failed) {
      const i = missing[cursor++];
      if (i === undefined) return;
      try { await sendChunk(i); } catch (err) { failed = failed || err; return; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, missing.length)) }, () => worker()));
  if (failed) throw failed;
  const res = await post('/api/teacher/materials/upload/complete', { uploadId });
  localStorage.removeItem(key);
  return res;
}

// ================= ویدیو و جزوه =================
async function materials(el) {
  setHead('ویدیو و جزوه', 'فایل‌های آموزشی و جزوه‌های کلاسی (حداکثر ۱ گیگابایت)', '<button class="btn sm" id="addMat">+ افزودن فایل</button>');
  const list = await api('/api/teacher/materials');
  const fmtSize = (kb) => !kb ? '' : (kb >= 1024 ? `${fa((kb / 1024).toFixed(1))} مگابایت` : `${fa(kb)} کیلوبایت`);
  el.innerHTML = `<div class="card"><div class="list">${list.map((m) => `<div class="list-item"><div class="avatar sm" style="background:${m.kind === 'video' ? 'var(--red-soft)' : 'var(--blue-soft)'};color:${m.kind === 'video' ? 'var(--red-700)' : 'var(--slate-700)'}">${icon(m.kind === 'video' ? 'video' : 'file-text', { size: 18 })}</div><div class="grow"><b class="small">${esc(m.title)}</b><div class="tiny muted">${m.grade ? `پایه ${gradeName(m.grade)}` : 'همه پایه‌ها'}${m.subject ? ` • ${esc(m.subject)}` : ''}${m.size_kb ? ` • ${fmtSize(m.size_kb)}` : ''} • ${jdate(m.created_at)}</div></div>${m.kind === 'video' ? `<button class="btn sm primary" type="button" data-play-video="${esc(m.url)}" data-title="${esc(m.title)}">پخش</button>` : ''}<a class="btn sm ghost" href="${esc(m.url)}" target="_blank">مشاهده</a><button type="button" class="icon-btn" data-del-mat="${m.id}" title="حذف" style="color:var(--red)">${icon('trash', { size: 16 })}</button></div>`).join('') || empty('inbox', 'فایلی نیست')}</div></div>`;
  on(el, 'click', '[data-play-video]', (_e, b) => {
    const url = b.dataset.playVideo;
    modal({ title: b.dataset.title || 'پخش ویدیو', wide: true, body: `<div class="card" style="background:#0b0f17;padding:8px"><video controls autoplay playsinline preload="metadata" style="width:100%;max-height:70vh;border-radius:10px;display:block;background:#000" src="${esc(url)}"></video></div><div class="row" style="justify-content:flex-end;margin-top:10px"><a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">بازکردن در تب جدید</a><a class="btn sm ghost" href="${esc(url)}" download>دانلود فایل</a></div>` });
  });
  on(el, 'click', '[data-del-mat]', async (e, b) => {
    if (!await confirmBox('این فایل برای همیشه حذف شود؟', 'حذف فایل')) return;
    await del(`/api/teacher/materials/${b.dataset.delMat}`);
    toast('فایل حذف شد', 'ok');
    materials(el);
  });
  const classes = await myClasses();
  const subjects = [...new Set(classes.flatMap((c) => String(c.subjects || '').split('،').map((t) => t.trim())).filter(Boolean))];
  $('#addMat').onclick = () => modal({
    title: 'افزودن ویدیو یا جزوه',
    body: `<form class="stack" id="matForm"><div class="field"><label>عنوان</label><input class="input" name="title" required></div><div class="form-grid"><div class="field"><label>نوع</label><select class="input" name="kind"><option value="pdf">${icon('file-text', { size: 16 })} جزوه (PDF)</option><option value="video">${icon('video', { size: 16 })} ویدیو</option><option value="file">${icon('file-text', { size: 16 })} سایر</option></select></div>
      <div class="field"><label>پایه</label><select class="input" name="grade"><option value="">همه</option>${[...new Set(classes.map((c) => c.grade))].map((g) => `<option value="${g}">${gradeName(g)}</option>`).join('')}</select></div><div class="field"><label>کلاس مشخص (اختیاری — ارسال کلاس‌به‌کلاس)</label><select class="input" name="class_id"><option value="">همهٔ کلاس‌ها</option>${classes.map((c) => `<option value="${c.id}">${gradeName(c.grade)} — ${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label>درس</label><input class="input" name="subject" list="matSubjList" value="${esc(subjects[0] || '')}"><datalist id="matSubjList">${subjects.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></div></div>
      <div class="field"><label>انتخاب فایل (حداکثر ۱ گیگابایت)</label><input class="input" type="file" name="file" accept=".pdf,video/*,image/*,audio/*,.zip,.rar,.7z,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"></div>
      <div class="field"><label>یا لینک (برای فایل‌های آنلاین)</label><input class="input ltr" name="url" placeholder="https://"></div>
      <div id="matProgWrap" style="display:none;margin-top:6px"><div class="row between small" style="margin-bottom:4px"><span id="matProgTxt">در حال بارگذاری...</span><b id="matProgPct">۰٪</b></div><div class="progress"><i id="matProgBar" style="width:0%"></i></div></div></form>`,
    onOpen: (m) => {
      const f = $('#matForm', m);
      f.file.onchange = () => {
        const file = f.file.files[0];
        if (!file) return;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (file.type.startsWith('video/') || ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'].includes(ext)) f.kind.value = 'video';
        else if (ext === 'pdf') f.kind.value = 'pdf';
        else f.kind.value = 'file';
        if (!f.title.value.trim()) f.title.value = file.name.replace(/\.[^.]+$/, '');
      };
    },
    actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
      label: 'افزودن و بارگذاری',
      onClick: async (m) => {
        const f = $('#matForm', m);
        const d = formData(f);
        if (!d.title?.trim()) { toast('عنوان را وارد کنید', 'err'); return false; }
        const file = f.file.files[0];
        if (!file) {
          await post('/api/teacher/materials', d);
          toast('افزوده شد', 'ok');
          materials(el);
          return true;
        }
        const wrap = $('#matProgWrap', m), txt = $('#matProgTxt', m), pctEl = $('#matProgPct', m), bar = $('#matProgBar', m);
        wrap.style.display = '';
        try {
          await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            const qsParams = new URLSearchParams({
              title: d.title.trim(),
              kind: d.kind || 'file',
              grade: d.grade || '',
              class_id: d.class_id || '',
              subject: d.subject || '',
              filename: file.name,
            });
            xhr.open('POST', `/api/teacher/materials/upload?${qsParams.toString()}`);
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.upload.onprogress = (ev) => {
              if (!ev.lengthComputable) return;
              const p = Math.round((ev.loaded / ev.total) * 100);
              pctEl.textContent = `${fa(p)}٪`;
              bar.style.width = `${p}%`;
              txt.textContent = p >= 100 ? 'در حال ثبت فایل...' : 'در حال آپلود فایل...';
            };
            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText || '{}'));
              else {
                let msg = 'خطا در آپلود فایل';
                try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
                reject(new Error(msg));
              }
            };
            xhr.onerror = () => reject(new Error('ارتباط با سرور قطع شد'));
            xhr.send(file);
          });
          toast('فایل با موفقیت آپلود شد', 'ok');
          materials(el);
          return true;
        } catch (err) {
          wrap.style.display = 'none';
          toast(err.message || 'خطا در آپلود فایل', 'err');
          return false;
        }
      }
    }],
  });
}

async function teacherBarpaList(el) {
  const rows = await api('/api/barpa-exams/reports').catch(() => []);
  setHead('کارنامه‌های برپا', 'کارنامه‌های آزمون جامع طرح برپا برای دانش‌آموزان کلاس‌های شما');
  let q = '';
  const draw = () => {
    const list = !q.trim() ? rows : rows.filter((r) => [r.student_name, r.exam_title, r.grade, r.candidate_code, r.school_name].some((v) => String(v || '').toLowerCase().includes(q.trim().toLowerCase())));
    $('#barpaListBox', el).innerHTML = !rows.length ? '<div class="card">' + empty('award', 'هنوز کارنامهٔ برپایی برای دانش‌آموزان شما ثبت نشده است.') + '</div>'
      : (list.length ? L.barpaList(list, { nameAsTitle: true }) : '<div class="card">' + empty('search', 'کارنامه‌ای با این جستجو پیدا نشد.') + '</div>');
  };
  el.innerHTML = '<div class="card" style="margin-bottom:12px"><div class="row wrap" style="gap:8px"><input class="input grow" id="barpaSearch" placeholder="جستجوی نام دانش‌آموز، عنوان آزمون، پایه یا کد داوطلبی…" aria-label="جستجوی کارنامه‌های برپا"></div></div><div id="barpaListBox"></div>';
  $('#barpaSearch', el).oninput = (e) => { q = e.target.value; draw(); };
  draw();
}

async function teacherSms(el) {
  const classes = await myClasses();
  setHead('سامانه پیامک', 'ارسال پیامک به کلاس یا دانش‌آموز خاص و مشاهدهٔ تاریخچه');
  if (!classes.length) { el.innerHTML = '<div class="card">' + empty('users', 'کلاسی به شما اختصاص داده نشده') + '</div>'; return; }
  const [outbox, students] = await Promise.all([
    api('/api/teacher/sms-outbox').catch(() => []),
    api('/api/teacher/students').catch(() => []),
  ]);
  const statusBadge = { sent: '<span class="badge green">ارسال شد</span>', failed: '<span class="badge red">ناموفق</span>', pending: '<span class="badge orange">در صف</span>' };
  const history = outbox.length ? outbox.map((m) => '<tr><td class="small">' + esc(m.student_name || '—') + '</td><td class="ltr small">' + esc(m.recipient_phone) + '</td><td class="small">' + esc(m.content) + '</td><td>' + (statusBadge[m.status] || esc(m.status)) + '</td></tr>').join('') : '<tr><td colspan="4">' + empty('inbox', 'هنوز پیامکی از پنل شما ارسال نشده') + '</td></tr>';
  el.innerHTML = '<div class="grid c2"><div class="card"><div class="card-title">' + icon('message', { size: 18 }) + ' ارسال پیامک جدید</div>' +
    '<div class="stack" style="gap:10px"><div class="field"><label for="tSmsTargetType">ارسال به</label><select class="input" id="tSmsTargetType"><option value="class">یک کلاس</option><option value="student">دانش‌آموز خاص (انفرادی)</option></select></div>' +
    '<div class="field" id="tSmsClassField"><label for="tSmsClass">کلاس</label><select class="input" id="tSmsClass">' + classes.map((c) => '<option value="' + c.id + '">' + esc(clsLabel(c)) + '</option>').join('') + '</select></div>' +
    '<div class="field" id="tSmsStudentField" hidden><label for="tSmsStudent">دانش‌آموز</label><select class="input" id="tSmsStudent">' + (students.length ? students.map((s) => '<option value="' + s.id + '">' + esc(s.full_name) + (s.class_name ? ' — ' + esc(s.class_name) : '') + '</option>').join('') : '<option value="">دانش‌آموزی یافت نشد</option>') + '</select></div>' +
    '<div class="field"><label for="tSmsRecipient">گیرنده</label><select class="input" id="tSmsRecipient"><option value="parent">والدین</option><option value="student">خود دانش‌آموز</option><option value="both">والدین و دانش‌آموز</option></select></div>' +
    '<div class="field"><label for="tSmsText">متن پیامک</label><textarea class="input" id="tSmsText" rows="5" maxlength="500" placeholder="متن پیامک را بنویسید؛ می‌توانید از {نام} برای درج نام دانش‌آموز استفاده کنید."></textarea><div class="tiny muted" id="tSmsCount">۰ کاراکتر</div></div>' +
    '<button class="btn" id="tSmsSend" type="button">' + icon('send', { size: 16 }) + ' ارسال پیامک</button></div></div>' +
    '<div class="card"><div class="card-title">' + icon('inbox', { size: 18 }) + ' تاریخچه پیامک‌ها</div><div class="table-wrap" style="max-height:420px"><table class="table"><thead><tr><th>دانش‌آموز</th><th>شماره</th><th>متن</th><th>وضعیت</th></tr></thead><tbody>' + history + '</tbody></table></div></div></div>';
  const syncMode = () => {
    const individual = $('#tSmsTargetType', el).value === 'student';
    $('#tSmsClassField', el).hidden = individual;
    $('#tSmsStudentField', el).hidden = !individual;
  };
  $('#tSmsTargetType', el).onchange = syncMode; syncMode();
  $('#tSmsText', el).oninput = (e) => { const len = e.target.value.length; $('#tSmsCount', el).textContent = fa(len) + ' کاراکتر'; };
  $('#tSmsSend', el).onclick = (e) => busy(e.currentTarget, async () => {
    const text = $('#tSmsText', el).value.trim();
    if (!text) return toast('متن پیامک را وارد کنید', 'err');
    const mode = $('#tSmsTargetType', el).value;
    let targetValue = 0, label = '';
    if (mode === 'student') {
      targetValue = Number($('#tSmsStudent', el).value);
      if (!targetValue) return toast('دانش‌آموز را انتخاب کنید', 'err');
      const st = students.find((s) => s.id === targetValue);
      label = st ? st.full_name : 'دانش‌آموز انتخاب‌شده';
    } else {
      targetValue = Number($('#tSmsClass', el).value);
      const cls = classes.find((c) => c.id === targetValue);
      label = 'کلاس ' + (cls ? clsLabel(cls) : '');
    }
    if (!(await confirmBox('پیامک برای ' + label + ' به گیرندگان انتخاب‌شده ارسال شود؟', 'ارسال پیامک'))) return;
    const r = await post('/api/teacher/sms/send', { target_type: mode, target_value: targetValue, recipient: $('#tSmsRecipient', el).value, text });
    toast(r.simulated ? 'ارسال شبیه‌سازی شد: ' + fa(r.sent) + ' پیامک' : fa(r.sent) + ' پیامک ارسال شد' + (r.failed ? '، ' + fa(r.failed) + ' ناموفق' : ''), r.failed ? 'error' : 'ok');
    await teacherSms(el);
  });
}

async function teacherLastSeen(el) {
  const rows = await api('/api/teacher/last-seen').catch(() => []);
  setHead('آخرین بازدیدها', 'آخرین زمان ورود دانش‌آموزان به سامانه');
  el.innerHTML = rows.length ? '<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>پایه و کلاس</th><th>آخرین بازدید</th></tr></thead><tbody>' +
    rows.map((s) => '<tr><td><b>' + esc(s.full_name) + '</b>' + (s.username ? '<div class="tiny muted ltr">' + esc(s.username) + '</div>' : '') + '</td><td>' + gradeName(s.grade) + (s.class_name ? ' · ' + esc(s.class_name) : '') + '</td><td>' + (s.last_seen_at ? '<span class="badge green">' + esc(timeAgo(s.last_seen_at)) + '</span><div class="tiny muted">' + jdate(s.last_seen_at) + '</div>' : '<span class="badge gray">هنوز وارد نشده</span>') + '</td></tr>').join('') +
    '</tbody></table></div></div>' : '<div class="card">' + empty('users', 'دانش‌آموزی در کلاس‌های شما نیست') + '</div>';
}

async function teacherCounselorHub(el, _p, me) {
  if (!me.is_counselor) { el.innerHTML = empty('lock', 'دسترسی مشاور برای حساب شما فعال نشده است'); return; }
  const TABS = [
    ['dashboard', 'داشبورد مشاور'],
    ['studentsView', 'دانش‌آموزان'],
    ['studyView', 'پومودورو و مطالعه'],
    ['plansView', 'برنامه مطالعاتی'],
    ['sessionsView', 'جلسات مشاوره'],
    ['reportsView', 'گزارش‌های تحلیلی'],
  ];
  let tab = 'dashboard';
  el.innerHTML = `<div class="chips" id="tcTabs" style="margin-bottom:14px">${TABS.map(([k, l]) => `<button type="button" class="chip ${k === tab ? 'on' : ''}" data-tct="${k}">${l}</button>`).join('')}</div><div id="tcBody"></div>`;
  const renderTab = async () => {
    $$('#tcTabs [data-tct]', el).forEach((b) => b.classList.toggle('on', b.dataset.tct === tab));
    const box = $('#tcBody', el);
    box.innerHTML = '';
    await counselorViews[tab](box, {}, me);
  };
  on(el, 'click', '[data-tct]', (_e, b) => { tab = b.dataset.tct; renderTab(); });
  await renderTab();
}

async function teacherArchiveView(el) {
  setHead('بایگانی دانش‌آموزان', 'دانش‌آموزان بایگانی‌شدهٔ کلاس‌های من');
  const list = await api('/api/teacher/archive/students').catch(() => []);
  el.innerHTML = `<div class="ad-dash tm-home"><section class="ad-card"><header><h3>دانش‌آموزان بایگانی‌شده (${fa(list.length)})</h3></header>
    <div class="ad-toolbar" style="margin-bottom:10px"><label class="ad-searchbox"><span class="si">${icon('search', { size: 17 })}</span><input class="input" id="arcQ" placeholder="جستجوی نام یا کد ملی…" aria-label="جستجو"></label></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>دانش‌آموز</th><th>کد ملی</th><th>پایه و کلاس</th><th>مدرسه</th><th>موبایل والدین</th><th>تاریخ بایگانی</th><th>بایگانی‌کننده</th></tr></thead><tbody id="arcBody"></tbody></table></div>
  </section></div>`;
  const body = $('#arcBody');
  const draw = () => {
    const q = ($('#arcQ').value || '').trim();
    const rows = list.filter((s) => !q || String(s.full_name).includes(q) || String(s.national_code || '').includes(q));
    body.innerHTML = rows.map((s) => `<tr><td><b>${esc(s.full_name)}</b></td><td>${fa(s.national_code || '')}</td><td>پایه ${fa(s.grade || '—')}${s.class_name ? ' · ' + esc(s.class_name) : ''}</td><td>${esc(s.school || '—')}</td><td>${s.parent_phone ? fa(s.parent_phone) : '—'}</td><td>${s.archived_at ? jdate(s.archived_at) : '—'}</td><td>${esc(s.archived_by_name || '—')}</td></tr>`).join('') || `<tr><td colspan="7">${empty('inbox', 'دانش‌آموز بایگانی‌شده‌ای در کلاس‌های شما نیست')}</td></tr>`;
  };
  $('#arcQ').oninput = draw;
  draw();
}

const teacherDatabank = makeStudentDbView({ base: '/api/teacher', title: 'بانک دانش‌آموزان', subtitle: 'جست‌وجو و فیلتر کامل دانش‌آموزان کلاس‌های من' });

export const routes = [
  { path: '/home', view: (...args) => lookModules.look === 'new' ? lookModules.ui.home(...args) : UI.home(...args) },
  { path: '/counselor', view: teacherCounselorHub },
  { path: '/timetable', view: teacherTimetable },
  { path: '/textbooks', view: textbooksView },
  { path: '/textbooks/:id', view: textbookView },
  { path: '/textbooks/:id/practice', view: exerciseView },
  { path: '/textbook-attempts/:id', view: attemptView },
  { path: '/textbook-quizzes/:id', view: quizView },
  { path: '/textbook-papers', view: papersView },
  { path: '/textbook-papers/:id', view: paperView },
  { path: '/announcements', view: teacherAnnouncements },
  { path: '/online', view: teacherOnlineAll },
  { path: '/sms', view: teacherSms },
  { path: '/last-seen', view: teacherLastSeen },
  { path: '/barpa', view: teacherBarpaList },
  { path: '/barpa/:id', view: L.barpaView },
  { path: '/search', view: teacherSearch },
  { path: '/classes/split', view: classSplitView },
  { path: '/classes', view: UI.classes },
  { path: '/reports', view: UI.reports },
  { path: '/more', view: UI.more },
  { path: '/attendance', view: UI.attendance },
  { path: '/attendance/:id', view: UI.attendance },
  { path: '/assignments', view: assignments },
  { path: '/assignments/report', view: asgReport },
  { path: '/exams', view: exams },
  { path: '/exams/new', view: examBuilderView },
  { path: '/exams/:id', view: examDetail },
  { path: '/question-bank', view: questionBankView },
  { path: '/question-bank/:tab', view: questionBankView },
  { path: '/exam-center', view: questionBankView },
  { path: '/qb-books/:id', view: qbBookDetailView },
  { path: '/hoosh-studio', view: L.hooshStudio },
  { path: '/databank', view: teacherDatabank },
  { path: '/insights', view: teacherInsightsView },
  { path: '/archive', view: teacherArchiveView },
  { path: '/students', view: students },
  { path: '/students/:id', view: studentDetail },
  { path: '/plans', view: plans },
  { path: '/materials', view: materials },
  { path: '/att-log', view: L.attLog },
  { path: '/messages', view: messagesView },
  { path: '/messages/:id', view: messagesView },
  { path: '/announcements', view: announcementsView },
  { path: '/account', view: accountView },
];
