import './exam-pdf-viewer.js?v=20261224-pdf';
export function parseAnswerKey(value) {
  const text=String(value).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s,،;؛]+/g,'');
  if(!text||/[^1-4]/.test(text))throw new Error('کلید فقط باید شامل ارقام ۱ تا ۴ باشد؛ فاصله و ویرگول مجاز است');
  return [...text].map(d=>Number(d)-1);
}
export function questionCount(value) {
  const count=Number(String(value).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if(!Number.isSafeInteger(count)||count<1)throw new Error('تعداد سؤال باید عدد صحیح مثبت باشد');
  return count;
}
export function examFilesHtml(files,escape=String) {
  return (files||[]).map((f,i)=>{
    const name=escape(f.name||`پیوست ${i+1}`),url=escape(f.url||'');
    const image=/^image\//.test(f.type||'')||/\.(?:png|jpe?g|webp)(?:\?|$)/i.test(f.url||'');
    const pdf=f.type==='application/pdf'||/\.pdf(?:\?|$)/i.test(f.url||'');
    return `<div class="card" style="margin-bottom:14px"><div class="row wrap between" style="overflow-wrap:anywhere;gap:8px"><b style="min-width:0">${name}</b><a class="btn ghost sm" href="${url}" ${pdf?`download="${name}"`:`target="_blank" rel="noopener"`}>${pdf?'دانلود فایل':'باز کردن فایل'}</a></div>${image?`<img src="${url}" alt="${name}" style="max-width:100%;height:auto;margin-top:8px" loading="lazy">`:pdf?`<roshd-exam-pdf data-src="${url}" data-name="${name}"></roshd-exam-pdf>`:'<p class="tiny muted">برای مشاهده یا دریافت این پیوست، «باز کردن فایل» را بزنید.</p>'}</div>`;
  }).join('');
}
