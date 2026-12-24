// استودیوی هوش دانش‌آموز: دانلود PDF مبحثی + آزمون استخراج‌شده از کتاب + کارنامه دقیق
import { api, post, esc, fa, num, pct, $, $$, on, toast, busy, setHead, empty, icon, progress, jdate } from './core.js';
import { renderMathHtml } from './qb-math.js';

export async function studentHooshStudioView(el) {
  setHead('استودیوی هوش و استعداد تحلیلی', 'انتخاب فصل یا مبحث، دانلود PDF و آزمون تمرینی با کارنامه دقیق (بدون امتیاز رشد)');
  const [books, attempts] = await Promise.all([
    api('/api/student/hoosh/books'),
    api('/api/student/hoosh/attempts').catch(() => []),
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
      <label class="row between wrap" style="padding:9px 12px;border-radius:10px;background:${selectedIds.has(Number(t.id)) ? 'rgba(11,107,112,.08)' : '#fafcfb'};border:1px solid ${selectedIds.has(Number(t.id)) ? '#0b6b70' : 'var(--line)'};cursor:pointer">
        <div class="row" style="gap:8px">
          <input type="checkbox" class="hz-cb" value="${t.id}" ${selectedIds.has(Number(t.id)) ? 'checked' : ''}>
          <div><b>${esc(t.title)}</b><div class="tiny muted">${esc(t.sectionTitle)} · ${esc(t.chapterTitle)}</div></div>
        </div>
        <span class="badge">ص ${fa(t.bookStartPage)} تا ${fa(t.bookEndPage)} (${fa(t.pageCount)} ص)</span>
      </label>`).join('') : empty('search', 'مبحثی با این فیلتر یافت نشد');

    $('#hzSelInfo', el).textContent = `${fa(selectedIds.size)} مبحث انتخاب شده`;
  };

  el.innerHTML = `<div class="stack" style="gap:16px">
    <section class="card">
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
          <button type="button" class="btn ghost sm" id="hzSelectChBtn">انتخاب کل فصل/فیلتر</button>
          <button type="button" class="btn ghost sm" id="hzClearSelBtn">پاک‌کردن</button>
        </div>
      </div>
      <div id="hzTopicList" class="stack" style="gap:6px;max-height:280px;overflow:auto;padding:4px"></div>
      <div class="tiny muted" id="hzSelInfo" style="margin-top:8px"></div>
    </section>

    <div class="grid c2" style="gap:14px">
      <section class="card" style="border-right:4px solid #2563eb;background:#f8faff">
        <div class="card-title">${icon('download', { size: 18 })} ۲) دانلود PDF مبحث انتخاب‌شده</div>
        <p class="small muted">صفحات واقعی کتاب هوش کمپلکس دقیقاً مطابق مباحث انتخاب‌شده به‌صورت یک فایل PDF مرتب برای مطالعه آفلاین دانلود می‌شود.</p>
        <button type="button" class="btn soft" id="hzDownloadPdfBtn">${icon('file-text', { size: 16 })} دانلود PDF مباحث انتخاب‌شده</button>
      </section>

      <section class="card" style="border-right:4px solid #0b6b70;background:#f6fbfa">
        <div class="card-title">${icon('award', { size: 18 })} ۳) آزمون استخراج‌شده از مبحث + کارنامه دقیق</div>
        <p class="small muted">سؤالات هوش و استعداد تحلیلی مربوط به مباحث انتخاب‌شده استخراج و با کارنامه و تحلیل مبحثی ارائه می‌شود.</p>
        <div class="row wrap" style="gap:8px;align-items:center">
          <select class="input" id="hzCount" style="width:130px">${[5, 10, 15, 20, 30].map((n) => `<option value="${n}" ${n === 10 ? 'selected' : ''}>${fa(n)} سؤال</option>`).join('')}</select>
          <button type="button" class="btn" id="hzStartExamBtn">${icon('play', { size: 16 })} شروع آزمون و صدور کارنامه</button>
        </div>
      </section>
    </div>

    ${attempts.length ? `<section class="card">
      <div class="card-title">${icon('chart', { size: 18 })} سوابق آزمون‌های استودیوی هوش</div>
      <div class="stack" style="gap:8px">${attempts.map((a) => `
        <a class="row between wrap" href="#/hoosh-exam/${a.id}" style="padding:10px 12px;border-radius:10px;background:var(--bg);text-decoration:none">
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
    const res = await post('/api/student/hoosh/exams/build', {
      book_id: activeBookId,
      topic_ids: [...selectedIds],
      count: Number($('#hzCount', el).value || 10),
    });
    location.hash = `#/hoosh-exam/${res.id}`;
  });
}

export async function studentHooshExamView(el, { id }) {
  const d = await api(`/api/student/hoosh/attempts/${id}`);
  if (d.submitted) {
    setHead('کارنامه دقیق استودیوی هوش', `${esc(d.title)} · ${esc(d.scope_label || '')}`,
      `<a class="btn ghost sm" href="#/hoosh-studio">بازگشت به استودیوی هوش</a>`);
    const rawPct = d.raw_percent ?? (d.total_questions ? Math.round((d.correct_count / d.total_questions) * 1000) / 10 : 0);
    el.innerHTML = `<div class="stack" style="gap:16px">
      <div class="qb-kpis">
        <div class="card qb-kpi"><small>درصد خالص (با نمره منفی)</small><b>${pct(d.percent)}</b></div>
        <div class="card qb-kpi"><small>درصد خام (بدون نمره منفی)</small><b>${pct(rawPct)}</b></div>
        <div class="card qb-kpi"><small>تراز تخمینی هوش</small><b>${fa(d.estimated_traz)}</b></div>
        <div class="card qb-kpi"><small>صحیح</small><b class="pos">${fa(d.correct_count)}</b></div>
        <div class="card qb-kpi"><small>غلط</small><b class="neg">${fa(d.wrong_count)}</b></div>
        <div class="card qb-kpi"><small>نزده</small><b>${fa(d.blank_count)}</b></div>
      </div>
      <section class="card">
        <div class="card-title">${icon('chart', { size: 18 })} تحلیل عملکرد به تفکیک مبحث</div>
        <div class="stack" style="gap:12px">${(d.by_topic || []).map((t) => {
          const net = t.net_percent ?? (t.total ? Math.max(0, Math.round(((t.correct * 3 - t.wrong) / (t.total * 3)) * 1000) / 10) : 0);
          const raw = t.raw_percent ?? (t.total ? Math.round((t.correct / t.total) * 1000) / 10 : 0);
          const statusTxt = net >= 70 ? 'تسلط عالی' : net >= 45 ? 'قابل قبول' : 'نیازمند مرور و تمرین';
          const badgeCls = net >= 70 ? 'green' : net >= 45 ? 'orange' : 'red';
          const pageHint = t.bookStartPage ? ` · مرور صفحات ${fa(t.bookStartPage)}${t.bookEndPage && t.bookEndPage !== t.bookStartPage ? ' تا ' + fa(t.bookEndPage) : ''}` : '';
          return `<div>
            <div class="row between wrap small" style="margin-bottom:4px">
              <b>${esc(t.label)} <span class="badge ${badgeCls}">${statusTxt}</span></b>
              <span>درصد خالص: <b>${pct(net)}</b> · خام: ${pct(raw)} (${fa(t.correct)} صحیح، ${fa(t.wrong)} غلط، ${fa(t.blank)} نزده)${pageHint}</span>
            </div>
            ${progress(net, badgeCls)}
          </div>`;
        }).join('')}</div>
      </section>
      <section class="card stack" style="gap:12px">
        <div class="card-title">${icon('book', { size: 18 })} پاسخ‌نامه تشریحی و مرجع صفحات کتاب</div>
        ${d.items.map((q, i) => `
          <div class="card flat stack" style="gap:8px;padding:12px">
            <div class="row between wrap">
              <b>سؤال ${fa(i + 1)} (${q.status === 'correct' ? '✅ صحیح' : q.status === 'wrong' ? '❌ غلط' : '⚪ نزده'})</b>
              <div class="row" style="gap:6px">
                <a class="btn ghost sm" href="${esc(q.pageUrl)}" target="_blank">${icon('book', { size: 14 })} صفحه ${fa(q.bookPage)} کتاب</a>
                ${q.ansPageUrl ? `<button type="button" class="btn soft sm" data-hz-ans-img="${esc(q.ansPageUrl)}">${icon('eye', { size: 14 })} تصویر راه‌حل تشریحی (ص ${fa(q.ansPdfPage)})</button>` : ''}
              </div>
            </div>
            <div>${renderMathHtml(q.stem)}</div>
            <div class="small muted">پاسخ شما: <b>${q.student_answer != null ? esc(q.options[q.student_answer] || '—') : '—'}</b> · پاسخ صحیح کتاب: <b class="pos">${esc(q.options[q.answer] || '')}</b></div>
            ${(() => {
              let exp = String(q.explanation || '').replace(/\s+/g, ' ').trim();
              exp = exp.replace(/^[\d۰-۹]{1,3}\s*[.\-:«]?\s*(?:گزین\S{0,5}\s*[«"':]?\s*[\d۰-۹]{1,2}[»"']?\s*)?/, '').trim();
              const cut = exp.search(/(?:^|\s)[\d۰-۹]{1,3}\s*[.\-:]?\s*گزین\S{0,5}/);
              if (cut > 15) exp = exp.slice(0, cut).trim();
              if (!exp || exp.length < 18) exp = `پاسخ صحیح بر اساس پاسخ‌نامهٔ کتاب، ${q.options[q.answer] || ''} است. برای مشاهدهٔ راه‌حل کامل، دکمهٔ «تصویر راه‌حل تشریحی» را بزنید.`;
              return `<div class="small" style="background:#fff;padding:10px 12px;border-radius:8px;line-height:1.9"><b>تحلیل پاسخ‌نامه:</b> ${renderMathHtml(exp)}</div>`;
            })()}
            <div class="hz-ans-box" hidden style="text-align:center"></div>
          </div>`).join('')}
      </section>
    </div>`;
    on(el, 'click', '[data-hz-ans-img]', (_e, btn) => {
      const box = btn.closest('.card').querySelector('.hz-ans-box');
      box.hidden = !box.hidden;
      if (!box.hidden && !box.innerHTML) {
        box.innerHTML = `<img src="${esc(btn.dataset.hzAnsImg)}" alt="پاسخ‌نامه تشریحی کتاب" style="max-width:100%;max-height:560px;border-radius:10px;border:1px solid var(--line);background:#fff">`;
      }
    });
    return;
  }

  setHead(esc(d.title), esc(d.scope_label || ''), `<span class="badge" id="hzTimer">۰۰:۰۰</span>`);
  const startedAt = Date.now();
  const answers = {};
  const tmr = setInterval(() => {
    const node = $('#hzTimer', el);
    if (!node) return clearInterval(tmr);
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    node.textContent = `${fa(String(Math.floor(sec / 60)).padStart(2, '0'))}:${fa(String(sec % 60).padStart(2, '0'))}`;
  }, 1000);

  el.innerHTML = `<form id="hzExamForm" class="stack" style="gap:14px">
    ${d.questions.map((q, i) => `
      <div class="card stack" style="gap:10px" data-book-id="${esc(d.book_id)}" data-cur-page="${Number(q.pdfPage || 27)}" data-min-page="${Number(q.pdfStartPage || q.pdfPage || 27)}" data-max-page="${Number(q.pdfEndPage || q.pdfPage || 27)}">
        <div class="row between wrap">
          <b>سؤال ${fa(i + 1)} از ${fa(d.total_questions)}</b>
          <div class="row" style="gap:6px">
            <span class="badge">${esc(q.topicTitle)}</span>
            <button type="button" class="btn ghost sm" data-hz-step="-1">صفحه قبل</button>
            <button type="button" class="btn ghost sm" data-hz-page="${esc(q.pageUrl)}">${icon('eye', { size: 14 })} نمایش/بستن صفحه ${fa(q.bookPage)}</button>
            <button type="button" class="btn ghost sm" data-hz-step="1">صفحه بعد</button>
          </div>
        </div>
        <div style="font-size:15px;line-height:1.8;font-weight:700">${renderMathHtml(q.stem)}</div>
        <div class="hz-page-box" style="text-align:center">
          <img src="${esc(q.pageUrl)}" alt="صفحه ${fa(q.bookPage)} کتاب" loading="lazy" title="برای بزرگ‌نمایی کلیک کنید" style="max-width:100%;max-height:560px;border-radius:10px;border:1px solid var(--line);background:#fff;cursor:zoom-in">
        </div>
        <div class="options" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
          ${q.options.map((opt, oi) => `
            <label class="option" style="cursor:pointer">
              <input type="radio" name="q_${esc(q.id)}" value="${oi}" hidden>
              <span class="k">${fa(oi + 1)}</span>
              <span>${renderMathHtml(opt)}</span>
            </label>`).join('')}
        </div>
      </div>`).join('')}
    <div class="row" style="justify-content:flex-end;gap:10px">
      <a class="btn ghost" href="#/hoosh-studio">انصراف</a>
      <button type="submit" class="btn green lg" id="hzSubmitBtn">${icon('check', { size: 18 })} ثبت نهایی و مشاهده کارنامه</button>
    </div>
  </form>`;

  const paintOption = (card, inp) => {
    $$('.option', card).forEach((o) => {
      const on = o.contains(inp);
      o.classList.toggle('sel', on);
      o.setAttribute('aria-checked', String(on));
      // رنگ‌آمیزی مستقیم تا مستقل از قالب/کش CSS همیشه دیده شود
      if (on) {
        o.style.setProperty('background-image', 'none', 'important');
        o.style.setProperty('background-color', '#d9f2f2', 'important');
        o.style.setProperty('border-color', '#0b5f66', 'important');
        o.style.setProperty('outline', '2px solid #0b5f66', 'important');
        o.style.setProperty('outline-offset', '-2px', 'important');
        const k = o.querySelector('.k');
        if (k) { k.style.setProperty('background', '#0b5f66', 'important'); k.style.setProperty('color', '#fff', 'important'); }
        if (!o.querySelector('.hz-sel-badge')) {
          const b = document.createElement('span');
          b.className = 'hz-sel-badge';
          b.textContent = '✓ انتخاب شد';
          b.style.cssText = 'margin-inline-start:auto;font-size:11px;font-weight:700;color:#fff;background:#0b5f66;border-radius:999px;padding:2px 8px;white-space:nowrap';
          o.appendChild(b);
        }
      } else {
        for (const p of ['background-image', 'background-color', 'border-color', 'outline', 'outline-offset']) o.style.removeProperty(p);
        o.querySelector('.hz-sel-badge')?.remove();
        const k = o.querySelector('.k');
        if (k) { k.style.removeProperty('background'); k.style.removeProperty('color'); }
      }
    });
  };
  on(el, 'click', '.option', (_e, lab) => {
    const inp = lab.querySelector('input[type=radio]');
    if (!inp) return;
    inp.checked = true;
    answers[inp.name.slice(2)] = Number(inp.value);
    paintOption(inp.closest('.card'), inp);
  });
  on(el, 'change', 'input[type=radio]', (_e, inp) => {
    answers[inp.name.slice(2)] = Number(inp.value);
    paintOption(inp.closest('.card'), inp);
  });
  on(el, 'click', '[data-hz-page]', (_e, btn) => {
    const box = btn.closest('.card').querySelector('.hz-page-box');
    box.hidden = !box.hidden;
  });
  on(el, 'click', '[data-hz-step]', (_e, btn) => {
    const card = btn.closest('.card');
    const minP = Number(card.dataset.minPage || 1);
    const maxP = Number(card.dataset.maxPage || minP);
    const nextP = Math.min(maxP, Math.max(minP, Number(card.dataset.curPage || minP) + Number(btn.dataset.hzStep)));
    card.dataset.curPage = String(nextP);
    const box = card.querySelector('.hz-page-box');
    box.hidden = false;
    const img = box.querySelector('img');
    if (img) img.src = `/api/student/hoosh/books/${encodeURIComponent(card.dataset.bookId)}/pages/${nextP}`;
  });
  on(el, 'click', '.hz-page-box img', (_e, img) => {
    const zoomed = img.style.maxHeight === 'none';
    img.style.maxHeight = zoomed ? '560px' : 'none';
    img.style.cursor = zoomed ? 'zoom-in' : 'zoom-out';
  });
  $('#hzExamForm', el).onsubmit = (e) => {
    e.preventDefault();
    busy($('#hzSubmitBtn', el), async () => {
      clearInterval(tmr);
      const elapsed_seconds = Math.floor((Date.now() - startedAt) / 1000);
      await post(`/api/student/hoosh/attempts/${id}/submit`, { answers, elapsed_seconds });
      toast('آزمون ثبت شد و کارنامه آماده است', 'ok');
      studentHooshExamView(el, { id });
    });
  };
}
