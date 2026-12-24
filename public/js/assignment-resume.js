import {api,post,state} from './core.js';
export async function uploadAssignmentFiles(assignmentId,note,files,onProgress=()=>{}){
 const base=`/api/student/assignments/${assignmentId}/upload`;
 const key='roshd-assignment-upload:v1:'+JSON.stringify([state.me?.user?.id,assignmentId,note,files.map(f=>[f.name,f.size,f.lastModified,f.type])]);
 let id=null;try{id=localStorage.getItem(key);}catch{}
 let status;
 if(id){try{status=await api(`${base}/status?uploadId=${id}`);}catch(e){if(/نشست ارسال پیدا نشد/.test(e.message)){id=null;}else throw e;}}
 if(status?.completed){try{localStorage.removeItem(key);}catch{}return status.completed;}
 if(!id){const r=await post(base+'/init',{note,files:files.map(f=>({name:f.name,size:f.size,type:f.type}))});id=r.uploadId;status={chunkSize:r.chunkSize,received:files.map(()=>[])};try{localStorage.setItem(key,id);}catch{}}
 const chunkSize=status.chunkSize;let done=0;
 for(const [fi,f] of files.entries())for(const i of status.received[fi]||[])done+=Math.min(chunkSize,f.size-i*chunkSize);
 onProgress(done,files.reduce((n,f)=>n+f.size,0));
 for(const [fi,f] of files.entries()){
  const received=new Set(status.received[fi]||[]);
  for(let i=0;i<Math.ceil(f.size/chunkSize);i++){
   if(received.has(i))continue;
   const part=f.slice(i*chunkSize,Math.min(f.size,(i+1)*chunkSize));
   for(let attempt=0;;attempt++){
    try{await api(`${base}/chunk?uploadId=${id}&file=${fi}&index=${i}`,{method:'POST',body:part,headers:{'Content-Type':'application/octet-stream'},onUploadProgress:e=>{if(e.lengthComputable)onProgress(done+e.loaded,files.reduce((n,f)=>n+f.size,0));}});break;}
    catch(e){if(attempt>=2||/وارد شوید|یافت نشد|پیدا نشد|قفل|مجوز|متفاوت/.test(e.message))throw e;await new Promise(r=>setTimeout(r,500*(attempt+1)));}
   }
   done+=part.size;onProgress(done,files.reduce((n,f)=>n+f.size,0));
  }
 }
 for(let attempt=0;;attempt++){
  try{const result=await post(base+'/complete',{uploadId:id});try{localStorage.removeItem(key);}catch{}return result;}
  catch(e){if(attempt>=2)throw e;await new Promise(r=>setTimeout(r,500*(attempt+1)));}
 }
}
