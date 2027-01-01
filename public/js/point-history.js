import {api,esc,fa,jdate,setHead,toast} from './core.js';
export async function show(el){
  setHead('تاریخچه امتیازات','سوابق امتیازهای مثبت و منفی');
  el.innerHTML='<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>تاریخ</th><th>دسته</th><th>دلیل</th><th>امتیاز</th></tr></thead><tbody></tbody></table></div><button class="btn" type="button">نمایش سوابق بیشتر</button></div>';
  const body=el.querySelector('tbody'),button=el.querySelector('button');let before='';
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const rows=await api('/api/student/point-history?before='+before);
      if(!body.children.length&&!rows.length)body.innerHTML='<tr><td colspan="4">هنوز امتیازی ثبت نشده است.</td></tr>';
      for(const r of rows.slice(0,50)){
        body.insertAdjacentHTML('beforeend',`<tr><td>${esc(jdate(r.created_at.slice(0,10)))}</td><td>${esc(r.category||'—')}</td><td>${esc(r.reason||'—')}</td><td dir="ltr">${r.amount>0?'+':'−'}${fa(Math.abs(r.amount))}</td></tr>`);
        before=r.id;
      }
      button.style.display=rows.length<=50 ? 'none' : '';
    }catch(e){toast(e.message,'err');}
    finally{button.disabled=false;}
  };
  await button.onclick();
}
