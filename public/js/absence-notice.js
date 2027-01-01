import {api,post,esc,jdate,setHead,toast} from './core.js';
export async function show(el){
  setHead('اطلاع رسانی غیبت','جلسهٔ موردنظر را از برنامهٔ هفت روز آینده انتخاب کن.');
  const url='/api/student/absence-notices', slots=await api(url);
  el.innerHTML=slots.map((s,i)=>`<section class="card"><h3>${esc(s.subject)}</h3><p>${jdate(s.date)} · ${esc(s.start)} · ${esc(s.teacher)}</p>${s.sent?'<b>اطلاع داده شد</b><p>'+esc(s.note)+'</p>':'<label>توضیح اختیاری<textarea class="input" maxlength="300"></textarea></label>'}<button class="btn" data-slot="${i}">${s.sent?'لغو اطلاع':'ارسال اطلاع به معلم'}</button></section>`).join('') || '<p class="card">جلسه‌ای با معلم مشخص در هفت روز آینده ثبت نشده است.</p>';
  for(const btn of el.querySelectorAll('[data-slot]')) btn.onclick=async()=>{
    const s=slots[Number(btn.dataset.slot)];btn.disabled=true;
    try{await post(url,{slot:s.id,teacher_id:s.teacher_id,date:s.date,cancel:s.sent,note:btn.closest('section').querySelector('textarea')?.value||''});toast(s.sent?'اطلاع لغو شد':'به معلم اطلاع داده شد','ok');await show(el);}
    catch(e){toast(e.message,'err');btn.disabled=false;}
  };
}
