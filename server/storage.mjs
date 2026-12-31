import {protocolVersion,newerProtocol} from './versions.mjs';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,chmodSync,openSync,closeSync,unlinkSync,statSync,readdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {homedir} from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {listBookmarks} from './bookmarks.mjs';
import {newProfile,demoProfile,profileSchema,dayKey} from './domain.mjs';
const managed=process.env.READING_AUTH_MODE==='workbuddy';
const skillMode=process.env.READING_AUTH_MODE==='skill';
const directExpert=process.env.READING_AUTH_MODE==='expert-direct';
const offlineSkill=process.env.READING_AUTH_MODE==='offline-skill';
function platformBase(kind){if(process.platform==='win32')return kind==='data'?(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local')):(process.env.APPDATA||join(homedir(),'AppData','Roaming'));if(process.platform==='darwin')return join(homedir(),'Library','Application Support');return kind==='data'?(process.env.XDG_DATA_HOME||join(homedir(),'.local','share')):(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'));}
// Skill 模式默认使用用户级平台数据目录，避免随工作目录散落；测试用 READING_DATA_DIR / READING_CONFIG_DIR 覆盖。
const dataDirDefault=skillMode||offlineSkill||directExpert?join(platformBase('data'),'ReadingBuddy'):'./data';
export const dataDir=resolve(process.env.READING_DATA_DIR||dataDirDefault);
mkdirSync(dataDir,{recursive:true,mode:0o700});
export function writePrivate(file,text){const tmp=file+'.'+randomBytes(5).toString('hex')+'.tmp';try{writeFileSync(tmp,text,{mode:0o600});renameSync(tmp,file);chmodSync(file,0o600);return file;}catch(err){rmSync(tmp,{force:true});throw err;}}
export function writeJson(file,value){writePrivate(file,JSON.stringify(value));}
const keyPattern=/^wrk-[A-Za-z0-9_-]{8,}$/;
export const configDir=resolve(process.env.READING_CONFIG_DIR||join(platformBase('config'),'ReadingBuddy'));
export const credentialPath=()=>join(configDir,'credentials.json');
function storedKey(){try{const raw=JSON.parse(readFileSync(credentialPath(),'utf8'));return typeof raw.key==='string'&&keyPattern.test(raw.key)?raw.key:'';}catch{return '';}}
let saved=null;if(!managed&&!skillMode&&!offlineSkill&&!directExpert)try{saved=JSON.parse(readFileSync(join(dataDir,'connection.json'),'utf8'));}catch{}
const fingerprint=key=>createHash('sha256').update(key).digest('hex').slice(0,20);
const expertKey=()=>keyPattern.test(process.env.READING_BUDDY_WR_TOKEN||'')?process.env.READING_BUDDY_WR_TOKEN:'';
const selectedCache=offlineSkill&&process.argv[2]==='--weread-cache';
const cacheId=!selectedCache?null:expertKey()?fingerprint(expertKey()):
  /^[0-9a-f]{20}$/.test(process.env.READING_BUDDY_CACHE_ID||'')?process.env.READING_BUDDY_CACHE_ID:null;
let key=directExpert?expertKey():managed?(process.env.WEREAD_API_KEY||''):(skillMode||offlineSkill?'':(saved?.disabled?'':saved?.key||process.env.WEREAD_API_KEY||''));
// Skill 模式：优先环境变量，其次本机私有凭证文件（0600，绝不随备份/报告导出）。
export const getKey=()=>skillMode?(process.env.WEREAD_API_KEY||storedKey()):key;
export function setKey(value,persist=false){if(skillMode)throw Error('Skill 模式请使用「auth import」管理授权。');if(managed)throw Error('请在 WorkBuddy 连接器中管理授权。');key=value;if(persist)writeJson(join(dataDir,'connection.json'),{key:value});}
export function disconnect(){if(skillMode)throw Error('Skill 模式请使用「auth revoke」断开授权。');if(managed)throw Error('请在 WorkBuddy 连接器中断开授权。');key='';writeJson(join(dataDir,'connection.json'),{key:'',disabled:true});}
export function importCredential(file){const raw=readFileSync(file,'utf8').trim();if(!keyPattern.test(raw))throw Object.assign(new Error('凭证格式不正确：应为 wrk- 开头的微信读书 API Key。'),{status:400});mkdirSync(configDir,{recursive:true,mode:0o700});writeJson(credentialPath(),{key:raw,importedAt:new Date().toISOString()});chmodSync(credentialPath(),0o600);}
export function revokeCredential(){try{unlinkSync(credentialPath());}catch(e){if(e.code!=='ENOENT')throw e;}}
// 凭证文件存在但无法解析/格式不对时给出明确提示（绝不回显内容）；文件正常或不存在时返回 null。
export function credentialProblem(){if(!existsSync(credentialPath()))return null;let parsed;try{parsed=JSON.parse(readFileSync(credentialPath(),'utf8'));}catch{return '本机凭证文件无法读取或已损坏（内容不会显示）；请重新执行 auth import <文件> 导入凭证。';}
  return typeof parsed?.key==='string'&&keyPattern.test(parsed.key)?null:'本机凭证文件格式不正确（内容不会显示）；请重新执行 auth import <文件> 导入凭证。';}
// getKey 只读取一次，避免两次读取之间凭证被更换导致不一致。
export function credentialInfo(){const key=getKey();const fromEnv=!!process.env.WEREAD_API_KEY;const storeExists=existsSync(credentialPath());return {configured:!!key,source:fromEnv?'环境变量 WEREAD_API_KEY':storeExists?'本机凭证文件':'未配置',storePath:credentialPath(),storeExists,storeProblem:credentialProblem(),account:key?fingerprint(key):null};}
export const accountId=()=>{const key=getKey();return key?fingerprint(key):cacheId||'unconnected';};
function filename(mode){return join(dataDir,mode==='demo'?'demo.json':`profile-${accountId()}.json`);}
export const profileFile=mode=>filename(mode);
function clearStaleLock(lock,staleMs=10000){
 let info;try{info=statSync(lock);}catch{return false;}
 let stale=false;
 try{
  const raw=readFileSync(lock,'utf8');
  if(!raw.trim()){stale=Date.now()-info.mtimeMs>staleMs;}
  else{
   const owner=JSON.parse(raw);
   if(Number.isInteger(owner.pid)&&owner.pid>0){try{process.kill(owner.pid,0);}catch(err){if(err.code==='ESRCH')stale=true;}}
   else stale=Date.now()-info.mtimeMs>staleMs;
  }
 }catch{stale=Date.now()-info.mtimeMs>staleMs;}
 if(!stale)return false;
 try{const latest=statSync(lock);if(latest.ino!==info.ino||latest.mtimeMs!==info.mtimeMs)return false;unlinkSync(lock);return true;}
 catch(err){return err.code==='ENOENT';}
}
function releaseLock(fd,lock){
 try{closeSync(fd);}catch{}
 try{unlinkSync(lock);}catch(err){if(err.code!=='ENOENT')throw err;}
}
function openLock(path,owner){
 const fd=openSync(path,'wx',0o600);
 try{writeFileSync(fd,JSON.stringify(owner));return fd;}
 catch(err){releaseLock(fd,path);throw err;}
}
export function locked(path,fn){const lock=path+'.lock',deadline=Date.now()+2500;let fd;
 while(fd===undefined){try{fd=openLock(lock,{pid:process.pid});}catch(e){if(e.code!=='EEXIST')throw e;
  if(clearStaleLock(lock))continue;
  if(Date.now()>deadline)throw Error('阅读数据正在保存，请稍后重试。');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);
 }}
 try{return fn();}finally{releaseLock(fd,lock);}
}
function load(path,mode){let p;if(existsSync(path))p=profileSchema.parse(JSON.parse(readFileSync(path,'utf8')));else{p=mode==='demo'?demoProfile():newProfile();writeJson(path,p);}
 if(mode==='demo'&&p.snapshot?.weekly?.end!==dayKey(new Date(),p.settings.timeZone)){p.snapshot=demoProfile(p.settings.timeZone).snapshot;writeJson(path,p);}return p;
}
export function readProfile(mode='live'){const path=filename(mode);return locked(path,()=>load(path,mode));}
export function saveProfile(mode,profile){const path=filename(mode);return locked(path,()=>{const p=profileSchema.parse(profile);writeJson(path,p);return p;});}
export function updateProfile(mode,fn){const path=filename(mode);return locked(path,()=>{const p=load(path,mode);fn(p);const parsed=profileSchema.parse(p);writeJson(path,parsed);return parsed;});}

// Network operations hold a separate account lease across awaits; JSON write locks stay short.
export function acquireSyncLease(identity=accountId()) {
 return acquireLease(join(dataDir,`profile-${identity}.sync.lock`),'本账户已有同步任务，请等待完成后重试。');
}
function acquireLease(path,busy) {
 let fd;
 for(let attempt=0;attempt<2;attempt++){
  try{fd=openLock(path,{pid:process.pid,startedAt:new Date().toISOString()});break;}
  catch(e){if(e.code!=='EEXIST')throw e;
   if(clearStaleLock(path))continue;
   throw Object.assign(Error(busy),{status:409});
  }
 }
 if(fd===undefined)throw Object.assign(Error('同步任务暂时无法启动，请稍后重试。'),{status:409});
 let released=false;return ()=>{if(released)return;released=true;releaseLock(fd,path);};
}
const requestStatePath=identity=>join(dataDir,`request-state-${identity}.json`);
// Separate from the sync lease: search, connection checks and protocol retries also use it.
// Hold through response classification so a second process cannot race a 429.
export function acquireGatewayLease(identity){
 return acquireLease(requestStatePath(identity)+'.lock','本账户已有微信读书请求，已停止重复操作，请使用本机记录。');
}
// Optional fields preserve pre-2.4 cooldown files. Never drop an unreadable lock.
const validStamp=t=>Number.isSafeInteger(t)&&t>=0&&t<=8.64e15;
export function requestState(identity=accountId()){
 try{
  const raw=JSON.parse(readFileSync(requestStatePath(identity),'utf8'));
  const {retryAfter,starts=[],restricted=false,recoveryUntil=0,failures=0,tasks=[]}=raw;
  if(validStamp(retryAfter)&&Array.isArray(starts)&&starts.every((t,i)=>validStamp(t)&&(!i||t>=starts[i-1]))&&
     typeof restricted==='boolean'&&validStamp(recoveryUntil)&&Number.isInteger(failures)&&failures>=0&&failures<=2&&
     Array.isArray(tasks)&&tasks.every(t=>typeof t.id==='string'&&/^[a-f0-9]{32}$/.test(t.id)&&validStamp(t.at)))
    return {retryAfter,starts,restricted,recoveryUntil,failures,tasks};
 }catch(e){if(e.code==='ENOENT')return {retryAfter:0,starts:[],restricted:false,recoveryUntil:0,failures:0,tasks:[]};}
 throw Object.assign(Error('本机请求保护记录不可用，已暂停联网，请使用已有快照。'),{status:503});
}
// Only the gateway lease holder writes this file. Readers see an atomic snapshot.
export function saveRequestState(identity,state){
 try{writeJson(requestStatePath(identity),state);}
 catch{throw Object.assign(Error('无法保存本机请求保护记录，已暂停联网。'),{status:503});}
}
export function retryDeadline(identity=accountId()){return requestState(identity).retryAfter;}
// 微信读书网关要求的技能版本：内置基线之外，本机可在收到 upgrade_info 后学习并记住可用版本。
// 只有当新版本真实调用成功时才保存；更换 Key 后按账户隔离，互不影响。
const skillVersionPath=identity=>join(dataDir,`skill-version-${identity}.json`);
export function learnedSkillVersion(identity=accountId()){
 try{return protocolVersion(JSON.parse(readFileSync(skillVersionPath(identity),'utf8')).version)||'';}catch{return '';}
}
export function persistLearnedSkillVersion(version,identity=accountId()){
 if(!protocolVersion(version))return;
 const path=skillVersionPath(identity);
 locked(path,()=>{
  const previous=learnedSkillVersion(identity);
  if(newerProtocol(previous,version)!==previous)writeJson(path,{version,learnedAt:new Date().toISOString()});
 });
}
export function clearLearnedSkillVersion(identity=accountId()){try{unlinkSync(skillVersionPath(identity));}catch(e){if(e.code!=='ENOENT')throw e;}}
// Only keep bounded diagnostic fields, never upstream messages, URLs or request contents.
const gatewayLogPath=identity=>join(dataDir,`gateway-log-${identity}.json`);
const GATEWAY_LOG_LIMIT=100;
const gatewayCategories=['rate_limited','auth','upgrade','server','network','api'];
function gatewayRows(identity){
 try{
  const rows=JSON.parse(readFileSync(gatewayLogPath(identity),'utf8'));
  return rows.slice(-GATEWAY_LOG_LIMIT).flatMap(row=>{
   if(!row||(!gatewayCategories.includes(row.category)&&row.category!=='sync_ok')||
      typeof row.ts!=='string'||!Number.isFinite(Date.parse(row.ts)))return [];
   const safe={category:row.category,ts:new Date(row.ts).toISOString()};
   if(row.category==='upgrade')Object.assign(safe,upgradeFields(row));
   return [safe];
  });
 }catch{return [];}
}
function upgradeFields(info){
 return {appliedVersion:protocolVersion(info?.appliedVersion),latestVersion:protocolVersion(info?.latestVersion)};
}
function appendGatewayRow(identity,row){
 const path=gatewayLogPath(identity);
 try{locked(path,()=>{
  const rows=gatewayRows(identity);
  if(row.category==='sync_ok'&&(!rows.length||rows.at(-1).category==='sync_ok'))return;
  rows.push({...row,ts:new Date().toISOString()});
  writeJson(path,rows.slice(-GATEWAY_LOG_LIMIT));
 });}catch{} // Best effort: local diagnostics must not fail a sync.
}
export function recordGatewayFailure(category,identity=accountId(),info){
 if(gatewayCategories.includes(category))appendGatewayRow(identity,{category,...(category==='upgrade'?upgradeFields(info):{})});
}
export function recordSyncSuccess(identity){
 if(existsSync(gatewayLogPath(identity)))appendGatewayRow(identity,{category:'sync_ok'});
}
export function gatewayFailureStats(identity=accountId()){
 const events=gatewayRows(identity),rows=events.filter(row=>row.category!=='sync_ok');
 const categories={};
 for(const row of rows){const c=categories[row.category]||(categories[row.category]={count:0,lastAt:null});c.count++;if(!c.lastAt||row.ts>c.lastAt)c.lastAt=row.ts;}
 return {total:rows.length,categories,recent:rows.slice(-5),lastFailure:events.at(-1)?.category==='sync_ok'?null:rows.at(-1)??null};
}
export function profileHistory(){return readdirSync(dataDir).filter(name=>/^profile-([a-f0-9]{20}|unconnected)\.json$/.test(name)).map(name=>{
 const identity=name.slice(8,-5);try{const p=profileSchema.parse(JSON.parse(readFileSync(join(dataDir,name),'utf8')));return {account:identity,current:identity===accountId(),cards:p.cards.length,bookmarks:listBookmarks(p.bookmarkEntries).length,reflections:p.reflections.length,syncedAt:p.snapshot?.syncedAt||null};}catch{return {account:identity,current:identity===accountId(),unreadable:true};}
}).filter(row=>!row.current);}
export function historicalProfile(identity){if(!/^([a-f0-9]{20}|unconnected)$/.test(identity))throw Object.assign(Error('请选择 auth history 列出的历史账户标识。'),{status:400});const path=join(dataDir,`profile-${identity}.json`);if(!existsSync(path))throw Object.assign(Error('未找到指定历史数据。'),{status:404});try{return profileSchema.parse(JSON.parse(readFileSync(path,'utf8')));}catch{throw Object.assign(Error('历史数据文件无法读取或格式不完整，原文件未修改。'),{status:400});}}
export function hasProfileHistory(){return readdirSync(dataDir).some(name=>/^profile-([a-f0-9]{20}|unconnected)\.json$/.test(name)&&name!==`profile-${accountId()}.json`);}
export function managedDataPaths(){return [credentialPath(),profileFile('live'),profileFile('demo'),...readdirSync(dataDir).filter(name=>/^(discussion-consent-|profile-|request-state-|skill-version-|gateway-log-)/.test(name)).map(name=>join(dataDir,name))];}

// Consent is local to this installation and reading space, never part of a backup.
// Serialize pause and capture so a queued save cannot outlive a revocation.
export function withDiscussionConsent(fn){
 const path=join(dataDir,`discussion-consent-${accountId()}.json`);
 return locked(path,()=>{
  let state={enabled:false,revision:null};
  try{
   const stored=JSON.parse(readFileSync(path,'utf8'));
   if(typeof stored.enabled!=='boolean'||!(/^[a-f0-9]{32}$/).test(stored.revision))throw Error();
   state={enabled:stored.enabled,revision:stored.revision};
  }catch(e){
   if(e.code!=='ENOENT')state={enabled:false,revision:null,unreadable:true};
  }
  return fn(state,enabled=>{
   if(state.enabled===enabled&&!state.unreadable&&state.revision)return state;
   const changed={enabled,revision:randomBytes(16).toString('hex')};
   writeJson(path,changed);
   return changed;
  });
 });
}
