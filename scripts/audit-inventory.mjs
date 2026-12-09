// Static inventory is evidence of surface discovery, not a claim of manual review.
import fs from 'node:fs';
import path from 'node:path';
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name).replaceAll('\\','/')]);
const files=['server','public/js','public/css','scripts','deploy'].flatMap(walk);
const inventory=files.map(file=>({file,bytes:fs.statSync(file).size,lines:fs.readFileSync(file,'utf8').split('\n').length}));
const routes=[];
for(const file of files.filter(f=>f.startsWith('server/routes/')&&f.endsWith('.js'))) {
  const source=fs.readFileSync(file,'utf8');
  for(const m of source.matchAll(/r\.(get|post|put|del)\('([^']+)'/g))routes.push({file,line:source.slice(0,m.index).split('\n').length,method:m[1],path:m[2]});
}
const duplicate=routes.filter((r,i)=>routes.findIndex(a=>a.method===r.method&&a.path===r.path)!==i);
const out='scratch/full-system-audit';fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(`${out}/inventory.json`,JSON.stringify({inventory,routes,duplicate},null,2));
console.log(JSON.stringify({files:files.length,routes:routes.length,duplicates:duplicate},null,2));
