import { esc, fa, icon, jdate, jshort, jtime, gradeName, on, post, toast, modal } from './core.js';

export const reviewStatus = (s) => ['approved', 'needs_revision'].includes(s) ? s : 'pending';
export const reviewBadge = (s) => ({
  approved: '<span class="badge green">✓ تأیید شده</span>',
  needs_revision: '<span class="badge orange">نیاز به اصلاح</span>',
  pending: '<span class="badge">در انتظار بررسی</span>',
})[reviewStatus(s)];
const isImage = (p) => /\.(png|jpe?g|webp|gif|avif)$/i.test(p || '');
const timeLabel = (t) => t ? `${jshort(t)}، ${jtime(t)}` : '';
const filesOf = (s) => Array.isArray(s.files) && s.files.length ? s.files : s.file_path ? [{ file_path: s.file_path, file_name: s.file_name }] : [];

function summary(students) {
  const submitted = students.filter(s => s.sub_id);
  const counts = { pending: 0, approved: 0, needs_revision: 0, missing: students.length - submitted.length };
  for (const s of submitted) counts[reviewStatus(s.review_status)]++;
  return Object.entries({ pending: 'در انتظار بررسی', approved: 'تأیید شده', needs_revision: 'نیاز به اصلاح', missing: 'ارسال نشده' }).map(([key, title]) =>
    `<div class="ar-count ar-count-${key}"><strong>${fa(counts[key])}</strong><span>${title}</span></div>`).join('');
}

function submissionCard(s) {
  const status = s.sub_id ? reviewStatus(s.review_status) : 'missing';
  const files = filesOf(s);
  return `<article class="ar-card" data-ar-student="${s.id}" data-sub-row="${s.sub_id || ''}" data-review-status="${status}">
    <header class="ar-person">
      <div class="ar-person-name"><div class="ar-avatar" aria-hidden="true">${esc((s.full_name || '؟').trim().charAt(0))}</div><div><h4>${esc(s.full_name)}</h4><div class="small muted">${s.submitted_at ? 'ارسال: ' + timeLabel(s.submitted_at) : 'هنوز پاسخی ارسال نشده است'}</div></div></div>
      <div class="ar-badges"><span class="badge ${s.sub_id ? (s.late ? 'orange' : 'green') : 'red'}">${s.sub_id ? (s.late ? 'با تأخیر' : 'به‌موقع') : 'ارسال نشده'}</span>${s.sub_id ? `<span data-sub-badge>${reviewBadge(status)}</span>` : ''}</div>
    </header>
    ${s.sub_id ? `<div class="ar-content">
      <section class="ar-answer"><h5>پاسخ دانش‌آموز</h5>
        ${s.note ? `<div class="ar-note">${esc(s.note)}</div>` : !files.length ? '<p class="small muted">پاسخ متنی یا فایلی ثبت نشده است.</p>' : ''}
        ${files.length ? `<div class="ar-files">${files.map((f, idx) => {
          const url = '/uploads/' + esc(f.file_path);
          const title = esc(f.file_name || 'مشاهده فایل');
          return `<div class="ar-file">
          ${isImage(f.file_path) ? `<a class="ar-image" href="${url}" target="_blank" rel="noopener" aria-label="مشاهده تصویر کامل ${fa(idx + 1)}"><img src="${url}" alt="${title}" loading="lazy"></a>` : ''}
          <a class="ar-file-link" href="${url}" target="_blank" rel="noopener">${icon('file-text', {size:16})}<span>${files.length > 1 ? `فایل ${fa(idx + 1)}: ` : ''}${title}</span></a>
          ${f.note ? `<div class="ar-note ar-file-note">${esc(f.note)}</div>` : ''}
          </div>`;
        }).join('')}</div>` : ''}
      </section>
      <section class="ar-review">
        <h5>بررسی و بازخورد معلم</h5>
        <label class="small" for="ar-comment-${s.sub_id}">نظر معلم (اختیاری)</label>
        <textarea class="input" id="ar-comment-${s.sub_id}" data-sub-comment="${s.sub_id}" maxlength="1000" rows="2" placeholder="بازخورد خود را بنویسید…">${esc(s.teacher_comment || '')}</textarea>
        <div class="ar-actions">
          <button type="button" class="btn" data-sub-review="${s.sub_id}" data-st="approved" aria-pressed="${status === 'approved'}">${icon('check', {size:16})} تأیید</button>
          <button type="button" class="btn soft" data-sub-review="${s.sub_id}" data-st="needs_revision" aria-pressed="${status === 'needs_revision'}">نیاز به اصلاح</button>
        </div>
        <div class="ar-result" role="status" aria-live="polite" data-sub-result>${status !== 'pending' ? `${reviewBadge(status)}${s.reviewed_at ? `<span class="tiny muted">ثبت: ${timeLabel(s.reviewed_at)}</span>` : ''}` : '<span class="small muted">هنوز بررسی نشده است.</span>'}</div>
      </section>
    </div>` : ''}
  </article>`;
}

export async function showAssignmentReview(a, onReview) {
  const students = a.students || [];
  const root = `<div class="ar-root">
    <div class="ar-meta small muted">کلاس ${gradeName(a.grade)} ${esc(a.class_name)} • مهلت ${jdate(a.deadline)} ${jtime(a.deadline)}</div>
    ${a.attachment_url ? `<a class="ar-attachment btn soft" href="${esc(a.attachment_url)}" target="_blank" rel="noopener">${icon('file-text', {size:16})} <span>پیوست تکلیف: ${esc(a.attachment_name || 'مشاهده فایل')}</span></a>` : ''}
    <div class="ar-summary" data-ar-summary aria-live="polite">${summary(students)}</div>
    <div class="ar-filter"><label for="ar-search">جست‌وجوی دانش‌آموز</label><input id="ar-search" class="input" type="search" placeholder="نام دانش‌آموز…" autocomplete="off"></div>
    <div class="ar-list">${students.map(submissionCard).join('') || '<p class="small muted">دانش‌آموزی یافت نشد.</p>'}<p data-ar-empty hidden class="small muted">دانش‌آموزی با این نام پیدا نشد.</p></div>
  </div>`;
  return modal({
    title: `${icon('inbox', {size:18})} ${esc(a.title)}`, wide: true, body: root, initialFocus: '[data-close]',
    onOpen(m) {
      m.classList.add('ar-modal');
      const filter = m.querySelector('#ar-search');
      const normalize = value => String(value || '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
      filter.addEventListener('input', () => {
        let visible = 0;
        for (const [i, row] of [...m.querySelectorAll('[data-ar-student]')].entries()) {
          row.hidden = !normalize(students[i].full_name).includes(normalize(filter.value));
          if (!row.hidden) visible++;
        }
        m.querySelector('[data-ar-empty]').hidden = visible > 0 || !students.length;
      });
      on(m, 'click', '[data-sub-review]', async (_ev, btn) => {
        const row = btn.closest('[data-sub-row]');
        if (!row || row.dataset.saving) return;
        const sid = Number(btn.dataset.subReview);
        const s = students.find(st => Number(st.sub_id) === sid);
        if (!s) return;
        const comment = row.querySelector('[data-sub-comment]');
        const controls = [...row.querySelectorAll('[data-sub-review]'), comment];
        const result = row.querySelector('[data-sub-result]');
        row.dataset.saving = '1';
        controls.forEach(c => c.disabled = true);
        result.textContent = 'در حال ثبت بررسی…';
        try {
          const saved = await post(`/api/teacher/submissions/${sid}/review`, { review_status: btn.dataset.st, teacher_comment: comment.value.trim() });
          if (!saved?.ok || !['approved', 'needs_revision'].includes(saved.review_status)) throw new Error('ثبت بررسی تأیید نشد؛ دوباره تلاش کنید.');
          const status = saved.review_status;
          Object.assign(s, {review_status: status, teacher_comment: saved.teacher_comment, reviewed_at: saved.reviewed_at});
          row.dataset.reviewStatus = status;
          row.querySelector('[data-sub-badge]').innerHTML = reviewBadge(status);
          comment.value = saved.teacher_comment || '';
          for (const b of row.querySelectorAll('[data-sub-review]')) b.setAttribute('aria-pressed', String(b.dataset.st === status));
          result.innerHTML = `${reviewBadge(status)} <span class="small">با موفقیت ذخیره شد${saved.reviewed_at ? ' • ' + timeLabel(saved.reviewed_at) : ''}</span>`;
          m.querySelector('[data-ar-summary]').innerHTML = summary(students);
          onReview?.(students);
          toast(status === 'approved' ? 'تکلیف دانش‌آموز تأیید شد' : 'نیاز به اصلاح ثبت شد', 'ok');
        } catch (error) {
          result.textContent = error.message || 'خطا در ثبت بررسی؛ دوباره تلاش کنید.';
          toast(result.textContent, 'err');
        } finally {
          delete row.dataset.saving;
          controls.forEach(c => c.disabled = false);
        }
      });
    }
  });
}
