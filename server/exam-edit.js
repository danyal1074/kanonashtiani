// Edits preserve the exam ID and existing attempts/results. The caller checks ownership.
import crypto from 'node:crypto';
import { all, get, run, tx } from './db.js';
import { fail, clampStr } from './util.js';
import { assignExamSections, scoreExam } from './exam-scoring.js';
import { resolveExamAttachments } from './exam-attachments.js';
import { examPoints } from './logic.js';

function filesOf(e) {
  try { const items=JSON.parse(e.pdf_paths||'[]'); if(Array.isArray(items)&&items.length)return items; } catch {}
  return e.pdf_path?[{path:e.pdf_path,name:'دفترچهٔ آزمون',type:/\.pdf$/i.test(e.pdf_path)?'application/pdf':undefined}]:[];
}
const kindOf=e=>{
  if(e.descriptive)return 'descriptive';
  if(e.kind==='paper')return 'paper';
  if(!e.pdf_path)return 'online';
  // An online text exam may also have an attachment. Only keyed-booklet questions use PDF mode.
  try{const q=JSON.parse(e.questions||'[]');return q.every(x=>!x.options?.length||same(x.options,['گزینه ۱','گزینه ۲','گزینه ۳','گزینه ۴']))?'pdf':'online';}catch{return 'pdf';}
};
const revisionOf=e=>crypto.createHash('sha256').update(JSON.stringify([e.title,e.kind,e.subject,e.grade,e.class_id,e.duration_min,e.starts_at,e.deadline,e.pdf_path,e.pdf_paths,e.questions,e.shuffle_questions,e.negative_marking,e.single_attempt,e.resume_allowed,e.late_entry_min,e.descriptive,e.report_mode,e.makeup_students])).digest('hex');
export function examEditInfo(e) {
  const counts=get(`SELECT
    (SELECT COUNT(*) FROM exam_attempts WHERE exam_id=?) attempts,
    (SELECT COUNT(*) FROM exam_results WHERE exam_id=?) results,
    (SELECT COUNT(*) FROM exam_text_answers WHERE exam_id=?) texts,
    (SELECT COUNT(*) FROM exam_absences WHERE exam_id=?) absences,
    (SELECT COUNT(*) FROM exam_drafts WHERE exam_id=?) drafts`,e.id,e.id,e.id,e.id,e.id);
  const active=get(`SELECT COUNT(*) n FROM exam_attempts a WHERE a.exam_id=?
    AND julianday(a.started_at)+(?+0.5)/1440.0>julianday('now')
    AND NOT EXISTS(SELECT 1 FROM exam_results r WHERE r.exam_id=a.exam_id AND r.student_id=a.student_id)
    AND NOT EXISTS(SELECT 1 FROM exam_text_answers t WHERE t.exam_id=a.exam_id AND t.student_id=a.student_id)`,e.id,Number(e.duration_min)||15).n;
  return {revision:revisionOf(e),kind:kindOf(e),active,results:counts.results,locked:Object.values(counts).some(n=>n>0),files:filesOf(e).map((f,index)=>({index,name:f.name||'دفترچه',type:f.type,url:String(f.path).startsWith('/')?f.path:'/uploads/'+f.path}))};
}
function date(value,label){
  if(value==null||value==='')return null;
  if(typeof value!=='string'||value.length>40||!Number.isFinite(Date.parse(value)))fail(400,label+' معتبر نیست');
  return new Date(value).toISOString();
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function structural(q){return {text:q.text??'',options:q.options??[],image:q.image??null};}
function regrade(e,qs,negative,rows){
  for(const row of rows){
    let answers;try{answers=JSON.parse(row.answers);}catch{fail(409,'پاسخ‌های قبلی قابل تصحیح مجدد نیستند');}
    if(!Array.isArray(answers)||answers.length!==qs.length||row.source==='descriptive')fail(409,'ساختار پاسخ‌های قبلی با این آزمون سازگار نیست');
    const grade=scoreExam(qs,answers,{negativeMarking:!!negative}),pts=examPoints(grade.percent,e.center_id);
    run('UPDATE exam_results SET correct=?,wrong=?,blank=?,percent=?,points=? WHERE id=?',grade.correct,grade.wrong,grade.blank,grade.percent,pts,row.id);
    const ref=`exam:${e.id}`,previous=get('SELECT id,created_at FROM points WHERE student_id=? AND ref=?',row.student_id,ref);
    if(pts<=0){run('DELETE FROM points WHERE student_id=? AND ref=?',row.student_id,ref);}
    else if(previous){run('UPDATE points SET amount=?, reason=? WHERE id=?',pts,`نتیجه آزمون «${e.title}» (${grade.percent}٪)`,previous.id);}
    else run('INSERT INTO points(student_id,amount,category,reason,ref,created_at) VALUES(?,?,?,?,?,?)',row.student_id,pts,'آزمون',`نتیجه آزمون «${e.title}» (${grade.percent}٪)`,ref,row.created_at);
  }
}
export function editExam(e,user,b,classForStaff,parseQuestions){
  const info=examEditInfo(e);
  if(b.revision!==info.revision)fail(409,'آزمون تغییر کرده است؛ صفحه را تازه کنید و دوباره ویرایش کنید');
  const has=k=>Object.prototype.hasOwnProperty.call(b,k);
  const title=has('title')?clampStr(b.title,150):e.title;
  if(!title)fail(400,'عنوان آزمون را وارد کنید');
  const desiredKind=has('kind')?b.kind:info.kind;
  if(!['online','pdf','paper','descriptive'].includes(desiredKind))fail(400,'نوع آزمون معتبر نیست');
  const descriptive=desiredKind==='descriptive'?1:0;
  const kind=desiredKind===info.kind?e.kind:desiredKind==='paper'?'paper':'online';
  let subject=has('subject')?clampStr(b.subject,40):e.subject;
  const duration=has('duration_min')?Number(b.duration_min):Number(e.duration_min);
  const late=has('late_entry_min')?Number(b.late_entry_min):Number(e.late_entry_min||0);
  if(!Number.isInteger(duration)||duration<1||duration>180)fail(400,'مدت آزمون باید بین ۱ تا ۱۸۰ دقیقه باشد');
  if(!Number.isInteger(late)||late<0||late>180)fail(400,'مهلت ورود باید بین صفر و ۱۸۰ دقیقه باشد');
  const starts=has('starts_at')?date(b.starts_at,'زمان شروع'):e.starts_at;
  const deadline=has('deadline')?date(b.deadline,'مهلت پایان'):e.deadline;
  if(starts&&deadline&&Date.parse(deadline)<=Date.parse(starts))fail(400,'مهلت پایان باید بعد از شروع باشد');
  const report=has('report_mode')?b.report_mode:(e.report_mode||'full');
  if(!['full','score','after_deadline'].includes(report))fail(400,'شیوه نمایش کارنامه معتبر نیست');
  if(report==='after_deadline'&&!deadline)fail(400,'برای نمایش پاسخ‌نامه پس از پایان، مهلت پایان لازم است');
  const bit=(key,old)=>has(key)?(b[key]===true||b[key]===1?1:b[key]===false||b[key]===0?0:fail(400,'تنظیمات آزمون معتبر نیست')):Number(old||0);
  const negative=descriptive?0:bit('negative_marking',e.negative_marking);
  const single=bit('single_attempt',e.single_attempt),resume=bit('resume_allowed',e.resume_allowed??1);
  let classId=e.class_id,grade=e.grade,targets=e.makeup_students;
  if(has('class_id')&&Number(b.class_id||0)!==Number(e.class_id||0)){
    if(info.locked)fail(409,'پس از ثبت فعالیت آزمون، کلاس قابل تغییر نیست');
    const c=classForStaff(user,Number(b.class_id));
    if(Number(c.center_id??e.center_id)!==Number(e.center_id))fail(403,'کلاس باید در همین کانون باشد');
    classId=c.id;grade=c.grade;
    if(targets&&!b.clear_student_targets)fail(400,'برای تغییر کلاس ابتدا مخاطبان اختصاصی را پاک کنید');
    targets=null;
  }
  if(b.clear_student_targets){if(info.locked)fail(409,'پس از ثبت فعالیت، مخاطبان اختصاصی قابل تغییر نیستند');targets=null;}

  const oldQuestions=JSON.parse(e.questions||'[]');
  let qs=oldQuestions;
  if(has('questions')){
    if(!Array.isArray(b.questions)||!b.questions.length||b.questions.length>1000)fail(400,'تعداد سؤال‌ها معتبر نیست');
    const raw=b.questions;
    if(info.locked){
      if(raw.length!==oldQuestions.length||raw.some((q,i)=>!same(structural(q),structural(oldQuestions[i]))))fail(409,'تعداد، متن یا ترتیب سؤال‌ها پس از ثبت فعالیت قابل تغییر نیست');
      qs=oldQuestions.map((q,i)=>{
        if(descriptive)return q;
        const answer=raw[i]?.answer;
        if(!Number.isInteger(answer)||answer<0||answer>3)fail(400,`کلید پاسخ سؤال ${i+1} معتبر نیست`);
        return {...q,answer};
      });
    } else if(descriptive)qs=raw.map((q,i)=>{const text=clampStr(q?.text,1000);if(!text)fail(400,`متن سؤال ${i+1} خالی است`);return {text,subject:clampStr(q.subject,40)||subject};});
    else {
      qs=parseQuestions(raw,desiredKind==='online').map((q,i)=>{
        const src=raw[i],original=oldQuestions[i];
        // Existing question images can be retained, but never reference arbitrary other users' uploads.
        if(q.image&&!oldQuestions.some(old=>old.image===q.image))fail(400,'تصویر سؤال باید از تصاویر موجود خود آزمون باشد');
        if(desiredKind==='pdf')return {...q,text:clampStr(src.text,1000)||`سؤال ${i+1} مطابق دفترچهٔ پیوست`,options:['گزینه ۱','گزینه ۲','گزینه ۳','گزینه ۴']};
        if(desiredKind==='paper'&&original&&src.text===original.text&&same(src.options,original.options))return {...q,...(original.text?{text:original.text}:{}),...(original.options?{options:original.options}:{})};
        return q;
      });
    }
  }
  if(has('sections')){
    if(b.sections===null){qs=qs.map(({coefficient,...q})=>({...q,subject:subject||q.subject}));}
    else{if(descriptive)fail(400,'آزمون تشریحی ضریب چنددرس ندارد');qs=assignExamSections(qs,b.sections);subject='جامع';}
  } else if(!info.locked&&has('questions')&&oldQuestions.some(q=>q.coefficient!=null)&&!descriptive){
    if(qs.length!==oldQuestions.length)fail(400,'بازه درس‌های آزمون جامع را دوباره تعیین کنید');
    qs=qs.map((q,i)=>({...q,subject:oldQuestions[i].subject,coefficient:oldQuestions[i].coefficient}));
  }
  const comprehensive=qs.some(q=>q.coefficient!=null);
  if(comprehensive)subject='جامع';
  if(has('subject')&&!comprehensive&&subject!==e.subject)qs=qs.map(q=>({...q,subject}));
  const shuffle=has('shuffle_questions')||desiredKind!==info.kind||has('sections')?kind==='online'&&!descriptive&&desiredKind!=='pdf'&&!comprehensive?bit('shuffle_questions',e.shuffle_questions):0:Number(e.shuffle_questions||0);
  const oldFiles=filesOf(e);
  let files=oldFiles;
  if(has('attachments')){
    if(!Array.isArray(b.attachments)||b.attachments.length>8)fail(400,'حداکثر هشت فایل مجاز است');
    files=b.attachments.map(item=>{
      if(Number.isInteger(item?.existing_index)&&oldFiles[item.existing_index])return oldFiles[item.existing_index];
      if(typeof item?.upload_id==='string')return resolveExamAttachments(user,[item.upload_id])[0];
      fail(400,'پیوست معتبر نیست');
    });
  }
  if(desiredKind==='pdf'&&!files.length)fail(400,'دفترچه PDF را انتخاب کنید');
  const structureChanged=desiredKind!==info.kind||classId!==e.class_id||targets!==e.makeup_students||shuffle!==Number(e.shuffle_questions||0)||qs.length!==oldQuestions.length||qs.some((q,i)=>!same(structural(q),structural(oldQuestions[i])))||!same(files,oldFiles);
  if(info.locked&&structureChanged)fail(409,'پس از شروع یا ثبت پاسخ، نوع، کلاس، فایل، ترتیب و متن سؤال‌ها قابل تغییر نیستند');
  // Changing scoring never silently changes earlier reports.
  const scoringChanged=negative!==Number(e.negative_marking||0)||qs.some((q,i)=>q.answer!==oldQuestions[i]?.answer||q.subject!==oldQuestions[i]?.subject||Number(q.coefficient||1)!==Number(oldQuestions[i]?.coefficient||1))||qs.length!==oldQuestions.length;
  if(info.active&&(duration!==Number(e.duration_min)||starts!==e.starts_at||resume!==Number(e.resume_allowed??1)||single!==Number(e.single_attempt||0)||late!==Number(e.late_entry_min||0)||scoringChanged))fail(409,'دانش‌آموزی در حال آزمون است؛ تنظیمات زمان‌سنج و تصحیح را پس از پایان آزمون تغییر دهید');
  if(info.results&&scoringChanged&&(descriptive||!b.confirm_regrade))fail(409,descriptive?'نتایج تشریحی با کلید قابل تغییر نیستند':'برای تغییر کلید یا ضریب، تصحیح مجدد کارنامه‌ها را تأیید کنید');
  const rows=info.results&&scoringChanged?all('SELECT * FROM exam_results WHERE exam_id=?',e.id):[];
  tx(()=>{
    run(`UPDATE exams SET title=?,kind=?,subject=?,grade=?,class_id=?,duration_min=?,starts_at=?,deadline=?,pdf_path=?,pdf_paths=?,shuffle_questions=?,questions=?,negative_marking=?,single_attempt=?,resume_allowed=?,late_entry_min=?,descriptive=?,report_mode=?,makeup_students=? WHERE id=?`,
      title,kind,subject,grade,classId,duration,starts,deadline,files[0]?.path||null,same(files,oldFiles)?e.pdf_paths:JSON.stringify(files),shuffle,same(qs,oldQuestions)?e.questions:JSON.stringify(qs),negative,single,resume,late,descriptive,report,targets,e.id);
    const deadlineExtended = deadline && (!e.deadline || Date.parse(deadline) > Date.parse(e.deadline)) && Date.parse(deadline) > Date.now();
    const durationExtended = duration > Number(e.duration_min || 0);
    if (deadlineExtended || durationExtended) {
      run(`DELETE FROM exam_attempts
        WHERE exam_id=?
          AND student_id NOT IN (SELECT student_id FROM exam_results WHERE exam_id=?)
          AND student_id NOT IN (SELECT student_id FROM exam_text_answers WHERE exam_id=?)
          AND (strftime('%s','now') - strftime('%s', replace(substr(started_at,1,19),'T',' '))) > ?`,
        e.id, e.id, e.id, Number(e.duration_min || 0) * 60);
    }
    if(rows.length)regrade({...e,title},qs,negative,rows);
  });
  return {ok:true,id:e.id,regraded:rows.length};
}
