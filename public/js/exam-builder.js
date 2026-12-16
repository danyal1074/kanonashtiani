// سازندهٔ حرفه‌ای آزمون برای پنل معلم: چهار مرحله، خلاصهٔ زنده، پیش‌نویس خودکار
// فقط رابط کاربری است؛ قرارداد API همان /api/teacher/exams قبلی است.
import { api, post, esc, fa, num, $, $$, on, toast, busy, modal, setHead, icon, dateField, readDate, gradeName, formData, en, fileToData, tehranIso, empty } from './core.js';

const DRAFT_KEY = 'roshd.examBuilder.draft.v2';
const MAX_Q = 60;

const STEPS = [
  { n: 1, title: 'نوع و مشخصات', hint: 'نوع آزمون، عنوان، درس و کلاس‌ها' },
  { n: 2, title: 'سؤال‌ها', hint: 'ساخت سؤال تستی یا بارگذاری PDF و کلید' },
  { n: 3, title: 'زمان و قواعد', hint: 'مدت، بازهٔ برگزاری و ضدتقلب' },
  { n: 4, title: 'بازبینی و انتشار', hint: 'مرور نهایی و ساخت آزمون' },
];

const blankQuestion = () => ({ text: '', options: ['', '', '', ''], answer: null });

export async function examBuilderView(el) {
  setHead('ساخت آزمون', 'چهار مرحله: مشخصات، سؤال‌ها، زمان‌بندی و انتشار — با پیش‌نویس خودکار');
  const ov = await api('/api/teacher/overview').catch(() => null);
  const classes = ov?.classes || [];
  const _hp = new URLSearchParams(location.hash.split('?')[1] || '');
  const _sid = Number(_hp.get('student')) || 0;
  let _oneStudent = null;
  if (_sid) { const _d = await api(`/api/teacher/students/${_sid}`).catch(() => null); if (_d?.info) { _oneStudent = _d.info; } }
  if (!classes.length) {
    el.innerHTML = `<div class="card">${empty('users', 'هنوز کلاسی برای شما ثبت نشده است؛ برای ساخت آزمون باید کلاس داشته باشید.')}</div>`;
    return;
  }
  const subjects = [...new Set(classes.flatMap((c) => String(c.subjects || '').split('،').map((s) => s.trim())).filter(Boolean))];
  if (!subjects.length) subjects.push('ریاضی', 'علوم', 'هوش و استعداد تحلیلی');

  const st = {
    step: 1,
    kind: 'online',
    title: '',
    subject: subjects[0],
    classIds: [],
    studentIds: [],
    studentName: '',
    questions: [blankQuestion()],
    keyCount: 10,
    key: Array(10).fill(null),
    pdfName: '',
    duration: 20,
    shuffle: true,
    reportMode: 'full',
    negativeMarking: false,
    singleAttempt: false,
    resumeAllowed: true,
    lateEntryMin: 0,
    stDate: null, stTime: '08:00',
    dlDate: null, dlTime: '23:59',
    _pdfFile: null,
    _pdfFiles: [],
  };
  if (_oneStudent) { st.classIds = [_oneStudent.class_id]; st.studentIds = [st.id || _oneStudent.id]; st.studentName = _oneStudent.full_name; st.grade = _oneStudent.grade; }
  let savedAt = null;

  // ---------- پیش‌نویس ----------
  const loadDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      Object.assign(st, d, { step: 1, _pdfFile: null, _pdfFiles: [] });
      if (!Array.isArray(st.questions) || !st.questions.length) st.questions = [blankQuestion()];
      savedAt = d._savedAt || null;
      return true;
    } catch { return false; }
  };
  let saveTimer = null;
  const saveDraft = (immediate = false) => {
    const write = () => {
      try {
        savedAt = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
        const { _pdfFile, _pdfFiles, ...rest } = st;
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...rest, _savedAt: savedAt }));
      } catch { /* حافظه در دسترس نیست */ }
    };
    if (immediate) { clearTimeout(saveTimer); write(); return; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 400);
  };
  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } savedAt = null; };

  const restored = loadDraft();

  // ---------- کمکی‌ها ----------
  const selectedClasses = () => classes.filter((c) => st.classIds.includes(c.id));
  const gradeOf = () => selectedClasses()[0]?.grade ?? classes[0]?.grade ?? null;
  const answeredOnline = () => st.questions.filter((q) => q.text.trim() && q.options.every((o) => o.trim()) && q.answer !== null).length;
  const keyFilled = () => st.key.filter((a) => a !== null).length;
  const kindLabel = () => (st.kind === 'online' ? 'آنلاین تستی' : st.kind === 'pdf' ? 'PDF + پاسخ‌برگ' : st.kind === 'descriptive' ? 'تشریحی' : 'کاغذی + پاسخ‌برگ');

  const problems = () => {
    const list = [];
    if (!st.title.trim()) list.push('عنوان آزمون خالی است');
    if (!st.subject) list.push('درس انتخاب نشده');
    if (!gradeOf()) list.push('پایه/کلاس انتخاب نشده');
    if (st.kind === 'online' || st.kind === 'descriptive') {
      if (!st.questions.some((q) => q.text.trim())) list.push('حداقل یک سؤال لازم است');
      if (st.kind === 'online') {
      const di = st.questions.findIndex((q) => q.options.every((o) => o.trim()) && new Set(q.options.map((o) => o.trim().replace(/\s+/g, ' '))).size < 4);
      if (di >= 0) list.push(`گزینه‌های سؤال ${fa(di + 1)} تکراری است`);
    }
    if (st.kind !== 'descriptive') {
      const bad = st.questions.findIndex((q) => q.text.trim() && (q.options.some((o) => !o.trim()) || q.answer === null));
      if (bad >= 0) list.push(`سؤال ${fa(bad + 1)} گزینه/کلید ناقص دارد`);
      }
    } else {
      if (st.kind === 'pdf' && !st._pdfFiles.length && !st._pdfFile && !st.pdfName) list.push('حداقل یک دفترچهٔ PDF انتخاب نشده');
      if (keyFilled() < st.keyCount) list.push(`کلید ${fa(st.keyCount - keyFilled())} سؤال خالی است`);
    }
    if (!(st.duration >= 1 && st.duration <= 180)) list.push('مدت آزمون باید ۱ تا ۱۸۰ دقیقه باشد');
    if (st.stDate && st.dlDate && st.dlDate < st.stDate) list.push('مهلت قبل از زمان شروع است');
    return list;
  };

  // ---------- رسم ----------
  const shell = () => {
    el.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;align-items:start">
      <div>
        <div class="card" style="padding:10px 12px">
          <div class="row wrap" style="gap:6px" role="tablist" aria-label="مراحل ساخت آزمون">
            ${STEPS.map((s) => `<button type="button" class="chip ${s.n === st.step ? 'on' : ''}" data-step="${s.n}" role="tab" aria-selected="${s.n === st.step}">${fa(s.n)}. ${s.title}</button>`).join('')}
          </div>
          <div style="height:6px;border-radius:6px;background:var(--surface-2,#eef2f7);margin-top:10px;overflow:hidden">
            <div style="width:${(st.step / 4) * 100}%;height:100%;background:linear-gradient(90deg,#0b5f66,#0ea5a4)"></div>
          </div>
        </div>
        <div class="card" id="ebBody" style="margin-top:12px"></div>
        <div class="row between" style="margin-top:12px;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn ghost" id="ebPrev" ${st.step === 1 ? 'disabled' : ''}>${icon('chevron-right', { size: 16 })} مرحله قبل</button>
          <div class="row" style="gap:8px">
            <button type="button" class="btn ghost sm" id="ebClearDraft">پاک‌کردن پیش‌نویس</button>
            ${st.step < 4
              ? `<button type="button" class="btn" id="ebNext">مرحله بعد ${icon('chevron-left', { size: 16 })}</button>`
              : `<button type="button" class="btn green" id="ebPublish">${icon('check', { size: 16 })} ساخت و انتشار آزمون</button>`}
          </div>
        </div>
      </div>
      <aside class="card" id="ebAside" style="position:sticky;top:12px"></aside>
    </div>`;
    renderAside();
    renderStep();
    bindShell();
  };

  const renderAside = () => {
    const pr = problems();
    const cnt = st.kind === 'online' ? answeredOnline() : st.kind === 'descriptive' ? st.questions.filter((q) => q.text.trim()).length : keyFilled();
    const total = (st.kind === 'online' || st.kind === 'descriptive') ? st.questions.length : st.keyCount;
    $('#ebAside', el).innerHTML = `<div class="card-title" style="margin-bottom:8px">${icon('clipboard', { size: 18 })} خلاصهٔ آزمون</div>
      <div class="stack" style="gap:8px">
        <div class="row between"><span class="tiny muted">نوع</span><b class="small">${kindLabel()}</b></div>
        <div class="row between"><span class="tiny muted">عنوان</span><b class="small" style="text-align:end">${esc(st.title || '—')}</b></div>
        <div class="row between"><span class="tiny muted">درس / پایه</span><b class="small">${esc(st.subject || '—')} · ${gradeOf() ? gradeName(gradeOf()) : '—'}</b></div>
        <div class="row between"><span class="tiny muted">کلاس‌ها</span><b class="small">${st.classIds.length ? num(st.classIds.length) + ' کلاس' : 'همهٔ کلاس‌های پایه'}</b></div>
        <div class="row between"><span class="tiny muted">سؤال</span><b class="small">${num(cnt)} از ${num(total)}</b></div>
        <div class="row between"><span class="tiny muted">مدت</span><b class="small">${num(st.duration)} دقیقه</b></div>
        <div class="row between"><span class="tiny muted">شروع</span><b class="small">${st.stDate ? `${esc(st.stDate)} ${esc(st.stTime)}` : 'بدون زمان‌بندی'}</b></div>
        <div class="row between"><span class="tiny muted">مهلت</span><b class="small">${st.dlDate ? `${esc(st.dlDate)} ${esc(st.dlTime)}` : 'بدون مهلت'}</b></div>
        ${st.kind === 'online' ? `<div class="row between"><span class="tiny muted">تصادفی‌سازی</span><b class="small">${st.shuffle ? 'فعال' : 'خاموش'}</b></div>` : ''}
        <hr style="border:0;border-top:1px solid var(--line,#e5e7eb);margin:4px 0">
        ${pr.length
          ? `<div class="tiny" style="color:#b91c1c">${pr.length} مورد نیاز به تکمیل: ${esc(pr.slice(0, 3).join('؛ '))}${pr.length > 3 ? ' …' : ''}</div>`
          : `<div class="tiny" style="color:#047857">همه‌چیز آماده است ✓</div>`}
        <div class="tiny muted">${savedAt ? `پیش‌نویس ذخیره شد ${fa(savedAt)}` : 'پیش‌نویس خودکار فعال است'}</div>
      </div>`;
  };

  const renderStep = () => {
    const body = $('#ebBody', el);
    if (st.step === 1) body.innerHTML = stepIntro();
    else if (st.step === 2) body.innerHTML = stepQuestions();
    else if (st.step === 3) body.innerHTML = stepSchedule();
    else body.innerHTML = stepReview();
    bindStep();
  };

  const stepIntro = () => `<div class="card-title" style="margin-bottom:10px">${icon('sparkles', { size: 18 })} نوع آزمون و مشخصات</div>
    <div class="grid c3" style="gap:10px;margin-bottom:14px">
      ${[['online', 'file-check', 'آنلاین تستی', 'تصحیح خودکار، نمایش درصد و رتبه'],
         ['pdf', 'file-text', 'PDF + پاسخ‌برگ', 'دفترچهٔ PDF، پاسخ روی برگهٔ آنلاین'],
         ['paper', 'printer', 'کاغذی + پاسخ‌برگ', 'چاپ و اسکن پاسخ‌برگ با دوربین'],
         ['descriptive', 'file-text', 'تشریحی', 'پاسخ متنی دانش‌آموز و تصحیح دستی معلم']].map(([k, ic, t, d]) => `
        <button type="button" class="card flat" data-kind="${k}" style="text-align:start;cursor:pointer;border:2px solid ${st.kind === k ? '#0b5f66' : 'transparent'};background:${st.kind === k ? '#f0fafa' : ''}">
          <div class="row" style="gap:8px"><span class="ib">${icon(ic, { size: 18 })}</span><b class="small">${t}</b></div>
          <div class="tiny muted" style="margin-top:6px">${d}</div>
        </button>`).join('')}
    </div>
    <div class="form-grid">
      <div class="field" style="grid-column:1/-1"><label>عنوان آزمون <span style="color:#b91c1c">*</span></label>
        <input class="input" id="ebTitle" value="${esc(st.title)}" placeholder="مثلاً آزمون فصل دوم ریاضی — پایه هفتم"></div>
      <div class="field"><label>درس</label><select class="input" id="ebSubject">${subjects.map((s) => `<option ${s === st.subject ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="field"><label>کلاس‌ها</label>
        <div class="row wrap" style="gap:6px" id="ebClasses">
          ${classes.map((c) => `<button type="button" class="chip ${st.classIds.includes(c.id) ? 'on' : ''}" data-cls="${c.id}" aria-pressed="${st.classIds.includes(c.id)}">${gradeName(c.grade)} ${esc(c.name)}</button>`).join('')}
          <button type="button" class="chip ${st.classIds.length ? '' : 'on'}" data-cls="" aria-pressed="${!st.classIds.length}">همهٔ کلاس‌های پایه</button>
        </div>
        <div class="tiny muted" style="margin-top:6px">با انتخاب چند کلاس، برای هر کلاس یک آزمون جدا ساخته می‌شود.</div>
      </div>
    </div>`;

  const optionsRow = (q, i, j) => `<label class="row" style="gap:8px;margin-top:6px;align-items:center">
      <input type="radio" name="ans${i}" data-qa="${i}" value="${j}" ${q.answer === j ? 'checked' : ''} aria-label="گزینه ${fa(j + 1)} درست است">
      <input class="input grow" data-qo="${i},${j}" value="${esc(q.options[j])}" placeholder="متن گزینه ${fa(j + 1)}">
    </label>`;

  const questionCard = (q, i) => `<div class="card flat" data-q="${i}" style="margin-bottom:10px;border:1px solid ${q.text.trim() ? 'var(--line,#e5e7eb)' : '#fca5a5'}">
      <div class="row between wrap" style="gap:6px;margin-bottom:6px">
        <div class="row" style="gap:6px"><span class="badge ${q.text.trim() && q.answer !== null ? 'green' : 'gray'}">سؤال ${fa(i + 1)}</span>${q.answer !== null ? `<span class="tiny muted">کلید: گزینه ${fa(q.answer + 1)}</span>` : '<span class="tiny" style="color:#b45309">کلید انتخاب نشده</span>'}</div>
        <div class="row" style="gap:2px">
          <button type="button" class="btn ghost sm" data-dup="${i}" title="کپی سؤال">${icon('copy', { size: 14 })}</button>
          <button type="button" class="btn ghost sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} title="بالا">↑</button>
          <button type="button" class="btn ghost sm" data-down="${i}" ${i === st.questions.length - 1 ? 'disabled' : ''} title="پایین">↓</button>
          <button type="button" class="btn ghost sm" data-rmq="${i}" ${st.questions.length === 1 ? 'disabled' : ''} title="حذف">${icon('trash', { size: 14 })}</button>
        </div>
      </div>
      <textarea class="input" data-qt="${i}" style="min-height:56px" placeholder="متن سؤال…">${esc(q.text)}</textarea>
      <div style="margin-top:4px">${q.options.map((_, j) => optionsRow(q, i, j)).join('')}</div>
      <div class="tiny muted" style="margin-top:6px">دکمهٔ رادیویی کنار هر گزینه = پاسخ درست</div>
    </div>`;

  const stepQuestions = () => {
    if (st.kind === 'descriptive') {
      return `<div class="row between wrap" style="gap:8px;margin-bottom:10px">
          <div class="card-title" style="margin:0">${icon('file-text', { size: 18 })} سؤال‌های تشریحی (${num(st.questions.length)})</div>
          <button type="button" class="btn sm soft" id="ebAddQ">${icon('plus', { size: 15 })} افزودن سؤال</button>
        </div>
        ${st.questions.map((q, i) => `<div class="card flat" style="margin-bottom:10px">
          <div class="row between" style="margin-bottom:6px"><b class="small">سؤال ${fa(i + 1)}</b>
            <button type="button" class="btn ghost sm" data-rmq="${i}" ${st.questions.length === 1 ? 'disabled' : ''}>${icon('trash', { size: 14 })}</button></div>
          <textarea class="input" data-qt="${i}" style="min-height:70px" placeholder="متن سؤال تشریحی…">${esc(q.text)}</textarea>
          <div class="tiny muted" style="margin-top:4px">دانش‌آموز پاسخ متنی می‌نویسد؛ نمره را شما می‌دهید.</div>
        </div>`).join('')}`;
    }
    if (st.kind === 'online') {
      return `<div class="row between wrap" style="gap:8px;margin-bottom:10px">
          <div class="card-title" style="margin:0">${icon('clipboard', { size: 18 })} سؤال‌های تستی (${num(st.questions.length)} از ${num(MAX_Q)})</div>
          <div class="row" style="gap:6px"><button type="button" class="btn sm soft" id="ebFromBank">${icon('database', { size: 15 })} افزودن از بانک سؤال</button><button type="button" class="btn sm soft" id="ebAddQ">${icon('plus', { size: 15 })} سؤال خالی</button></div>
        </div>
        ${st.questions.map(questionCard).join('')}
        <div class="row" style="margin-top:6px"><button type="button" class="btn soft" id="ebAddQ2">${icon('plus', { size: 15 })} افزودن سؤال</button></div>`;
    }
    const keyGrid = st.key.slice(0, st.keyCount).map((a, q) => `<div class="ans-row"><span class="qn">${fa(q + 1)}</span>${[0, 1, 2, 3].map((o) => `<button type="button" class="${a === o ? 'on' : ''}" data-key="${q},${o}">${fa(o + 1)}</button>`).join('')}</div>`).join('');
    return `<div class="card-title" style="margin-bottom:10px">${icon(st.kind === 'pdf' ? 'file-text' : 'printer', { size: 18 })} ${st.kind === 'pdf' ? 'فایل PDF و کلید پاسخ' : 'کلید پاسخ آزمون کاغذی'}</div>
      ${st.kind === 'pdf' ? `<div class="card flat" style="padding:12px;border:1px dashed var(--brand,#0b5f66);margin-bottom:12px">
        <label class="small bold">فایل PDF سؤالات (حداکثر ۵۰ مگابایت)</label>
        <input class="input" type="file" id="ebPdf" accept=".pdf,application/pdf" multiple style="margin-top:6px">
        <div class="tiny muted" style="margin-top:6px">${st._pdfFiles.length ? `دفترچه‌های انتخابی: ${st._pdfFiles.map((f) => esc(f.name)).join(' + ')}` : st.pdfName ? `فایل انتخابی: ${esc(st.pdfName)}` : 'دانش‌آموز PDF را در صفحهٔ آزمون می‌بیند و پاسخ را روی پاسخ‌برگ ثبت می‌کند.'}</div>
      </div>` : ''}
      <div class="row wrap" style="gap:10px;margin-bottom:10px">
        <label class="small bold">تعداد سؤال</label>
        <input class="input" type="number" id="ebKeyN" value="${st.keyCount}" min="1" max="${MAX_Q}" style="width:90px">
        <input class="input ltr" id="ebBulkKey" placeholder="ورود سریع کلید مثل 132412" style="width:200px">
        <button type="button" class="btn ghost sm" id="ebApplyBulk">اعمال کلید</button>
        <span class="tiny muted">${num(keyFilled())} از ${num(st.keyCount)} مشخص شده</span>
      </div>
      <div class="ans-grid">${keyGrid}</div>`;
  };

  const stepSchedule = () => `<div class="card-title" style="margin-bottom:10px">${icon('calendar', { size: 18 })} زمان‌بندی و قواعد</div>
    <div class="form-grid">
      <div class="field"><label>مدت پاسخ‌گویی (دقیقه)</label><input class="input" type="number" id="ebDuration" min="1" max="180" value="${st.duration}"></div>
      <div class="field"><label>شروع آزمون (شمسی)</label>${dateField('ebSt', st.stDate, { minYear: 1404, maxYear: 1406 })}</div>
      <div class="field"><label>ساعت شروع</label><input class="input ltr" type="time" id="ebStTime" value="${esc(st.stTime)}"></div>
      <div class="field"><label>مهلت شرکت (شمسی)</label>${dateField('ebDl', st.dlDate, { minYear: 1404, maxYear: 1406 })}</div>
      <div class="field"><label>ساعت مهلت</label><input class="input ltr" type="time" id="ebDlTime" value="${esc(st.dlTime)}"></div>
    </div>
    <div class="field" style="max-width:340px;margin-top:10px"><label>نحوهٔ نمایش کارنامه به دانش‌آموز</label>
      <select class="input" id="ebReport">
        <option value="full" ${st.reportMode === 'full' ? 'selected' : ''}>کامل (درصد، رتبه و مرور پاسخ‌ها)</option>
        <option value="score" ${st.reportMode === 'score' ? 'selected' : ''}>فقط درصد و رتبه (بدون مرور پاسخ‌ها)</option>
        <option value="after_deadline" ${st.reportMode === 'after_deadline' ? 'selected' : ''}>مرور پاسخ‌ها فقط بعد از پایان مهلت</option>
      </select></div>
    <div class="stack" style="gap:8px;margin-top:10px">
      ${st.kind === 'online' ? `<label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ebShuffle" ${st.shuffle ? 'checked' : ''}> <span class="small">تصادفی‌سازی ترتیب سؤال‌ها برای هر دانش‌آموز (ضدتقلب)</span></label>` : ''}
      ${st.kind === 'online' ? `<label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ebNeg" ${st.negativeMarking ? 'checked' : ''}> <span class="small">نمرهٔ منفی: هر پاسخ غلط یک‌سوم نمرهٔ سؤال را کم می‌کند</span></label>
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ebSingle" ${st.singleAttempt ? 'checked' : ''}> <span class="small">فقط یک‌بار شرکت (پس از ارسال، آزمون دوباره باز نمی‌شود)</span></label>
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ebResume" ${st.resumeAllowed ? 'checked' : ''}> <span class="small">امکان ادامهٔ آزمون قطع‌شده (بستن مرورگر یا رفتن به صفحهٔ دیگر)</span></label>` : ''}
      <div class="field" style="max-width:280px"><label>مهلت ورود پس از شروع (دقیقه، صفر = بدون محدودیت)</label><input class="input" type="number" id="ebLate" min="0" max="180" value="${st.lateEntryMin}"></div>
      <div class="tiny muted">اگر زمان شروع خالی بماند، آزمون از لحظهٔ ساخت در دسترس است. مهلت خالی یعنی بدون محدودیت زمانی پایان.</div>
    </div>`;

  const stepReview = () => {
    const pr = problems();
    const clsNames = st.classIds.length ? selectedClasses().map((c) => `${gradeName(c.grade)} ${c.name}`).join('، ') : `همهٔ کلاس‌های ${gradeName(gradeOf())}`;
    return `<div class="card-title" style="margin-bottom:10px">${icon('check-circle', { size: 18 })} بازبینی نهایی</div>
      <div class="stack" style="gap:6px">
        <div class="row between"><span class="small muted">نوع آزمون</span><b class="small">${kindLabel()}</b></div>
        <div class="row between"><span class="small muted">عنوان</span><b class="small">${esc(st.title || '—')}</b></div>
        <div class="row between"><span class="small muted">درس / پایه</span><b class="small">${esc(st.subject)} · ${gradeName(gradeOf())}</b></div>
        <div class="row between"><span class="small muted">کلاس‌ها</span><b class="small">${esc(clsNames)}</b></div>
        <div class="row between"><span class="small muted">تعداد سؤال</span><b class="small">${st.kind === 'online' ? num(st.questions.length) : num(st.keyCount)}</b></div>
        <div class="row between"><span class="small muted">مدت</span><b class="small">${num(st.duration)} دقیقه</b></div>
        <div class="row between"><span class="small muted">بازه</span><b class="small">${st.stDate ? `از ${esc(st.stDate)} ${esc(st.stTime)}` : 'از زمان ساخت'} تا ${st.dlDate ? `${esc(st.dlDate)} ${esc(st.dlTime)}` : 'بدون مهلت'}</b></div>
        ${st.kind === 'online' ? `<div class="row between"><span class="small muted">تصادفی‌سازی</span><b class="small">${st.shuffle ? 'فعال' : 'خاموش'}</b></div>` : ''}
        ${st.kind !== 'online' ? `<div class="row between"><span class="small muted">کلید</span><b class="small">${num(keyFilled())} از ${num(st.keyCount)}</b></div>` : ''}
      </div>
      <div class="row wrap" style="gap:8px;margin-top:12px"><button type="button" class="btn sm ghost" id="ebPreview">${icon('eye', { size: 15 })} پیش‌نمایش دانش‌آموز</button></div>
      ${pr.length ? `<div class="card flat" style="margin-top:12px;padding:10px;border:1px solid #fca5a5;background:#fef2f2"><b class="small" style="color:#b91c1c">قبل از انتشار این‌ها را کامل کنید:</b><ul class="tiny" style="margin:6px 0 0;padding-inline-start:18px;color:#b91c1c">${pr.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : `<div class="card flat" style="margin-top:12px;padding:10px;border:1px solid #a7f3d0;background:#ecfdf5"><b class="small" style="color:#047857">آمادهٔ انتشار است ✓</b></div>`}`;
  };

  // ---------- رویدادها ----------
  const bindShell = () => {
    on(el, 'click', '[data-step]', (e, b) => { st.step = Number(b.dataset.step); shell(); });
    $('#ebPrev', el).onclick = () => { if (st.step > 1) { st.step -= 1; shell(); } };
    const next = $('#ebNext', el);
    if (next) next.onclick = () => {
      if (st.step === 1 && !validateStep1()) return;
      if (st.step === 2 && !validateStep2()) return;
      st.step = Math.min(4, st.step + 1);
      shell();
    };
    $('#ebClearDraft', el).onclick = () => { clearDraft(); toast('پیش‌نویس پاک شد', 'ok'); saveDraft(true); renderAside(); };
    const pub = $('#ebPublish', el);
    if (pub) pub.onclick = () => publish(pub);
  };

  const validateStep1 = () => {
    if (!st.title.trim()) return toast('عنوان آزمون را وارد کنید', 'err'), false;
    if (!gradeOf()) return toast('کلاس یا پایه را انتخاب کنید', 'err'), false;
    return true;
  };
  const validateStep2 = () => {
    if (st.kind === 'online' || st.kind === 'descriptive') {
      if (st.kind === 'online' && !answeredOnline()) return toast('حداقل یک سؤال کامل (متن، چهار گزینه و کلید) لازم است', 'err'), false;
      if (st.kind === 'descriptive' && !st.questions.some((q) => q.text.trim())) return toast('حداقل یک سؤال تشریحی لازم است', 'err'), false;
    } else {
      if (st.kind === 'pdf' && !st._pdfFiles.length && !st._pdfFile && !st.pdfName) return toast('حداقل یک دفترچهٔ PDF انتخاب کنید', 'err'), false;
      if (keyFilled() < st.keyCount) return toast('کلید همهٔ سؤال‌ها را مشخص کنید', 'err'), false;
    }
    return true;
  };

  const bindStep = () => {
    // مرحله ۱
    on(el, 'click', '[data-kind]', (e, b) => { st.kind = b.dataset.kind; saveDraft(); renderAside(); renderStep(); });
    const t = $('#ebTitle', el);
    if (t) t.oninput = () => { st.title = t.value; saveDraft(); renderAside(); };
    const s = $('#ebSubject', el);
    if (s) s.onchange = () => { st.subject = s.value; saveDraft(); renderAside(); };
    on(el, 'click', '[data-cls]', (e, b) => {
      const id = Number(b.dataset.cls);
      if (!id) st.classIds = [];
      else st.classIds = st.classIds.includes(id) ? st.classIds.filter((x) => x !== id) : [...st.classIds, id];
      saveDraft();
      $$('[data-cls]', el).forEach((x) => { const on = Number(x.dataset.cls) ? st.classIds.includes(Number(x.dataset.cls)) : !st.classIds.length; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      renderAside();
    });

    // مرحله ۲
    const fb = $('#ebFromBank', el); if (fb) fb.onclick = bankModal;
    const pv = $('#ebPreview', el); if (pv) pv.onclick = previewModal;
    on(el, 'input', '[data-qt]', (e, ta) => { st.questions[Number(ta.dataset.qt)].text = ta.value; saveDraft(); });
    on(el, 'input', '[data-qo]', (e, inp) => { const [i, j] = inp.dataset.qo.split(',').map(Number); st.questions[i].options[j] = inp.value; saveDraft(); });
    on(el, 'change', '[data-qa]', (e, r) => { st.questions[Number(r.dataset.qa)].answer = Number(r.value); saveDraft(); renderStep(); renderAside(); });
    on(el, 'click', '#ebAddQ, #ebAddQ2', () => { if (st.questions.length >= MAX_Q) return toast('حداکثر ۶۰ سؤال', 'err'); st.questions.push(blankQuestion()); saveDraft(); renderStep(); renderAside(); });
    on(el, 'click', '[data-dup]', (e, b) => { const i = Number(b.dataset.dup); if (st.questions.length >= MAX_Q) return; st.questions.splice(i + 1, 0, JSON.parse(JSON.stringify(st.questions[i]))); saveDraft(); renderStep(); renderAside(); });
    on(el, 'click', '[data-rmq]', (e, b) => { const i = Number(b.dataset.rmq); if (st.questions.length === 1) return; st.questions.splice(i, 1); saveDraft(); renderStep(); renderAside(); });
    on(el, 'click', '[data-up]', (e, b) => { const i = Number(b.dataset.up); if (!i) return; [st.questions[i - 1], st.questions[i]] = [st.questions[i], st.questions[i - 1]]; saveDraft(); renderStep(); });
    on(el, 'click', '[data-down]', (e, b) => { const i = Number(b.dataset.down); if (i >= st.questions.length - 1) return; [st.questions[i + 1], st.questions[i]] = [st.questions[i], st.questions[i + 1]]; saveDraft(); renderStep(); });
    on(el, 'click', '[data-key]', (e, b) => { const [q, o] = b.dataset.key.split(',').map(Number); st.key[q] = o; saveDraft(); renderStep(); renderAside(); });
    const kn = $('#ebKeyN', el);
    if (kn) kn.onchange = () => { st.keyCount = Math.max(1, Math.min(MAX_Q, Number(en(kn.value)) || 1)); st.key = Array.from({ length: st.keyCount }, (_, i) => st.key[i] ?? null); saveDraft(); renderStep(); renderAside(); };
    const bulk = $('#ebApplyBulk', el);
    if (bulk) bulk.onclick = () => {
      const digits = en($('#ebBulkKey', el).value).replace(/[^1-4]/g, '');
      if (!digits) return toast('فقط ارقام ۱ تا ۴ را وارد کنید', 'err');
      st.keyCount = Math.min(MAX_Q, digits.length);
      st.key = digits.split('').map((d) => Number(d) - 1);
      saveDraft(); renderStep(); renderAside();
    };
    const pdf = $('#ebPdf', el);
    if (pdf) pdf.onchange = () => { const files = [...(pdf.files || [])].slice(0, 8); st._pdfFiles = files; st._pdfFile = files[0] || null; st.pdfName = files.map((f) => f.name).join(' + '); saveDraft(); renderAside(); renderStep(); };

    // مرحله ۳
    const dur = $('#ebDuration', el);
    if (dur) dur.onchange = () => { st.duration = Math.max(1, Math.min(180, Number(en(dur.value)) || 20)); dur.value = st.duration; saveDraft(); renderAside(); };
    const stT = $('#ebStTime', el); if (stT) stT.onchange = () => { st.stTime = stT.value; saveDraft(); renderAside(); };
    const dlT = $('#ebDlTime', el); if (dlT) dlT.onchange = () => { st.dlTime = dlT.value; saveDraft(); renderAside(); };
    const sh = $('#ebShuffle', el); if (sh) sh.onchange = () => { st.shuffle = sh.checked; saveDraft(); renderAside(); };
    const neg = $('#ebNeg', el); if (neg) neg.onchange = () => { st.negativeMarking = neg.checked; saveDraft(); renderAside(); };
    const one = $('#ebSingle', el); if (one) one.onchange = () => { st.singleAttempt = one.checked; saveDraft(); renderAside(); };
    const resm = $('#ebResume', el); if (resm) resm.onchange = () => { st.resumeAllowed = resm.checked; saveDraft(); renderAside(); };
    const rep = $('#ebReport', el); if (rep) rep.onchange = () => { st.reportMode = rep.value; saveDraft(); renderAside(); };
    const late = $('#ebLate', el); if (late) late.onchange = () => { st.lateEntryMin = Math.max(0, Math.min(180, Number(en(late.value)) || 0)); late.value = st.lateEntryMin; saveDraft(); renderAside(); };
    const bd = $('[data-date="ebSt"]', el); if (bd) bd.onchange = () => { st.stDate = readDate(el, 'ebSt'); saveDraft(); renderAside(); };
    const dl = $('[data-date="ebDl"]', el); if (dl) dl.onchange = () => { st.dlDate = readDate(el, 'ebDl'); saveDraft(); renderAside(); };
  };

  // ---------- بانک سؤال ----------
  const bankModal = () => {
    const m = modal({
      title: 'افزودن سؤال از بانک سؤال', wide: true,
      body: `<div class="row wrap" style="gap:8px;margin-bottom:10px">
          <input class="input" id="bkQ" placeholder="جست‌وجوی متن یا مبحث…" style="max-width:240px">
          <select class="input" id="bkD" style="max-width:150px"><option value="">همهٔ سطح‌ها</option>${[1, 2, 3, 4, 5].map((d) => `<option value="${d}">سطح ${fa(d)}</option>`).join('')}</select>
          <button type="button" class="btn sm" id="bkGo">جست‌وجو</button>
          <span class="grow"></span>
          <button type="button" class="btn sm green" id="bkAdd" disabled>افزودن انتخاب‌شده‌ها</button>
        </div>
        <div id="bkList" class="stack" style="gap:8px;max-height:56vh;overflow:auto"></div>`,
      actions: [{ label: 'بستن', cls: 'ghost', value: true }],
    });
    let picked = new Set();
    let items = [];
    const draw = () => {
      $('#bkList', m).innerHTML = items.length ? items.map((q, i) => `<label class="card flat" style="padding:10px;display:flex;gap:8px;align-items:flex-start;cursor:pointer">
          <input type="checkbox" data-pick="${i}" ${picked.has(i) ? 'checked' : ''}>
          <span class="grow"><b class="small">${esc(q.text).slice(0, 160)}</b>
            <span class="tiny muted" style="display:block;margin-top:4px">${esc(q.book || '')} · سطح ${fa(q.difficulty)}${q.topic ? ' · ' + esc(q.topic) : ''} · کلید: گزینه ${fa(q.answer + 1)}</span>
            <span class="tiny" style="display:block;margin-top:4px">${q.options.map((o, j) => `${fa(j + 1)}) ${esc(o)}`).join(' • ')}</span>
          </span>
        </label>`).join('') : empty('database', 'سؤالی با این فیلترها پیدا نشد');
      const btn = $('#bkAdd', m); if (btn) btn.disabled = !picked.size;
    };
    const load = async () => {
      const q = $('#bkQ', m).value.trim();
      const d = $('#bkD', m).value;
      try {
        items = await api(`/api/teacher/exam-bank/questions?limit=30${d ? `&difficulty=${d}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      } catch { items = []; }
      picked = new Set();
      draw();
    };
    on(m, 'change', '[data-pick]', (e, c) => { const i = Number(c.dataset.pick); if (c.checked) picked.add(i); else picked.delete(i); $('#bkAdd', m).disabled = !picked.size; });
    $('#bkGo', m).onclick = () => load();
    $('#bkQ', m).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); load(); } };
    $('#bkAdd', m).onclick = () => {
      const chosen = [...picked].map((i) => items[i]).filter(Boolean);
      const room = MAX_Q - st.questions.length;
      const take = chosen.slice(0, Math.max(0, room));
      take.forEach((q) => st.questions.push({ text: q.text, options: q.options, answer: q.answer }));
      if (chosen.length > take.length) toast(`فقط ${fa(take.length)} سؤال جا شد (سقف ۶۰)`, 'err');
      saveDraft(); renderStep(); renderAside();
      toast(`${fa(take.length)} سؤال از بانک اضافه شد`, 'ok');
      load();
    };
    load();
  };

  // ---------- پیش‌نمایش دانش‌آموز ----------
  const previewModal = () => {
    const qs = st.kind === 'descriptive'
      ? st.questions.filter((q) => q.text.trim()).map((q) => ({ text: q.text.trim() }))
      : st.kind === 'online' ? st.questions.filter((q) => q.text.trim()) : [];
    modal({
      title: 'پیش‌نمایش دانش‌آموز', wide: true,
      body: `<div class="card flat" style="padding:14px">
        <div class="row between wrap"><b>${esc(st.title || 'آزمون بدون عنوان')}</b><span class="badge">${fa(qs.length || st.keyCount)} سؤال · ${fa(st.duration)} دقیقه</span></div>
        ${st.negativeMarking ? '<div class="tiny" style="color:#b91c1c;margin-top:6px">این آزمون نمرهٔ منفی دارد</div>' : ''}
        ${st.singleAttempt ? '<div class="tiny muted" style="margin-top:4px">فقط یک‌بار شرکت مجاز است</div>' : ''}
        <div class="stack" style="gap:12px;margin-top:12px">${(qs.length ? qs : st.questions).map((q, i) => `<div class="card" style="padding:10px"><b class="small">سؤال ${fa(i + 1)}</b><div style="margin:6px 0">${esc(q.text || '—')}</div><div class="stack" style="gap:4px">${(q.options || []).map((o, j) => `<div class="small">${fa(j + 1)}) ${esc(o)}</div>`).join('')}</div></div>`).join('')}</div>
      </div>`,
      actions: [{ label: 'بستن', cls: 'ghost', value: true }],
    });
  };

  const publish = (btn) => busy(btn, async () => {
    const pr = problems();
    if (pr.length) return toast(pr[0], 'err');
    const starts_at = st.stDate ? tehranIso(st.stDate, st.stTime || '08:00') : null;
    const deadline = st.dlDate ? tehranIso(st.dlDate, st.dlTime || '23:59') : null;
    let pdf_file = null;
    let pdf_files = [];
    if (st.kind === 'pdf') {
      const src = st._pdfFiles?.length ? st._pdfFiles : (st._pdfFile ? [st._pdfFile] : []);
      for (const f of src) { const d = await fileToData(f, 50); if (d) pdf_files.push({ data: d.data, name: d.name }); }
      if (pdf_files.length) pdf_file = pdf_files[0].data;
    }
    const qs = st.kind === 'online'
      ? st.questions.filter((q) => q.text.trim()).map((q) => ({ text: q.text.trim(), options: q.options.map((o) => o.trim()), answer: q.answer, subject: st.subject }))
      : st.key.slice(0, st.keyCount).map((a, i) => ({ text: `سؤال ${fa(i + 1)}`, options: ['گزینه ۱', 'گزینه ۲', 'گزینه ۳', 'گزینه ۴'], answer: a, subject: st.subject }));
    const body = {
      title: st.title.trim(), subject: st.subject, grade: gradeOf(), kind: st.kind,
      class_ids: st.classIds, class_id: st.classIds.length ? st.classIds[0] : null, student_ids: st.studentIds,
      duration_min: st.duration, starts_at, deadline, shuffle_questions: st.shuffle ? 1 : 0,
      descriptive: st.kind === 'descriptive' ? 1 : 0, report_mode: st.reportMode || 'full',
      negative_marking: st.negativeMarking ? 1 : 0, single_attempt: st.singleAttempt ? 1 : 0,
      resume_allowed: st.resumeAllowed ? 1 : 0, late_entry_min: st.lateEntryMin,
      pdf_file, pdf_files, questions: qs,
    };
    const r = await post('/api/teacher/exams', body);
    clearDraft();
    toast('آزمون ساخته شد', 'ok');
    location.hash = document.body.classList.contains('counselor-ui') ? '#/report-cards?tab=exams' : `#/exams/${r.id}`;
  });

  shell();
  if (restored) toast('پیش‌نویس قبلی بازیابی شد', 'ok');
}
