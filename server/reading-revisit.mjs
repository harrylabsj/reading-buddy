import {randomInt} from 'node:crypto';
import {dayKey,periodRange} from './domain.mjs';
import {bookmarkHistory,dedupeBookmarkEntries,listBookmarks} from './bookmarks.mjs';

function invalid(message){ throw Object.assign(new Error(message),{status:400}); }

export function revisit(profile,key,ids=[],kind='question',now=new Date()){
  if(!key && !ids.length) invalid('请先指定一本书或选定讨论记录。');
  if(!['question','random','latest'].includes(kind)) invalid('请选择 question、random 或 latest。');
  const zone=profile.settings.timeZone;
  let rows=key?bookmarkHistory(profile.bookmarkEntries,key):dedupeBookmarkEntries(profile.bookmarkEntries);
  if(ids.length){
    const selected=new Set(ids);
    rows=rows.filter(row=>selected.has(row.id))
      .sort((a,b)=>(Date.parse(b.savedAt)-Date.parse(a.savedAt))||(a.id<b.id?1:a.id>b.id?-1:0));
    if(ids.length>20 || selected.size!==ids.length || rows.length!==ids.length)
      invalid('请在选定范围内选择 1 到 20 条不同记录。');
  }
  if(kind==='question'){
    const pool=ids.length?rows:listBookmarks(rows);
    const {start}=periodRange(dayKey(now,zone),'weekly');
    const week=Math.floor(Date.parse(start)/604800000);
    const row=pool[((week%pool.length)+pool.length)%pool.length];
    return {kind,weekOf:start,id:row.id,title:row.title,date:dayKey(new Date(row.savedAt),zone),question:row.nextQuestion};
  }
  const candidates=rows.filter(({source:s})=>s.kind==='manual'||Boolean(s.quote?.trim()));
  if(!candidates.length) return {kind,state:'no-excerpt'};
  const row=kind==='random'?candidates[randomInt(candidates.length)]
    :candidates.sort((a,b)=>(Date.parse(b.savedAt)-Date.parse(a.savedAt))||(a.id<b.id?1:a.id>b.id?-1:0))[0];
  const s=row.source;
  return {kind,id:row.id,title:row.title,date:dayKey(new Date(row.savedAt),zone),
    excerpt:s.kind==='manual'?s.excerpt:s.quote,source:s.kind,chapter:s.chapter||'',truncated:!!s.truncated};
}

// WorkBuddy owns the actual task and its lifecycle. Never embed private text in it.
export function weeklyPlan(weekday,time,timeZone){
  if(!/^[1-7]$/.test(weekday)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!timeZone)
    invalid('请指定星期 1 到 7、24 小时制 HH:MM 和时区。');
  let zone;
  try{ zone=new Intl.DateTimeFormat('zh-CN',{timeZone}).resolvedOptions().timeZone; }
  catch{ invalid('请检查时区。'); }
  return {state:'preview',name:'读书搭子 · 每周一问',weekday:Number(weekday),time,timeZone:zone,
    message:'这一周，有哪句话让你改变了看法？打开读书搭子，说“每周一问”，接着聊。'};
}
