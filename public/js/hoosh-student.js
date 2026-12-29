// استودیوی هوش دانش‌آموز: کتاب‌خوان + پاسخ‌برگ هوشمند (OMR) + تایمر تیزهوشان + نقشه تسلط + بانک اشتباهات
import { api, post, esc, fa, num, pct, $, $$, on, toast, busy, setHead, empty, icon, progress, jdate } from './core.js';
import { renderMathHtml } from './qb-math.js';

export async function studentHooshStudioView(el) {
  setHead('استودیوی هوش و استعداد تحلیلی', 'انتخاب فصل یا مبحث، دانلود PDF، آزمون با پاسخ‌برگ هوشمند و کارنامه دقیق');
  const [books, attempts, mastery] = await Promise.all([
    api('/api/student/hoosh/books'),
    api('/api/student/hoosh/attempts').catch(() => []),
    api('/api/student/hoosh/mastery').catch(() => ({ topics: [], mistakes_count: 0 })),
  ]);
  if (!books.length) {
    el.innerHTML = `<div class="card">${empty('sparkles', 'هنوز کتاب هوشی فعال نشده است')}</div>`;
    return;
  }

  let activeBookId = books[0].id;
  let topics = await api(`/api/student/hoosh/books/${encodeURIComponent(activeBookId)}/topics`);
  let activeSection = 'all';
  let activeChapter = 'all';
  let searchQ = '';
  const selectedIds = new Set();

  const renderTopics = () => {
    const sections = [...new Map(topics.map((t) => [t.sectionId, t.sectionTitle])).entries()];
    const chapters = [...new Map(
      topics.filter((t) => activeSection === 'all' || String(t.sectionId) === activeSection)
        .map((t) => [t.chapterId, t.chapterTitle])
    ).entries()];

    $('#hzSec', el).innerHTML = `<option value="all">همه بخش‌ها</option>${sections.map(([id, title]) => `<option value="${id}" ${String(id) === activeSection ? 'selected' : ''}>${esc(title)}</option>`).join('')}`;
    $('#hzCh', el).innerHTML = `<option value="all">همه فصل‌ها</option>${chapters.map(([id, title]) => `<option value="${id}" ${String(id) === activeChapter ? 'selected' : ''}>${esc(title)}</option>`).join('')}`;

    const qNorm = searchQ.trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    const filtered = topics.filter((t) => {
      if (activeSection !== 'all' && String(t.sectionId) !== activeSection) return false;
      if (activeChapter !== 'all' && String(t.chapterId) !== activeChapter) return false;
      if (qNorm && !(t.title || '').includes(qNorm) && !(t.chapterTitle || '').includes(qNorm)) return false;
      return true;
    });

    if (!selectedIds.size && filtered.length) selectedIds.add(Number(filtered[0].id));

    $('#hzTopicList', el).innerHTML = filtered.length ? filtered.map((t) => `
      <label class="row between wrap" style="padding:9px 12px;border-radius:12px;background:${selectedIds.has(Number(t.id)) ? 'rgba(11,107,112,.09)' : '#fafcfb'};border:1.5px solid ${selectedIds.has(Number(t.id)) ? '#0b6b70' : '#e2e8f0'};cursor:pointer">
        <div class="row" style="gap:8px">
          <input type="checkbox" class="hz-cb" value="${t.id}" ${selectedIds.has(Number(t.id)) ? 'checked' : ''}>
          <div><b style="font-size:13px">${esc(t.title)}</b><div class="tiny muted">${esc(t.sectionTitle)} · ${esc(t.chapterTitle)}</div></div>
        </div>
        <span class="badge">ص ${fa(t.bookStartPage)} تا ${fa(t.bookEndPage)}</span>
      </label>`).join('') : empty('search', 'مبحثی با این فیلتر یافت نشد');

    $('#hzSelInfo', el).textContent = `${fa(selectedIds.size)} مبحث انتخاب شده`;
  };

  const avgPct = attempts.length ? Math.round(attempts.reduce((a, b) => a + Number(b.percent || 0), 0) / attempts.length) : 0;
  const mTopics = mastery?.topics || [];
  const mistakesCount = Number(mastery?.mistakes_count || 0);

  el.innerHTML = `<style>
    .hz-hero { background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0b6b70 100%); color:#fff; border-radius:20px; padding:20px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px; box-shadow: 0 14px 34px rgba(15, 23, 42, 0.16); }
    .hz-hero h2 { margin:0 0 4px; font-size:20px; font-weight:900; color:#fff; }
    .hz-hero p { margin:0; font-size:13px; color:rgba(255,255,255,0.88); }
    .hz-kpis { display:flex; gap:10px; flex-wrap:wrap; }
    .hz-kpi { background:rgba(255,255,255,0.14); backdrop-filter:blur(6px); border:1px solid rgba(255,255,255,0.2); border-radius:14px; padding:10px 14px; min-width:92px; text-align:center; }
    .hz-kpi b { display:block; font-size:18px; font-weight:900; }
    .hz-kpi span { font-size:11px; opacity:0.9; }
    .hz-topic-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(250px, 1fr)); gap:8px; max-height:310px; overflow-y:auto; padding:4px; }
    .hz-action-card { border-radius:18px !important; transition: transform .18s ease, box-shadow .18s ease; }
    .hz-action-card:hover { transform: translateY(-2px); box-shadow: 0 12px 26px rgba(15,23,42,0.08); }
  </style>
  <div class="stack" style="gap:16px">
    <section class="hz-hero">
      <div>
        <h2>✨ استودیوی هوش و استعداد تحلیلی</h2>
        <p>پاسخ‌برگ هوشمند کنار صفحه کتاب، تصحیح خودکار با پاسخ‌نامه انتهای کتاب و امتیاز رشد روزانه (+۲ تا +۳ امتیاز، تا ۲ آزمون در روز)</p>
      </div>
      <div class="hz-kpis">
        <div class="hz-kpi"><b>${fa(books.length)}</b><span>کتاب فعال</span></div>
        <div class="hz-kpi"><b>${fa(attempts.length)}</b><span>آزمون ثبت‌شده</span></div>
        <div class="hz-kpi"><b>${attempts.length ? pct(avgPct) : '—'}</b><span>میانگین هوش</span></div>
      </div>
    </section>

    ${(mTopics.length || mistakesCount > 0) ? `<section class="card" style="border-radius:18px">
      <div class="row between wrap" style="gap:10px;margin-bottom:10px">
        <div class="card-title" style="margin:0">${icon('target', { size: 18 })} نقشه تسلط و بانک اشتباهات هوش</div>
        ${mistakesCount > 0 ? `<button type="button" class="btn sm" id="hzRetryAllMistakes" style="background:#dc2626;color:#fff">🔁 تمرین مجدد غلط‌ها و نزده‌ها (${fa(mistakesCount)} سؤال)</button>` : ''}
      </div>
      ${mTopics.length ? `<div class="grid c2" style="gap:10px">${mTopics.slice(0, 6).map((t) => {
        const cls = t.percent >= 70 ? 'green' : t.percent >= 45 ? 'orange' : 'red';
        return `<div style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc">
          <div class="row between wrap small" style="margin-bottom:4px"><b>${esc(t.label)}</b><span class="badge ${cls}">${pct(t.percent)} (${fa(t.correct)}/${fa(t.total)})</span></div>
          ${progress(t.percent, cls)}
        </div>`;
      }).join('')}</div>` : ''}
    </section>` : ''}

    <section class="card" style="border-radius:18px">
      <div class="card-title">${icon('sparkles', { size: 18 })} ۱) انتخاب کتاب و مباحث کتاب هوش کمپلکس</div>
      <div class="form-grid" style="margin-bottom:10px">
        <div class="field"><label for="hzBook">کتاب هوش</label>
          <select class="input" id="hzBook">${books.map((b) => `<option value="${esc(b.id)}">${esc(b.title)} (${fa(b.pages_count)} صفحه)</option>`).join('')}</select>
        </div>
        <div class="field"><label for="hzSec">بخش</label><select class="input" id="hzSec"></select></div>
        <div class="field"><label for="hzCh">فصل</label><select class="input" id="hzCh"></select></div>
      </div>
      <div class="row wrap between" style="gap:8px;margin-bottom:10px">
        <input class="input grow" id="hzSearch" placeholder="جست‌وجوی نام مبحث یا فصل..." style="min-width:200px">
        <div class="row" style="gap:6px">
          <button type="button" class="btn ghost sm" id="hzSelectChBtn">انتخاب کل فیلتر</button>
          <button type="button" class="btn ghost sm" id="hzClearSelBtn">پاک‌کردن</button>
        </div>
      </div>
      <div id="hzTopicList" class="hz-topic-grid"></div>
      <div class="tiny muted" id="hzSelInfo" style="margin-top:8px"></div>
    </section>

    <div class="grid c2" style="gap:14px">
      <section class="card hz-action-card" style="border-right:4px solid #2563eb;background:linear-gradient(135deg,#f8faff 0%,#eff6ff 100%)">
        <div class="card-title">${icon('download', { size: 18 })} ۲) دانلود PDF مبحث انتخاب‌شده</div>
        <p class="small muted">صفحات واقعی کتاب هوش کمپلکس دقیقاً مطابق مباحث انتخاب‌شده به‌صورت یک فایل PDF مرتب برای مطالعه آفلاین دانلود می‌شود.</p>
        <button type="button" class="btn soft" id="hzDownloadPdfBtn">${icon('file-text', { size: 16 })} دانلود PDF مباحث انتخاب‌شده</button>
      </section>

      <section class="card hz-action-card" style="border-right:4px solid #0b6b70;background:linear-gradient(135deg,#f6fbfa 0%,#ecfdf5 100%)">
        <div class="card-title">${icon('award', { size: 18 })} ۳) آزمون با پاسخ‌برگ هوشمند + کارنامه دقیق</div>
        <p class="small muted">صفحه کتاب بدون تکرار نمایش داده می‌شود و در کنار آن پاسخ‌برگ تستی (۱ تا ۴) با تصحیح خودکار و کلید پاسخ‌نامه انتهای کتاب قرار دارد.</p>
        <div class="row wrap" style="gap:8px;align-items:center">
          <select class="input" id="hzCount" style="width:120px">${[5, 10, 15, 20, 30].map((n) => `<option value="${n}" ${n === 10 ? 'selected' : ''}>${fa(n)} سؤال</option>`).join('')}</select>
          <select class="input" id="hzTimerMode" style="width:175px">
            <option value="free">زمان آزاد (تمرینی)</option>
            <option value="timed">زمان‌دار تیزهوشان (۱ دقیقه/سؤال)</option>
          </select>
          <button type="button" class="btn" id="hzStartExamBtn">${icon('play', { size: 16 })} شروع آزمون</button>
        </div>
      </section>
    </div>

    ${attempts.length ? `<section class="card" style="border-radius:18px">
      <div class="card-title">${icon('chart', { size: 18 })} سوابق آزمون‌های استودیوی هوش</div>
      <div class="stack" style="gap:8px">${attempts.map((a) => `
        <a class="row between wrap" href="#/hoosh-exam/${a.id}" style="padding:10px 12px;border-radius:12px;background:var(--bg,#f8fafc);border:1px solid #e2e8f0;text-decoration:none">
          <div><b>${esc(a.title)}</b><div class="tiny muted">${esc(a.scope_label || '')} · ${jdate(a.created_at)}</div></div>
          <div class="row" style="gap:8px"><span class="badge ${a.percent >= 70 ? 'green' : a.percent >= 40 ? 'yellow' : 'red'}">${pct(a.percent)}</span><span class="tiny muted">${fa(a.correct_count)} درست</span></div>
        </a>`).join('')}</div>
    </section>` : ''}
  </div>`;

  renderTopics();

  $('#hzBook', el).onchange = async (e) => {
    activeBookId = e.target.value;
    activeSection = 'all';
    activeChapter = 'all';
    selectedIds.clear();
    topics = await api(`/api/student/hoosh/books/${encodeURIComponent(activeBookId)}/topics`);
    renderTopics();
  };
  $('#hzSec', el).onchange = (e) => { activeSection = e.target.value; activeChapter = 'all'; renderTopics(); };
  $('#hzCh', el).onchange = (e) => { activeChapter = e.target.value; renderTopics(); };
  $('#hzSearch', el).oninput = (e) => { searchQ = e.target.value; renderTopics(); };
  on(el, 'change', '.hz-cb', (_e, cb) => {
    const id = Number(cb.value);
    if (cb.checked) selectedIds.add(id);
    else selectedIds.delete(id);
    $('#hzSelInfo', el).textContent = `${fa(selectedIds.size)} مبحث انتخاب شده`;
  });
  $('#hzSelectChBtn', el).onclick = () => {
    $$('.hz-cb', el).forEach((cb) => { cb.checked = true; selectedIds.add(Number(cb.value)); });
    renderTopics();
  };
  $('#hzClearSelBtn', el).onclick = () => {
    selectedIds.clear();
    $$('.hz-cb', el).forEach((cb) => { cb.checked = false; });
    $('#hzSelInfo', el).textContent = '۰ مبحث انتخاب شده';
  };
  $('#hzDownloadPdfBtn', el).onclick = () => {
    if (!selectedIds.size) return toast('حداقل یک مبحث انتخاب کنید', 'err');
    const url = `/api/student/hoosh/download-pdf?book_id=${encodeURIComponent(activeBookId)}&topic_ids=${[...selectedIds].join(',')}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `hoosh-${activeBookId}.pdf`;
    a.click();
    toast('در حال آماده‌سازی و دانلود فایل PDF مبحث...', 'ok');
  };
  $('#hzStartExamBtn', el).onclick = () => busy($('#hzStartExamBtn', el), async () => {
    if (!selectedIds.size) return toast('حداقل یک مبحث انتخاب کنید', 'err');
    const timed = $('#hzTimerMode', el)?.value === 'timed';
    const res = await post('/api/student/hoosh/exams/build', {
      book_id: activeBookId,
      topic_ids: [...selectedIds],
      count: Number($('#hzCount', el).value || 10),
    });
    location.hash = `#/hoosh-exam/${res.id}${timed ? '?timed=1' : ''}`;
  });
  $('#hzRetryAllMistakes', el)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const res = await post('/api/student/hoosh/exams/retry-mistakes', {});
    location.hash = `#/hoosh-exam/${res.id}`;
  }));
}

export async function studentHooshExamView(el, { id }) {
  const d = await api(`/api/student/hoosh/attempts/${id}`);
  if (d.submitted) {
    setHead('کارنامه دقیق استودیوی هوش', `${esc(d.title)} · ${esc(d.scope_label || '')}`,
      `<a class="btn ghost sm" href="#/hoosh-studio">بازگشت به استودیوی هوش</a>`);
    const rawPct = d.raw_percent ?? (d.total_questions ? Math.round((d.correct_count / d.total_questions) * 1000) / 10 : 0);
    const hasMistakes = (d.wrong_count + d.blank_count) > 0;
    el.innerHTML = `<div class="stack" style="gap:16px">
      <div class="qb-kpis">
        <div class="card qb-kpi"><small>درصد خالص (با نمره منفی)</small><b>${pct(d.percent)}</b></div>
        <div class="card qb-kpi"><small>درصد خام (بدون نمره منفی)</small><b>${pct(rawPct)}</b></div>
        <div class="card qb-kpi"><small>تراز تخمینی هوش</small><b>${fa(d.estimated_traz)}</b></div>
        <div class="card qb-kpi"><small>صحیح</small><b class="pos">${fa(d.correct_count)}</b></div>
        <div class="card qb-kpi"><small>غلط</small><b class="neg">${fa(d.wrong_count)}</b></div>
        <div class="card qb-kpi"><small>نزده</small><b>${fa(d.blank_count)}</b></div>
      </div>
      ${hasMistakes ? `<div class="row" style="justify-content:flex-end"><button type="button" class="btn" id="hzRetryThisBtn" style="background:#dc2626;color:#fff">🔁 آزمون مجدد از غلط‌ها و نزده‌های همین آزمون</button></div>` : ''}
      <section class="card">
        <div class="card-title">${icon('chart', { size: 18 })} تحلیل عملکرد به تفکیک مبحث</div>
        <div class="stack" style="gap:12px">${(d.by_topic || []).map((t) => {
          const net = t.net_percent ?? (t.total ? Math.max(0, Math.round(((t.correct * 3 - t.wrong) / (t.total * 3)) * 1000) / 10) : 0);
          const raw = t.raw_percent ?? (t.total ? Math.round((t.correct / t.total) * 1000) / 10 : 0);
          const statusTxt = net >= 70 ? 'تسلط عالی' : net >= 45 ? 'قابل قبول' : 'نیازمند مرور و تمرین';
          const badgeCls = net >= 70 ? 'green' : net >= 45 ? 'orange' : 'red';
          return `<div>
            <div class="row between wrap small" style="margin-bottom:4px">
              <b>${esc(t.label)} <span class="badge ${badgeCls}">${statusTxt}</span></b>
              <span>درصد خالص: <b>${pct(net)}</b> · خام: ${pct(raw)} (${fa(t.correct)} صحیح، ${fa(t.wrong)} غلط، ${fa(t.blank)} نزده)</span>
            </div>
            ${progress(net, badgeCls)}
          </div>`;
        }).join('')}</div>
      </section>
      <section class="card stack" style="gap:12px">
        <div class="card-title">${icon('book', { size: 18 })} پاسخ‌نامه تشریحی و تصویر صفحات پاسخ‌نامه کتاب</div>
        ${d.items.map((q, i) => `
          <div class="card flat stack" style="gap:8px;padding:12px;border:1px solid #e2e8f0;border-radius:14px">
            <div class="row between wrap" style="gap:6px">
              <b>سؤال ${fa(i + 1)} (شماره ${fa(q.qNum || (i + 1))} کتاب) — ${q.status === 'correct' ? '✅ صحیح' : q.status === 'wrong' ? '❌ غلط' : '⚪ نزده'}</b>
              <div class="row wrap" style="gap:6px">
                <button type="button" class="btn ghost sm" data-hz-q-img="${esc(q.pageUrl)}">📄 تصویر سؤال (ص ${fa(q.bookPage)})</button>
                ${q.ansPageUrl ? `<button type="button" class="btn soft sm" data-hz-ans-img="${esc(q.ansPageUrl)}">✅ تصویر پاسخ‌نامه کتاب (ص ${fa(q.ansPdfPage)})</button>` : ''}
              </div>
            </div>
            <div class="small muted">پاسخ شما: <b>${q.student_answer != null ? esc(q.options[q.student_answer] || '—') : 'نزده'}</b> · پاسخ صحیح کتاب: <b class="pos">${esc(q.options[q.answer] || '')}</b></div>
            ${q.explanation ? `<div class="small" style="background:#fff;padding:10px 12px;border-radius:10px;line-height:1.9;border:1px solid #eef2f7"><b>تحلیل پاسخ‌نامه:</b> ${renderMathHtml(q.explanation)}</div>` : ''}
            <div class="hz-ans-box" hidden style="text-align:center"></div>
          </div>`).join('')}
      </section>
    </div>`;
    on(el, 'click', '[data-hz-ans-img],[data-hz-q-img]', (_e, btn) => {
      const box = btn.closest('.card').querySelector('.hz-ans-box');
      const url = btn.dataset.hzAnsImg || btn.dataset.hzQImg;
      if (!box.hidden && box.dataset.url === url) { box.hidden = true; return; }
      box.dataset.url = url;
      box.hidden = false;
      box.innerHTML = `<img src="${esc(url)}" alt="تصویر کتاب" style="max-width:100%;max-height:580px;border-radius:12px;border:1px solid #cbd5e1;background:#fff">`;
    });
    $('#hzRetryThisBtn', el)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
      const res = await post('/api/student/hoosh/exams/retry-mistakes', { attempt_id: Number(id) });
      location.hash = `#/hoosh-exam/${res.id}`;
    }));
    return;
  }

  // ===== نمای جدید آزمون دو ستونه: کتاب‌خوان (بدون تکرار صفحه) + پاسخ‌برگ هوشمند OMR =====
  const isTimed = new URLSearchParams(location.hash.split('?')[1] || '').get('timed') === '1';
  const totalLimitSec = isTimed ? Math.max(60, (d.total_questions || 10) * 60) : 0;
  const storeKey = `roshd-hoosh-${id}`;
  let answers = {};
  try { answers = JSON.parse(localStorage.getItem(storeKey) || '{}') || {}; } catch { answers = {}; }

  const questions = d.questions || [];
  let curPdfPage = Number(questions[0]?.pdfPage || 27);
  let curBookPage = Number(questions[0]?.bookPage || 1);
  let curMinPage = Math.min(...questions.map((q) => Number(q.pdfStartPage || q.pdfPage || 27)));
  let curMaxPage = Math.max(...questions.map((q) => Number(q.pdfEndPage || q.pdfPage || 27)));
  let activeQId = questions[0]?.id || null;
  let zoomPct = 100;

  setHead(esc(d.title), esc(d.scope_label || ''), `<span class="badge" id="hzTimer">${isTimed ? fa(String(Math.floor(totalLimitSec / 60)).padStart(2, '0')) + ':۰۰' : '۰۰:۰۰'}</span>`);

  const startedAt = Date.now();
  let submittedNow = false;

  el.innerHTML = `<style>
    .hz-exam-bar { position:sticky; top:6px; z-index:25; background:rgba(255,255,255,0.96); backdrop-filter:blur(8px); border:1px solid #cbd5e1; border-radius:16px; padding:10px 14px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; box-shadow:0 8px 24px rgba(15,23,42,0.08); margin-bottom:14px; }
    .hz-split { display:grid; grid-template-columns:minmax(0, 1fr) 340px; gap:14px; align-items:start; }
    @media (max-width: 920px) { .hz-split { grid-template-columns:1fr; } }
    .hz-viewer-card { padding:14px !important; border-radius:18px !important; border:1px solid #e2e8f0; background:#fff; }
    .hz-img-stage { overflow:auto; max-height:72vh; text-align:center; background:#f8fafc; border:1px solid #e2e8f0; border-radius:14px; padding:8px; }
    .hz-img-stage img { border-radius:10px; background:#fff; transition:width .18s ease; }
    .hz-omr-card { padding:14px !important; border-radius:18px !important; border:1px solid #e2e8f0; background:#fff; position:sticky; top:74px; max-height:calc(100vh - 96px); display:flex; flex-direction:column; }
    @media (max-width: 920px) { .hz-omr-card { position:static; max-height:none; } }
    .hz-omr-list { overflow-y:auto; display:flex; flex-direction:column; gap:8px; padding:2px; flex:1; }
    .hz-omr-row { padding:9px 10px; border-radius:12px; border:1.5px solid #e2e8f0; background:#f8fafc; transition:border-color .15s, background .15s; cursor:pointer; }
    .hz-omr-row.on-page { border-color:#93c5fd; background:#f0f9ff; }
    .hz-omr-row.active { border-color:#0b6b70; background:#ecfdf5; box-shadow:0 2px 8px rgba(11,107,112,0.12); }
    .hz-omr-bubbles { display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; margin-top:7px; }
    .hz-bub { height:34px; border-radius:10px; border:1.5px solid #cbd5e1; background:#fff; color:#334155; font-weight:800; font-size:13px; cursor:pointer; transition:all .12s ease; }
    .hz-bub:hover { border-color:#0b6b70; color:#0b6b70; }
    .hz-bub.sel { background:#0b6b70 !important; border-color:#0b6b70 !important; color:#fff !important; box-shadow:0 2px 8px rgba(11,107,112,0.28); }
  </style>

  <div class="hz-exam-bar">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <b style="font-size:13.5px;color:#0f172a">پاسخ داده‌شده: <span id="hzAnsCount">۰</span> از ${fa(d.total_questions)}</b>
      <span class="tiny muted">${isTimed ? '⏱ حالت زمان‌دار تیزهوشان' : '✨ روی گزینه انتخاب‌شده دوباره بزنید تا نزده شود'}</span>
    </div>
    <div class="row wrap" style="gap:6px">
      <a class="btn ghost sm" href="#/hoosh-studio">انصراف</a>
      <button type="button" class="btn green sm" id="hzSubmitBtn">${icon('check', { size: 16 })} ثبت نهایی و کارنامه</button>
    </div>
  </div>

  <div class="hz-split">
    <section class="card hz-viewer-card">
      <div class="row between wrap" style="gap:8px;margin-bottom:10px">
        <div class="row wrap" style="gap:6px;align-items:center">
          <button type="button" class="btn ghost sm" id="hzPrevPg">→ صفحه قبل</button>
          <span class="badge" id="hzPgLabel" style="background:#eff6ff;color:#1d4ed8;font-weight:800">صفحه ${fa(curBookPage)} کتاب</span>
          <button type="button" class="btn ghost sm" id="hzNextPg">صفحه بعد ←</button>
        </div>
        <div class="row wrap" style="gap:6px">
          <button type="button" class="btn ghost sm" id="hzZoomOut">−</button>
          <span class="tiny muted" id="hzZoomLbl" style="min-width:42px;text-align:center">۱۰۰٪</span>
          <button type="button" class="btn ghost sm" id="hzZoomIn">+</button>
          <a class="btn ghost sm" id="hzOpenFull" target="_blank" rel="noopener">تمام‌صفحه</a>
        </div>
      </div>
      <div id="hzPageQuestionsHint" class="tiny muted" style="margin-bottom:8px"></div>
      <div class="hz-img-stage">
        <img id="hzBookImg" src="" alt="صفحه کتاب هوش" style="width:100%">
      </div>
    </section>

    <aside class="card hz-omr-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <b style="font-size:14px">📝 پاسخ‌برگ هوشمند (OMR)</b>
        <span class="tiny muted">تصحیح خودکار</span>
      </div>
      <div class="hz-omr-list" id="hzOmrList"></div>
      <button type="button" class="btn green" id="hzSubmitBtnBottom" style="width:100%;margin-top:10px">${icon('check', { size: 16 })} ثبت نهایی و مشاهده پاسخ‌های صحیح</button>
    </aside>
  </div>`;

  const saveLocal = () => {
    try { localStorage.setItem(storeKey, JSON.stringify(answers)); } catch {}
  };

  const renderViewer = () => {
    const url = `/api/student/hoosh/books/${encodeURIComponent(d.book_id)}/pages/${curPdfPage}`;
    const img = $('#hzBookImg', el);
    if (img.getAttribute('src') !== url) img.src = url;
    img.style.width = `${zoomPct}%`;
    $('#hzZoomLbl', el).textContent = `${fa(zoomPct)}٪`;
    $('#hzOpenFull', el).href = url;

    const onThisPage = questions.filter((q) => Number(q.pdfPage) === curPdfPage);
    const pgBook = onThisPage[0]?.bookPage || curBookPage;
    $('#hzPgLabel', el).textContent = `صفحه ${fa(pgBook)} کتاب`;
    $('#hzPageQuestionsHint', el).innerHTML = onThisPage.length
      ? `📌 سؤالات پیشنهادی حوالی این صفحه: ${onThisPage.map((q) => `<span class="badge" style="margin-inline-end:4px;background:#ecfdf5;color:#065f46">سؤال ${fa(q.qNum)}</span>`).join('')} <span class="tiny muted">(در صورت نیاز صفحه قبل/بعد را ورق بزنید)</span>`
      : 'برای دیدن سؤال، صفحه قبل/بعد را ورق بزنید یا روی شماره سؤال در پاسخ‌برگ بزنید.';
  };

  const renderOmr = () => {
    $('#hzAnsCount', el).textContent = fa(Object.keys(answers).length);
    $('#hzOmrList', el).innerHTML = questions.map((q, idx) => {
      const val = answers[q.id];
      const onPage = Number(q.pdfPage) === curPdfPage;
      const isActive = q.id === activeQId;
      return `<div class="hz-omr-row ${onPage ? 'on-page' : ''} ${isActive ? 'active' : ''}" data-omr-q="${esc(q.id)}">
        <div class="row between" style="gap:6px;font-size:12px">
          <b>${fa(idx + 1)}. سؤال شماره ${fa(q.qNum || (idx + 1))} کتاب</b>
          <span class="tiny muted">ص ${fa(q.bookPage)}</span>
        </div>
        <div class="hz-omr-bubbles">
          ${[0, 1, 2, 3].map((oi) => `<button type="button" class="hz-bub ${val === oi ? 'sel' : ''}" data-bub-q="${esc(q.id)}" data-bub-v="${oi}">${fa(oi + 1)}</button>`).join('')}
        </div>
      </div>`;
    }).join('');
  };

  renderViewer();
  renderOmr();

  $('#hzPrevPg', el).onclick = () => {
    curPdfPage = Math.max(curMinPage, curPdfPage - 1);
    curBookPage = Math.max(1, curBookPage - 1);
    renderViewer();
    renderOmr();
  };
  $('#hzNextPg', el).onclick = () => {
    curPdfPage = Math.min(curMaxPage, curPdfPage + 1);
    curBookPage = curBookPage + 1;
    renderViewer();
    renderOmr();
  };
  $('#hzZoomIn', el).onclick = () => { zoomPct = Math.min(260, zoomPct + 25); renderViewer(); };
  $('#hzZoomOut', el).onclick = () => { zoomPct = Math.max(100, zoomPct - 25); renderViewer(); };

  // زوم دو انگشتی روی تصویر کتاب هوش
  const hzStage = el.querySelector('.hz-img-stage');
  let hzPinch0 = 0, hzZoom0 = 100;
  hzStage?.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      hzPinch0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      hzZoom0 = zoomPct;
    }
  }, { passive: true });
  hzStage?.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && hzPinch0 > 10) {
      e.preventDefault();
      const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      zoomPct = Math.max(100, Math.min(280, Math.round(hzZoom0 * (dist / hzPinch0))));
      renderViewer();
    }
  }, { passive: false });
  hzStage?.addEventListener('touchend', () => { hzPinch0 = 0; }, { passive: true });

  on(el, 'click', '[data-omr-q]', (e, row) => {
    if (e.target.closest('[data-bub-q]')) return;
    const q = questions.find((x) => x.id === row.dataset.omrQ);
    if (!q) return;
    activeQId = q.id;
    curPdfPage = Number(q.pdfPage || curPdfPage);
    curBookPage = Number(q.bookPage || curBookPage);
    renderViewer();
    renderOmr();
  });

  on(el, 'click', '[data-bub-q]', (_e, btn) => {
    const qid = btn.dataset.bubQ;
    const v = Number(btn.dataset.bubV);
    const q = questions.find((x) => x.id === qid);
    if (answers[qid] === v) delete answers[qid];
    else answers[qid] = v;
    if (q) {
      activeQId = q.id;
      curPdfPage = Number(q.pdfPage || curPdfPage);
      curBookPage = Number(q.bookPage || curBookPage);
    }
    saveLocal();
    renderViewer();
    renderOmr();
  });

  const doSubmit = async (btn) => {
    if (submittedNow) return;
    submittedNow = true;
    clearInterval(tmr);
    const elapsed_seconds = Math.floor((Date.now() - startedAt) / 1000);
    const exec = async () => {
      const res = await post(`/api/student/hoosh/attempts/${id}/submit`, { answers, elapsed_seconds });
      try { localStorage.removeItem(storeKey); } catch {}
      if (res?.awarded_points > 0) {
        toast(`آفرین! +${fa(res.awarded_points)} امتیاز رشد برای تمرین استودیوی هوش ثبت شد`, 'ok', 4200);
      } else {
        toast('آزمون با موفقیت تصحیح و کارنامه صادر شد', 'ok');
      }
      await studentHooshExamView(el, { id });
    };
    if (btn) await busy(btn, exec);
    else await exec();
  };

  $('#hzSubmitBtn', el).onclick = (e) => doSubmit(e.currentTarget);
  $('#hzSubmitBtnBottom', el)?.addEventListener('click', (e) => doSubmit(e.currentTarget));

  const tmr = setInterval(() => {
    const node = $('#hzTimer', el);
    if (!node || !el.isConnected) return clearInterval(tmr);
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    if (isTimed) {
      const rem = Math.max(0, totalLimitSec - sec);
      node.textContent = `${fa(String(Math.floor(rem / 60)).padStart(2, '0'))}:${fa(String(rem % 60).padStart(2, '0'))}`;
      if (rem <= 60) node.style.background = '#fee2e2';
      if (rem === 0) {
        toast('زمان آزمون به پایان رسید؛ پاسخ‌ها ثبت شدند', '');
        doSubmit(null);
      }
    } else {
      node.textContent = `${fa(String(Math.floor(sec / 60)).padStart(2, '0'))}:${fa(String(sec % 60).padStart(2, '0'))}`;
    }
  }, 1000);
}
