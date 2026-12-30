import {z} from 'zod';
import {dayKey,normalizeText} from './domain.mjs';
import {dedupeBookmarkEntries} from './bookmarks.mjs';
import {uniqueIds,selectRows,excerpt,invalid} from './cross-read.mjs';
export {annualHtml} from './annual-report.mjs';

const year=z.number().int().min(1000).max(9999);
const catalog=z.object({year,offset:z.number().int().min(0).default(0)}).strict();
const selection=z.object({year,ids:uniqueIds(500),actionIds:z.array(z.string().uuid()).max(100).default([]),
  quoteIds:uniqueIds(100,0).default([])}).strict();
const norm=normalizeText;
const date=(p,row)=>dayKey(new Date(row.savedAt),p.settings.timeZone);
const quoteFor=(p,r)=>({id:r.id,title:r.title,date:date(p,r),excerpt:excerpt(r),
  source:r.source.kind==='manual'?'手工摘录':r.source.chapter||'划线',truncated:!!r.source.truncated});

export function quotes(p,op,input){
  if(!['list','show','add','remove'].includes(op))invalid('请选择 list、show、add 或 remove。');
  if(op==='list'){
    const {offset}=z.object({offset:z.number().int().min(0).default(0)}).strict().parse(input);
    const all=p.favorites??[];
    return {total:all.length,items:selectRows(p,all.slice(offset,offset+20)).map(r=>({
      id:r.id,title:r.title,date:date(p,r)})),nextOffset:offset+20<all.length?offset+20:null};
  }
  const {ids}=z.object({ids:uniqueIds(20)}).strict().parse(input);
  const rows=selectRows(p,ids);
  const existing=new Set(p.favorites??[]);
  if(op==='show'){
    if(ids.some(id=>!existing.has(id)))invalid('请只选择收藏过的金句。');
    return {quotes:rows.map(r=>quoteFor(p,r))};
  }
  if(op==='add'){
    if(rows.some(r=>!excerpt(r)?.trim()))invalid('没有可核对的摘录，不能将批注当作原文。');
    ids.forEach(id=>existing.add(id));
    if(existing.size>1000)invalid('金句库已达 1000 条上限。');
  }else if(op==='remove')ids.forEach(id=>existing.delete(id));
  else invalid('请选择 list、show、add 或 remove。');
  p.favorites=[...existing];
  return {total:existing.size};
}

export function annual(p,op,input){
  if(!['catalog','report'].includes(op))invalid('请选择 catalog 或 report。');
  const req=(op==='catalog'?catalog:selection).parse(input);
  const within=s=>s?.startsWith(req.year+'-');
  const records=dedupeBookmarkEntries(p.bookmarkEntries).filter(r=>within(date(p,r)))
    .sort((a,b)=>(Date.parse(a.savedAt)-Date.parse(b.savedAt))||(a.id<b.id?-1:a.id>b.id?1:0));
  const actions=(p.actions??[]).filter(a=>within(a.start)||within(a.outcome?.date)||a.logs.some(l=>within(l.date)));
  if(op==='catalog'){
    const page=a=>a.slice(req.offset,req.offset+30);
    return {year:req.year,records:page(records).map(r=>({id:r.id,title:r.title,date:date(p,r),starred:p.favorites?.includes(r.id)??false})),
      actions:page(actions).map(a=>({id:a.id,sourceId:a.sourceId,start:a.start,end:a.end})),
      nextOffset:req.offset+30<Math.max(records.length,actions.length)?req.offset+30:null};
  }
  const ids=new Set(req.ids);
  const rows=records.filter(r=>ids.has(r.id));
  const chosen=actions.filter(a=>req.actionIds.includes(a.id));
  if(rows.length!==ids.size||chosen.length!==req.actionIds.length)invalid('材料重复、缺失或不属于所选年份。');
  if(req.quoteIds.some(id=>!ids.has(id)||!p.favorites?.includes(id)))invalid('请选择本年度已选讨论记录中的收藏金句。');

  const questions=new Map(),books=new Map(),bookCounts=new Map(),changes=[],byId=new Map(rows.map(r=>[r.id,r]));
  const monthly=Array.from({length:12},(_,i)=>({month:i+1,count:0,titles:new Set(),questions:new Set()}));
  const openLoops=new Map();

  const entries=[];
  for(const row of rows){
    const q=norm(row.question);
    const d=date(p,row);
    const m=Math.max(0,Math.min(11,Number(d.slice(5,7))-1));
    entries.push({title:row.title,date:d,question:q,judgment:row.judgment});
    books.set(row.key,row.title);
    bookCounts.set(row.key,(bookCounts.get(row.key)??0)+1);
    monthly[m].count++;
    monthly[m].titles.add(row.title);
    if(q)monthly[m].questions.add(q);
    if(row.nextQuestion?.trim()){
      openLoops.delete(row.key);
      openLoops.set(row.key,{title:row.title,date:d,question:row.nextQuestion.trim(),judgment:row.judgment||''});
    }
    if(!questions.has(q))questions.set(q,{question:q,links:new Map(),count:0});
    const point=questions.get(q);
    point.links.set(row.key,row.title);
    point.count++;
    const parent=byId.get(row.parent);
    if(parent&&parent.key===row.key&&Date.parse(parent.savedAt)<=Date.parse(row.savedAt)&&norm(parent.question)===q&&norm(parent.judgment)!==norm(row.judgment))
      changes.push({title:row.title,question:q,before:parent.judgment,after:row.judgment,beforeDate:date(p,parent),date:d});
  }

  const map=[...questions.values()].sort((a,b)=>b.count-a.count).map(x=>({question:x.question,titles:[...x.links.values()],count:x.count}));
  const trials=chosen.map(a=>{
    const logs=a.logs.filter(l=>within(l.date));
    return {task:a.task,done:logs.filter(l=>l.done).length,missed:logs.filter(l=>!l.done).length,
      outcome:within(a.outcome?.date)?a.outcome:null};
  });
  const highlights=req.quoteIds.map(id=>quoteFor(p,byId.get(id)));
  const next=map.find(x=>x.titles.length>1)??map[0];
  const suggestion='围绕“'+next.question+'”，'+(next.titles.length>1?'从这几本书中各找一条反例，再比较判断。':'找一本持不同观点的书，试着反驳原来的判断。');

  // 保留结构化报告字段，按书籍标识区分同名书。
  const deepBooks=[...bookCounts.entries()].filter(([,c])=>c>=2).sort((a,b)=>b[1]-a[1]).map(([key,count])=>({title:books.get(key),count}));
  const lightBooks=[...bookCounts.entries()].filter(([,c])=>c<2).map(([key,count])=>({title:books.get(key),count}));
  const focusRatio=books.size?Math.round((deepBooks.length/books.size)*100):0;
  const concentration=rows.length&&map.length?Math.round((map[0].count/rows.length)*100):0;
  const bandQuote=(highlights[0]?.excerpt)||rows[rows.length-1]?.judgment||next.question;
  const peakMonth=[...monthly].sort((a,b)=>b.count-a.count)[0];

  const result={
    year:req.year,
    bookTitles:[...books.values()],
    count:rows.length,
    map,
    changes,
    highlights,
    trials,
    suggestion,
    insights:{
      focusRatio,
      concentration,
      deepBooks,
      lightBooks,
      openLoops:[...openLoops.values()].slice(-6).reverse(),
      monthly:monthly.map(x=>({month:x.month,count:x.count,titles:[...x.titles],topQuestion:[...x.questions][0]||''})),
      peakMonth:peakMonth?.count?peakMonth.month:null,
      bandQuote
    }
  };
  // Only the in-process layout needs the full journal. Keep it out of the
  // structured CLI response, both JSON.stringify and object spread.
  return Object.defineProperty(result,'entries',{value:entries,enumerable:false});
}
