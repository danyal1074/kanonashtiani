import { api, post, del, esc, fa, $, on, toast, modal, confirmBox, setHead, empty, jdate, icon } from './core.js';

const ROLE_FA = { manager: 'مدیر', counselor: 'مشاور', teacher: 'معلم', student: 'دانش‌آموز', parent: 'والدین', admin: 'ادمین' };

export async function renderStaffNotes(el, me) {
  setHead('یادداشت‌ها', 'ثبت یادداشت شخصی و ارسال متن یادداشت برای همکاران یا دانش‌آموزان', '<button class="btn sm primary" id="newNoteBtn">+ یادداشت جدید</button>');
  const { notes, recipients } = await api('/api/staff/notes');
  const myId = me?.user?.id || me?.id;
  let tab = 'all';

  const recOptions = (selectedId = '') => `<option value="">فقط یادداشت شخصی (بدون ارسال)</option>${recipients.map((r) => `<option value="${r.id}" ${Number(selectedId) === r.id ? 'selected' : ''}>${esc(r.full_name)} (${ROLE_FA[r.role] || r.role})</option>`).join('')}`;

  const openNoteModal = (note = null) => {
    modal({
      title: note ? 'ویرایش / ارسال یادداشت' : 'یادداشت جدید',
      body: `<form class="stack" id="staffNoteForm">
        <div class="field"><label>عنوان (اختیاری)</label><input class="input" name="title" value="${esc(note?.title || '')}" placeholder="مثلاً: پیگیری جلسه، نکتهٔ کلاسی..."></div>
        <div class="field"><label>متن یادداشت</label><textarea class="input" name="body" rows="5" required placeholder="متن یادداشت خود را بنویسید...">${esc(note?.body || '')}</textarea></div>
        <div class="field"><label>ارسال به (اختیاری)</label><select class="input" name="recipient_id">${recOptions(note?.recipient_id || '')}</select></div>
      </form>`,
      actions: [{ label: 'انصراف', cls: 'ghost', value: false }, {
        label: note ? 'ذخیره و اعمال' : 'ثبت یادداشت',
        onClick: async (m) => {
          const f = $('#staffNoteForm', m);
          const payload = { title: f.title.value.trim(), body: f.body.value.trim(), recipient_id: f.recipient_id.value || null };
          if (!payload.body) { toast('متن یادداشت را وارد کنید', 'err'); return false; }
          if (note) await api(`/api/staff/notes/${note.id}`, { method: 'PATCH', body: payload });
          else await post('/api/staff/notes', payload);
          toast(payload.recipient_id ? 'یادداشت ثبت و ارسال شد' : 'یادداشت ذخیره شد', 'ok');
          renderStaffNotes(el, me);
          return true;
        },
      }],
    });
  };

  const draw = () => {
    const filtered = tab === 'mine'
      ? notes.filter((n) => n.author_id === myId)
      : tab === 'inbox'
        ? notes.filter((n) => n.recipient_id === myId)
        : notes;

    el.innerHTML = `
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn sm ${tab === 'all' ? 'primary' : 'ghost'}" data-ntab="all">همه (${fa(notes.length)})</button>
        <button type="button" class="btn sm ${tab === 'mine' ? 'primary' : 'ghost'}" data-ntab="mine">یادداشت‌های من (${fa(notes.filter((n) => n.author_id === myId).length)})</button>
        <button type="button" class="btn sm ${tab === 'inbox' ? 'primary' : 'ghost'}" data-ntab="inbox">دریافتی‌ها (${fa(notes.filter((n) => n.recipient_id === myId).length)})</button>
      </div>
      <div class="card"><div class="list">${filtered.map((n) => {
        const isMine = n.author_id === myId;
        return `<div class="list-item" style="align-items:flex-start">
          <div class="avatar sm" style="background:${isMine ? 'var(--blue-soft)' : 'var(--green-soft)'};color:${isMine ? 'var(--slate-700)' : 'var(--green-700)'}">${icon('file-text', { size: 18 })}</div>
          <div class="grow">
            <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
              <b class="small">${esc(n.title || 'یادداشت بدون عنوان')}</b>
              ${n.recipient_name ? `<span class="badge blue">ارسال به: ${esc(n.recipient_name)} (${ROLE_FA[n.recipient_role] || n.recipient_role})</span>` : '<span class="badge gray">شخصی</span>'}
              ${!isMine ? `<span class="badge green">از: ${esc(n.author_name)} (${ROLE_FA[n.author_role] || n.author_role})</span>` : ''}
            </div>
            <div class="small" style="white-space:pre-wrap;margin:6px 0;line-height:1.7">${esc(n.body)}</div>
            <div class="tiny muted">${jdate(n.updated_at || n.created_at)}</div>
          </div>
          ${isMine ? `<div class="row" style="gap:4px">
            <button type="button" class="btn sm ghost" data-edit-note="${n.id}">ویرایش / ارسال</button>
            <button type="button" class="icon-btn" data-del-note="${n.id}" title="حذف" style="color:var(--red)">${icon('trash', { size: 16 })}</button>
          </div>` : ''}
        </div>`;
      }).join('') || empty('inbox', 'یادداشتی ثبت نشده است')}</div></div>`;
  };

  draw();
  $('#newNoteBtn').onclick = () => openNoteModal();
  on(el, 'click', '[data-ntab]', (_e, b) => { tab = b.dataset.ntab; draw(); });
  on(el, 'click', '[data-edit-note]', (_e, b) => {
    const n = notes.find((x) => x.id === Number(b.dataset.editNote));
    if (n) openNoteModal(n);
  });
  on(el, 'click', '[data-del-note]', async (_e, b) => {
    if (!await confirmBox('این یادداشت حذف شود؟', 'حذف یادداشت')) return;
    await del(`/api/staff/notes/${b.dataset.delNote}`);
    toast('یادداشت حذف شد', 'ok');
    renderStaffNotes(el, me);
  });
}
