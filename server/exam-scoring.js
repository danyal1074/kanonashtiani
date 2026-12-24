import {fail} from './util.js';
export function assignExamSections(questions,sections){
 if(!Array.isArray(sections)||sections.length<2)fail(400,'برای آزمون جامع حداقل دو درس تعیین کنید');
 const explicit=sections.some(s=>s?.from!=null||s?.to!=null),seen=new Set();let next=1;
 const rows=sections.map(s=>{
  const subject=typeof s?.subject==='string'?s.subject.trim().replace(/\s+/g,' '):'',coefficient=Number(s?.coefficient);
  if(!subject||subject.length>40||seen.has(subject))fail(400,'نام درس‌ها باید مشخص، غیرتکراری و حداکثر ۴۰ حرف باشد');
  const from=explicit?Number(s?.from):next,to=explicit?Number(s?.to):next+Number(s?.count)-1;
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<1||to<from)fail(400,'بازهٔ سؤال‌های هر درس معتبر نیست');
  const count=to-from+1;
  if(explicit&&s.count!=null&&Number(s.count)!==count)fail(400,'تعداد سؤال درس با بازهٔ آن یکسان نیست');
  if(!Number.isFinite(coefficient)||coefficient<=0||coefficient>1000)fail(400,'ضریب هر درس باید بیشتر از صفر و حداکثر ۱۰۰۰ باشد');
  seen.add(subject);next=to+1;return {subject,from,to,count,coefficient};
 }).sort((a,b)=>a.from-b.from);
 next=1;const out=[];
 for(const row of rows){
  if(row.from<next)fail(400,'بازهٔ سؤال‌های درس‌ها هم‌پوشانی دارد');
  if(row.from>next)fail(400,`سؤال ${next} به هیچ درسی اختصاص داده نشده است`);
  if(row.to>questions.length)fail(400,'بازهٔ درس از تعداد سؤال‌های آزمون بیشتر است');
  for(let i=row.from-1;i<row.to;i++)out.push({...questions[i],subject:row.subject,coefficient:row.coefficient});
  next=row.to+1;
 }
 if(next-1!==questions.length)fail(400,'همهٔ سؤال‌های آزمون باید به یک درس اختصاص داده شوند');
 return out;
}
export function scoreExam(questions,answers,{negativeMarking=false}={}){
 let correct=0,wrong=0,blank=0;const bySubject=Object.create(null),comprehensive=questions.some(q=>q.coefficient!=null);
 questions.forEach((q,i)=>{
  const subject=q.subject||'عمومی',a=answers[i];
  const s=bySubject[subject]??={total:0,correct:0,wrong:0,blank:0,coefficient:Number(q.coefficient)||1};s.total++;
  if(a==null||a<0){blank++;s.blank++;}else if(a===q.answer){correct++;s.correct++;}else{wrong++;s.wrong++;}
 });
 let weighted=0,weight=0;const max=Math.max(1,...Object.values(bySubject).map(s=>s.coefficient));
 for(const s of Object.values(bySubject)){
  const value=100*(s.correct-(negativeMarking?s.wrong/3:0))/s.total;
  s.percent=Math.round(value*10)/10;weighted+=value*(s.coefficient/max);weight+=s.coefficient/max;
 }
 const raw=comprehensive?(weight?weighted/weight:0):(questions.length?100*(correct-(negativeMarking?wrong/3:0))/questions.length:0);
 return {correct,wrong,blank,percent:Math.max(0,Math.round(raw*10)/10),bySubject,comprehensive};
}
