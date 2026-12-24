export function editableSections(sections){
 let next=1;
 return (Array.isArray(sections)?sections:[]).map(s=>{
  const explicit=s.from!=null||s.to!=null,count=Number(s.count);
  const from=explicit?(s.from??''):next,to=explicit?(s.to??''):(Number.isSafeInteger(count)&&count>0?next+count-1:'');
  if(Number.isSafeInteger(Number(to))&&Number(to)>=1)next=Number(to)+1;
  return {subject:s.subject||'',from,to,coefficient:s.coefficient??1};
 });
}
export function sectionPlan(sections,total){
 if(!Array.isArray(sections)||sections.length<2)throw Error('حداقل دو درس برای آزمون جامع تعیین کنید');
 const names=new Set();const rows=editableSections(sections).map(s=>{
  const subject=String(s.subject||'').trim().replace(/\s+/g,' '),from=Number(s.from),to=Number(s.to),coefficient=Number(s.coefficient);
  if(!subject||subject.length>40||names.has(subject))throw Error('نام درس‌ها باید مشخص، غیرتکراری و حداکثر ۴۰ حرف باشد');
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<1||to<from)throw Error('بازهٔ سؤال‌های هر درس را درست وارد کنید؛ «تا سؤال» نباید کمتر از «از سؤال» باشد');
  if(!Number.isFinite(coefficient)||coefficient<=0||coefficient>1000)throw Error('ضریب هر درس باید بیشتر از صفر و حداکثر ۱۰۰۰ باشد');
  names.add(subject);return {subject,from,to,count:to-from+1,coefficient};
 }).sort((a,b)=>a.from-b.from);
 let next=1;
 for(const row of rows){
  if(row.from<next)throw Error('بازهٔ سؤال‌های درس‌ها هم‌پوشانی دارد');
  if(row.from>next)throw Error(`سؤال ${next} به هیچ درسی اختصاص داده نشده است`);
  next=row.to+1;
 }
 if(total!=null&&next-1!==total)throw Error('بازهٔ درس‌ها با تعداد سؤال‌های آزمون یکسان نیست؛ «اعمال بازه‌های دفترچه» را بزنید');
 return rows;
}
export function examSubjectsHtml(questions,escape=String,fa=String){
 if(!questions.some(q=>q.coefficient!=null))return '';
 const rows=[];
 questions.forEach((q,i)=>{let row=rows.at(-1);if(!row||row.subject!==q.subject){row={subject:q.subject,coefficient:q.coefficient||1,from:i+1,to:i+1,count:0};rows.push(row);}row.to=i+1;row.count++;});
 return `<div class="card" style="margin-bottom:14px"><b>درس‌ها و ضرایب آزمون جامع</b><div class="table-wrap"><table class="table"><thead><tr><th>درس</th><th>شماره سؤال‌ها</th><th>تعداد</th><th>ضریب</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escape(r.subject)}</td><td>${fa(r.from)} تا ${fa(r.to)}</td><td>${fa(r.count)}</td><td>${fa(r.coefficient)}</td></tr>`).join('')}</tbody></table></div><p class="tiny muted">درصد کل = مجموعِ (درصد هر درس × ضریب آن) ÷ مجموع ضرایب درس‌ها</p></div>`;
}
