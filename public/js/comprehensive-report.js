const round=n=>Math.round(n*10)/10;
export function analyzeComprehensiveReport(report){
 if(!report.comprehensive)return null;
 const reviewAvailable=!report.hide_detail&&Array.isArray(report.questions)&&report.questions.length>0&&report.questions.every(q=>Number.isInteger(q.answer));
 const entries=Object.entries(report.bySubject||{}),sum=entries.reduce((n,[,s])=>n+Number(s.coefficient||1),0);
 const subjects=entries.map(([subject,s])=>{
  const coefficient=Number(s.coefficient||1),total=Number(s.total),correct=Number(s.correct),wrong=Number(s.wrong||0),blank=Number(s.blank||0);
  const raw=total?100*(correct-(report.negative_marking?wrong/3:0))/total:0;
  const share=sum?coefficient/sum:0;
  const wrongNumbers=[],blankNumbers=[];
  if(reviewAvailable)report.questions.forEach((q,i)=>{if(q.subject!==subject)return;const given=report.answers?.[i];if(given==null||given<0)blankNumbers.push(i+1);else if(given!==q.answer)wrongNumbers.push(i+1);});
  return {subject,total,correct,wrong,blank,coefficient,percent:round(raw),contribution:round(raw*share),potentialGain:(100-raw)*share,wrongNumbers,blankNumbers};
 });
 const priorities=subjects.filter(s=>s.potentialGain>0.00001).slice().sort((a,b)=>b.potentialGain-a.potentialGain||b.coefficient-a.coefficient).slice(0,3);
 const best=subjects.length?Math.max(...subjects.map(s=>s.percent)):0;
 return {subjects,priorities,reviewAvailable,bestSubjects:best>0?subjects.filter(s=>s.percent===best).map(s=>s.subject):[],bestPercent:best,coefficientSum:sum,allBlank:subjects.length>0&&subjects.every(s=>s.blank===s.total),rawTotal:subjects.reduce((n,s)=>n+(s.total?100*(s.correct-(report.negative_marking?s.wrong/3:0))/s.total:0)*s.coefficient/sum,0)};
}
export function comprehensiveAnalysisHtml(report,escape=String,fa=String){
 const a=analyzeComprehensiveReport(report);if(!a)return '';
 const suggestion=s=>[
  s.wrong?`${fa(s.wrong)} پاسخ غلط این درس را بررسی کن و روش حل درستشان را دوباره تمرین کن.`:'',
  s.blank?`${fa(s.blank)} سؤال نزده را مرور کن؛ از سؤال‌هایی که با مرور درس می‌توانی حل کنی شروع کن.`:'',
 ].filter(Boolean).join(' ');
 return `<section class="card comprehensive-analysis" style="margin-top:18px;padding:16px;break-inside:auto">
 <h3 style="margin:0 0 12px">تحلیل جامع آزمون</h3>
 <div class="table-wrap"><table class="table"><thead><tr><th>درس</th><th>تعداد</th><th>درست</th><th>غلط</th><th>نزده</th><th>درصد درس</th><th>ضریب</th><th>سهم در درصد کل</th></tr></thead><tbody>
 ${a.subjects.map(s=>`<tr><td><b>${escape(s.subject)}</b></td><td>${fa(s.total)}</td><td class="pos">${fa(s.correct)}</td><td class="neg">${fa(s.wrong)}</td><td>${fa(s.blank)}</td><td>${fa(s.percent)}٪</td><td>${fa(s.coefficient)}</td><td>${fa(s.contribution)}</td></tr>`).join('')}
 </tbody></table></div>
 <p><b>درصد کل با ضرایب: ${fa(report.percent)}٪</b></p>
 <p class="small">درصد کل = مجموعِ (درصد هر درس × ضریب آن) ÷ مجموع ضرایب (${fa(a.coefficientSum)}).</p>
 <p class="tiny muted">${report.negative_marking?'هر پاسخ غلط، یک‌سوم نمرهٔ یک پاسخ درست همان درس را کم می‌کند.':'نمرهٔ منفی در این آزمون فعال نیست.'} محاسبه با اعداد کامل انجام شده و اعداد نمایشی گرد شده‌اند.${a.rawTotal<0?' درصد کل طبق قاعدهٔ سامانه در صفر متوقف می‌شود.':''}</p>
 ${a.allBlank?'<p>همهٔ سؤال‌ها بدون پاسخ ثبت شده‌اند. برای تمرین بعدی، از یکی از درس‌های زیر شروع کن.</p>':a.bestSubjects.length?`<p><b>بهترین عملکرد در این آزمون:</b> ${a.bestSubjects.map(escape).join('، ')} با ${fa(a.bestPercent)}٪.</p>`:''}
 ${a.reviewAvailable&&a.subjects.some(s=>s.wrongNumbers.length||s.blankNumbers.length)?`<h4 style="margin-bottom:8px">پرسش‌های نیازمند مرور</h4><ul>${a.subjects.filter(s=>s.wrongNumbers.length||s.blankNumbers.length).map(s=>`<li><b>${escape(s.subject)}:</b> ${s.wrongNumbers.length?`پاسخ غلط: ${s.wrongNumbers.map(fa).join('، ')}`:''}${s.wrongNumbers.length&&s.blankNumbers.length?'؛ ':''}${s.blankNumbers.length?`بدون پاسخ: ${s.blankNumbers.map(fa).join('، ')}`:''}</li>`).join('')}</ul>`:''}
 ${a.priorities.length?`<h4 style="margin-bottom:8px">اولویت‌های تمرین بعدی</h4><p class="small muted">این ترتیب بر اساس نتیجهٔ همین آزمون و تأثیر ضریب هر درس بر درصد کل پیشنهاد شده است.</p><ol>${a.priorities.map(s=>`<li style="margin-bottom:8px"><b>${escape(s.subject)}:</b> ${suggestion(s)}</li>`).join('')}</ol>`:'<p>همهٔ درس‌ها را کامل و درست پاسخ داده‌ای؛ با مرور منظم این نتیجه را حفظ کن.</p>'}
 </section>`;
}
