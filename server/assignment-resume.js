import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { DATA_DIR, get } from './db.js';
import { fail, clampStr } from './util.js';
const CHUNK=512*1024;
const root=()=>path.join(DATA_DIR,'assignment-upload-sessions');
const locks=new Set();
function access(ctx){
 const student=get('SELECT class_id FROM students WHERE user_id=?',ctx.user.id);
 const a=get('SELECT * FROM assignments WHERE id=? AND class_id=? AND center_id=?',Number(ctx.params.id),student?.class_id,ctx.user.center_id);
 if(!a)fail(404,'تکلیف یافت نشد');
 if(a.target_students){let ids;try{ids=JSON.parse(a.target_students);}catch{}if(!Array.isArray(ids)||!ids.includes(ctx.user.id))fail(404,'تکلیف یافت نشد');}
 return a;
}
function save(m){const p=path.join(root(),m.id,'meta.json'),tmp=p+'.'+randomUUID();fs.writeFileSync(tmp,JSON.stringify(m),{mode:0o600});fs.renameSync(tmp,p);}
function load(ctx){
 access(ctx);const id=String(ctx.query.uploadId||ctx.body?.uploadId||'');
 if(!/^[a-f0-9-]{36}$/.test(id))fail(404,'نشست ارسال پیدا نشد');
 let m;try{m=JSON.parse(fs.readFileSync(path.join(root(),id,'meta.json'),'utf8'));}catch{fail(404,'نشست ارسال پیدا نشد');}
 if(m.owner!==ctx.user.id||m.center!==ctx.user.center_id||m.assignment!==Number(ctx.params.id))fail(404,'نشست ارسال پیدا نشد');
 return m;
}
export default function registerAssignmentResume(r,submitAssignment){
 const student={roles:['student']},prefix='/api/student/assignments/:id/upload';
 r.post(prefix+'/init',student,ctx=>{
  access(ctx);const b=ctx.body||{};
  if(!Array.isArray(b.files)||!b.files.length||b.files.length>10)fail(400,'بین ۱ تا ۱۰ فایل انتخاب کنید');
  const files=b.files.map(f=>{
   if(!Number.isSafeInteger(f?.size)||f.size<1)fail(400,'فایل خالی یا نامعتبر است');
   return {name:clampStr(f.name,120)||'فایل',size:f.size,type:clampStr(f.type,150)};
  });
  const id=randomUUID();fs.mkdirSync(path.join(root(),id),{recursive:true,mode:0o700});
  save({id,owner:ctx.user.id,center:ctx.user.center_id,assignment:Number(ctx.params.id),created:Date.now(),note:clampStr(b.note,2000),files});
  return {ok:true,uploadId:id,chunkSize:CHUNK};
 });
 r.get(prefix+'/status',student,ctx=>{
  const m=load(ctx),received=m.files.map(()=>[]);
  if(!m.completed)for(const name of fs.readdirSync(path.join(root(),m.id))){const p=/^(\d+)-(\d+)\.part$/.exec(name);if(p&&received[Number(p[1])])received[Number(p[1])].push(Number(p[2]));}
  return {ok:true,chunkSize:CHUNK,files:m.files,received,completed:m.completed||null};
 });
 r.post(prefix+'/chunk',{...student,rawBody:true},async ctx=>{
  const m=load(ctx),fi=Number(ctx.query.file),index=Number(ctx.query.index);
  if(m.completed)fail(409,'این تکلیف قبلاً ثبت شده است');
  if(!Number.isInteger(fi)||!m.files[fi]||!Number.isSafeInteger(index)||index<0||index>=Math.ceil(m.files[fi].size/CHUNK))fail(400,'شماره بخش فایل معتبر نیست');
  const expected=Math.min(CHUNK,m.files[fi].size-index*CHUNK);let size=0;const parts=[];
  try{for await(const b of ctx.req.iterator({destroyOnReturn:false})){size+=b.length;if(size>expected)fail(413,'حجم بخش فایل معتبر نیست');parts.push(b);}}finally{ctx.req.resume();}
  if(size!==expected)fail(400,'بخش فایل ناقص دریافت شد');
  const data=Buffer.concat(parts),p=path.join(root(),m.id,fi+'-'+index+'.part'),tmp=p+'.'+randomUUID();
  if(fs.existsSync(p)){if(!fs.readFileSync(p).equals(data))fail(409,'بخش فایل با ارسال قبلی متفاوت است');}
  else{fs.writeFileSync(tmp,data,{mode:0o600});fs.renameSync(tmp,p);}
  return {ok:true};
 });
 r.post(prefix+'/complete',student,async ctx=>{
  const m=load(ctx);if(m.completed)return m.completed;
  if(locks.has(m.id))fail(409,'تکلیف در حال ثبت است؛ کمی صبر کنید');
  locks.add(m.id);
  try{
   for(const [fi,f] of m.files.entries())for(let i=0;i<Math.ceil(f.size/CHUNK);i++){
    const p=path.join(root(),m.id,fi+'-'+i+'.part');
    if(!fs.existsSync(p)||fs.statSync(p).size!==Math.min(CHUNK,f.size-i*CHUNK))fail(400,'ارسال همهٔ بخش‌های فایل هنوز کامل نشده است');
   }
   const metadata=Buffer.from(JSON.stringify({note:m.note,files:m.files}));
   const req=Readable.from((async function*(){yield metadata;for(const [fi,f] of m.files.entries())for(let i=0;i<Math.ceil(f.size/CHUNK);i++)yield*fs.createReadStream(path.join(root(),m.id,fi+'-'+i+'.part'));})());
   req.headers={'content-type':'application/octet-stream','x-assignment-metadata-length':String(metadata.length)};
   const result=await submitAssignment({...ctx,req},true);m.completed=result;save(m);
   for(const name of fs.readdirSync(path.join(root(),m.id)))if(/^\d+-\d+\.part$/.test(name))fs.unlinkSync(path.join(root(),m.id,name));
   return result;
  }finally{locks.delete(m.id);}
 });
}
