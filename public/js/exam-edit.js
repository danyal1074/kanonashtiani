import { api, post, put, esc, fa, en, $, $$, on, busy, toast, setHead, icon, dateField, readDate, tehranIso, toDate, ymdOf, jtime, jdatetime, gradeName, confirmBox } from './core.js';
import { sectionPlan } from './exam-subjects.js?v=20261223-ranges';
import { parseAnswerKey } from './exam-builder-utils.js?v=20261224-pdf';
const clone=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sectionsOf=qs=>{
  const rows=[];
  if(!qs.some(q=>q.coefficient!=null))return rows;
  qs.forEach((q,i)=>{let r=rows.at(-1);if(!r||r.subject!==q.subject||Number(r.coefficient)!==Number(q.coefficient||1)){r={subject:q.subject||'',from:i+1,to:i+1,coefficient:q.coefficient||1};rows.push(r);}else r.to=i+1;});
  return rows;
};
const kinds={online:'آنلاین تستی',pdf:'PDF و پاسخ‌برگ',paper:'کاغذی و اسکن',descriptive:'تشریحی'};
const checked=b=>b?'checked':'';
const disabled=b=>b?'disabled':'';
const num=n=>fa(n??0);

export function examManagementHtml(e,{descriptive=false}={}){
  const sections=sectionsOf(e.questions||[]);
  const kind=e.edit_info?.kind||(e.descriptive?'descriptive':e.pdf_url?'pdf':e.kind);
  const action=(id,label,ic,cls='ghost')=>`<button type="button" class="btn ${cls}" id="${id}">${icon(ic,{size:20})}<span>${label}</span></button>`;
  const label=(name,value)=>`<div class="exam-meta-cell"><span>${name}</span><b>${value}</b></div>`;
  return `<div class="exam-management">
    <section class="card exam-overview-card">
      <div class="exam-overview-head"><div><span class="badge blue">${sections.length?'آزمون جامع':esc(kinds[kind]||'آزمون')}</span><h2>${esc(e.title)}</h2><p class="small muted">${gradeName(e.grade)} • ${num(e.questions?.length)} سؤال</p></div><a class="btn exam-edit-main" href="#/exams/${e.id}/edit">${icon('edit',{size:19})} ویرایش آزمون</a></div>
      <div class="exam-meta-grid">
      ${label('مدت پاسخ‌گویی',num(e.duration_min)+' دقیقه')}
      ${label('شروع آزمون',e.starts_at?jdatetime(e.starts_at):'آزاد')}
      ${label('مهلت شرکت',e.deadline?jdatetime(e.deadline):'بدون مهلت')}
      ${label('نتیجه ثبت‌شده',num(descriptive?e.text_answers?.length:e.results?.length)+' نفر')}
      </div>
    </section>
    <section class="card exam-tools"><h3>ابزارهای مدیریت آزمون</h3>
      <div class="exam-actions">
      ${e.pdf_url?`<a class="btn ghost" href="#exam-files" data-file-jump>${icon('file-text',{size:20})}<span>دفترچه آزمون</span></a>`:''}
      ${descriptive?'':action('makeupBtn','آزمون جبرانی','clock','soft')}
      ${descriptive?'':action('printSheet','چاپ پاسخ‌برگ','printer')}
      ${descriptive?'':action('scan','اسکن پاسخ‌برگ','camera','green')}
      ${descriptive?'':action('posterBtn','پوستر نفرات برتر','award')}
      ${action('shareBtn','لینک و پوستر','send')}
      ${descriptive?'':action('remindBtn','یادآوری پیامکی','message')}
      ${descriptive?'':action('printReports','کارنامه‌های چاپی','printer')}
      </div>
      ${descriptive?'':`<div class="exam-danger">${action('delExam','حذف آزمون','trash','ghost')}</div>`}
    </section>
    ${sections.length?`<section class="card exam-subjects-card"><h3>درس‌ها و ضرایب آزمون جامع</h3><div class="exam-subjects-grid">${sections.map(s=>`<article><b>${esc(s.subject)}</b><span class="small muted">سؤال ${num(s.from)} تا ${num(s.to)}</span><div class="exam-subject-numbers"><span>${num(s.to-s.from+1)} سؤال</span><span class="badge blue">ضریب ${num(s.coefficient)}</span></div></article>`).join('')}</div></section>`:''}
  </div>`;
}

export async function editExamView(el,{id}){
  const e=await api('/api/teacher/exams/'+id),info=e.edit_info;
  if(!info)throw Error('امکان ویرایش این آزمون در دسترس نیست');
  const locked=info.locked,active=info.active>0;
  setHead('ویرایش آزمون',esc(e.title),`<a class="btn ghost sm" href="#/exams/${id}">بازگشت به آزمون</a>`);
  let qs=clone(e.questions||[]),sections=sectionsOf(qs),comprehensive=sections.length>0,files=clone(info.files),uploading=false;
  const originalQs=clone(qs),originalSections=clone(sections),originalFiles=clone(files),originalKind=info.kind;
  const dateInit=value=>value?{day:ymdOf(toDate(value)),time:en(jtime(value))}:{day:null,time:'08:00'};
  const start=dateInit(e.starts_at),deadline=e.deadline?dateInit(e.deadline):{day:null,time:'23:59'};
  const options=(items,current)=>items.map(([v,label])=>`<option value="${esc(v)}" ${String(current)===String(v)?'selected':''}>${esc(label)}</option>`).join('');
  const classes=e.editable_classes||[], currentClass=classes.some(c=>Number(c.id)===Number(e.class_id));
  const classOptions=[...(!currentClass?[[e.class_id??'',e.class_id?'کلاس فعلی':'همه کلاس‌های پایه (فعلی)']]:[]),...classes.map(c=>[c.id,`${gradeName(c.grade)} ${c.name}`])];
  const field=(label,body)=>`<label class="field"><span>${label}</span>${body}</label>`;
  const input=(id,value,extra='')=>`<input id="${id}" class="input" value="${esc(value??'')}" ${extra}>`;
  const toggle=(id,label,val,lock=false)=>`<label class="exam-toggle"><input type="checkbox" id="${id}" ${checked(val)} ${disabled(lock)}><span>${label}</span></label>`;
  const dateBox=(id,label,initial,lock=false)=>`<div class="field"><span>${label} (شمسی)</span><div data-date-group="${id}">${dateField(id,initial.day,{minYear:1395,maxYear:1420})}<div class="exam-date-controls">${input(id+'Time',initial.time,'type="time" '+disabled(lock))}<button type="button" class="btn ghost sm" data-clear-date="${id}" ${disabled(lock)}>بدون محدودیت</button></div></div></div>`;
  el.innerHTML=`<div class="exam-edit-layout">
    <div class="card exam-edit-banner"><div><b>${esc(e.title)}</b><p class="small muted">تغییرات روی همین آزمون ذخیره می‌شوند؛ آزمون جدیدی ساخته نمی‌شود.</p></div><button type="button" class="btn green" id="eeSaveTop">ذخیره تغییرات</button></div>
    ${locked?`<div class="exam-edit-notice">${active?'دانش‌آموز در حال آزمون است؛ برای جلوگیری از اختلال، مدت، زمان شروع و تنظیمات تصحیح تا پایان پاسخ‌گویی قفل هستند.':'برای حفظ پاسخ‌های ثبت‌شده، تغییر نوع، کلاس، فایل و متن یا تعداد سؤال‌ها قفل است. کلید و ضریب قابل اصلاح و تصحیح مجدد با تأیید شماست.'}</div>`:''}
    <section class="card exam-edit-section"><h3>زمان‌بندی و مشخصات</h3><div class="exam-form">
      ${field('عنوان آزمون',input('eeTitle',e.title,'maxlength="150"'))}
      ${field('مدت پاسخ‌گویی (دقیقه)',input('eeDuration',e.duration_min,`type="number" min="1" max="180" ${disabled(active)}`))}
      ${dateBox('eeStart','شروع آزمون',start,active)}${dateBox('eeDeadline','مهلت ورود به آزمون',deadline)}
      ${field('نوع آزمون',`<select class="input" id="eeKind" ${disabled(locked)}>${options(Object.entries(kinds),info.kind)}</select>`)}
      ${field('درس',input('eeSubject',e.subject,'maxlength="40" '+disabled(active||comprehensive)))}
      ${field('کلاس',`<select class="input" id="eeClass" ${disabled(locked)}>${options(classOptions,e.class_id??'')}</select>`)}
      ${e.makeup_students?toggle('eeClearTargets','حذف محدودیت مخاطبان اختصاصی و انتشار برای کل کلاس',false,locked):''}
      ${field('مهلت ورود پس از شروع (دقیقه؛ صفر یعنی بدون محدودیت)',input('eeLate',e.late_entry_min||0,'type="number" min="0" max="180" '+disabled(active)))}
      </div><p class="small muted">مدت پاسخ‌گویی از زمان شروع هر دانش‌آموز حساب می‌شود؛ مهلت ورود، آخرین زمان مجاز شروع آزمون است.</p></section>
    <details class="card exam-edit-section" open><summary>قواعد آزمون و کارنامه</summary><div class="exam-form">
      ${field('شیوه نمایش کارنامه',`<select class="input" id="eeReport">${options([['full','کامل: درصد، رتبه و پاسخ‌ها'],['score','فقط درصد و رتبه'],['after_deadline','نمایش پاسخ‌ها پس از پایان مهلت']],e.report_mode||'full')}</select>`)}
      ${toggle('eeNegative','نمره منفی',e.negative_marking,active||e.descriptive)}
      ${toggle('eeShuffle','ترتیب تصادفی سؤال‌ها',e.shuffle_questions,locked)}
      ${toggle('eeSingle','فقط یک‌بار شرکت',e.single_attempt,active)}
      ${toggle('eeResume','امکان ادامه آزمون قطع‌شده',e.resume_allowed??1,active)}
    </div></details>
    <details class="card exam-edit-section" ${comprehensive?'open':''}><summary>درس‌ها و ضرایب آزمون جامع</summary>
      ${toggle('eeComprehensive','آزمون جامع (چند درس با ضرایب مستقل)',comprehensive,active)}
      <div id="eeSections"></div>
    </details>
    <details class="card exam-edit-section"><summary>سؤال‌ها و کلید پاسخ <span class="muted small" id="eeQuestionCount"></span></summary>
      <div id="eeQuestions"></div>
    </details>
    <details class="card exam-edit-section"><summary>دفترچه و فایل‌های پیوست</summary><div id="eeFiles"></div>
      <label class="field"><span>افزودن فایل جدید (PDF، عکس یا Word)</span><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" id="eeUpload" class="input" ${disabled(locked)}></label><p class="small muted" id="eeUploadStatus"></p>
    </details>
    <div class="exam-footer"><a class="btn ghost" href="#/exams/${id}">انصراف</a><button type="button" class="btn green" id="eeSaveBottom">ذخیره تغییرات</button></div>
  </div>`;
  if(active)$$('[data-date="eeStart"] select',el).forEach(s=>s.disabled=true);
  const kind=()=>$('#eeKind',el).value;
  const readSections=()=>$$('[data-ee-section]',el).map(row=>({subject:row.querySelector('[data-f="subject"]').value,from:Number(row.querySelector('[data-f="from"]').value),to:Number(row.querySelector('[data-f="to"]').value),coefficient:Number(row.querySelector('[data-f="coefficient"]').value)}));
  const renderSections=()=>{
    const box=$('#eeSections',el);comprehensive=$('#eeComprehensive',el).checked;
    box.hidden=!comprehensive;$('#eeSubject',el).disabled=active||comprehensive;
    box.innerHTML=comprehensive?`<div class="exam-editor-cards">${sections.map((s,i)=>`<div class="exam-editor-row" data-ee-section="${i}">
      ${field('نام درس',`<input data-f="subject" class="input" value="${esc(s.subject)}" maxlength="40" ${disabled(active)}>`)}
      <div class="exam-section-fields">${[['from','از سؤال'],['to','تا سؤال'],['coefficient','ضریب']].map(([k,l])=>field(l,`<input class="input" data-f="${k}" type="number" min="${k==='coefficient'?'.01':1}" step="${k==='coefficient'?'any':1}" value="${esc(s[k])}" ${disabled(active)}>`)).join('')}</div>
      <button type="button" class="btn ghost sm" data-remove-section="${i}" ${disabled(active)}>حذف درس</button></div>`).join('')}</div><button type="button" class="btn soft sm" id="eeAddSection" ${disabled(active)}>افزودن درس</button><p class="small muted">هر سؤال باید دقیقاً در یک بازه باشد؛ مجموع بازه‌ها باید با تعداد کل سؤال‌ها برابر باشد.</p>`:'';
  };
  const readQuestions=()=>$$('[data-ee-question]',el).map((row,i)=>{
    const previous=qs[i]||{},copy={...previous};
    const text=row.querySelector('[data-qtext]');if(text)copy.text=text.value;
    const opts=$$('[data-qopt]',row);if(opts.length)copy.options=opts.map(x=>x.value);
    const key=row.querySelector('[data-qkey]');if(key)copy.answer=key.value===''?null:Number(key.value);
    return copy;
  });
  const renderQuestions=()=>{
    const type=kind(),hasText=type==='online'||type==='descriptive';
    $('#eeQuestionCount',el).textContent='('+num(qs.length)+')';
    $('#eeQuestions',el).innerHTML=`<div class="exam-edit-qbar">${field('تعداد سؤال',input('eeQuestionN',qs.length,'type="number" min="1" max="1000" '+disabled(locked)))}<button type="button" class="btn soft sm" id="eeApplyCount" ${disabled(locked)}>اعمال تعداد</button></div>
      ${type!=='descriptive'?`<div class="exam-edit-qbar">${field('ورود یکجای کلید پاسخ (اعداد ۱ تا ۴)',input('eeBulk',qs.map(q=>q.answer==null?'':q.answer+1).join(''),'dir="ltr" '+disabled(active)))}<button type="button" class="btn soft sm" id="eeBulkApply" ${disabled(active)}>اعمال کلید</button></div>`:''}
      <div class="${hasText?'exam-editor-cards':'exam-key-grid'}">${qs.map((q,i)=>`<article class="exam-editor-row" data-ee-question="${i}">
        <b>سؤال ${num(i+1)}</b>
        ${hasText?field('متن سؤال',`<textarea class="input" data-qtext maxlength="1000" ${disabled(locked)}>${esc(q.text||'')}</textarea>`):''}
        ${hasText&&q.image?`<img class="exam-question-image" src="${esc(q.image)}" alt="تصویر موجود سؤال">`:''}
        ${type==='online'?[0,1,2,3].map(j=>field('گزینه '+num(j+1),`<input data-qopt class="input" maxlength="300" value="${esc(q.options?.[j]||'')}" ${disabled(locked)}>`)).join(''):''}
        ${type!=='descriptive'?field('کلید',`<select class="input" data-qkey ${disabled(active)}>${options([['','—'],[0,'گزینه ۱'],[1,'گزینه ۲'],[2,'گزینه ۳'],[3,'گزینه ۴']],q.answer??'')}</select>`):''}
        ${hasText&&!locked?`<div class="row wrap"><button type="button" class="btn ghost sm" data-q-move="${i},-1" ${disabled(i===0)}>بالا</button><button type="button" class="btn ghost sm" data-q-move="${i},1" ${disabled(i===qs.length-1)}>پایین</button><button type="button" class="btn ghost sm" data-q-remove="${i}" ${disabled(qs.length<=1)}>حذف</button></div>`:''}
      </article>`).join('')}</div>`;
  };
  const renderFiles=()=>{$('#eeFiles',el).innerHTML=files.length?files.map((f,i)=>`<div class="exam-file-row"><a href="${esc(f.url)}" download="${esc(f.name||'پیوست')}">${esc(f.name||'پیوست')}</a><div class="row wrap"><button class="btn ghost sm" data-file-move="${i},-1" ${disabled(locked||i===0)}>بالا</button><button class="btn ghost sm" data-file-move="${i},1" ${disabled(locked||i===files.length-1)}>پایین</button><button class="btn ghost sm" data-file-remove="${i}" ${disabled(locked)}>حذف</button></div></div>`).join(''):'<p class="small muted">فایلی ثبت نشده است.</p>';};
  renderSections();renderQuestions();renderFiles();
  on(el,'click','[data-clear-date]',(_ev,b)=>$$(`[data-date="${b.dataset.clearDate}"] select`,el).forEach(s=>s.value=''));
  on(el,'change','#eeComprehensive',()=>{if(comprehensive)sections=readSections();if($('#eeComprehensive',el).checked&&!sections.length)sections=[{subject:$('#eeSubject',el).value||'',from:1,to:Math.max(1,Math.floor(qs.length/2)),coefficient:1},{subject:'',from:Math.max(1,Math.floor(qs.length/2))+1,to:qs.length,coefficient:1}];renderSections();});
  on(el,'click','#eeAddSection',()=>{sections=readSections();const next=(sections.at(-1)?.to||0)+1;sections.push({subject:'',from:next,to:next,coefficient:1});renderSections();});
  on(el,'click','[data-remove-section]',(_ev,b)=>{sections=readSections();sections.splice(Number(b.dataset.removeSection),1);renderSections();});
  on(el,'change','#eeKind',()=>{qs=readQuestions();renderQuestions();});
  on(el,'click','#eeApplyCount',async()=>{const n=Number($('#eeQuestionN',el).value);if(!Number.isInteger(n)||n<1||n>1000)return toast('تعداد سؤال معتبر نیست','err');qs=readQuestions();if(n<qs.length&&!await confirmBox('با کم‌کردن تعداد، سؤال‌های انتهایی از ویرایش حذف می‌شوند. ادامه می‌دهی؟','اعمال تعداد'))return;qs=Array.from({length:n},(_,i)=>qs[i]||{text:'',options:['','','',''],answer:null});renderQuestions();});
  on(el,'click','#eeBulkApply',()=>{try{const key=parseAnswerKey($('#eeBulk',el).value);qs=readQuestions();if(key.length!==qs.length)throw Error('تعداد ارقام کلید باید برابر تعداد سؤال‌ها باشد');qs=qs.map((q,i)=>({...q,answer:key[i]}));renderQuestions();}catch(error){toast(error.message,'err');}});
  on(el,'click','[data-q-remove]',(_ev,b)=>{qs=readQuestions();qs.splice(Number(b.dataset.qRemove),1);renderQuestions();});
  on(el,'click','[data-q-move]',(_ev,b)=>{qs=readQuestions();const [i,d]=b.dataset.qMove.split(',').map(Number);[qs[i],qs[i+d]]=[qs[i+d],qs[i]];renderQuestions();});
  on(el,'click','[data-file-remove]',(_ev,b)=>{if(!uploading){files.splice(Number(b.dataset.fileRemove),1);renderFiles();}});
  on(el,'click','[data-file-move]',(_ev,b)=>{if(!uploading){const [i,d]=b.dataset.fileMove.split(',').map(Number);[files[i],files[i+d]]=[files[i+d],files[i]];renderFiles();}});
  $('#eeUpload',el).onchange=async ev=>{
    const incoming=[...ev.target.files];if(files.length+incoming.length>8)return toast('حداکثر ۸ فایل برای آزمون مجاز است','err');
    uploading=true;ev.target.disabled=true;const status=$('#eeUploadStatus',el);
    try{for(const f of incoming){const init=await post('/api/teacher/exam-files/init',{name:f.name,size:f.size,type:f.type});for(let i=0;i<init.total;i++){const part=f.slice(i*init.chunk_size,Math.min(f.size,(i+1)*init.chunk_size));await api(`/api/teacher/exam-files/chunk?id=${encodeURIComponent(init.id)}&index=${i}`,{method:'POST',body:part,headers:{'Content-Type':'application/octet-stream'}});status.textContent=`بارگذاری ${f.name}: ${num(Math.round((i+1)/init.total*100))}٪`;}const uploaded=await post('/api/teacher/exam-files/complete',{id:init.id});files.push({...uploaded,upload_id:uploaded.id});renderFiles();}status.textContent='فایل آماده ذخیره در آزمون است.';}catch(err){toast(err.message,'err');status.textContent=err.message;}finally{uploading=false;ev.target.value='';ev.target.disabled=false;}
  };
  const getDate=(name,orig)=>{
    const values=$$(`[data-date="${name}"] select`,el).map(s=>s.value);if(values.some(Boolean)&&values.some(v=>!v))throw Error('روز، ماه و سال را کامل انتخاب کنید');
    const day=readDate(el,name),time=$('#'+name+'Time',el).value;
    if(day&&!time)throw Error('ساعت را وارد کنید');
    if(day===orig.day&&time===orig.time)return undefined;
    return day?tehranIso(day,time):null;
  };
  const save=btn=>busy(btn,async()=>{
    if(uploading)throw Error('ابتدا بارگذاری فایل تمام شود');
    const b={revision:info.revision};
    const set=(key,value,old)=>{if(!eq(value,old))b[key]=value;};
    set('title',$('#eeTitle',el).value.trim(),e.title);set('duration_min',Number($('#eeDuration',el).value),Number(e.duration_min));set('kind',kind(),originalKind);
    if(!$('#eeComprehensive',el).checked)set('subject',$('#eeSubject',el).value.trim(),e.subject||'');set('class_id',Number($('#eeClass',el).value)||null,e.class_id??null);
    set('late_entry_min',Number($('#eeLate',el).value),Number(e.late_entry_min||0));set('report_mode',$('#eeReport',el).value,e.report_mode||'full');
    for(const [k,id,old] of [['negative_marking','eeNegative',e.negative_marking],['shuffle_questions','eeShuffle',e.shuffle_questions],['single_attempt','eeSingle',e.single_attempt],['resume_allowed','eeResume',e.resume_allowed??1]])set(k,Number($('#'+id,el).checked),Number(old||0));
    const startAt=getDate('eeStart',start),endAt=getDate('eeDeadline',deadline);
    if(startAt!==undefined)b.starts_at=startAt;if(endAt!==undefined)b.deadline=endAt;
    if($('#eeClearTargets',el)?.checked)b.clear_student_targets=true;
    qs=readQuestions();comprehensive=$('#eeComprehensive',el).checked;
    sections=comprehensive?readSections():[];
    if(comprehensive&&(!eq(sections,originalSections)||qs.length!==originalQs.length))sections=sectionPlan(sections,qs.length).map(({subject,from,to,coefficient})=>({subject,from,to,coefficient}));
    if(!eq(sections,originalSections))b.sections=comprehensive?sections:null;
    if(!eq(qs,originalQs)||b.kind){b.questions=qs;}
    if(!eq(files,originalFiles))b.attachments=files.map(f=>f.upload_id?{upload_id:f.upload_id}:{existing_index:f.index});
    if(info.results&&['questions','sections','negative_marking','subject'].some(key=>key in b)){
      if(!await confirmBox('تغییر کلید یا ضرایب می‌تواند درصد و امتیاز کارنامه‌های ثبت‌شده را تغییر دهد. تصحیح مجدد انجام شود؟','تأیید تصحیح مجدد','green'))return;
      b.confirm_regrade=true;
    }
    if(Object.keys(b).length===1){toast('تغییری برای ذخیره وجود ندارد');return;}
    const result=await put('/api/teacher/exams/'+id,b);
    toast(result.regraded?`تغییرات ذخیره شد؛ ${num(result.regraded)} کارنامه دوباره تصحیح شد`:'تغییرات آزمون ذخیره شد','ok');
    location.hash='#/exams/'+id;
  });
  $('#eeSaveTop',el).onclick=ev=>save(ev.currentTarget);$('#eeSaveBottom',el).onclick=ev=>save(ev.currentTarget);
}
