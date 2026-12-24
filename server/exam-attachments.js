import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA_DIR, UPLOAD_DIR } from './db.js';
import { fail, clampStr } from './util.js';
import { serveFile } from './http.js';

const CHUNK = 512 * 1024, MAX_BYTES = 50 * 1024 * 1024;
const root = () => path.join(DATA_DIR, 'exam-file-staging');
const extensions = new Set(['pdf','png','jpg','jpeg','webp','doc','docx']);
function metadata(user, id) {
  if (!/^[a-f0-9-]{36}$/.test(String(id || ''))) fail(404,'بارگذاری فایل پیدا نشد');
  let m;
  try { m=JSON.parse(fs.readFileSync(path.join(root(),id,'meta.json'),'utf8')); } catch { fail(404,'بارگذاری فایل پیدا نشد'); }
  if(m.owner!==user.id || m.center!==user.center_id) fail(403,'این فایل متعلق به شما نیست');
  if(!m.completed && Date.now()-m.created>86400000) fail(410,'مهلت بارگذاری گذشته؛ فایل را دوباره انتخاب کنید');
  return m;
}
function writeMeta(m) {
  const file=path.join(root(),m.id,'meta.json');const tmp=file+'.tmp-'+randomUUID();
  fs.writeFileSync(tmp,JSON.stringify(m),{mode:0o600});fs.renameSync(tmp,file);
}
function detectedType(m, bytes) {
  if(m.extension==='pdf' && bytes.indexOf(Buffer.from('%PDF-'))>=0) return ['pdf','application/pdf'];
  if(['jpg','jpeg'].includes(m.extension)&&bytes.subarray(0,3).equals(Buffer.from([255,216,255])))return ['jpg','image/jpeg'];
  if(m.extension==='png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return ['png','image/png'];
  if(m.extension==='webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return ['webp','image/webp'];
  if(m.extension==='doc'&&bytes.subarray(0,8).equals(Buffer.from([208,207,17,224,161,177,26,225])))return ['doc','application/msword'];
  if(m.extension==='docx'&&bytes.subarray(0,4).equals(Buffer.from([80,75,3,4])))return ['docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  fail(415,'محتوای فایل با قالب PDF، تصویر یا Word انتخاب‌شده همخوانی ندارد');
}
export function resolveExamAttachments(user, ids) {
  if(ids==null)return [];
  if(!Array.isArray(ids)||ids.length>8)fail(400,'برای هر آزمون حداکثر ۸ فایل انتخاب کنید');
  return [...new Set(ids)].map(id=>{
    const m=metadata(user,id);
    if(!m.completed || !fs.existsSync(path.join(UPLOAD_DIR,m.completed.path)))fail(400,'بارگذاری فایل هنوز کامل نشده است');
    return m.completed;
  });
}
export default function registerExamAttachments(r) {
  const staff={roles:['teacher','manager','admin','counselor']};
  r.post('/api/teacher/exam-files/init',staff,ctx=>{
    const b=ctx.body||{},name=clampStr(b.name,180),extension=path.extname(name).slice(1).toLowerCase();
    if(!extensions.has(extension))fail(415,'فایل PDF، تصویر JPG/PNG/WebP یا Word انتخاب کنید');
    if(!Number.isSafeInteger(b.size)||b.size<1||b.size>MAX_BYTES)fail(400,'فایل باید غیرخالی و حداکثر ۵۰ مگابایت باشد');
    const id=randomUUID();fs.mkdirSync(path.join(root(),id),{recursive:true,mode:0o700});
    writeMeta({id,owner:ctx.user.id,center:ctx.user.center_id,name,extension,size:b.size,created:Date.now()});
    return {id,chunk_size:CHUNK,total:Math.ceil(b.size/CHUNK)};
  });
  r.post('/api/teacher/exam-files/chunk',{...staff,rawBody:true},async ctx=>{
    const m=metadata(ctx.user,ctx.query.id),index=Number(ctx.query.index),total=Math.ceil(m.size/CHUNK);
    if(!Number.isSafeInteger(index)||index<0||index>=total)fail(400,'شماره بخش فایل معتبر نیست');
    if(m.completed)fail(409,'این فایل قبلاً کامل شده است');
    const expected=Math.min(CHUNK,m.size-index*CHUNK),parts=[];let size=0;
    try { for await(const part of ctx.req.iterator({destroyOnReturn:false})){size+=part.length;if(size>expected)fail(413,'حجم بخش فایل معتبر نیست');parts.push(part);} }
    finally { ctx.req.resume(); }
    if(size!==expected)fail(400,'بخش فایل ناقص است؛ دوباره تلاش کنید');
    const data=Buffer.concat(parts),file=path.join(root(),m.id,index+'.part');
    try{fs.writeFileSync(file,data,{flag:'wx',mode:0o600});}
    catch(e){if(e.code!=='EEXIST')throw e;if(!fs.readFileSync(file).equals(data))fail(409,'این بخش با فایل قبلی متفاوت است');}
    return {ok:true,index};
  });
  r.post('/api/teacher/exam-files/complete',staff,ctx=>{
    const m=metadata(ctx.user,ctx.body?.id);
    if(!m.completed){
      const count=Math.ceil(m.size/CHUNK);
      for(let i=0;i<count;i++){
        const f=path.join(root(),m.id,i+'.part');
        if(!fs.existsSync(f)||fs.statSync(f).size!==Math.min(CHUNK,m.size-i*CHUNK))fail(400,'بارگذاری کامل نشده است');
      }
      const [extension,type]=detectedType(m,fs.readFileSync(path.join(root(),m.id,'0.part')).subarray(0,1024));
      const name=randomUUID()+'.'+extension,dest=path.join(UPLOAD_DIR,name);let fd;
      try{
        fd=fs.openSync(dest,'wx',0o644);
        for(let i=0;i<count;i++){const data=fs.readFileSync(path.join(root(),m.id,i+'.part'));let at=0;while(at<data.length)at+=fs.writeSync(fd,data,at);}
        fs.closeSync(fd);fd=undefined;
        m.completed={path:name,name:m.name,type,size:m.size};writeMeta(m);
        for(let i=0;i<count;i++)fs.unlinkSync(path.join(root(),m.id,i+'.part'));
      }catch(e){if(fd!==undefined)fs.closeSync(fd);if(!m.completed&&fs.existsSync(dest))fs.unlinkSync(dest);throw e;}
    }
    return {id:m.id,...m.completed,url:'/api/teacher/exam-files/'+m.id};
  });
  r.get('/api/teacher/exam-files/:id',staff,async ctx=>{
    const m=metadata(ctx.user,ctx.params.id);if(!m.completed)fail(404,'فایل هنوز آماده نشده است');
    ctx.handled=true;await serveFile(ctx.req,ctx.res,path.join(UPLOAD_DIR,m.completed.path),{priv:true,sandbox:true});
  });
}
