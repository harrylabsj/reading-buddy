import {protocolHint,protocolVersion,newerProtocol} from './versions.mjs';
import {retainDays} from './review-period.mjs';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import {getKey,readProfile,updateProfile,accountId,acquireSyncLease,retryDeadline,persistRetryDeadline,learnedSkillVersion,persistLearnedSkillVersion,recordGatewayFailure,recordSyncSuccess} from './storage.mjs';
import {normalizePeriod,normalizeShelf,finite,safeLink,safeCover,dayKey,safeSlice} from './domain.mjs';
const gateway='https://i.weread.qq.com/api/agent/gateway';
// A protocol hint can change the wire version, not the request/response schema.
export const WEREAD_SKILL_VERSION='1.0.5';
const officialSkillUrl='https://cdn.weread.qq.com/skills/weread-skills.zip';
// Share tentative upgrades only across overlapping calls for the same account.
// After the last call finishes, only a successfully used version survives.
const negotiations=new Map();
export const activeSkillVersion=(identity=accountId())=>newerProtocol(WEREAD_SKILL_VERSION,learnedSkillVersion(identity));
let active=0,queue=[],syncJob=null;
const CACHE_AGE=15*60*1000;
// 请求节奏（最小间隔）：把突发请求摊平，降低触发 429 的概率；测试可用 READING_GATEWAY_PACE_MS=0 关闭。
const PACE_MS=Math.max(0,Number.isFinite(Number(process.env.READING_GATEWAY_PACE_MS))?Number(process.env.READING_GATEWAY_PACE_MS):350);
let startGate=Promise.resolve(),nextStart=0;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const idleStatus={running:false,stage:'',error:null,errorStatus:null,startedAt:null,skipped:false};
export const syncStatus={...idleStatus};
let syncOwner;
export function currentSyncStatus(mode){
 return {...(mode==='live'&&syncOwner===accountId()?syncStatus:idleStatus)};
}
export class ReaderError extends Error {constructor(message,status=400){super(message);this.status=status;}}
async function slot(){
 if(active>=3)await new Promise(resolve=>queue.push(resolve));else active++;
}
// Serialize only request starts, not response waits. Re-check the monotonic
// deadline after each timer, including when several queued requests wake up.
async function startRequest(send){
 if(!PACE_MS)return send();
 const previous=startGate;
 let unlock;
 startGate=new Promise(resolve=>{unlock=resolve;});
 await previous;
 try{
  let wait;
  while((wait=nextStart-performance.now())>0)await sleep(Math.ceil(wait));
  const response=send();
  nextStart=performance.now()+PACE_MS;
  return response;
 }finally{unlock();}
}
function release(){const next=queue.shift();if(next)next();else active--;}
function fresh(stamp,maxAge=CACHE_AGE){const age=Date.now()-Date.parse(stamp||'');return Number.isFinite(age)&&age>=0&&age<maxAge;}
export async function gatewayCall(apiName,params={},credential=getKey()){
 if(!credential)throw new ReaderError('请先配置微信读书授权。',401);
 const identity=createHash('sha256').update(credential).digest('hex').slice(0,20);
 const session=negotiations.get(identity)??{version:activeSkillVersion(identity),calls:0};
 negotiations.set(identity,session);
 session.calls++;
 try{return await request(apiName,params,credential,identity,session);}
 finally{if(--session.calls===0)negotiations.delete(identity);}
}
async function request(apiName,params,credential,identity,session){
 const checkBackoff=()=>{const deadline=retryDeadline(identity);if(Date.now()<deadline)throw Object.assign(new ReaderError('微信读书请求较多，请在 retryAt 之后重试；本机历史数据仍可使用。',429),{retryAt:new Date(deadline).toISOString()});};
 checkBackoff();
 let adapted=false; // 本次调用链里是否自动切换过 skill_version；成功后要持久化。
 for(let attempt=0;attempt<3;attempt++){
  let retryDelay=null;
  await slot();
  try{
   let sentVersion;
   const res=await startRequest(()=>{
    checkBackoff();
    sentVersion=session.version; // Capture after pacing, immediately before sending.
    return fetch(gateway,{method:'POST',headers:{Authorization:`Bearer ${credential}`,'Content-Type':'application/json'},body:JSON.stringify({...params,api_name:apiName,skill_version:sentVersion}),signal:AbortSignal.timeout(15000)});
   });
   if(res.status===429){
    const raw=res.headers?.get?.('retry-after')?.trim();const seconds=raw?Number(raw):NaN;const parsed=raw?Date.parse(raw):NaN;
    const waitMs=Number.isFinite(seconds)&&seconds>=0?seconds*1000:Number.isFinite(parsed)?parsed-Date.now():NaN;
    // 服务器给出短暂限流窗口（≤5s）且还有重试机会时，释放并发槽位后退避重试；否则保留跨进程退回语义。
    if(Number.isFinite(waitMs)&&waitMs<=5000&&attempt<2){retryDelay=Math.max(1000,waitMs)+Math.random()*500;continue;}
    const deadline=Date.now()+Math.max(1000,Math.min(Number.isFinite(waitMs)?waitMs:60000,3600000));persistRetryDeadline(deadline,identity);
    recordGatewayFailure('rate_limited',identity);
    throw Object.assign(new ReaderError('微信读书请求较多，请在 retryAt 之后重试；本机历史数据仍可使用。',429),{retryAt:new Date(deadline).toISOString()});
   }
   if(res.status===401||res.status===403){recordGatewayFailure('auth',identity);throw new ReaderError(process.env.READING_AUTH_MODE==='workbuddy'
    ?'微信读书授权失效，请在 WorkBuddy 连接器设置中重新连接。'
    :'微信读书授权失效，请重新配置授权。',401);}
   if(!res.ok){
    if(res.status>=500&&attempt<2){retryDelay=400*2**attempt+Math.random()*250;continue;}
    recordGatewayFailure('server',identity);throw new ReaderError(`微信读书服务暂不可用（${res.status}），已保留历史记录。`,502);
   }
   const d=await res.json();
   if(!d || typeof d!=='object' || Array.isArray(d))
    throw Object.assign(new ReaderError('微信读书响应格式不完整，历史快照已保留。',502),{invalidResponse:true});
   if(d.upgrade_info){
    const latest=protocolVersion(d.upgrade_info.latest_version);
    const next=newerProtocol(session.version,latest);
    // Compare with this request's actual wire version, not another caller's retry.
    if(next!==sentVersion && attempt<2){
      session.version=next;
      adapted=true;
      continue;
    }
    const upgradeInfo={currentVersion:WEREAD_SKILL_VERSION,latestVersion:latest,officialSkillUrl,appliedVersion:sentVersion};
    recordGatewayFailure('upgrade',identity,upgradeInfo);
    const reason=latest?`网关提示 ${latest}`:'网关未提供有效的新版本号';
    const retry=adapted?'已尝试自动适配，仍被拒绝':'未能自动适配';
    throw Object.assign(new ReaderError(`微信读书网关协议不兼容，已暂停操作（内置 ${WEREAD_SKILL_VERSION}，本次请求 ${sentVersion}，${reason}）。${retry}。${protocolHint(process.env.READING_AUTH_MODE)}`,409),{upgradeInfo});
   }
   if(d.errcode){recordGatewayFailure('api',identity);throw new ReaderError(`微信读书未能完成请求（错误码 ${Number(d.errcode)||'未知'}）。`,502);}
   if(sentVersion!==WEREAD_SKILL_VERSION && learnedSkillVersion(identity)!==sentVersion)
     persistLearnedSkillVersion(sentVersion,identity);
   return d;
  }catch(e){
   if(e instanceof ReaderError)throw e;
   if(attempt>=2){recordGatewayFailure('network',identity);throw new ReaderError('暂时无法连接微信读书，已保留上次成功数据。',502);}
   retryDelay=400*2**attempt+Math.random()*250;
  }
  finally{release();}
  if(retryDelay!==null)await sleep(retryDelay);
 }
 recordGatewayFailure('network',identity);
 throw new ReaderError('暂时无法连接微信读书，已保留上次成功数据。',502);
}
function noteDate(stamp,zone){try{return stamp?dayKey(new Date(Number(stamp)*1000),zone):'';}catch{return '';}}
async function withLease(held,identity,fn){const unlock=held?null:acquireSyncLease(identity);try{return await fn();}finally{unlock?.();}}
export async function fetchBookNotes(bookId,{force=true,restart=false,leaseHeld=false}={}){
 const identity=accountId(),credential=getKey();
 return withLease(leaseHeld,identity,async()=>{
  const p=readProfile(),book=p.snapshot?.books.find(b=>b.id===bookId);if(!book)throw new ReaderError('没有找到这本书。',404);
  if(!force&&book.notesSync?.complete&&fresh(book.notesFetchedAt))return {count:p.snapshot.notes.filter(n=>n.bookId===bookId).length,complete:true,cached:true};
  const previous=book.notesSync;
  const resume=!restart&&previous?.complete===false&&previous.cursor!==null&&previous.cursor!==undefined;
  const firstParams={bookid:bookId,count:100,...(resume?{synckey:previous.cursor}:{})};
  const [highlights,reviews]=await Promise.all([gatewayCall('/book/bookmarklist',{bookId},credential),gatewayCall('/review/list/mine',firstParams,credential)]);
  if(!Array.isArray(highlights.updated)||!Array.isArray(reviews.reviews))throw new ReaderError('笔记接口返回格式不完整，历史缓存已保留。',502);
  const all=[...(reviews.reviews||[])];let cursor=reviews.synckey,more=!!reviews.hasMore,pages=1,reason=null;
  while(more&&pages<50){
   if(cursor===undefined||cursor===null){reason='missing-cursor';break;}
   const next=await gatewayCall('/review/list/mine',{bookid:bookId,count:100,synckey:cursor},credential);
   if(!Array.isArray(next.reviews))throw new ReaderError('笔记分页返回格式不完整，历史缓存已保留。',502);
   all.push(...(next.reviews||[]));more=!!next.hasMore;pages++;
   if(more&&next.synckey===cursor){reason='cursor-stalled';break;}
   cursor=next.synckey;
  }
  if(more&&!reason)reason='page-limit';
  const chapters=new Map((highlights.chapters||[]).filter(c=>c&&typeof c==='object').map(c=>[String(c.chapterUid),safeSlice(c.title||'',1000)]));
  const highlightsRows=(highlights.updated||[]).filter(n=>n&&typeof n==='object'&&n.bookmarkId!=null&&n.markText).map(n=>({id:safeSlice('h-'+n.bookmarkId,200),bookId,title:safeSlice(book.title,1000),chapter:chapters.get(String(n.chapterUid))||'',quote:safeSlice(n.markText,50000),thought:'',date:noteDate(n.createTime,p.settings.timeZone),...(Number.isInteger(n.chapterUid)&&n.chapterUid>=0?{chapterUid:n.chapterUid}:{}),...(typeof n.range==='string'?{range:safeSlice(n.range,80)}:{}),type:'highlight',deepLink:safeLink(n.deepLink)}));
  const thoughts=[];for(const row of all){const n=row&&typeof row==='object'?(row.review||row):null;if(!n||typeof n!=='object'||n.reviewId==null||!n.content)continue;thoughts.push({id:safeSlice('t-'+n.reviewId,200),bookId,title:safeSlice(book.title,1000),chapter:safeSlice(n.chapterName||chapters.get(String(n.chapterUid))||'',1000),quote:safeSlice(n.abstract||'',50000),thought:safeSlice(n.content,50000),date:noteDate(n.createTime,p.settings.timeZone),...(Number.isInteger(n.chapterUid)&&n.chapterUid>=0?{chapterUid:n.chapterUid}:{}),...(typeof n.range==='string'?{range:safeSlice(n.range,80)}:{}),type:'thought',deepLink:safeLink(n.deepLink)});}
  const receivedIds=[...new Set([...(resume?previous.reviewIds:[]),...thoughts.map(n=>n.id)])];
  const receivedSet=new Set(receivedIds);
  if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
  const now=new Date().toISOString();
  updateProfile('live',q=>{
   const current=q.snapshot?.books.find(b=>b.id===bookId);if(!current)throw new ReaderError('书架已更新，请重新选择书籍。',409);
   const prior=q.snapshot.notes.filter(n=>n.bookId===bookId);
   // Partial pages merge into the old cache. Only a completed pass reconciles removed rows.
   const retained=more?prior:resume?prior.filter(n=>n.type==='thought'&&receivedSet.has(n.id)):[];
   const merged=new Map([...retained,...highlightsRows,...thoughts].map(n=>[n.id,n]));
   q.snapshot.notes=[...q.snapshot.notes.filter(n=>n.bookId!==bookId),...merged.values()].sort((a,b)=>b.date.localeCompare(a.date));
   current.notesFetchedAt=now;
   current.notesSync={complete:!more,cursor:more&&(typeof cursor==='string'||typeof cursor==='number')?cursor:null,reviewIds:more?receivedIds:[],lastCompleteAt:more?(previous?.lastCompleteAt||null):now,reason};
   const warning=`书籍 ${bookId} 的笔记尚未完整载入，历史缓存已保留；可按书继续刷新。`;
   q.snapshot.warnings=q.snapshot.warnings.filter(w=>!w.startsWith(`书籍 ${bookId} 的笔记尚未完整载入`));
   if(more)q.snapshot.warnings=[...new Set([...q.snapshot.warnings,warning])].slice(-30);
  });
  return {count:readProfile().snapshot.notes.filter(n=>n.bookId===bookId).length,complete:!more,reason,pages,resumed:!!resume};
 });
}
export async function refreshBook(bookId,{force=false,leaseHeld=false}={}){
 const identity=accountId(),credential=getKey();
 return withLease(leaseHeld,identity,async()=>{
  const existing=readProfile().snapshot?.books.find(b=>b.id===bookId);if(!existing)throw new ReaderError('没有找到这本书。',404);
  if(!force&&fresh(existing.detailFetchedAt))return {cached:true};
  const [info,progress]=await Promise.all([gatewayCall('/book/info',{bookId},credential),gatewayCall('/book/getprogress',{bookId},credential)]);
  if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
  updateProfile('live',p=>{const b=p.snapshot?.books.find(b=>b.id===bookId);if(!b)return;const bp=progress.book||{};
   b.cover=safeCover(info.cover)||b.cover;b.deepLink=safeLink(info.deepLink)||b.deepLink;b.progress=finite(bp.progress);b.rating=finite(info.newRating);b.done=b.done||b.progress===100;b.detailFetchedAt=new Date().toISOString();
   if(b.progress===100&&bp.finishTime)b.finishDate=noteDate(bp.finishTime,p.settings.timeZone);
  });return {cached:false};
 });
}
export function syncAll({scope='basic',force=true}={}){
 if(syncJob){
  if(syncOwner!==accountId())return Promise.resolve({...idleStatus,error:'连接已更改，请稍后重新同步。',errorStatus:409,stage:'同步未完成'});
  // Once detail requests started, cache checks may already have skipped a
  // book. A forced full refresh must wait for the lease and run again.
  if(syncJob.expanding && scope==='full' && force && !syncJob.force){
   const identity=accountId();
   return syncJob.promise.then(result=>identity===accountId() ? syncAll({scope,force}) :
    {...result,error:'连接已更改，请重新同步。',errorStatus:409,stage:'同步未完成'});
  }
  // All scopes share the first four requests. Upgrade before committing them.
  if(scope==='full'){
   syncJob.force=force || (syncJob.scope==='full' && syncJob.force);
   syncJob.scope='full';
  }
  return syncJob.promise;
 }
 const job={scope,force};
 syncJob=job;
 job.promise=performSync(job);
 return job.promise;
}
// A 200 response is not evidence of an empty shelf or a zero reading period.
const count=z.number().nonnegative();
const bookId=z.union([z.string().trim().min(1).max(120),count.int()]);
const periodResponse=z.object({
 totalReadTime:count,readDays:count.optional(),readTimes:z.record(z.string(),count).optional(),
 readLongest:z.array(z.object({book:z.object({bookId}),readTime:count})).optional()
});
const shelfResponse=z.object({books:z.array(z.object({bookId})),albums:z.array(z.unknown()).optional()});
const notebookResponse=z.object({
 books:z.array(z.object({bookId,readingProgress:count.max(100).nullish()})),
 totalBookCount:count.int(),totalNoteCount:count.int()
});
const syncSchemas=[periodResponse,periodResponse,shelfResponse,notebookResponse];

async function performSync(job){
 Object.assign(syncStatus,{running:true,error:null,errorStatus:null,upgradeInfo:null,retryAt:null,skipped:false,stage:'正在同步阅读时长和书架',startedAt:new Date().toISOString()});
 const identity=accountId(),credential=getKey();let unlock;
 syncOwner=identity;
 try{
  if(!['basic','full'].includes(job.scope))throw new ReaderError('同步范围仅支持 basic 或 full。');
  unlock=acquireSyncLease(identity);
  const initial=readProfile(),zone=initial.settings.timeZone,today=dayKey(new Date(),zone);
  if(!job.force&&fresh(initial.snapshot?.syncedAt)&&initial.snapshot?.weekly?.end===today&&initial.snapshot?.monthly?.end===today&&(job.scope==='basic'||initial.snapshot.syncScope==='full')&&!initial.snapshot.warnings.length){syncStatus.skipped=true;syncStatus.stage='本机数据仍在有效期内，使用已有快照';return {...syncStatus,running:false};}
  const results=await Promise.allSettled([gatewayCall('/readdata/detail',{mode:'weekly'},credential),gatewayCall('/readdata/detail',{mode:'monthly'},credential),gatewayCall('/shelf/sync',{},credential),gatewayCall('/user/notebooks',{count:100},credential)]);
  if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
  const {scope,force}=job;
  const fatal=results.find(r=>r.status==='rejected'&&(r.reason.upgradeInfo||r.reason.invalidResponse));
  if(fatal)throw fatal.reason;
  if(results.every(r=>r.status==='rejected'))throw results[0].reason;
  const labels=['本周统计','本月统计','书架','笔记概览'];
  const [weekly,monthly,shelf,nb]=results.map((r,i)=>{
   if(r.status==='rejected')return null;
   if(!syncSchemas[i].safeParse(r.value).success)
    throw new ReaderError(`${labels[i]}接口返回格式不完整，历史快照已保留。`,502);
   return r.value;
  });
  const warnings=results.flatMap((r,i)=>r.status==='rejected'?[`${labels[i]}同步失败，保留旧记录。`]:[]);
  if(nb?.hasMore)warnings.push('笔记概览为最近100本，其余书籍可在书架中按需同步。');
  updateProfile('live',p=>{
   if(p.settings.timeZone!==zone)throw new ReaderError('时区已更改，请重新同步。',409);
   const prior=p.snapshot,books=shelf?normalizeShelf(shelf,nb?.books||[],prior?.books||[]):prior?.books||[];
   if(weekly)for(const entry of weekly.readLongest||[]){const b=books.find(b=>b.id===String(entry.book?.bookId));if(b)b.weeklySeconds=finite(entry.readTime);}
   else if(prior?.weekly?.end===today){const old=new Map(prior.books.map(b=>[b.id,b.weeklySeconds]));for(const b of books)b.weeklySeconds=old.get(b.id)??null;}
   p.snapshot={syncedAt:new Date().toISOString(),syncScope:scope,books,notes:prior?.notes||[],dailyHistory:retainDays(prior),weekly:weekly?normalizePeriod(weekly,'weekly',zone):prior?.weekly||null,monthly:monthly?normalizePeriod(monthly,'monthly',zone):prior?.monthly||null,
    totals:{notebookBooks:nb?finite(nb.totalBookCount):prior?.totals.notebookBooks??null,notes:nb?finite(nb.totalNoteCount):prior?.totals.notes??null,ebooks:shelf?(shelf.books||[]).length:prior?.totals.ebooks??null,albums:shelf?(shelf.albums||[]).length:prior?.totals.albums??null,articles:shelf?(shelf.mp&&Object.keys(shelf.mp).length?1:0):prior?.totals.articles??null},warnings:[...new Set([...warnings,...(prior?.warnings||[]).filter(w=>w.includes('历史缓存已保留'))])].slice(-30)};
   if(!books.some(b=>b.id===p.settings.primaryBookId))p.settings.primaryBookId=books.find(b=>!b.done&&b.progress>0)?.id||books.find(b=>!b.done)?.id||books[0]?.id||null;
  });
  let complete=results.every(r=>r.status==='fulfilled');
  if(scope==='full'){
   job.expanding=true;
   syncStatus.stage='正在按完整同步范围补齐详情和最近笔记';
   const p=readProfile(),ids=[...new Set([p.settings.primaryBookId,...p.snapshot.books.slice(0,11).map(b=>b.id)])].filter(Boolean);
   const detailResults=await Promise.allSettled(ids.map(id=>refreshBook(id,{force,leaseHeld:true})));
   const detailUpgrade=detailResults.find(r=>r.status==='rejected'&&r.reason.upgradeInfo);if(detailUpgrade)throw detailUpgrade.reason;
   if(detailResults.some(r=>r.status==='rejected'))updateProfile('live',p=>p.snapshot.warnings=[...new Set([...p.snapshot.warnings,'部分封面或进度未更新，可以稍后重试。'])].slice(-30));
   const noteIds=(nb?.books||[]).slice(0,2).map(b=>String(b.bookId)).filter(id=>p.snapshot.books.some(b=>b.id===id));
   const noteResults=await Promise.allSettled(noteIds.map(id=>fetchBookNotes(id,{force,leaseHeld:true})));
   complete=complete&&[...detailResults,...noteResults].every(r=>r.status==='fulfilled');
   const noteUpgrade=noteResults.find(r=>r.status==='rejected'&&r.reason.upgradeInfo);if(noteUpgrade)throw noteUpgrade.reason;
   if(noteResults.some(r=>r.status==='rejected'))updateProfile('live',p=>p.snapshot.warnings=[...new Set([...p.snapshot.warnings,'部分笔记未更新，请按书刷新。'])].slice(-30));
  }
  if(complete)recordSyncSuccess(identity);
  syncStatus.stage='同步完成';
 }catch(e){syncStatus.error=e.message;syncStatus.errorStatus=e?.status??null;syncStatus.upgradeInfo=e.upgradeInfo||null;syncStatus.retryAt=e.retryAt||null;syncStatus.stage='同步未完成';}
 finally{syncJob=null;syncStatus.running=false;unlock?.();}
 return {...syncStatus};
}
