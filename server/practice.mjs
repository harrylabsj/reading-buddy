import {randomUUID} from 'node:crypto';
import {dayKey,shiftDay} from './domain.mjs';
import {dedupeBookmarkEntries} from './bookmarks.mjs';
import {enrollment} from './practice-schema.mjs';

const stages=[
  '试着用自己的话解释，这个问题为什么值得想？',
  '不看上次的笔记，你还能复述当时的理解吗？',
  '现在还同意当时的判断吗？先说说今天的看法。',
  '最近遇到过一个能印证或反驳它的生活场景吗？',
  '这段时间实际用过这个想法吗？你会怎样修正它？'
];
const fail=message=>{throw Object.assign(new Error(message),{status:400});};
const pending=entry=>!entry.paused && entry.due!==null;

export function practiceSummary(profile,today){
  const items=profile.practice?.items??[];
  const active=items.filter(pending).sort((a,b)=>a.due.localeCompare(b.due));
  return {total:items.length,due:active.filter(x=>x.due<=today).length,
    paused:items.filter(x=>x.paused).length,finished:items.filter(x=>x.due===null).length,
    next:active[0]?.due??null,reminders:profile.practice?.reminders??false};
}

// Local calendar dates only. A missed review never causes several tasks to be
// completed at once. Each next interval starts on the actual completion date.
export function practice(profile,op,args={},now=new Date()){
  const today=dayKey(now,profile.settings.timeZone);
  const state=profile.practice??{items:[],reminders:false,lastNotice:null};
  const {items}=state;
  const summary=()=>practiceSummary(profile,today);
  const records=new Map(dedupeBookmarkEntries(profile.bookmarkEntries).map(row=>[row.id,row]));
  const due=items.filter(x=>pending(x)&&x.due<=today).sort((a,b)=>a.due.localeCompare(b.due));
  const commit=()=>{profile.practice=state;return {today,...summary()};};
  if(op==='list')return {today,...summary(),items:items.map(x=>({...x,title:records.get(x.id)?.title}))};
  if(op==='add'){
    const {ids,days}=enrollment.parse(args.input);
    if(ids.some(id=>!records.has(id)))fail('请只选择当前空间已有的讨论记录。');
    const added=ids.filter(id=>!items.some(x=>x.id===id));
    if(items.length+added.length>500)fail('复习计划最多保留 500 条，请先移除已完成的条目。');
    for(const id of added)items.push({id,days:[...days],step:0,due:today,paused:false,revision:randomUUID(),retries:0});
    return {...commit(),added:added.length};
  }
  if(op==='reminders'){
    if(!['on','off'].includes(args.setting))fail('请选择 on 或 off。');
    if(args.setting==='on'&&!items.some(pending))fail('先添加或恢复一条复习计划。');
    state.reminders=args.setting==='on';
    return {...commit(),hostScheduled:false};
  }
  if(op==='notice'){
    if(!state.reminders||!due.length||(state.lastNotice&&state.lastNotice>=today))return {action:'silent'};
    state.lastNotice=today;
    commit();
    return {action:'send',message:'今天有读书卡待复习。打开读书搭子，说“开始复习”，先凭记忆想一想。'};
  }
  const activeDue=due.filter(x=>records.has(x.id));
  if(op==='next'&&!activeDue.length)return {state:'none',today,...summary()};
  const item=op==='next'?activeDue[0]:items.find(x=>x.id===args.id);
  if(!item)fail('找不到复习条目，请先查看计划。');
  if(op==='remove'){
    if(item.revision!==args.revision)fail('复习进度已改变，请刷新计划后再操作。');
    items.splice(items.indexOf(item),1);
    if(!items.some(pending))state.reminders=false;
    return commit();
  }
  if(!records.has(item.id))fail('找不到对应讨论记录，请先移除这条复习条目。');
  const row=records.get(item.id);
  if(op==='next'){
    return {state:'prompt',id:item.id,revision:item.revision,title:row.title,
      question:row.question,prompt:stages[item.step],stage:item.step+1,day:item.days[item.step]};
  }
  if(item.revision!==args.revision)fail('复习进度已改变，请刷新计划后再操作。');
  if(!item.due)fail('这条复习已经完成。');
  if(op==='pause'||op==='resume'){
    item.paused=op==='pause';
  }else{
    if(!due.includes(item))fail('这条复习已暂停或尚未到期。');
    if(op==='reveal'){
      const s=row.source;
      const excerpt=s.kind==='manual'?s.excerpt:s.quote;
      const opening=['《'+row.title+'》',excerpt?'原摘录：“'+excerpt+'”':'',
        s.thought?'原批注：“'+s.thought+'”':'',s.truncated?'以上仅为节选。':'',
        '当时的判断：“'+row.judgment+'”'].filter(Boolean).join('\n');
      return {state:'revealed',id:item.id,revision:item.revision,title:row.title,opening,
        judgment:row.judgment,excerpt,
        thought:s.thought,chapter:s.chapter,truncated:s.truncated??false,nextQuestion:row.nextQuestion};
    }
    if(op!=='rate'||!['good','again','later'].includes(args.result))fail('请选 good、again 或 later。');
    if(args.result==='good'){
      const previous=item.days[item.step++];
      item.due=item.step===stages.length?null:shiftDay(today,item.days[item.step]-previous);
      if(!items.some(pending))state.reminders=false;
    }else{
      const delay=args.result==='again'?1:args.delay;
      if(!Number.isInteger(delay)||delay<1||delay>90)fail('延后时间应为 1 至 90 天。');
      if(args.result==='again')item.retries++;
      item.due=shiftDay(today,delay);
    }
  }
  item.revision=randomUUID();
  const receipt=op!=='rate'?undefined:item.due===null?'已完成这条记录的五轮复习。':
    ({good:'已记为想起来了。',again:'保留本轮，明天再试。',later:'已延后本轮。'})[args.result]+'下次复习日期：'+item.due+'。';
  return {...commit(),item:{...item},receipt};
}

export const operations={
  list:[],next:[],add:['input'],reveal:['id','revision'],rate:['id','revision','result','delay'],
  pause:['id','revision'],resume:['id','revision'],remove:['id','revision'],
  reminders:['setting'],notice:[]
};
