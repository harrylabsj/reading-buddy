#!/usr/bin/env node
// 读书搭子 · 免连接器 Skill 命令行入口。直接调用本进程内的领域/存储/服务逻辑，不启动 HTTP 服务。
//
// 关键启动顺序：必须先初始化 Skill 模式（决定数据目录、凭证解析顺序与授权管理方式），
// 再导入 storage/service 等模块；静态 import 会被提升，因此这里用动态 import 保证顺序，
// 无论是否设置 READING_AUTH_MODE、无论从哪个工作目录运行（源码或打包脚本）。
const connector = typeof __READING_CONNECTOR__ !== 'undefined' && __READING_CONNECTOR__;
const offlineExpert = typeof __READING_OFFLINE_EXPERT__ !== 'undefined' && __READING_OFFLINE_EXPERT__;
if (!connector) process.env.READING_AUTH_MODE = offlineExpert ? 'offline-skill' : 'skill';

import { connectorVersion, expertVersion, skillVersion, runtimeInfo, protocolHint } from './versions.mjs';
import {fileURLToPath} from 'node:url';
import {realpathSync,existsSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {linkSync,lstatSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {z} from 'zod';
import {openLocalReport} from './open-report.mjs';
import {randomUUID} from 'node:crypto';
import {crossRead} from './cross-read.mjs';
import {readingAction} from './reading-actions.mjs';
import {annual,annualHtml,quotes} from './reading-assets.mjs';
import {coach} from './coach.mjs';
import {practice,operations} from './practice.mjs';
import {portrait,styles} from './portrait.mjs';
import {revisit,weeklyPlan} from './reading-revisit.mjs';
import {readingJourney} from './reading-journey.mjs';
import {reviewPeriods,cardKinds} from './review-period.mjs';
import {localReview} from './local-review.mjs';
import {reviewProfile} from './study.mjs';
import {buildBookReview} from './book-review.mjs';
import { compareReading } from './reading-comparison.mjs';
import { appendBookmark, bookmarkActivity, bookmarkHistory, listBookmarks } from './bookmarks.mjs';
import {noteCatalog,noteExcerpts} from './selection.mjs';

const storage=await import('./storage.mjs');
if(offlineExpert){
  delete process.env.WEREAD_API_KEY;
  delete process.env.READING_BUDDY_WR_TOKEN;
  delete process.env.READING_BUDDY_CACHE_ID;
  if(process.argv[2]==='--weread-cache'){
    if(storage.accountId()==='unconnected'){
      console.error('未选择有效的微信读书账户，未打开其他空间。');
      process.exit(3);
    }
    process.argv.splice(2,1);
  }
}
const service=await import('./service.mjs');
const weread=await import('./weread.mjs');
const reportMod=await import('./report.mjs');
const readersMod=await import('./readers.mjs');
const {readProfile,getKey,accountId,credentialPath,importCredential,revokeCredential,credentialInfo,credentialProblem,writePrivate,profileFile,dataDir,profileHistory,historicalProfile,hasProfileHistory,managedDataPaths,retryDeadline}=storage;
const {getState,action}=service;
const {syncAll,fetchBookNotes,refreshBook}=weread;
const {buildReport}=reportMod;

const runtime=runtimeInfo(connector?'connector':offlineExpert?'expert':'skill');
// Keep the incremental command out of both expert and connector builds.
const incrementalCommand = typeof __READING_OFFLINE_EXPERT__ === 'undefined' ||
  (!__READING_OFFLINE_EXPERT__ && !__READING_CONNECTOR__) ? 'sync-incremental' : null;
const VERSION = connector ? `${connectorVersion}-connector` : `${offlineExpert ? expertVersion : skillVersion}-skill`;
const USAGE=`读书搭子 Skill 命令（stdout 始终输出 JSON；错误以 JSON 写入 stderr）
用法: reading-buddy <命令> [选项] [--mode live|demo]

命令:
  status                                连接、凭证与本地数据状态（无需网络）
  doctor                                运行版本、在线能力、授权配置、快照与排障提示（离线）
  ${incrementalCommand?incrementalCommand+' <bookId> --confirm-online  独立启用后仅合并一页个人想法，不用于年报':''}
  sync [--scope basic|full] [--if-stale]  默认只同步书架、统计与笔记目录
  book <bookId> [--refresh]              按需补齐指定书的详情与进度
  books [--query t] [--status all|reading|finished] [--offset n] [--limit n]
                                        分页搜索已同步电子书（无需网络）
  notes <bookId> [--refresh] [--offset n] [--limit n]
                                        查看某本书的已载入笔记；refresh 需联网更新
  find-book <书名>                       联网搜索公开书籍，返回可选择的书籍 ID
  highlights <bookId>                    查看可定位的热门划线（联网）
  readers <bookId> [--question t] [--chapter-uid n --range a-b] [--refresh]
                                        发现公开想法作者；默认复用 15 分钟缓存
  readers-list [--session id] [--view popular|resonance|perspective] [--offset n]
                                        本地发现与最多 20 条候选摘录（离线）
  reading-compare --input <JSON文件> [--offset n]  在本机比对本段的读法和引文
  readers-curate --input <json文件>      保存有原文依据的 AI 推荐理由（仅本机）
  settings [set --goal n --timezone tz --primary-book id|null]
                                        查看或修改每日目标、时区、主读书
  reflect --note-id <id> --text <t>|--text-file <文件>|--input <json文件>
                                        保存一条笔记的个人回顾
  draft --notes <id,id> [--reflection t|--reflection-file <文件>]
                                        由选定笔记生成本机读书卡片草稿
  review --period weekly|monthly|last-week|last-month|today|yesterday|custom [--start YYYY-MM-DD --end YYYY-MM-DD] [--note-ids id,id]
                                        默认仅统计和目录；指定 ID 才读取所选正文
  save-card --title t --body b|--body-file <文件> [--kind ${cardKinds.join('|')}] [--note-ids id,id] [--id 既有卡片]
                                        保存已确认的卡片或复盘（仅本机）
  bookmarks [--query 书名] [--offset n]   查看讨论记录目录、记录条数和有记录的天数
  book-review --input <JSON文件> [--output <书评.md>]  选材料、核对论点、预览或导出书评
  bookmark-resume <key> [--offset n]     恢复指定讨论记录，按新到旧取两次讨论
  bookmark-save --input <json文件>       保存一次已确认的判断和依据，支持无授权摘录
  backup export|import <路径>           导出/校验并合并导入备份（0600 私有权限）
  report <输出.html> [--open]           从本机快照生成并可打开只读 HTML 阅读报告
  workspace [输出.html] [--sync] [--force] [--open]
                                        状态检查、可选基础同步、生成与打开
  ${offlineExpert||connector?'':'auth status|import <文件>|revoke      本机凭证状态 / 从文件安全导入 / 移除'}
  auth history                          历史空间目录（不含笔记正文）
  auth export-history <账户标识> <文件> 导出指定历史备份；确认归属后再 backup import

长文本（含引号、反引号、美元符）请用 --body-file / --reflection-file / --text-file
从本机文件读取，或用 --input <json文件> 提供结构化字段，避免 shell 转义。

退出码: 0 成功 · 2 参数或数据校验 · 3 缺少或失效授权 · 4 记录不存在 · 5 请求过于频繁 · 1 其他错误
凭证绝不作为命令参数，也绝不写入输出、备份或报告。`;

// 每个命令各自允许的选项与位置参数个数；列表之外一律视为参数错误，而不是静默忽略。
// 选项取值只允许这些值；错误消息不得回显用户输入的内容（可能是凭证形态）。
const LOCAL_USAGE='读书搭子本地专家。命令、参数及示例见内置 Skill。';
const localSelection = offlineExpert ? ['bookmark-ids','card-ids','prior-ids','offset','output','open'] : [];
function reviewOptions(args) {
  const options = {period:args.period ?? 'weekly',start:args.start,end:args.end,offset:intArg(args.offset,'offset',0,100000)??0};
  for (const type of ['note','bookmark','card','prior']) {
    const raw = args[type+'-ids'];
    if (raw===undefined) continue;
    const items=list(raw);
    if (!items.length) throw badArgs('请选择具体的复盘材料。');
    options[type+'Ids']=items;
  }
  return options;
}
const SPECS={
  status:{flags:['mode'],pos:[0,0]},
  doctor:{flags:['mode'],pos:[0,0]},
  ...(incrementalCommand?{[incrementalCommand]:{flags:['confirm-online'],pos:[1,1]}}:{}),
  sync:{flags:['mode','scope','if-stale'],pos:[0,0]},
  book:{flags:['mode','refresh'],pos:[1,1]},
  books:{flags:['mode','query','status','offset','limit'],pos:[0,0]},
  notes:{flags:['mode','refresh','restart','list','note-ids','offset','limit'],pos:[1,1]},
  'find-book':{flags:['mode'],pos:[1,1]},
  highlights:{flags:['mode'],pos:[1,1]},
  readers:{flags:['mode','question','chapter-uid','range','refresh'],pos:[1,1]},
  'readers-list':{flags:['mode','session','view','offset'],pos:[0,0]},
  'reading-compare':{flags:['mode','input','offset'],pos:[0,0]},
  'readers-curate':{flags:['mode','input'],pos:[0,0]},
  settings:{flags:['mode','goal','timezone','primary-book'],pos:[0,1]},
  reflect:{flags:['mode','note-id','text','text-file','input'],pos:[0,0]},
  draft:{flags:['mode','notes','reflection','reflection-file'],pos:[0,0]},
  review:{flags:['mode','period','start','end','note-ids',...localSelection],pos:[0,0]},
  'save-card':{flags:['mode','title','body','body-file','kind','note-ids','id','input','origin'],pos:[0,0]},
  bookmarks:{flags:['mode','query','offset'],pos:[0,0]},
  'bookmark-resume':{flags:['mode','offset'],pos:[1,1]},
  'book-review':{flags:['mode','input','output'],pos:[0,0]},
  'bookmark-save':{flags:['mode','input'],pos:[0,0]},
  backup:{flags:['mode'],pos:[2,2]},
  ...(offlineExpert?{
    study:{flags:['input','revision','consent'],pos:[1,1]},
    memory:{flags:['input','revision','consent','query','key'],pos:[1,1]},
    cross:{flags:['mode','input','output'],pos:[0,0]},
    action:{flags:['mode','input'],pos:[1,1]},
    annual:{flags:['mode','input','output'],pos:[1,1]},
    quotes:{flags:['mode','input'],pos:[1,1]},
    coach:{flags:['mode','input'],pos:[1,1]},
    practice:{flags:['mode',...new Set(Object.values(operations).flat())],pos:[1,1]},
    portrait:{flags:['mode','input','revision'],pos:[0,1]},
    revisit:{flags:['mode','kind','bookmark-ids'],pos:[0,1]},
    'weekly-plan':{flags:['weekday','time','timezone'],pos:[0,0]},
    journey:{flags:['mode','bookmark-ids','offset','output'],pos:[1,1]},
    'bookmark-continue':{flags:['mode'],pos:[0,1]},
    history:{flags:[],pos:[0,0]},'restore-history':{flags:[],pos:[1,1]}}:{}),
  report:{flags:['mode','open'],pos:[1,1]},
  workspace:{flags:['mode','sync','force','open'],pos:[0,1]},
  auth:{flags:['mode'],pos:[1,3]},
};
const BOOLEAN_FLAGS=new Set(['consent','confirm-online','help','refresh','restart','list','if-stale','open','sync','force']);

function parseArgs(argv){
  const args=Object.assign(Object.create(null),{_:[]});
  for(let i=0;i<argv.length;i++){const a=argv[i];
    if(a==='--help'||a==='-h'){if(Object.hasOwn(args,'help'))throw badArgs('存在重复提供的选项。');args.help=true;}
    else if(a.startsWith('--')){const raw=a.slice(2),eq=raw.indexOf('='),k=eq>=0?raw.slice(0,eq):raw;
      if(!k||k==='_'||Object.hasOwn(args,k))throw badArgs('存在重复提供的选项。');
      if(eq>=0)args[k]=raw.slice(eq+1);
      else if(BOOLEAN_FLAGS.has(k)){
        const next=argv[i+1];
        const cmd=args._[0];
        const spec=cmd&&Object.hasOwn(SPECS,cmd)?SPECS[cmd]:null;
        const needPos=spec?Math.max(0,spec.pos[0]-(args._.length-1)):0;
        if(next==='true'||next==='false'){args[k]=next;i++;}
        else if(next!==undefined&&!next.startsWith('--')&&needPos===0){args[k]=next;i++;}
        else args[k]=true;
      }else if(argv[i+1]!==undefined&&!argv[i+1].startsWith('--')){args[k]=argv[i+1];i++;}
      else args[k]=true;}
    else args._.push(a);}
  return args;
}
const list=value=>String(value||'').split(',').map(s=>s.trim()).filter(Boolean);
const isTrue=v=>v===true||v==='true';
const badArgs=message=>Object.assign(new Error(message),{status:400});
// 校验整数值参数：必须是纯数字且在范围内，拒绝 NaN/小数/越界，而不是静默回退。
function intArg(value,name,min,max){if(value===undefined||value===true)return null;const text=String(value).trim();
  if(!/^-?\d+$/.test(text))throw badArgs(`--${name} 必须是 ${min} 到 ${max} 之间的整数。`);
  const n=Number(text);if(n<min||n>max)throw badArgs(`--${name} 必须在 ${min} 到 ${max} 之间。`);return n;}
function readTextFileArg(value,flag){if(value===undefined||value===true)throw badArgs(`${flag} 需要一个本机文件路径。`);
  let text;try{text=readFileSync(resolve(String(value)),'utf8');}catch(e){throw badArgs(`${flag} 指定的本机文件无法读取，请检查路径与权限。`);}
  return text;}
function readJsonInputArg(value){if(value===true||value===undefined)return {};let parsed;
  try{parsed=JSON.parse(readFileSync(offlineExpert&&value==='-'?0:resolve(String(value)),'utf8'));}catch(e){throw badArgs('--input 文件必须是有效的 JSON。');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw badArgs('--input 文件必须是 JSON 对象。');return parsed;}
// 规范化路径：对已存在的祖先目录做 realpath（处理 macOS /var → /private/var 与符号链接），
// 再拼回不存在的尾部，确保同一文件的不同拼写被识别为同一路径。
function canonicalPath(p){const resolved=resolve(p);let probe=resolved;const tail=[];
  while(!existsSync(probe)){const parent=dirname(probe);if(parent===probe)break;tail.unshift(basename(probe));probe=parent;}
  try{probe=realpathSync(probe);}catch{}
  return tail.length?join(probe,...tail):probe;}
// 报告/备份导出不得覆盖凭证文件或任一模式（live/demo）的受管数据文件。
function ensureSafeOutput(target){
  const t=canonicalPath(target);
  if(dirname(t)===canonicalPath(dataDir)&&/^(discussion-consent-|profile-|request-state-|skill-version-|gateway-log-|before-import-)/.test(basename(t)))throw badArgs('输出路径与受保护的凭证或数据文件冲突，请换一个路径。');
  for(const protectedPath of managedDataPaths())
    if(t===canonicalPath(protectedPath))throw badArgs('输出路径与受保护的凭证或数据文件冲突，请换一个路径。');
  return resolve(target);}
function prepareOutput(target){mkdirSync(dirname(resolve(target)),{recursive:true,mode:0o700});return resolve(target);}
function exportPrivate(target,content,allowIdentical=false){
  const temporary = join(dirname(target),'.reading-review-' + randomUUID());
  try {
    writePrivate(temporary,content);
    try {
      linkSync(temporary,target);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!allowIdentical) throw badArgs('已有同名文件，请另选复盘报告路径。');
      const existing = lstatSync(target);
      if (!existing.isFile() || existing.size !== Buffer.byteLength(content) || readFileSync(target,'utf8') !== content)
        throw badArgs('目标位置已有其他内容，请换一个 Markdown 文件名。');
    }
  } finally { rmSync(temporary,{force:true}); }
}
const exitFor=e=>e?.status===429?5:e?.status===401||e?.status===403?3:e?.status===404?4:e?.status===400||e instanceof z.ZodError?2:1;
export async function runCli(argv,io={}){
  const out=io.stdout||(text=>console.log(text));
  const failOut=(code,message,extra={})=>{(io.stderr||((text)=>console.error(text)))(JSON.stringify({ok:false,error:{code,message,...extra}}));return code;};
  try{
    const args=parseArgs(argv);
    const [cmd,...rest]=args._;
    const providedInput = io.input !== undefined;
    const inputJson = () => providedInput ? io.input : readJsonInputArg(args.input);
    if(args.help||cmd==='help'){out(offlineExpert?LOCAL_USAGE:USAGE);return 0;}
    if(!cmd)return failOut(2,offlineExpert?LOCAL_USAGE:USAGE);
    const spec=Object.hasOwn(SPECS,cmd)?SPECS[cmd]:null;
    if(!spec)return failOut(2,'未知命令。请用 --help 查看支持的命令。');
    // 所有校验都在任何副作用之前完成；消息不回显用户输入。
    for(const flag of Object.keys(args))if(flag!=='_'&&!spec.flags.includes(flag)&&flag!=='help')return failOut(2,'存在该命令不支持的选项。请用 --help 查看该命令的用法。');
    if(rest.length<spec.pos[0]||rest.length>spec.pos[1])return failOut(2,'参数个数不正确。请用 --help 查看该命令的用法。');
    for(const flag of spec.flags)if(args[flag]===true&&!BOOLEAN_FLAGS.has(flag))return failOut(2,'部分选项缺少取值。请用 --help 查看该命令的用法。');
    for(const flag of BOOLEAN_FLAGS)if(args[flag]!==undefined&&args[flag]!==true&&args[flag]!==false&&!['true','false'].includes(args[flag]))return failOut(2,`--${flag} 仅接受 true 或 false。`);
    if(args.mode!==undefined&&!['live','demo'].includes(args.mode))return failOut(2,'--mode 仅支持 live 或 demo。');
    const mode=args.mode==='demo'?'demo':'live';
    if(args.scope!==undefined&&!['basic','full'].includes(args.scope))return failOut(2,'--scope 仅支持 basic 或 full。');
    if(isTrue(args.restart)&&!isTrue(args.refresh))return failOut(2,'--restart 需要同时指定 --refresh。');
    if(isTrue(args.force)&&!isTrue(args.sync))return failOut(2,'--force 需要同时指定 --sync。');
    const send=value=>{out(JSON.stringify(value,null,2));return 0;};
    // 缺少凭证时给出可操作提示；凭证文件损坏时明确说明（不回显内容）。
    const connectionHint='在线读取请使用 WorkBuddy 的「读书搭子」连接器。也可继续使用本机摘录和讨论记录。';
    const localHint='贴一句摘录开始共读，或提供已有读书搭子备份。也可以说“看虚构示例”。';
    const setupHint=offlineExpert?localHint:connector?connectionHint:'先用 auth import <文件> 导入本机凭证，或设置 WEREAD_API_KEY 环境变量。';
    const authRequired=()=>failOut(3,offlineExpert?'离线入口使用已有阅读材料。明确要求联网时请用同包 weread.mjs。':connector?'尚未连接微信读书。':credentialProblem()||'尚未配置微信读书凭证。',{hint:setupHint});

    if(cmd==='doctor'){
      const demo=mode==='demo',configured=!demo&&!!getKey();
      const base={ok:true,version:VERSION,...runtime,...(offlineExpert?{directEntry:'weread.mjs doctor'}:{}),nodeVersion:process.versions.node,
        nodeCompatible:Number(process.versions.node.split('.')[0])>=20,mode,configured,authorizationVerified:false};
      // A disconnected connector must not read the offline expert's unconnected profile or history.
      if(connector&&!demo&&!configured)return send({...base,state:'needs-auth',gateway:null,hint:setupHint});
      const p=readProfile(mode);
      const hasLocal=p.study?.books.length||p.study?.days.length||p.bookmarkEntries.length||(offlineExpert&&(p.cards.length||p.readerDiscoveries.length));
      const state=demo?'demo':p.snapshot?'ready':hasLocal?'local-reading':offlineExpert?'empty':configured?'needs-sync':'needs-auth';
      const recentGatewayFailures=configured?storage.gatewayFailureStats():undefined;
      const lastFailure=recentGatewayFailures?.lastFailure??null;
      const gateway=configured?{baseline:weread.WEREAD_SKILL_VERSION,active:weread.activeSkillVersion(),lastFailure}:null;
      const deadline=configured?retryDeadline():0;
      const retryAt=deadline>Date.now()?new Date(deadline).toISOString():null;
      let hint='优先使用已有数据；只有用户要求刷新时才联网。';
      if(demo)hint='示例模式仅使用虚构数据。';
      else if(offlineExpert)hint=localHint;
      else if(!configured)hint=setupHint;
      else if(retryAt)hint=`请求限流保护已生效，请使用已有记录，不自动重试。最早可在 ${retryAt} 后按需操作。`;
      else if(lastFailure?.category==='upgrade')hint=protocolHint(process.env.READING_AUTH_MODE);
      else if(lastFailure?.category==='auth')hint='最近一次授权被拒绝。'+setupHint;
      else if(lastFailure)hint='上次请求未完成；请核对快照日期，稍后按需重试。';
      else if(state==='needs-sync')hint='如用户已要求同步，运行 sync --scope basic --if-stale。';
      return send({...base,state,gateway,wereadSkillVersion:gateway?.active??null,
        wereadSkillVersionBaseline:runtime.onlineSupported?weread.WEREAD_SKILL_VERSION:null,
        bookmarkCount:listBookmarks(p.bookmarkEntries).length,snapshotAvailable:!!p.snapshot,
        syncedAt:p.snapshot?.syncedAt||null,historyAvailable:!demo&&hasProfileHistory(),retryAt,recentGatewayFailures,hint});
    }
    if(cmd==='status'){
      const state=getState(mode);
      // 示例模式不得泄露个人授权状态或账户指纹。
      const auth=mode==='demo'?{configured:true,source:'示例模式',account:null}
        :offlineExpert||connector?{configured:!!getKey(),account:accountId()}:credentialInfo();
      const connection=mode==='live'?state.connection:{connected:false,source:'示例数据（无需连接）',managedByWorkBuddy:false,managedBySkill:true};
      return send({ok:true,...runtime,mode,today:state.today,auth,connection,
        sync:{running:state.sync.running,stage:state.sync.stage,error:state.sync.error},
        snapshot:state.snapshot?{syncedAt:state.snapshot.syncedAt,books:state.snapshot.books.length,notes:state.snapshot.notes.length,weekly:state.snapshot.weekly,monthly:state.snapshot.monthly,totals:state.snapshot.totals,warnings:state.snapshot.warnings}:null,
        settings:state.settings,counts:{bookmarks:listBookmarks(state.bookmarkEntries).length,cards:state.cards.length,reflections:state.reflections.length}});
    }
    if(incrementalCommand&&cmd===incrementalCommand){
      return send({ok:true,...await weread.syncIncremental(rest[0],isTrue(args['confirm-online']))});
    }
    if(cmd==='sync'){
      if(mode==='demo')return send({ok:true,demo:true,note:'示例模式使用独立虚构数据，无需同步。'});
      if(!getKey())return authRequired();
      const syncStatus=await syncAll({scope:args.scope||'basic',force:!isTrue(args['if-stale'])});
      if(syncStatus.error){
        const st=syncStatus.errorStatus;
        const code=st===401||st===403?3:st===429?5:1;
        const snapshot=readProfile(mode).snapshot;
        return failOut(code,syncStatus.error,{syncedAt:snapshot?.syncedAt??null,stage:syncStatus.stage,retryAt:syncStatus.retryAt,upgradeInfo:syncStatus.upgradeInfo||undefined,warnings:snapshot?.warnings||[],hint:st===401||st===403?setupHint:undefined});
      }
      const p=readProfile(mode);
      return send({ok:true,stage:syncStatus.stage,scope:args.scope||'basic',cached:syncStatus.skipped,syncedAt:p.snapshot?.syncedAt||null,warnings:p.snapshot?.warnings||[],totals:p.snapshot?.totals||null});
    }
    if(cmd==='book'){
      if(mode==='live'&&(!offlineExpert||isTrue(args.refresh))){if(!getKey())return authRequired();await refreshBook(rest[0],{force:isTrue(args.refresh)});}
      const book=reviewProfile(readProfile(mode)).snapshot?.books.find(b=>b.id===rest[0]);if(!book)return failOut(4,'书籍不存在于当前书架。');
      return send({ok:true,book});
    }
    if(cmd==='books'){
      if(args.status!==undefined&&!['all','reading','finished'].includes(args.status))return failOut(2,'--status 仅支持 all、reading 或 finished。');
      const offset=intArg(args.offset,'offset',0,100000)??0,limit=intArg(args.limit,'limit',1,30)??15;
      const p=reviewProfile(readProfile(mode));
      if(!p.snapshot)return send({ok:true,connected:mode==='demo'?true:!!getKey(),total:0,books:[],nextOffset:null,note:offlineExpert?'本地尚无书架数据。'+localHint:'本地尚无书架数据；配置凭证后运行 sync。'});
      const query=String(args.query||'').toLowerCase();
      const statusArg=args.status||'all';
      const all=(p.snapshot.books||[]).filter(b=>(b.title+b.author).toLowerCase().includes(query)&&(statusArg==='all'||(statusArg==='finished'?b.done:!b.done)));
      return send({ok:true,total:all.length,books:all.slice(offset,offset+limit).map(b=>({id:b.id,title:b.title,author:b.author,progress:b.progress,done:b.done,deepLink:b.deepLink,weeklySeconds:b.weeklySeconds,finishDate:b.finishDate})),nextOffset:offset+limit<all.length?offset+limit:null});
    }
    if(cmd==='notes'){
      const bookId=rest[0];
      const offset=intArg(args.offset,'offset',0,100000)??0,limit=intArg(args.limit,'limit',1,30)??15;
      if(!bookId)return failOut(2,'请提供书籍 ID：notes <bookId>。可用 books 命令查询。');
      if(mode==='live'&&offset===0&&isTrue(args.refresh)){if(!getKey())return authRequired();await fetchBookNotes(bookId,{restart:isTrue(args.restart)});}
      const p=reviewProfile(readProfile(mode)),book=p.snapshot?.books.find(b=>b.id===bookId);
      if(!book)return failOut(4,offlineExpert?'本机快照中没有这本书。'+localHint:'书籍不存在于当前书架；可运行 books 查看已同步书籍。');
      let rows=(p.snapshot?.notes||[]).filter(n=>n.bookId===bookId);
      if(args['note-ids']!==undefined){const ids=[...new Set(list(args['note-ids']))];if(!ids.length||ids.length>20)return failOut(2,'请指定 1 到 20 条用户选定的笔记。');const selected=ids.map(id=>rows.find(n=>n.id===id));if(selected.some(n=>!n))return failOut(4,'所选笔记不在指定书籍中。');rows=selected;}
      const page=rows.slice(offset,offset+limit),notes=isTrue(args.list)?noteCatalog(page):noteExcerpts(page);
      return send({ok:true,book:{id:book.id,title:book.title,author:book.author,notesFetchedAt:book.notesFetchedAt},
        totalLoaded:rows.length,notes,complete:book.notesSync?.complete??null,truncated:notes.some(n=>n.truncated),metadataOnly:isTrue(args.list),nextOffset:offset+limit<rows.length?offset+limit:null,
        note:offlineExpert?'只显示已有快照中的笔记。需要补充时，请贴出新摘录。':book.notesFetchedAt?'该书的笔记已在本机更新过；结果仍为已载入部分，refresh 可再次更新。':'该书的笔记尚未从微信读书载入；结果为已同步范围内已有的部分内容。'});
    }
    if(cmd==='find-book'){
      if(mode==='demo')return send({ok:true,books:[{bookId:'demo-mountain',title:'山间来信（虚构示例）',author:'林禾'}]});
      if(!getKey())return authRequired();return send({ok:true,...await readersMod.searchReaderBooks(rest[0])});
    }
    if(cmd==='highlights'){
      if(mode==='demo')return send({ok:true,bookId:rest[0],highlights:[{chapterUid:1,range:'0-18',quote:'时间从不匆忙，匆忙的是我们。',readers:100}],demo:true});
      if(!getKey())return authRequired();return send({ok:true,...await readersMod.readerHighlights(rest[0])});
    }
    if(cmd==='readers'){
      if(offlineExpert&&mode==='live')return authRequired();
      const chapterUid=intArg(args['chapter-uid'],'chapter-uid',0,2147483647);
      const {session,cached}=await readersMod.discoverReaders({bookId:rest[0],question:args.question||'',...(chapterUid!==null?{chapterUid}:{}),...(args.range?{range:args.range}:{})},{mode,refresh:isTrue(args.refresh)});
      return send({ok:true,sessionId:session.id,fetchedAt:session.fetchedAt,title:session.title,query:session.query,cached,coverage:session.coverage,readers:readersMod.readerView(session),hint:'高赞仅按本次样本中有点赞数据的内容排序；同频观点与不同视角由专家基于候选原文整理。候选内容可用 readers-list 查看。'});
    }
    if(cmd==='readers-list'){
      const offset=intArg(args.offset,'offset',0,120)??0,view=args.view||'popular';
      if(!['popular','resonance','perspective'].includes(view))return failOut(2,'--view 仅支持 popular、resonance 或 perspective。');
      const sessions=readProfile(mode).readerDiscoveries||[];
      const session=args.session?sessions.find(s=>s.id===args.session):sessions[0];
      if(!session)return send({ok:true,sessions:[],readers:[],candidates:[],note:offlineExpert?'没有匹配的公开想法记录。可提供同段原文和公开想法链接。':'尚未找到这次发现记录，请先选书查找读友。'});
      const sorted=[...session.candidates].sort((a,b)=>(b.likes??-1)-(a.likes??-1)||a.reviewId.localeCompare(b.reviewId));
      return send({ok:true,sessionId:session.id,fetchedAt:session.fetchedAt,title:session.title,query:session.query,coverage:session.coverage,
        sessions:sessions.map(s=>({id:s.id,title:s.title,query:s.query,fetchedAt:s.fetchedAt})),view,readers:readersMod.readerView(session,view),
        candidates:sorted.slice(offset,offset+20).map(c=>({...c,content:c.content.slice(0,500),quote:c.quote.slice(0,100),truncated:c.truncated||c.content.length>500||c.quote.length>100})),nextOffset:offset+20<sorted.length?offset+20:null});
    }
    if(cmd==='reading-compare'){
      if(!args.input&&!providedInput) return failOut(2,'请提供所读段落和读者的判断。');
      const offset = intArg(args.offset,'offset',0,120) ?? 0;
      return send({ok:true,...compareReading(readProfile(mode),inputJson(),offset)});
    }
    if(cmd==='readers-curate'){
      if(!args.input&&!providedInput)return failOut(2,'请提供推荐理由。');
      const session=readersMod.curateReaders(inputJson(),mode);
      return send({ok:true,sessionId:session.id,curatedAt:session.curatedAt,note:'AI 推荐理由已保存到本机，可重新生成工作台查看。'});
    }
    if(cmd==='settings'){
      if(rest[0]!==undefined&&rest[0]!=='set')return failOut(2,'用法：settings [set --goal n --timezone tz --primary-book id|null]。');
      if(rest[0]===undefined&&(args.goal!==undefined||args.timezone!==undefined||args['primary-book']!==undefined))return failOut(2,'settings 的修改选项仅在 set 子命令下可用。');
      if(rest[0]==='set'){
        const current=readProfile(mode).settings;
        const input={...current};
        if(args.goal!==undefined){const goal=intArg(args.goal,'goal',5,600);if(goal===null)return failOut(2,'--goal 必须是 5 到 600 之间的整数（分钟）。');input.goal=goal;}
        if(args.timezone!==undefined){const tz=String(args.timezone);try{new Intl.DateTimeFormat('en',{timeZone:tz});}catch{return failOut(2,'--timezone 不是有效的时区名称（例如 Asia/Shanghai）。');}input.timeZone=tz;}
        if(args['primary-book']!==undefined)input.primaryBookId=args['primary-book']==='null'?null:String(args['primary-book']);
        await action('/api/settings',mode,input);
        return send({ok:true,settings:readProfile(mode).settings});
      }
      return send({ok:true,settings:readProfile(mode).settings});
    }
    if(cmd==='reflect'){
      if(args['text-file']!==undefined&&args.text!==undefined)return failOut(2,'--text 与 --text-file 只能任选其一。');
      if(args.input!==undefined&&(args.text!==undefined||args['text-file']!==undefined||args['note-id']!==undefined))return failOut(2,'--input 不能与其他取值选项同时使用。');
      const input=inputJson();
      const noteId=args['note-id']??input.noteId;
      const text=args['text-file']!==undefined?readTextFileArg(args['text-file'],'--text-file'):(args.text!==undefined?String(args.text):input.text);
      if(!noteId||text===undefined||text===null)return failOut(2,'请提供 --note-id <id> 与 --text <text>（或 --text-file / --input）。');
      const r=await action('/api/reflection',mode,{noteId:String(noteId),text:String(text)});
      return send({ok:true,noteId:String(noteId),updatedAt:new Date().toISOString()});
    }
    if(cmd==='draft'){
      if(args['reflection-file']!==undefined&&args.reflection!==undefined)return failOut(2,'--reflection 与 --reflection-file 只能任选其一。');
      const noteIds=list(args.notes);
      if(!noteIds.length)return failOut(2,'请用 --notes <id,id> 指定至少一条已载入笔记。');
      const reflection=args['reflection-file']!==undefined?readTextFileArg(args['reflection-file'],'--reflection-file'):String(args.reflection||'');
      const draft=await action('/api/draft',mode,{noteIds,reflection});
      return send({ok:true,...draft});
    }
    if(cmd==='review'){
      const period=args.period??'weekly';
      if(!reviewPeriods.includes(period))return failOut(2,'--period 仅支持 '+reviewPeriods.join('、')+'。');
      if(offlineExpert){
        const review=localReview(reviewProfile(readProfile(mode)),reviewOptions(args));
        if(!args.output){
          if(isTrue(args.open))return failOut(2,'请先指定复盘报告的 --output 路径。');
          return send({ok:true,...review});
        }
        if(review.scope!=='selected-materials')return failOut(2,'请选定复盘材料后再生成报告。');
        if(!/\.html$/i.test(args.output))return failOut(2,'请指定 .html 报告路径。');
        const target=prepareOutput(ensureSafeOutput(args.output));
        exportPrivate(target,reportMod.buildReviewDocument(review,mode));
        const opened=isTrue(args.open)?await (io.openFile||openLocalReport)(target):false;
        return send({ok:true,path:target,opened,period,truncated:review.truncated});
      }
      const review=await action('/api/review',mode,{period,start:args.start,end:args.end,noteIds:list(args['note-ids'])});
      return send({ok:true,...review});
    }
    if(cmd==='save-card'){
      if(args['body-file']!==undefined&&args.body!==undefined)return failOut(2,'--body 与 --body-file 只能任选其一。');
      if(args.input!==undefined&&['title','body','body-file','kind','note-ids','id','origin'].some(f=>args[f]!==undefined))return failOut(2,'--input 不能与其他取值选项同时使用。');
      const input=inputJson();
      const body=args['body-file']!==undefined?readTextFileArg(args['body-file'],'--body-file'):(args.body!==undefined?String(args.body):input.body);
      const title=args.title!==undefined?String(args.title):input.title;
      if(!title||body===undefined||body===null||body==='')return failOut(2,'请提供 --title 与 --body（或 --body-file / --input）。');
      if(args.kind!==undefined&&!cardKinds.includes(args.kind))return failOut(2,'--kind 仅支持 '+cardKinds.join('、')+'。');
      const kind=args.kind||input.kind||'card';
      const origin=args.origin||input.origin||'local';if(!['local','workbuddy'].includes(origin))return failOut(2,'--origin 仅支持 local 或 workbuddy。');
      const card=await action('/api/cards',mode,{id:args.id?String(args.id):input.id,title:String(title),body:String(body),kind,noteIds:list(args['note-ids']).length?list(args['note-ids']):(input.noteIds||[]),origin});
      return send({ok:true,card});
    }
    if(cmd==='book-review'){
      if (!args.input&&!providedInput) throw badArgs('请提供本次书评选定的材料。');
      const result = buildBookReview(readProfile(mode),inputJson());
      if (!args.output) return send({ok:true,...result});
      if (result.stage !== 'draft') throw badArgs('选定论点并生成正文后才能导出。');
      if (!/\.md$/i.test(args.output)) throw badArgs('书评文件名需要以 .md 结尾。');
      const target = prepareOutput(ensureSafeOutput(args.output));
      exportPrivate(target,result.markdown,true);
      return send({ok:true,stage:'exported',path:target,title:result.title});
    }
    if(cmd==='bookmarks'){
      const offset = intArg(args.offset,'offset',0,10000) ?? 0;
      const query = String(args.query ?? '').trim().toLowerCase();
      const profile = readProfile(mode);
      const activity = bookmarkActivity(profile.bookmarkEntries,profile.settings.timeZone);
      const books = listBookmarks(profile.bookmarkEntries).filter(b => b.title.toLowerCase().includes(query));
      const items = books.slice(offset, offset + 20).map(({key,title,savedAt}) => ({key,title,savedAt,...activity.get(key)}));
      return send({ok:true,books:items,nextOffset:offset+20<books.length?offset+20:null});
    }
    if(cmd==='cross'){
      const result=crossRead(readProfile(mode),inputJson());
      if(args.output===undefined)return send({ok:true,...result});
      if(!/\.md$/i.test(args.output))throw badArgs('请指定 .md 文件。');
      const target=prepareOutput(ensureSafeOutput(args.output));
      exportPrivate(target,result.markdown,true);
      return send({ok:true,path:target});
    }
    if(cmd==='action'){
      const [op]=rest;
      const input=providedInput||args.input!==undefined?inputJson():{};
      let result;
      if(['list','show','preview'].includes(op))result=readingAction(readProfile(mode),op,input);
      else storage.updateProfile(mode,p=>{result=readingAction(p,op,input);});
      return send({ok:true,...result});
    }
    if(offlineExpert&&cmd==='study'){
      const {studyPlan,selectedEvidence,sampleThoughts,saveAiInsights}=await import('./study-io.mjs');
      const input=providedInput||args.input!==undefined?inputJson():{},identity=profileFile(mode);
      if(rest[0]==='sample-thoughts')return send({ok:true,...sampleThoughts(readProfile(mode),input)});
      if(rest[0]==='save-insights'){
        let saved;
        storage.updateProfile(mode,p=>{saved=saveAiInsights(p,input);});
        return send({ok:true,state:'saved',...saved});
      }
      if(rest[0]==='read')return send({ok:true,items:selectedEvidence(readProfile(mode),input)});
      if(rest[0]==='preview'){
        const {revision,details}=studyPlan(readProfile(mode),input,identity);
        return send({ok:true,state:'preview',revision,details});
      }
      if(rest[0]!=='apply'||!args.revision||!isTrue(args.consent))throw badArgs('先用 study preview，确认后使用 apply --consent --revision。');
      let details;
      const apply=p=>{const plan=studyPlan(p,input,identity);plan.apply(args.revision);details=plan.details;};
      if(input.kind==='export')apply(readProfile(mode));else storage.updateProfile(mode,apply);
      return send({ok:true,state:'saved',details});
    }
    if(offlineExpert&&cmd==='annual'){
      const input=inputJson();
      const receipt=(year,stats=false)=>join(dataDir,`profile-${accountId()}.annual${stats?"-stats":""}-${year}.json`);
      if(rest[0]==='locate'){
        const {year,statisticsOnly}=z.object({year:z.number().int().min(1000).max(9998),statisticsOnly:z.boolean().optional()}).strict().parse(input);
        const record=receipt(year,statisticsOnly);
        if(mode!=='live'||!existsSync(record))return send({ok:true,state:'unlisted'});
        const {path}=JSON.parse(readFileSync(record,'utf8'));
        return send(existsSync(path)&&lstatSync(path).isFile()?{ok:true,state:'ready',path}:{ok:true,state:'missing'});
      }
      // Existing explicit bookmark selections stay on the private 年度一问 route.
      if(rest[0]==='yearbook'||(rest[0]==='report'&&input.ids===undefined)){
        if(mode!=='live')throw badArgs('私人年鉴只使用本地个人资料，不混入示例。');
        if(args.output!==undefined&&!args.output.trim())throw badArgs('请指定一个新目录。');
        const {yearbook}=await import('./yearbook.mjs');
        const result=yearbook(input,()=>readProfile(mode),dataDir,
          args.output===undefined?undefined:ensureSafeOutput(args.output),accountId());
        if(result.path&&!input.backup&&!input.input&&!input.obsidian&&!input.dailyDir)
          storage.writeJson(receipt(result.year,result.analysis==='statistics'),{path:result.path});
        return send({ok:true,...result});
      }
      const profile=readProfile(mode);
      const data=annual(profile,rest[0],input);
      if(rest[0]==='catalog'){
        const stats=profile.annualStats?.find(row=>row.year===input.year);
        data.cache={available:!!profile.snapshot||!!profile.study?.books.length||!!profile.study?.days.length||!!stats,syncedAt:profile.snapshot?.syncedAt??null,
          annualSyncedAt:stats?.syncedAt??null,
          hint:'这是讨论记录目录，不代表阅读缓存。年度报告请用 annual yearbook，无需讨论记录。'};
      }
      if(args.output===undefined){
        if(JSON.stringify(data).length>24000)throw badArgs('请缩小选材范围，或使用 --output 在本机导出。');
        return send({ok:true,...data});
      }
      if(rest[0]!=='report'||!/\.html$/i.test(args.output))throw badArgs('请选材后指定 .html 报告路径。');
      const target=prepareOutput(ensureSafeOutput(args.output));
      const {pngRenderer}=await import('./annual-png.mjs');
      exportPrivate(target,annualHtml(data,await pngRenderer()));
      return send({ok:true,path:target,year:data.year,count:data.count,books:data.bookTitles.length});
    }
    if(cmd==='quotes'){
      const [op]=rest;
      const input=providedInput||args.input!==undefined?inputJson():{};
      let result;
      if(['list','show'].includes(op))result=quotes(readProfile(mode),op,input);
      else storage.updateProfile(mode,p=>{result=quotes(p,op,input);});
      return send({ok:true,...result});
    }
    if(cmd==='coach'){
      const [op]=rest;
      const input=providedInput||args.input!==undefined?inputJson():{};
      let result;
      if(['today','show','preview'].includes(op))result=coach(readProfile(mode),op,input);
      else storage.updateProfile(mode,p=>{result=coach(p,op,input);});
      return send({ok:true,...result});
    }
    if(cmd==='practice'){
      const [op]=rest;
      if(!Object.hasOwn(operations,op))throw badArgs('未知复习操作。');
      const allowed=operations[op];
      if(Object.keys(args).some(k=>!['_','mode'].includes(k)&&!allowed.includes(k)))
        throw badArgs('复习操作与参数不匹配。');
      if(mode==='demo'&&['reminders','notice'].includes(op))throw badArgs('示例空间不支持提醒。');
      if(args.delay!==undefined && args.result!=='later')throw badArgs('只有延后复习可指定天数。');
      const options={...args,input:op==='add'?inputJson():undefined,delay:intArg(args.delay,'delay',1,90)};
      let result;
      if(['list','next','reveal'].includes(op)) result=practice(readProfile(mode),op,options);
      else storage.updateProfile(mode,p=>{result=practice(p,op,options);});
      return send({ok:true,...result});
    }
    if(cmd==='portrait'){
      const [op='show']=rest;
      const input=providedInput||args.input!==undefined?inputJson():undefined;
      let result;
      if(['save','clear'].includes(op)){
        storage.updateProfile(mode,p=>{result=portrait(p,op,input,args.revision);});
      }else result=portrait(readProfile(mode),op,input,args.revision);
      return send({ok:true,...result});
    }
    if(cmd==='weekly-plan') return send({ok:true,...weeklyPlan(args.weekday,args.time,args.timezone)});
    if(cmd==='revisit'){
      const ids=list(args['bookmark-ids']);
      if(args['bookmark-ids']!==undefined && !ids.length) throw badArgs('请选择有效记录。');
      return send({ok:true,...revisit(readProfile(mode),rest[0],ids,args.kind)});
    }
    if(cmd==='journey'){
      const ids=list(args['bookmark-ids']);
      if(args['bookmark-ids']!==undefined && (!ids.length || args.offset!==undefined))
        throw badArgs('选材时请给出有效记录，不要同时翻页。');
      const result=readingJourney(readProfile(mode),rest[0],ids,intArg(args.offset,'offset',0,10000)??0);
      if(args.output===undefined) return send({ok:true,...result});
      if(!result.markdown || !/\.md$/i.test(args.output)) throw badArgs('请先选定记录并指定 .md 文件。');
      const target=prepareOutput(ensureSafeOutput(args.output));
      exportPrivate(target,result.markdown,true);
      return send({ok:true,path:target});
    }
    if(offlineExpert&&cmd==='memory'){
      const {discussion}=await import('./discussion.mjs');
      const input=()=>{
        if(args.input!=='-')return inputJson();
        try{return JSON.parse(readFileSync(0,'utf8'));}catch{throw badArgs('请提供有效的讨论 JSON。');}
      };
      return send({ok:true,...discussion(rest[0],args,input)});
    }
    if(cmd==='bookmark-continue'){
      const {bookmarkEntries,settings,portrait:reader} = readProfile(mode);
      const books = listBookmarks(bookmarkEntries);
      if(!rest.length){
        if(!books.length) return send({ok:true,state:'empty'});
        if(books.length>1){
          const choices = books.slice(0,20).map(({key,title,savedAt})=>({key,title,savedAt}));
          return send({ok:true,state:'choose',books:choices,nextOffset:books.length>20?20:null});
        }
      }
      const {key,id,title,savedAt,judgment,nextQuestion,discussion} = rest.length
        ? bookmarkHistory(bookmarkEntries,rest[0])[0] : books[0];
      const opening=discussion?'上次读《'+title+'》时，你在想：'+judgment+'\n\n'+nextQuestion:'上次读《'+title+'》时，你说：“'+judgment+'”\n\n'+nextQuestion;
      const preference=reader?.selection?.style;
      const coaching=preference && preference!=='neutral'?styles[preference]:undefined;
      return send({ok:true,state:'resume',key,id,title,savedAt,timeZone:settings.timeZone,judgment,nextQuestion,opening,coaching});
    }
    if(cmd==='bookmark-resume'){
      const offset = intArg(args.offset,'offset',0,10000) ?? 0;
      const profile = readProfile(mode);
      const history = bookmarkHistory(profile.bookmarkEntries,rest[0]);
      const activity = bookmarkActivity(history,profile.settings.timeZone).get(rest[0]);
      return send({ok:true,...activity,total:history.length,entries:history.slice(offset,offset+2),nextOffset:offset+2<history.length?offset+2:null});
    }
    if(cmd==='bookmark-save'){
      if(!args.input&&!providedInput) return failOut(2,'请提供已确认的读书讨论。');
      const input = inputJson();
      let saved,activity;
      storage.updateProfile(mode, profile => {
        saved = appendBookmark(profile,input);
        activity = bookmarkActivity(profile.bookmarkEntries.filter(b=>b.key===saved.key),profile.settings.timeZone).get(saved.key);
      });
      return send({ok:true,key:saved.key,id:saved.id,savedAt:saved.savedAt,...activity});
    }
    if(cmd==='backup'){
      const sub=rest[0],file=rest[1];
      if(!sub||!['export','import'].includes(sub)||!file)return failOut(2,'用法：backup export|import <路径>。');
      if(sub==='export'){
        const p=readProfile(mode);
        const target=writePrivate(prepareOutput(ensureSafeOutput(file)),JSON.stringify(p,null,2));
        return send({ok:true,path:target,mode,bookmarks:listBookmarks(p.bookmarkEntries).length,cards:p.cards.length,reflections:p.reflections.length,note:'备份仅含本机阅读数据，不含任何凭证。'});
      }
      let raw;try{raw=JSON.parse(readFileSync(resolve(file),'utf8'));}catch(e){return failOut(2,'备份文件无法读取或不是有效的 JSON。');}
      const r=await action('/api/import',mode,raw);
      return send({ok:true,...r,mode});
    }
    if(cmd==='report'||cmd==='workspace'){
      const file=rest[0]||(cmd==='workspace'?join(dataDir,'reports',`${mode==='demo'?'demo':accountId()}-reading.html`):null);
      if(!file)return failOut(2,'请提供输出路径：report <输出.html>。');
      const output=ensureSafeOutput(file);
      let syncError=null;
      if(cmd==='workspace'&&mode==='live'&&isTrue(args.sync)){
        if(!getKey())return authRequired();
        const syncStatus=await syncAll({scope:'basic',force:isTrue(args.force)});
        syncError=syncStatus.error;
        if(syncStatus.error&&!readProfile(mode).snapshot)return failOut(exitFor({status:syncStatus.errorStatus}),syncStatus.error,{retryAt:syncStatus.retryAt});
      }
      const p=readProfile(mode);
      if(!offlineExpert&&cmd==='workspace'&&mode==='live'&&!p.snapshot&&!p.study&&!p.cards.length&&!p.readerDiscoveries.length&&!p.bookmarkEntries.length)return failOut(getKey()?1:3,'本机尚无个人阅读数据。',{hint:'可先贴一段摘录建立读书讨论，或用 --mode demo 体验。'});
      const html=buildReport(p,{mode,offlineExpert,syncError});
      const target=writePrivate(prepareOutput(output),html);
      const opened=isTrue(args.open)?await (io.openFile||openLocalReport)(target):false;
      return send({ok:true,path:target,mode,opened,snapshotAvailable:!!p.snapshot,syncedAt:p.snapshot?.syncedAt||null,generatedAt:new Date().toISOString(),warnings:p.snapshot?.warnings||[],syncError,areas:reportMod.reportAreas(p,{offlineExpert,mode}),note:opened?'已请求系统浏览器打开完整工作台。请勿再次以内嵌预览替代浏览器。':'已生成本机只读快照。请用系统浏览器打开返回路径；内嵌预览仅显示摘要。'});
    }
    if(offlineExpert&&cmd==='history'){
      return send({ok:true,profiles:profileHistory(),note:'先由读者确认具体历史空间和归属，再恢复。'});
    }
    if(offlineExpert&&cmd==='restore-history'){
      const r=await action('/api/import','live',historicalProfile(rest[0]));
      return send({ok:true,...r,mode:'live'});
    }
    if(cmd==='auth'){
      if(offlineExpert)return failOut(2,'本地专家使用已有阅读材料。');
      if(mode!=='live')return failOut(2,'auth 仅用于个人模式（live）；示例模式不需要凭证，也不会显示任何个人授权信息。');
      const sub=rest[0];
      if(!['status','import','revoke','history','export-history'].includes(sub))return failOut(2,'用法：auth status|import <文件>|revoke|history|export-history <账户标识> <文件>。');
      if(rest.length!==(sub==='export-history'?3:sub==='import'?2:1))return failOut(2,'用法：auth status|import <文件>|revoke|history|export-history <账户标识> <文件>。');
      if(sub==='status')return send({ok:true,...credentialInfo(),historyAvailable:hasProfileHistory(),authorizationVerified:false});
      if(sub==='history')return send({ok:true,profiles:profileHistory(),note:'只显示历史空间标识、数量和更新时间；选择前请确认数据属于本人。'});
      if(sub==='export-history'){const p=historicalProfile(rest[1]),target=writePrivate(prepareOutput(ensureSafeOutput(rest[2])),JSON.stringify(p,null,2));return send({ok:true,path:target,bookmarks:listBookmarks(p.bookmarkEntries).length,cards:p.cards.length,reflections:p.reflections.length,note:'历史数据已导出，原文件保留。确认是本人同一账户的数据后，可用 backup import 显式恢复到当前空间。'});}
      if(connector)return failOut(2,'授权由 WorkBuddy 连接器管理。');
      if(sub==='import'){
        const file=rest[1];
        try{importCredential(resolve(file));}catch(e){
          if(e?.status===400)throw e; // 格式错误已有固定提示，不含文件内容
          return failOut(2,'无法读取指定的凭证文件（路径与内容不会显示）。请确认文件存在且有读取权限，不要把 Key 直接写在命令里。');
        }
        return send({ok:true,...credentialInfo(),historyAvailable:hasProfileHistory(),authorizationVerified:false,note:'凭证已以 0600 权限保存；若历史卡片暂不可见，可用 auth history 查看历史空间，再确认归属并恢复。环境变量配置存在时仍优先使用环境变量。'});
      }
      if(sub==='revoke'){
        revokeCredential();
        const remaining=!!getKey();
        const note=process.env.WEREAD_API_KEY?'已移除本机凭证文件；当前环境变量 WEREAD_API_KEY 仍提供凭证，授权仍然有效。如需彻底断开，请同时移除该环境变量后再执行 auth revoke。':'已移除本机凭证文件。';
        return send({ok:true,configured:remaining,note});
      }
    }
    return failOut(2,'未知命令。请用 --help 查看支持的命令。');
  }catch(e){
    return failOut(exitFor(e),e instanceof z.ZodError?'数据格式不正确，请检查输入。':(e.message||'操作未完成。'),{retryAt:e.retryAt,upgradeInfo:e.upgradeInfo});
  }
}

let isMain=false;
try{isMain=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(!connector&&isMain){
  // A pipe may still have buffered JSON after runCli resolves.
  runCli(process.argv.slice(2)).then(code=>{process.exitCode=code;},e=>{
    console.error(JSON.stringify({ok:false,error:{code:1,message:e?.message||'操作未完成。'}}));
    process.exitCode=1;
  });
}
