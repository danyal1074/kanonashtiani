import { $, api, post, toast } from './core.js';

export function assignmentAttachments(assignmentId) {
  const pendingFiles = [];
  const html = `
    <div class="field"><label for="assignmentFiles">افزودن عکس یا فایل تکلیف</label><small>تا ۱۰ فایل. می‌توانی عکس‌ها را یک‌جا یا چند نوبت انتخاب کنی.</small><input id="assignmentFiles" class="input" type="file" name="file" accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.avif,.pdf,.doc,.docx,.zip,.txt" multiple><ul class="stack" id="assignmentFileList"></ul></div>
    <div id="assignmentUploadStatus" class="small" hidden><label for="assignmentUploadProgress">در حال بارگذاری تکلیف</label> <progress id="assignmentUploadProgress" max="100" value="0"></progress></div>`;

  function bind(m) {
    const input = $('#assignmentFiles', m), selected = $('#assignmentFileList', m);
    input.addEventListener('change', () => {
      const added = [...input.files];
      input.value = '';
      if (pendingFiles.length + added.length > 10) return toast('حداکثر ۱۰ فایل برای هر تکلیف مجاز است');
      pendingFiles.push(...added);
      for (const file of added) {
        const item = document.createElement('li');
        item.textContent = file.name + ' ';
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn ghost sm';
        remove.textContent = 'حذف';
        remove.setAttribute('aria-label', `حذف ${file.name}`);
        remove.onclick = () => { pendingFiles.splice(pendingFiles.indexOf(file), 1); item.remove(); };
        item.append(remove);
        selected.append(item);
      }
    });
  }

  async function submit(m) {
    const note = m.querySelector('[name=note]').value;
    const files = [...pendingFiles];
    const endpoint = `/api/student/assignments/${assignmentId}/submit`;
    if (!files.length) return post(endpoint, { note });
    const metadata = new TextEncoder().encode(JSON.stringify({
      note: note.slice(0, 2000),
      files: files.map(({ name, size, type }) => ({ name: name.slice(0, 120), size, type })),
    }));
    const status = $('#assignmentUploadStatus', m);
    const progress = $('#assignmentUploadProgress', m);
    progress.value = 0;
    status.hidden = false;
    try {
      return await api(`${endpoint}-files`, {
        method: 'POST',
        headers: { 'X-Assignment-Metadata-Length': String(metadata.byteLength) },
        body: new Blob([metadata, ...files], { type: 'application/octet-stream' }),
        onUploadProgress: (event) => {
          if (event.lengthComputable) progress.value = 100 * event.loaded / event.total;
        },
      });
    } finally {
      status.hidden = true;
    }
  }

  return { html, bind, submit };
}
