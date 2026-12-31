import {protocolHint,protocolVersion,newerProtocol} from './versions.mjs';
import {rememberNoteKeys} from './study.mjs';
import {retainDays} from './review-period.mjs';
import {z} from 'zod';
import {withGatewayLimit} from './gateway-limit.mjs';
import {createHash} from 'node:crypto';
import {getKey,readProfile,updateProfile,accountId,acquireSyncLease,learnedSkillVersion,persistLearnedSkillVersion,recordGatewayFailure,recordSyncSuccess} from './storage.mjs';
import {normalizePeriod,normalizeShelf,normalizeShelfFolders,finite,safeLink,safeCover,dayKey,safeSlice} from './domain.mjs';
const gateway='https://i.weread.qq.com/api/agent/gateway';
// A protocol hint can change the wire version, not the request/response schema.
const directExpert=typeof __READING_DIRECT_EXPERT__!=='undefined'?__READING_DIRECT_EXPERT__:process.env.READING_AUTH_MODE==='expert-direct';
export const WEREAD_SKILL_VERSION=directExpert?'1.0.7':'1.0.5';
const officialSkillUrl='https://cdn.weread.qq.com/skills/weread-skills.zip';
export const activeSkillVersion=(identity=accountId())=>newerProtocol(WEREAD_SKILL_VERSION,learnedSkillVersion(identity));
let syncJob=null;
const CACHE_AGE=15*60*1000;
const idleStatus={running:false,stage:'',error:null,errorStatus:null,startedAt:null,skipped:false};
export const syncStatus={...idleStatus};
let syncOwner;
export function currentSyncStatus(mode){
 return {...(mode==='live'&&syncOwner===accountId()?syncStatus:idleStatus)};
}
export class ReaderError extends Error {constructor(message,status=400){super(message);this.status=status;}}
function fresh(stamp,maxAge=CACHE_AGE){const age=Date.now()-Date.parse(stamp||'');return Number.isFinite(age)&&age>=0&&age<maxAge;}
// Keep the transport out of the standalone expert bundle, even with a supplied key.
export const gatewayCall=typeof __READING_OFFLINE_EXPERT__!=='undefined'&&__READING_OFFLINE_EXPERT__
 ? async()=>{throw new ReaderError('离线专家不访问微信读书，请使用本机资料。',403);}
 : onlineGatewayCall;
async function onlineGatewayCall(apiName,params={},credential=getKey(),{incremental=false}={}){
 if(!credential)throw new ReaderError('请先配置微信读书授权。',401);
 const identity=createHash('sha256').update(credential).digest('hex').slice(0,20);
 return withGatewayLimit(identity,async(reserve,checkResponse)=>{
  let sentVersion=directExpert?WEREAD_SKILL_VERSION:activeSkillVersion(identity);
  // The only automatic second attempt is a strictly newer protocol, also metered.
  for(let attempt=0;attempt<2;attempt++){
   await reserve();
   let res,d;
   try{
    res=await fetch(gateway,{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${credential}`,'Content-Type':'application/json'},body:JSON.stringify({...params,api_name:apiName,skill_version:sentVersion}),signal:AbortSignal.timeout(15000)});
   }catch{
    recordGatewayFailure('network',identity);
    throw new ReaderError('暂时无法连接微信读书，已保留上次成功数据。',502);
   }
   // Inspect the business error before HTTP fallback, including 403/429 bodies.
   let raw;
   try{
    if(typeof res.text==='function'){raw=await res.text();d=JSON.parse(raw);}
    else d=await res.json();
   }catch{d=null;}
   // Only inspect plain error text, never scan user book content for error codes.
   checkResponse(res,!res.ok&&typeof (d??raw)==='string'?{errmsg:d??raw}:d);
   if(res.status===401||Number(d?.errcode)===401){recordGatewayFailure('auth',identity);throw new ReaderError(process.env.READING_AUTH_MODE==='workbuddy'
    ?'微信读书授权失效，请在 WorkBuddy 连接器设置中重新连接。'
    :'微信读书授权失效，请重新配置授权。',401);}
   if(!res.ok){
    recordGatewayFailure('server',identity);throw new ReaderError(`微信读书服务暂不可用（${res.status}），已保留历史记录。`,502);
   }
   if(!d || typeof d!=='object' || Array.isArray(d))
    throw Object.assign(new ReaderError('微信读书响应格式不完整，历史快照已保留。',502),{invalidResponse:true});
   if(d.upgrade_info&&!directExpert){
    const latest=protocolVersion(d.upgrade_info.latest_version);
    const next=newerProtocol(sentVersion,latest);
    if(!incremental && next!==sentVersion && attempt===0){sentVersion=next;continue;}
    const upgradeInfo={currentVersion:WEREAD_SKILL_VERSION,latestVersion:latest,officialSkillUrl,appliedVersion:sentVersion};
    recordGatewayFailure('upgrade',identity,upgradeInfo);
    const reason=latest?`网关提示 ${latest}`:'网关未提供有效的新版本号';
    const retry=attempt?'已尝试自动适配，仍被拒绝':'未能自动适配';
    throw Object.assign(new ReaderError(`微信读书网关协议不兼容，已暂停操作（内置 ${WEREAD_SKILL_VERSION}，本次请求 ${sentVersion}，${reason}）。${retry}。${protocolHint(process.env.READING_AUTH_MODE)}`,409),{upgradeInfo});
   }
   if(d.errcode&&d.errcode!=='0'){recordGatewayFailure('api',identity);throw new ReaderError(`微信读书未能完成请求（错误码 ${Number(d.errcode)||'未知'}）。`,502);}
   if(directExpert){
    const schema=apiName==='/readdata/detail'?periodResponse:apiName==='/shelf/sync'?shelfResponse:apiName==='/user/notebooks'?notebookResponse:null;
    if((schema&&!schema.safeParse(d).success)||(apiName==='/book/bookmarklist'&&!Array.isArray(d.updated))||
       (apiName==='/review/list/mine'&&(!Array.isArray(d.reviews)||d.reviews.length>20)))
      throw new ReaderError('微信读书响应格式异常，保留上次成功数据。',502);
   }
   if(sentVersion!==WEREAD_SKILL_VERSION && learnedSkillVersion(identity)!==sentVersion)
     persistLearnedSkillVersion(sentVersion,identity);
   return d;
  }
 },{incremental});
}
function noteDate(stamp,zone){try{return stamp?dayKey(new Date(Number(stamp)*1000),zone):'';}catch{return '';}}
async function withLease(held,identity,fn){const unlock=held?null:acquireSyncLease(identity);try{return await fn();}finally{unlock?.();}}
// Optional standalone import: one existing book, one small page, add/update only.
// Never exposed by the expert, the report generator or scheduled sync.
export const syncIncremental = typeof __READING_OFFLINE_EXPERT__ !== 'undefined' && __READING_OFFLINE_EXPERT__
 ? undefined : async function(bookId, confirmed){
 if(process.env.READING_AUTH_MODE!=='skill'||process.env.READING_ALLOW_INCREMENTAL!=='1'||confirmed!==true)
  throw new ReaderError('增量同步默认关闭，需在独立 Skill 中单独启用并明确确认本次联网。');
 if(!getKey())throw new ReaderError('缺少授权，未联网。',401);
 return loadNotes(bookId,{incremental:true,pageLimit:1});
};
export function fetchBookNotes(bookId,{force=true,restart=false,leaseHeld=false,pageLimit=3}={}){
 return loadNotes(bookId,{force,restart,leaseHeld,pageLimit,incremental:false});
}
async function loadNotes(bookId,{force=true,restart=false,leaseHeld=false,pageLimit,incremental}){
 const identity=accountId(),credential=getKey();
 return withLease(leaseHeld,identity,async()=>{
  const p=readProfile(),book=p.snapshot?.books.find(b=>b.id===bookId);if(!book)throw new ReaderError('没有找到这本书。',404);
  const previous=book.notesSync;
  // An unchanged, freshly fetched directory can skip the body for at most one day.
  const comparable=directExpert && !!book.noteRevision && !!previous?.catalog;
  const changed=comparable && previous.catalog!==book.noteRevision;
  const unchanged=comparable && !changed && fresh(p.snapshot.syncedAt) && fresh(book.notesFetchedAt,86400000);
  if(!force&&previous?.complete&&!changed&&(fresh(book.notesFetchedAt)||unchanged))
    return {count:p.snapshot.notes.filter(n=>n.bookId===bookId).length,complete:true,cached:true,notesFetchedAt:book.notesFetchedAt};
  // A full refresh must start its own pass before reconciling deleted rows.
  const resume=(incremental||previous?.reason!=='incremental')&&!changed&&!restart&&previous?.complete===false&&previous.cursor!==null&&previous.cursor!==undefined;
  const firstParams={bookid:bookId,count:incremental||directExpert?20:100,...(resume?{synckey:previous.cursor}:{})};
  const highlights=incremental||(directExpert&&resume)?{updated:[]}:await gatewayCall('/book/bookmarklist',{bookId},credential);
  const reviews=await gatewayCall('/review/list/mine',firstParams,credential,{incremental});
  if(!Array.isArray(highlights.updated)||!Array.isArray(reviews.reviews))throw new ReaderError('笔记接口返回格式不完整，历史缓存已保留。',502);
  if((incremental||directExpert) && (reviews.reviews.length>20 || (reviews.hasMore &&
    (!['string','number'].includes(typeof reviews.synckey) || !String(reviews.synckey).trim() || (resume && String(reviews.synckey)===String(previous?.cursor))))))
   throw new ReaderError('增量响应超出范围或无法续传，历史缓存已保留。',502);
  const all=[...(reviews.reviews||[])];let cursor=reviews.synckey,more=!!reviews.hasMore,pages=1,reason=null;
  while(more&&pages<Math.min(3,pageLimit)){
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
   // Preserve navigation for pre-existing annotations before older versions disappear.
   rememberNoteKeys(q.study,prior);
   // Partial pages merge into the old cache. Only a completed pass reconciles removed rows.
   const retained=directExpert||incremental||more?prior:resume?prior.filter(n=>n.type==='thought'&&receivedSet.has(n.id)):[];
   const merged=new Map([...retained,...highlightsRows,...thoughts].map(n=>[n.id,n]));
   q.snapshot.notes=[...q.snapshot.notes.filter(n=>n.bookId!==bookId),...merged.values()].sort((a,b)=>b.date.localeCompare(a.date));
   current.notesFetchedAt=now;
   current.notesSync={...(directExpert?{catalog:book.noteRevision??null}:{}),complete:!incremental&&!more,cursor:more&&(typeof cursor==='string'||typeof cursor==='number')?cursor:null,reviewIds:more?receivedIds:[],lastCompleteAt:incremental||more?(previous?.lastCompleteAt||null):now,reason:incremental?'incremental':reason};
   const warning=`书籍 ${bookId} 的笔记尚未完整载入，历史缓存已保留；可按书继续刷新。`;
   q.snapshot.warnings=q.snapshot.warnings.filter(w=>!w.startsWith(`书籍 ${bookId} 的笔记尚未完整载入`));
   if(incremental||more)q.snapshot.warnings=[...new Set([...q.snapshot.warnings,warning])].slice(-30);
  });
  if(incremental)return {received:thoughts.length,hasMore:more,complete:false,resumed:!!resume,
   note:'仅合并指定书籍的一页个人想法，未同步书架或划线。仅更新本账户，未发送资料给专家。'};
  return {notesFetchedAt:now,count:readProfile().snapshot.notes.filter(n=>n.bookId===bookId).length,complete:!more,reason,pages,resumed:!!resume};
 });
}
export async function refreshBook(bookId,{force=false,leaseHeld=false}={}){
 const identity=accountId(),credential=getKey();
 return withLease(leaseHeld,identity,async()=>{
  const existing=readProfile().snapshot?.books.find(b=>b.id===bookId);if(!existing)throw new ReaderError('没有找到这本书。',404);
  if(!force&&fresh(existing.detailFetchedAt))return {cached:true};
  const info=await gatewayCall('/book/info',{bookId},credential);
  const progress=await gatewayCall('/book/getprogress',{bookId},credential);
  if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
  updateProfile('live',p=>{const b=p.snapshot?.books.find(b=>b.id===bookId);if(!b)return;const bp=progress.book||{};
   b.cover=safeCover(info.cover)||b.cover;b.deepLink=safeLink(info.deepLink)||b.deepLink;b.progress=finite(bp.progress);b.rating=finite(info.newRating);b.readerCount=finite(info.readingCount??info.readerCount??info.totalReadCount)??b.readerCount??null;b.done=b.done||b.progress===100;b.detailFetchedAt=new Date().toISOString();
   if(b.progress===100&&bp.finishTime)b.finishDate=noteDate(bp.finishTime,p.settings.timeZone);
  });return {cached:false};
 });
}
export function syncAll({scope='basic',force=true}={}){
 if(syncJob){
  if(syncOwner!==accountId())return Promise.resolve({...idleStatus,error:'连接已更改，请稍后重新同步。',errorStatus:409,stage:'同步未完成'});
  // Never queue a second full pass. A late forced refresh only fills cached steps.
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
 totalReadTime:count,readDays:count.optional(),dayAverageReadTime:count.optional(),compare:z.number().finite().optional(),
 registTime:count.optional(),readTimes:z.record(z.string(),count).optional(),
 readStat:z.array(z.object({stat:z.string().max(30),counts:z.union([count,z.string().max(20)])})).max(20).optional(),
 readLongest:z.array(z.object({
  book:z.object({bookId,title:z.string().max(300).optional(),author:z.string().max(300).optional(),cover:z.string().max(3000).optional()}).optional(),
  albumInfo:z.object({name:z.string().max(300).optional(),authorName:z.string().max(300).optional(),cover:z.string().max(3000).optional()}).optional(),
  tags:z.array(z.string().max(40)).max(10).optional(),readTime:count
 })).max(30).optional(),
 preferTime:z.array(count).length(24).optional(),preferTimeWord:z.string().max(80).optional(),
 preferCategory:z.array(z.object({categoryTitle:z.string().max(60).optional(),title:z.string().max(60).optional(),readingCount:count.optional(),readingTime:count})).max(30).optional(),
 preferCategoryWord:z.string().max(80).optional(),
 preferAuthor:z.array(z.object({name:z.string().max(100),count:count})).max(30).optional(),
 preferPublisher:z.array(z.object({name:z.string().max(100),count:count})).max(40).optional()
});
const shelfResponse=z.object({books:z.array(z.object({bookId})),albums:z.array(z.unknown()).optional(),archive:z.array(z.object({name:z.string().max(200).optional(),bookIds:z.array(z.union([z.string(),z.number()])).max(10000).optional()})).max(500).optional()});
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
  if(!job.force&&fresh(initial.snapshot?.syncedAt)&&initial.snapshot?.weekly?.end===today&&initial.snapshot?.monthly?.end===today&&(job.scope==='basic'||initial.snapshot.syncScope==='full')&&(directExpert||!initial.snapshot.warnings.length)){syncStatus.skipped=true;syncStatus.stage='本机数据仍在有效期内，使用已有快照';return {...syncStatus,running:false};}
  const calls=[['/readdata/detail',{mode:'weekly'}],['/readdata/detail',{mode:'monthly'}],['/shelf/sync',{}],['/user/notebooks',{count:100}]];
  const labels=['本周统计','本月统计','书架','笔记概览'];
  const results=[],warnings=[];
  let firstFailure;
  for(const [i,[api,params]] of calls.entries()){
   let value;
   try{value=await gatewayCall(api,params,credential);}
   catch(e){
    // Only an isolated endpoint failure may use old data. Never mask a stop signal.
    if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
    if(directExpert||e.status!==502||e.invalidResponse)throw e;
    firstFailure??=e;
    warnings.push(`${labels[i]}同步失败，保留旧记录。`);
    results.push(null);
    continue;
   }
   if(identity!==accountId())throw new ReaderError('连接已更改，请重新同步。',409);
   if(!syncSchemas[i].safeParse(value).success)
    throw new ReaderError(`${labels[i]}接口返回格式不完整，历史快照已保留。`,502);
   results.push(value);
  }
  if(!results.some(Boolean))throw firstFailure;
  const {scope}=job;
  const [weekly,monthly,shelf,nb]=results;
  if(nb?.hasMore)warnings.push('笔记概览为最近100本，其余书籍可在书架中按需同步。');
  updateProfile('live',p=>{
   if(p.settings.timeZone!==zone)throw new ReaderError('时区已更改，请重新同步。',409);
   const prior=p.snapshot,books=shelf?normalizeShelf(shelf,nb?.books||[],prior?.books||[]):prior?.books||[];
   if(weekly)for(const entry of weekly.readLongest||[]){const b=books.find(b=>b.id===String(entry.book?.bookId));if(b)b.weeklySeconds=finite(entry.readTime);}
   else if(prior?.weekly?.end===today){const old=new Map(prior.books.map(b=>[b.id,b.weeklySeconds]));for(const b of books)b.weeklySeconds=old.get(b.id)??null;}
   p.snapshot={syncedAt:new Date().toISOString(),syncScope:'basic',books,folders:shelf?(shelf.archive!==undefined?normalizeShelfFolders(shelf):(prior?.folders||[])):(prior?.folders||[]),notes:prior?.notes||[],dailyHistory:retainDays(prior),weekly:weekly?normalizePeriod(weekly,'weekly',zone):prior?.weekly||null,monthly:monthly?normalizePeriod(monthly,'monthly',zone):prior?.monthly||null,
    totals:{notebookBooks:nb?finite(nb.totalBookCount):prior?.totals.notebookBooks??null,notes:nb?finite(nb.totalNoteCount):prior?.totals.notes??null,ebooks:shelf?(shelf.books||[]).length:prior?.totals.ebooks??null,albums:shelf?(shelf.albums||[]).length:prior?.totals.albums??null,articles:shelf?(shelf.mp&&Object.keys(shelf.mp).length?1:0):prior?.totals.articles??null},warnings:[...new Set([...warnings,...(prior?.warnings||[]).filter(w=>w.includes('历史缓存已保留'))])].slice(-30)};
   if(!books.some(b=>b.id===p.settings.primaryBookId))p.settings.primaryBookId=books.find(b=>!b.done&&b.progress>0)?.id||books.find(b=>!b.done)?.id||books[0]?.id||null;
  });
  let complete=!firstFailure;
  if(scope==='full'&&complete){
   // 4 basic + 2 primary book + 1 highlights + 2 review pages, independent of shelf size.
   syncStatus.stage='正在补齐主读书详情和最近一本书的笔记';
   const p=readProfile(),id=p.settings.primaryBookId;
   const noteId=nb.books.slice(0,100).map(b=>String(b.bookId)).find(id=>p.snapshot.books.some(b=>b.id===id));
   const detail=id&&await refreshBook(id,{force:job.force,leaseHeld:true});
   const notes=noteId&&await fetchBookNotes(noteId,{force:job.force,leaseHeld:true,pageLimit:2});
   if(job.force&&detail?.cached)await refreshBook(id,{force:true,leaseHeld:true});
   const latest=job.force&&notes?.cached?await fetchBookNotes(noteId,{force:true,leaseHeld:true,pageLimit:2}):notes;
   if(latest)complete=latest.complete;
   if(complete)updateProfile('live',p=>{p.snapshot.syncScope='full';});
  }
  if(complete)recordSyncSuccess(identity);
  syncStatus.stage=complete?'同步完成':'部分同步完成，请查看快照提示';
 }catch(e){syncStatus.error=e.message;syncStatus.errorStatus=e?.status??null;syncStatus.upgradeInfo=e.upgradeInfo||null;syncStatus.retryAt=e.retryAt||null;syncStatus.stage='同步未完成';}
 finally{syncJob=null;syncStatus.running=false;unlock?.();}
 return {...syncStatus};
}

// Explicit standalone operation. The offline yearbook never calls this function.
export async function syncYear(year) {
 const identity=accountId(), key=getKey();
 const today=dayKey(new Date(),'Asia/Shanghai');
 if(!Number.isInteger(year)||year<2015||year>Number(today.slice(0,4)))
   throw new ReaderError('请指定微信读书启用以来且不晚于今年的年份。');
 return withLease(false,identity,async()=>{
   const prior=readProfile().annualStats?.find(s=>s.year===year);
   if(prior&&fresh(prior.syncedAt,86400000))return {cached:true,...prior};
   const baseTime=Math.floor(Date.parse(year+'-01-01T00:00:00+08:00')/1000);
   const raw=await gatewayCall('/readdata/detail',{mode:'annually',baseTime},key);
   const bad=()=>{throw new ReaderError('年度统计年份或数据格式不符，保留原有缓存。',502);};
   const date=stamp=>{
     if(!Number.isSafeInteger(stamp)||stamp<baseTime||stamp>=Date.parse((year+1)+'-01-01T00:00:00+08:00')/1000)bad();
     return dayKey(new Date(stamp*1000),'Asia/Shanghai');
   };
   if(raw.baseTime!==undefined&&date(raw.baseTime)!==year+'-01-01')bad();
   const monthly=Array(12).fill(null);
   for(const [stamp,seconds] of Object.entries(raw.readTimes??{})){
     const day=date(Number(stamp)),index=Number(day.slice(5,7))-1;
     if(!day.endsWith('-01')||monthly[index]!==null)bad();
     monthly[index]=seconds;
   }
   const entry={year,syncedAt:new Date().toISOString(),totalSeconds:raw.totalReadTime,
     readDays:raw.readDays??null,monthly};
   if(accountId()!==identity)throw new ReaderError('账号已变化，未保存本次结果。',409);
   updateProfile('live',p=>{p.annualStats=[...(p.annualStats??[]).filter(s=>s.year!==year),entry];});
   return {cached:false,...entry};
 });
}
