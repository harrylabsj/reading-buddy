import { coreVersion } from './versions.mjs';
import { action, getState } from './service.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, unlinkSync } from 'node:fs';
import { resolve, join, extname, sep } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { dataDir, writeJson, locked, readProfile, getKey } from './storage.mjs';
import { dayKey } from './domain.mjs';
import { syncAll } from './weread.mjs';

const port = Number(process.env.PORT || 3788), token = randomBytes(32).toString('hex');
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const origins = new Set([...hosts].map(h=>'http://'+h));
const devPort=process.env.READING_DEV_PORT;if(devPort){origins.add('http://localhost:'+devPort);origins.add('http://127.0.0.1:'+devPort);hosts.add('localhost:'+devPort);hosts.add('127.0.0.1:'+devPort);}
const mime = { '.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon' };
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function tokenValid(value) { const a=Buffer.from(String(value||'')),b=Buffer.from(token);return a.length===b.length&&timingSafeEqual(a,b); }
async function body(req) {
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>25*1024*1024)throw fail('文件过大，请使用小于25MB的备份。',413);
    chunks.push(chunk);
  }
  // Decode once: UTF-8 code points may span multiple network chunks.
  try{return JSON.parse(size ? Buffer.concat(chunks,size).toString('utf8') : '{}');}
  catch{throw fail('内容不是有效 JSON。');}
}
function state(mode) {return {...getState(mode),csrf:token};}
const server=createServer(async(req,res)=>{
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
  const send=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  try{
    if(!hosts.has(req.headers.host))throw fail('不允许的访问地址。',403);
    if(req.headers.origin&&!origins.has(req.headers.origin))throw fail('不允许的页面来源。',403);
    const url=new URL(req.url,'http://localhost:'+port), path=url.pathname,mode=url.searchParams.get('mode')==='demo'?'demo':'live';
    if(path==='/api/state'&&req.method==='GET')return send(state(mode));
    if(path==='/api/health')return send({ok:true,name:'读书搭子',version:coreVersion});
    if(req.method==='GET'&&(path==='/api/export'||path==='/api/card-file')){
      const site=req.headers['sec-fetch-site'];
      // Older clients without Fetch Metadata must present the session token.
      if(site!==undefined?site!=='same-origin':!tokenValid(req.headers['x-reading-token']))
        throw fail('请从本机阅读工作台下载。',403);
    }
    if(path==='/api/card-file'&&req.method==='GET'){
      const card=readProfile(mode).cards.find(c=>c.id===url.searchParams.get('id'));
      if(!card)throw fail('卡片不存在。',404);
      res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':`attachment; filename="reading-card.md"; filename*=UTF-8''${encodeURIComponent(card.title+'.md')}`});
      return res.end(card.body);
    }
    if(path==='/api/export'&&req.method==='GET'){
      res.setHeader('Content-Disposition',`attachment; filename="reading-buddy-${mode}-${dayKey()}.json"`);return send(readProfile(mode));
    }
    if(path.startsWith('/api/')&&req.method!=='GET'){
      if(!tokenValid(req.headers['x-reading-token']))throw fail('页面已过期，请刷新后重试。',403);
      const input=await body(req);
      return send(await action(path,mode,input));
    }
    if(path.startsWith('/api/'))throw fail('没有这个接口。',404);
    if(req.method!=='GET')throw fail('不支持的请求。',405);
    const root=resolve('dist/client');
    let decodedPath;
    try{decodedPath=decodeURIComponent(path);}catch{throw fail('请求路径编码无效。',400);}
    let file=resolve(root,'.'+decodedPath);
    if(file!==root&&!file.startsWith(root+sep))file=join(root,'index.html');
    if(!existsSync(file)||!statSync(file).isFile())file=join(root,'index.html');
    if(!existsSync(file))throw fail('请先构建前端或使用开发预览。',503);
    res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');res.end(readFileSync(file));
  }catch(e){send({error:e instanceof z.ZodError?'数据格式不正确，请检查输入或备份文件。':e.message||'操作未完成。'},e.status||400);}
});
// Serialize registration and cleanup so an older server cannot remove its successor's token.
function registerRuntime(runtime){
 const file=join(dataDir,'runtime.json');
 locked(file,()=>writeJson(file,runtime));
 return ()=>locked(file,()=>{
  if(!existsSync(file))return;
  const current=JSON.parse(readFileSync(file,'utf8'));
  if(current.pid===runtime.pid&&current.token===runtime.token)unlinkSync(file);
 });
}
server.listen(port,'127.0.0.1',()=>{
  const cleanup=registerRuntime({url:`http://127.0.0.1:${port}`,token,pid:process.pid});
  process.once('exit',()=>{try{cleanup();}catch{console.error('本机运行信息清理失败。');}});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>process.exit(0));
  console.log(`读书搭子已启动：http://localhost:${port}`);
  if(getKey()&&!readProfile().snapshot)void syncAll();
});
