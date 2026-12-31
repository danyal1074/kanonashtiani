// مرکز آزمون یکپارچه دانش‌آموز (کتاب‌های درسی + کتاب هوش کمپلکس، آزمون‌های من، دفترچه اشتباهات و کارنامه)
import { api, post, esc, fa, pct, $, $$, on, busy, toast, setHead, empty, icon, progress, jdate, jtime } from './core.js';
import { renderMathHtml } from './qb-math.js';
import { renderHooshBuilderEmbedded } from './hoosh-student.js?v=20261231-unified';

export async function studentExamCenterView(el, params = {}) {
  const qParams = new URLSearchParams((location.hash.split('?')[1] || ''));
  const tab = qParams.get('tab') || params.tab || 'home';
  setHead('مرکز آزمون', 'ساخت آزمون از کتاب‌های درسی و هوش کمپلکس، دفترچه اشتباهات و کارنامه');

  const tabs = [
    ['home', 'خانه مرکز آزمون'],
    ['builder', 'ساخت آزمون جدید'],
    ['my-exams', 'آزمون‌های من'],
    ['mistakes', 'دفترچه اشتباهات'],
    ['reports', 'کارنامه و پیشرفت'],
  ];

  el.innerHTML = `<div class="qb-shell">
    <nav class="qb-tabs" aria-label="بخش‌های مرکز آزمون">${tabs.map(([k, l]) =>
      `<a class="qb-tab ${tab === k ? 'on' : ''}" href="#/exam-center?tab=${k}">${l}</a>`).join('')}</nav>
    <div id="ecBody"><div class="empty"><div class="spinner"></div>در حال بارگذاری…</div></div>
  </div>`;

  const body = $('#ecBody', el);
  if (tab === 'home') return renderStudentHome(body);
  if (tab === 'builder') return renderUnifiedBuilder(body, qParams);
  if (tab === 'my-exams') return renderMyExams(body);
  if (tab === 'mistakes') return renderMistakesNotebook(body);
  if (tab === 'reports') return renderStudentReports(body);
}

async function renderStudentHome(body) {
  const [d, hooshAttempts] = await Promise.all([
    api('/api/exam-center/student/home'),
    api('/api/student/hoosh/attempts').catch(() => []),
  ]);
  const st = d.stats || {};
  const completedTotal = Number(st.completed_count || 0) + hooshAttempts.length;
  body.innerHTML = `
    <section class="card" style="background:linear-gradient(135deg,#0b6b70,#0e7c82 55%,#1e3a8a);color:#fff;padding:24px;margin-bottom:14px">
      <div class="row between wrap" style="gap:14px;align-items:center">
        <div>
          <h2 style="margin:0 0 6px;font-size:22px;color:#fff">آماده‌ای خودت رو محک بزنی؟</h2>
          <p style="margin:0;opacity:.92;font-size:14px">از کتاب‌های درسی یا کتاب هوش کمپلکس آزمون بساز، تست بزن و کارنامه فوری بگیر.</p>
        </div>
        <div class="row wrap" style="gap:8px">
          <a class="btn lg" href="#/exam-center?tab=builder&source=textbook" style="background:#fff;color:#0b6b70;font-weight:900">${icon('book', { size: 17 })} آزمون کتاب درسی</a>
          <a class="btn lg" href="#/exam-center?tab=builder&source=hoosh" style="background:rgba(255,255,255,.16);color:#fff;border:1.5px solid rgba(255,255,255,.5);font-weight:900">${icon('sparkles', { size: 17 })} آزمون هوش کمپلکس</a>
        </div>
      </div>
    </section>

    <div class="grid c4" style="margin-bottom:16px">
      <a class="card ad-exam-card" href="#/exam-center?tab=my-exams" style="color:inherit"><div class="row"><span class="ib">${icon('file-check', { size: 20 })}</span><div><b>آزمون‌های من</b><div class="tiny muted">درسی، هوش و رسمی</div></div></div></a>
      <a class="card ad-exam-card" href="#/exam-center?tab=builder&source=hoosh" style="color:inherit"><div class="row"><span class="ib sun">${icon('sparkles', { size: 20 })}</span><div><b>هوش کمپلکس</b><div class="tiny muted">پاسخ‌برگ هوشمند و PDF</div></div></div></a>
      <a class="card ad-exam-card" href="#/exam-center?tab=mistakes" style="color:inherit"><div class="row"><span class="ib red">${icon('alert', { size: 20 })}</span><div><b>مرور اشتباهات</b><div class="tiny muted">درسی و هوش کمپلکس</div></div></div></a>
      <a class="card ad-exam-card" href="#/exam-center?tab=reports" style="color:inherit"><div class="row"><span class="ib green">${icon('award', { size: 20 })}</span><div><b>کارنامه و پیشرفت</b><div class="tiny muted">تحلیل فصل‌ها و هوش</div></div></div></a>
    </div>

    <div class="qb-kpis" style="margin-bottom:16px">
      <div class="card qb-kpi"><small>کل آزمون‌های انجام‌شده</small><b>${fa(completedTotal)}</b></div>
      <div class="card qb-kpi"><small>سؤالات درسی پاسخ‌داده‌شده</small><b>${fa(st.questions_answered || 0)}</b></div>
      <div class="card qb-kpi"><small>میانگین درصد درسی</small><b class="pos">${fa(st.avg_percent || 0)}٪</b></div>
      <div class="card qb-kpi"><small>آزمون‌های هوش کمپلکس</small><b>${fa(hooshAttempts.length)}</b></div>
    </div>

    <div class="grid c2">
      <section class="card">
        <div class="card-title">آزمون‌های پیش رو و اخیر</div>
        <div class="stack" style="gap:8px">
          ${d.qb_exams.slice(0, 4).map((e) => `<a class="card flat row between" href="${e.attempt_status === 'graded' ? `#/qb-report/${e.attempt_id}` : `#/qb-exam/${e.id}`}" style="padding:10px;color:inherit"><div><b>${esc(e.title)}</b><div class="tiny muted">${esc(e.book_title)} · ${fa(e.question_count)} سؤال</div></div><span class="badge ${e.attempt_status === 'graded' ? 'green' : 'blue'}">${e.attempt_status === 'graded' ? `${fa(e.percent)}٪` : 'شروع'}</span></a>`).join('')}
          ${hooshAttempts.slice(0, 3).map((a) => `<a class="card flat row between" href="#/hoosh-exam/${a.id}" style="padding:10px;color:inherit"><div><b>${esc(a.title)}</b><div class="tiny muted">هوش کمپلکس · ${esc(a.scope_label || '')} · ${jdate(a.created_at)}</div></div><span class="badge ${a.percent >= 70 ? 'green' : a.percent >= 40 ? 'yellow' : 'red'}">${pct(a.percent)}</span></a>`).join('')}
          ${d.legacy_exams.filter((x) => x.percent == null).slice(0, 3).map((e) => `<a class="card flat row between" href="#/exam/${e.id}" style="padding:10px;color:inherit"><div><b>${esc(e.title)}</b><div class="tiny muted">${esc(e.subject || '')} · رسمی</div></div><span class="badge orange">آماده شروع</span></a>`).join('')}
          ${!d.qb_exams.length && !hooshAttempts.length && !d.legacy_exams.length ? '<div class="small muted">هنوز آزمونی ثبت نشده است. با «ساخت آزمون جدید» شروع کن!</div>' : ''}
        </div>
      </section>
      <section class="card">
        <div class="card-title">مباحث و صفحات نیازمند تمرین</div>
        <div class="stack" style="gap:8px">
          ${d.weak_pages.map((p) => `<div class="card flat row between" style="padding:10px"><div><b>${esc(p.book_title)}</b><div class="tiny muted">صفحه ${fa(p.page_number)}</div></div><a class="btn sm soft" href="#/exam-center?tab=builder&book=${encodeURIComponent(p.book_id)}">تمرین</a></div>`).join('') || '<div class="small muted">پس از انجام چند آزمون، نقاط نیازمند تمرین اینجا نمایش داده می‌شوند.</div>'}
        </div>
      </section>
    </div>`;
}

async function renderUnifiedBuilder(body, qParams) {
  const source = qParams.get('source') === 'hoosh' ? 'hoosh' : 'textbook';
  body.innerHTML = `<style>
    .ec-src-switch { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px; max-width:760px; }
    @media (max-width: 560px) { .ec-src-switch { grid-template-columns:1fr; } }
    .ec-src-btn { display:flex; align-items:center; gap:10px; padding:13px 16px; border-radius:16px; border:2px solid #e2e8f0; background:#fff; color:#334155; text-decoration:none; transition:all .15s ease; }
    .ec-src-btn:hover { border-color:#94a3b8; }
    .ec-src-btn.on { border-color:#0b6b70; background:linear-gradient(135deg,#f0fdfa,#ecfdf5); color:#0f172a; box-shadow:0 6px 18px rgba(11,107,112,.12); }
    .ec-src-btn.on.hoosh { border-color:#2563eb; background:linear-gradient(135deg,#eff6ff,#eef2ff); box-shadow:0 6px 18px rgba(37,99,235,.14); }
    .ec-src-btn b { display:block; font-size:14.5px; }
    .ec-src-btn small { display:block; font-size:11.5px; color:#64748b; margin-top:2px; }
  </style>
  <div class="ec-src-switch" role="tablist" aria-label="انتخاب منبع ساخت آزمون">
    <a class="ec-src-btn ${source === 'textbook' ? 'on' : ''}" href="#/exam-center?tab=builder&source=textbook">
      <span class="ib">${icon('book', { size: 20 })}</span>
      <span><b>کتاب‌های درسی</b><small>ساخت آزمون فصل‌به‌فصل و درس‌به‌درس</small></span>
    </a>
    <a class="ec-src-btn hoosh ${source === 'hoosh' ? 'on' : ''}" href="#/exam-center?tab=builder&source=hoosh">
      <span class="ib sun">${icon('sparkles', { size: 20 })}</span>
      <span><b>کتاب هوش کمپلکس</b><small>تیزهوشان · پاسخ‌برگ هوشمند و دانلود PDF</small></span>
    </a>
  </div>
  <div id="ecBuilderHost"><div class="empty"><div class="spinner"></div>در حال بارگذاری…</div></div>`;

  const host = $('#ecBuilderHost', body);
  if (source === 'hoosh') return renderHooshBuilderEmbedded(host);
  return renderChapterBuilder(host, qParams);
}

async function renderChapterBuilder(body, qParams) {
  const books = await api('/api/qb/books');
  if (!books.length) {
    body.innerHTML = `<section class="card">${empty('book', 'هنوز کتاب فعالی برای پایه شما ثبت نشده است')}</section>`;
    return;
  }
  const preBook = qParams.get('book') || books[0].id;
  const preCh = qParams.get('chapter') || qParams.get('ch') || '';
  let detail = await api(`/api/qb/books/${encodeURIComponent(preBook)}`);

  body.innerHTML = `
    <form id="ecBuildForm" class="card stack" style="gap:14px;max-width:760px">
      <div class="card-title">آزمونساز ساده فصل‌به‌فصل</div>
      <p class="tiny muted">سؤال‌های تألیفیِ مفهومی و چالشی، متناسب با کتاب و فصل انتخابی. در آزمون تازه، سؤال‌های قبلی تکرار نمی‌شوند؛ برای مرور آن‌ها از کارنامه استفاده کن.</p>
      <div class="field"><label>۱) انتخاب کتاب درسی پایهٔ شما</label>
        <select class="input" name="book_id" id="ecBook">${books.map((b) => `<option value="${esc(b.id)}" ${b.id === preBook ? 'selected' : ''}>${esc(b.title)} (${fa(b.published_count)} سؤال)</option>`).join('')}</select>
      </div>
      <div class="field"><label>۲) محدوده آزمون (فصل‌به‌فصل)</label>
        <select class="input" name="scope_type" id="ecScope">
          <option value="chapter" selected>فصل به فصل (یک یا چند فصل)</option>
          <option value="book">کل کتاب</option>
          <option value="lesson">انتخاب درس</option>
        </select>
      </div>
      <div id="ecScopeBox"></div>
      <div class="field"><label>۳) تعداد سؤالات</label>
        <div class="qb-pills" id="ecCntPills">${[5, 10, 20, 30].map((n) => `<button type="button" class="chip ${n === 5 ? 'on' : ''}" data-cnt="${n}">${fa(n)} سؤال</button>`).join('')}</div>
        <div class="row" style="gap:8px;margin-top:8px"><span class="tiny muted">یا تعداد دلخواه:</span><input class="input" type="number" id="ecCntVal" name="question_count" min="1" max="50" value="5" style="width:90px"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>۴) نوع آزمون</label>
          <select class="input" name="exam_kind" id="ecKind">
            <option value="test" selected>تستی (صدور کارنامه فوری)</option>
            <option value="descriptive" ${books.find((b) => b.id === preBook)?.descriptive_count ? '' : 'disabled'}>تشریحی ${books.find((b) => b.id === preBook)?.descriptive_count ? '(پاسخ‌نامه تشریحی)' : '(هنوز سؤال پیشرفته ندارد)'}</option>
          </select>
        </div>
        <div class="field"><label>۵) سطح سؤالات</label>
          <select class="input" name="difficulty_mode" id="ecDiff">
            <option value="hard" selected>ترکیب سؤال‌های دشوارِ مفهومی و چالشی</option>
          </select>
        </div>
      </div>
      <details class="card flat" style="padding:10px 14px">
        <summary style="cursor:pointer;font-weight:700;font-size:13px">تنظیمات زمان و حالت آزمون (اختیاری)</summary>
        <div class="form-grid" style="margin-top:10px">
          <div class="field"><label>مدت آزمون (دقیقه، ۰ = بدون زمان)</label><input class="input" type="number" name="duration_minutes" min="0" max="180" value="0"></div>
          <div class="field"><label>حالت</label><select class="input" name="practice_mode"><option value="practice">حالت تمرینی (یادگیری)</option><option value="exam">حالت آزمونی (شبیه‌ساز)</option></select></div>
        </div>
      </details>
      <button class="btn lg" type="submit">${icon('play', { size: 18 })} شروع آزمون</button>
    </form>`;

  const paintScope = () => {
    const s = $('#ecScope', body).value;
    const box = $('#ecScopeBox', body);
    const chs = detail.chapters || [];
    const targetCh = preCh || String(chs[0]?.number || '');
    if (s === 'chapter') {
      box.innerHTML = `<div class="field"><div class="row between" style="margin-bottom:6px"><label style="margin:0">انتخاب فصل‌های کتاب</label><button type="button" class="btn ghost sm" id="ecAllCh">انتخاب همه فصل‌ها</button></div><div class="stack" style="gap:6px;max-height:200px;overflow:auto;padding:10px;border:1px solid var(--line);border-radius:10px;background:#fafcfb">${chs.map((c) => `<label class="row small" style="gap:8px;cursor:pointer"><input type="checkbox" name="chapter_ids" value="${c.id}" ${String(c.number) === String(targetCh) ? 'checked' : ''}><span>فصل ${fa(c.number)}: ${esc(c.title)} <small class="muted">(${fa(c.q_count ?? 0)} سؤال)</small></span></label>`).join('') || '<div class="tiny muted">فصلی ثبت نشده</div>'}</div></div>`;
      const allBtn = $('#ecAllCh', box);
      if (allBtn) allBtn.onclick = () => { const cbs = $$('input[name="chapter_ids"]', box); const allOn = cbs.every((x) => x.checked); cbs.forEach((x) => { x.checked = !allOn; }); allBtn.textContent = allOn ? 'انتخاب همه فصل‌ها' : 'لغو انتخاب همه'; };
    } else if (s === 'lesson') {
      box.innerHTML = `<div class="field"><label>انتخاب درس</label><select class="input" name="lesson_id">${(detail.lessons || []).map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join('') || '<option value="">درسی ثبت نشده</option>'}</select></div>`;
    } else {
      box.innerHTML = '';
    }
  };
  paintScope();

  $('#ecBook', body).onchange = async (e) => {
    const desc = $('#ecKind', body).querySelector('option[value="descriptive"]');
    desc.disabled = !books.find((b) => b.id === e.target.value)?.descriptive_count;
    desc.textContent = desc.disabled ? 'تشریحی (هنوز سؤال پیشرفته ندارد)' : 'تشریحی (پاسخ‌نامه تشریحی)';
    if (desc.disabled) $('#ecKind', body).value = 'test';
    detail = await api(`/api/qb/books/${encodeURIComponent(e.target.value)}`);
    paintScope();
  };
  $('#ecScope', body).onchange = paintScope;
  on(body, 'click', '[data-cnt]', (e, b) => {
    $$('#ecCntPills .chip', body).forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    $('#ecCntVal', body).value = b.dataset.cnt;
  });

  $('#ecBuildForm', body).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const scope = f.scope_type.value;
    const chapterIds = [...f.querySelectorAll('input[name="chapter_ids"]:checked')].map((x) => Number(x.value));
    if (scope === 'chapter' && !chapterIds.length) {
      toast('حداقل یک فصل را انتخاب کنید', 'error');
      return;
    }
    busy(e.submitter, async () => {
      const isDesc = f.exam_kind?.value === 'descriptive';
      const res = await post('/api/qb/exams/build', {
        book_id: f.book_id.value,
        scope_type: scope,
        chapter_ids: scope === 'chapter' ? chapterIds : undefined,
        lesson_id: f.lesson_id?.value ? Number(f.lesson_id.value) : undefined,
        question_count: Number(f.question_count.value),
        difficulty_mode: f.difficulty_mode.value,
        include_descriptive: isDesc,
        types: isDesc ? ['descriptive'] : ['single_choice', 'true_false', 'numeric'],
        duration_minutes: Number(f.duration_minutes.value || 0),
      });
      if (res.shortage > 0) toast(`تعداد سؤالات موجود در این محدوده ${fa(res.question_count)} عدد بود.`, '', 5000);
      location.hash = `#/qb-exam/${res.exam_id}`;
    });
  };
}

async function renderMyExams(body) {
  const [d, hooshAttempts] = await Promise.all([
    api('/api/exam-center/student/home'),
    api('/api/student/hoosh/attempts').catch(() => []),
  ]);
  body.innerHTML = `
    <div class="card stack" style="gap:10px">
      <div class="row between wrap" style="gap:8px">
        <div class="card-title" style="margin:0">همه آزمون‌های من (درسی، هوش کمپلکس و رسمی)</div>
        <select class="input" id="myExFilter" style="width:200px">
          <option value="all">همه نوع‌ها</option>
          <option value="practice">تمرینی (کتاب درسی)</option>
          <option value="hoosh">هوش کمپلکس (تیزهوشان)</option>
          <option value="official">رسمی و کلاسی</option>
        </select>
      </div>
      <div id="myExList" class="stack" style="gap:8px"></div>
    </div>`;
  const paint = () => {
    const f = $('#myExFilter', body).value;
    const rows = [
      ...d.qb_exams.map((e) => ({ kind: e.mode, title: e.title, sub: `${e.book_title} · ${fa(e.question_count)} سؤال`, href: e.attempt_status === 'graded' ? `#/qb-report/${e.attempt_id}` : `#/qb-exam/${e.id}`, badge: e.attempt_status === 'graded' ? `${fa(e.percent)}٪` : 'شروع / ادامه', cls: e.attempt_status === 'graded' ? 'green' : 'blue' })),
      ...hooshAttempts.map((a) => ({ kind: 'hoosh', title: a.title, sub: `هوش کمپلکس · ${a.scope_label || ''} · ${jdate(a.created_at)}`, href: `#/hoosh-exam/${a.id}`, badge: pct(a.percent), cls: a.percent >= 70 ? 'green' : a.percent >= 40 ? 'yellow' : 'red' })),
      ...d.legacy_exams.map((e) => ({ kind: 'official', title: e.title, sub: `${e.subject || ''} · ${(e.kind === 'comprehensive' || e.subject === 'جامع') ? 'آزمون جامع' : 'آزمون کلاسی'}${e.starts_at ? ` · شروع: ${jdate(e.starts_at)} ${jtime(e.starts_at)}` : ''}${e.deadline ? ` · مهلت: ${jdate(e.deadline)} ${jtime(e.deadline)}` : ''}`, href: e.percent == null ? `#/exam/${e.id}` : `#/results/${e.id}`, badge: e.percent == null ? 'شروع آزمون' : `${fa(e.percent)}٪`, cls: e.percent == null ? 'orange' : 'green' })),
    ].filter((x) => f === 'all' || x.kind === f);
    $('#myExList', body).innerHTML = rows.map((r) => `<a class="card flat row between" href="${r.href}" style="padding:12px;color:inherit"><div><b>${esc(r.title)}</b><div class="tiny muted">${esc(r.sub)}</div></div><span class="badge ${r.cls}">${r.badge}</span></a>`).join('') || '<div class="small muted">آزمونی یافت نشد</div>';
  };
  paint();
  $('#myExFilter', body).onchange = paint;
}

async function renderMistakesNotebook(body) {
  const [rows, hooshMastery] = await Promise.all([
    api('/api/exam-center/student/mistakes'),
    api('/api/student/hoosh/mastery').catch(() => ({ topics: [], mistakes_count: 0 })),
  ]);
  const hooshMistakes = Number(hooshMastery?.mistakes_count || 0);
  body.innerHTML = `<div class="stack" style="gap:14px">
    ${hooshMistakes > 0 ? `<section class="card" style="border-right:4px solid #dc2626;background:#fef2f2">
      <div class="row between wrap" style="gap:10px;align-items:center">
        <div>
          <b style="font-size:15px;color:#991b1b">🧠 اشتباهات هوش کمپلکس (${fa(hooshMistakes)} سؤال)</b>
          <div class="small muted">سؤال‌های غلط و نزدهٔ آزمون‌های هوش کمپلکس برای مرور و تمرین مجدد ذخیره شده‌اند.</div>
        </div>
        <button type="button" class="btn sm" id="ecRetryHooshMistakes" style="background:#dc2626;color:#fff">🔁 آزمون جبرانی هوش</button>
      </div>
    </section>` : ''}
    <section class="card stack" style="gap:12px">
      <div class="row between wrap" style="gap:8px">
        <div class="card-title" style="margin:0">دفترچه اشتباهات کتاب‌های درسی (${fa(rows.length)} سؤال)</div>
        <a class="btn sm" href="#/exam-center?tab=builder&source=textbook">ساخت آزمون جبرانی</a>
      </div>
      ${rows.length ? rows.map((m) => `
        <div class="card flat stack" style="gap:6px;padding:12px">
          <div class="row between wrap"><span class="badge blue">${esc(m.book_title)} · ${esc(m.chapter_title || `صفحه ${fa(m.primary_page)}`)}</span><span class="badge red">${fa(m.wrong_times)} بار اشتباه</span></div>
          <div>${renderMathHtml(m.stem)}</div>
          ${m.explanation ? `<div class="small muted">${renderMathHtml(m.explanation)}</div>` : ''}
        </div>`).join('') : empty('check-circle', 'آفرین! هنوز سؤال اشتباهی از کتاب‌های درسی ثبت نشده است')}
    </section>
  </div>`;

  $('#ecRetryHooshMistakes', body)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const res = await post('/api/student/hoosh/exams/retry-mistakes', {});
    location.hash = `#/hoosh-exam/${res.id}`;
  }));
}

async function renderStudentReports(body) {
  const [d, pages, hooshAttempts, hooshMastery] = await Promise.all([
    api('/api/exam-center/student/home'),
    api('/api/qb/performance/pages'),
    api('/api/student/hoosh/attempts').catch(() => []),
    api('/api/student/hoosh/mastery').catch(() => ({ topics: [], mistakes_count: 0 })),
  ]);
  const graded = d.qb_exams.filter((e) => e.attempt_status === 'graded' || e.attempt_status === 'submitted');
  const mTopics = hooshMastery?.topics || [];
  body.innerHTML = `<div class="stack" style="gap:14px">
    <div class="grid c2">
      <section class="card stack" style="gap:8px">
        <div class="card-title">کارنامه‌های آزمون‌های کتاب درسی</div>
        ${graded.map((e) => `<a class="card flat row between" href="#/qb-report/${e.attempt_id}" style="padding:10px;color:inherit"><div><b>${esc(e.title)}</b><div class="tiny muted">${esc(e.book_title)} · ${e.mode === 'official' ? 'آزمون رسمی' : 'تمرین آزاد'}</div></div><span class="badge green">${fa(e.percent)}٪</span></a>`).join('') || '<div class="small muted">هنوز کارنامه‌ای ثبت نشده است</div>'}
        <a class="btn sm ghost" href="#/results">مشاهده کارنامه‌های آزمون‌های قبلی سامانه</a>
      </section>
      <section class="card stack" style="gap:8px">
        <div class="card-title">کارنامه‌های هوش کمپلکس</div>
        ${hooshAttempts.slice(0, 8).map((a) => `<a class="card flat row between" href="#/hoosh-exam/${a.id}" style="padding:10px;color:inherit"><div><b>${esc(a.title)}</b><div class="tiny muted">${esc(a.scope_label || '')} · ${jdate(a.created_at)}</div></div><span class="badge ${a.percent >= 70 ? 'green' : a.percent >= 40 ? 'yellow' : 'red'}">${pct(a.percent)}</span></a>`).join('') || '<div class="small muted">هنوز آزمونی در هوش کمپلکس ثبت نشده است</div>'}
        <a class="btn sm soft" href="#/exam-center?tab=builder&source=hoosh">ساخت آزمون جدید هوش</a>
      </section>
    </div>
    <div class="grid c2">
      <section class="card stack" style="gap:8px">
        <div class="card-title">نقشه تسلط مباحث هوش کمپلکس</div>
        ${mTopics.length ? mTopics.slice(0, 8).map((t) => {
          const cls = t.percent >= 70 ? 'green' : t.percent >= 45 ? 'orange' : 'red';
          return `<div style="padding:8px 10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc">
            <div class="row between wrap small" style="margin-bottom:4px"><b>${esc(t.label)}</b><span class="badge ${cls}">${pct(t.percent)} (${fa(t.correct)}/${fa(t.total)})</span></div>
            ${progress(t.percent, cls)}
          </div>`;
        }).join('') : '<div class="small muted">پس از انجام اولین آزمون هوش کمپلکس، تسلط مباحث اینجا نمایش داده می‌شود.</div>'}
      </section>
      <section class="card stack" style="gap:8px">
        <div class="card-title">نقشه تسلط صفحات کتاب درسی</div>
        ${pages.slice(0, 12).map((p) => `<div class="row between small"><span>${esc(p.book_title)} · صفحه ${fa(p.page_number)}</span><b>${fa(p.correct_count)} / ${fa(p.attempts_count)}</b></div>`).join('') || '<div class="small muted">داده کافی ثبت نشده است</div>'}
        <a class="btn sm soft" href="#/qb-pages">گزارش کامل صفحه‌محور</a>
      </section>
    </div>
  </div>`;
}
