const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = path.resolve(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sputnik-transfer-'));
const roots = ['apps','cortana_service','cortana_rag','scripts','Sputnik шаблон html','sputnik_flutter','docs','.cursor','.agents','knowledge','plugins','Tasks'];
const skip = /(^|\/)(node_modules|flutter|build|dist|\.git|\.dart_tool|\.gradle[^/]*|__pycache__|\.pytest_cache|\.idea|memory_storage|backups|exports|data|\.playwright-mcp|voices)(\/|$)/i;
const ext = /\.(md|mdc|txt|json|yaml|yml|lock|js|cjs|mjs|ts|tsx|jsx|dart|py|sh|ps1|bat|sql|css|scss|html|xml|gradle|properties|kt|kts|java|swift|plist|h|c|cpp|csv|toml|svg)$/i;
const binary = /\.(png|ico|woff2?|ttf|wasm)$/i;
const files=[], omitted=[];
function walk(p) {
 for(const item of fs.readdirSync(p,{withFileTypes:true})) {
  const full=path.join(p,item.name), rel=path.relative(root,full).replaceAll('\\','/');
  if(skip.test(rel)|| /(^|\/)(\.env[^/]*|deploy\.env|mcp\.json|.*(?:token|credential|secret|service.account).*\.json|.*\.db.*|.*\.sqlite.*|.*\.log|.*\.tgz|.*\.zip|.*\.onnx|.*\.pem|id_ed25519)$/.test(rel)) {omitted.push(rel);continue;}
  if(item.isDirectory()) walk(full);
  else if(item.isFile() && (ext.test(rel)||binary.test(rel)||['Dockerfile','.gitignore','.metadata'].includes(item.name))) {
   if(/public\/images\/vps\/|memory-shots\/|Tasks\/references\/|Sputnik шаблон html\/Dreams.png|canvas-fonts\//.test(rel)||/scripts\/(seed|restore|import-vps)/.test(rel)) {omitted.push(rel);continue;}
   if(fs.statSync(full).size>8*1024*1024) {omitted.push(rel);continue;}
   const isBinary=binary.test(rel)&&!rel.endsWith('.svg');
   let content=fs.readFileSync(full,isBinary?undefined:'utf8');
   if(!isBinary) {
    content=content.replace(/REPLACE_WITH_SYNC_PASSWORD/g,'REPLACE_WITH_SYNC_PASSWORD');
    if(/-----BEGIN (?:OPENSSH|RSA|EC|PRIVATE).*PRIVATE KEY|\bsk-[A-Za-z0-9_-]{20,}|\b\d{8,12}:[A-Za-z0-9_-]{30,}|\bAIza[A-Za-z0-9_-]{25,}|\bgh[pousr]_[A-Za-z0-9]{20,}/.test(content)){omitted.push(rel);continue;}
   }
   files.push({path:rel,mode:'100644',type:'blob',...(isBinary?{binary:content.toString('base64')}:{content})});
  }
 }
}
for(const dir of roots) if(fs.existsSync(path.join(root,dir))) walk(path.join(root,dir));
for(const name of ['START_HERE_FOR_NEW_AGENT.md','SYNC-REPLICATION-GUIDE.md','CHANGELOG.md','skills-lock.json','sputnik_web.bat']) if(fs.existsSync(path.join(root,name))) files.push({path:name,mode:'100644',type:'blob',content:fs.readFileSync(path.join(root,name),'utf8').replaceAll('REPLACE_WITH_SYNC_PASSWORD','REPLACE_WITH_SYNC_PASSWORD')});
for(const dir of ['C-159-cross-device-live-sync','C-160-sync-editing-deletions']) {
 const p=path.join(root,'Memory/tickets',dir);
 if(fs.existsSync(p)) for(const name of fs.readdirSync(p)) if(/\.md$/.test(name)) files.push({path:`Memory/tickets/${dir}/${name}`,mode:'100644',type:'blob',content:fs.readFileSync(path.join(p,name),'utf8')});
}
files.sort((a,b)=>a.path.localeCompare(b.path));
let batches=[],batch=[],bytes=0;
for(const file of files){const n=Buffer.byteLength(JSON.stringify(file));if(bytes+n>120000&&batch.length){batches.push(batch);batch=[];bytes=0;}batch.push(file);bytes+=n;}
if(batch.length)batches.push(batch);
batches.forEach((b,i)=>fs.writeFileSync(path.join(out,`batch-${i}.json`),JSON.stringify(b)));
fs.writeFileSync(path.join(out,'omitted.json'),JSON.stringify(omitted));
console.log(JSON.stringify({out,files:files.length,batches:batches.length,binary:files.filter(f=>f.binary).map(f=>({path:f.path,bytes:f.binary.length})),omitted:omitted.length}));
