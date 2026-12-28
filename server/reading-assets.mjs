import {z} from 'zod';
import {dayKey} from './domain.mjs';
import {uniqueIds,selectRows,excerpt,invalid} from './cross-read.mjs';
import {effects} from './reading-actions.mjs';

const year=z.number().int().min(1000).max(9999);
const catalog=z.object({year,offset:z.number().int().min(0).default(0)}).strict();
const selection=z.object({year,ids:uniqueIds(500),actionIds:z.array(z.string().uuid()).max(100).default([]),
  quoteIds:uniqueIds(100,0).default([])}).strict();
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const norm=s=>s.trim().replace(/\s+/gu,' ');
const date=(p,row)=>dayKey(new Date(row.savedAt),p.settings.timeZone);
const quoteFor=(p,r)=>({id:r.id,title:r.title,date:date(p,r),excerpt:excerpt(r),
  source:r.source.kind==='manual'?'手工摘录':r.source.chapter||'划线',truncated:!!r.source.truncated});

export function quotes(p,op,input){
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
  const req=(op==='catalog'?catalog:selection).parse(input);
  const within=s=>s?.startsWith(req.year+'-');
  const records=p.bookmarkEntries.filter(r=>within(date(p,r))).sort((a,b)=>a.savedAt.localeCompare(b.savedAt));
  const actions=(p.actions??[]).filter(a=>within(a.start)||within(a.outcome?.date)||a.logs.some(l=>within(l.date)));
  if(op==='catalog'){
    const page=a=>a.slice(req.offset,req.offset+30);
    return {year:req.year,records:page(records).map(r=>({id:r.id,title:r.title,date:date(p,r),starred:p.favorites?.includes(r.id)??false})),
      actions:page(actions).map(a=>({id:a.id,sourceId:a.sourceId,start:a.start,end:a.end})),
      nextOffset:req.offset+30<Math.max(records.length,actions.length)?req.offset+30:null};
  }
  if(op!=='report')invalid('请选择 catalog 或 report。');
  const ids=new Set(req.ids);
  const rows=records.filter(r=>ids.has(r.id));
  const chosen=actions.filter(a=>req.actionIds.includes(a.id));
  if(rows.length!==ids.size||chosen.length!==req.actionIds.length)invalid('材料重复、缺失或不属于所选年份。');
  if(req.quoteIds.some(id=>!ids.has(id)||!p.favorites?.includes(id)))invalid('请选择本年度已选书签中的收藏金句。');
  const questions=new Map(),books=new Map(),changes=[],byId=new Map(rows.map(r=>[r.id,r]));
  for(const row of rows){
    const q=norm(row.question);
    books.set(row.key,row.title);
    if(!questions.has(q))questions.set(q,{question:q,links:new Map(),count:0});
    const point=questions.get(q);
    point.links.set(row.key,row.title);
    point.count++;
    const parent=byId.get(row.parent);
    if(parent&&parent.key===row.key&&norm(parent.question)===q&&norm(parent.judgment)!==norm(row.judgment))
      changes.push({title:row.title,question:q,before:parent.judgment,after:row.judgment,date:date(p,row)});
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
  return {year:req.year,bookTitles:[...books.values()],count:rows.length,map,changes,highlights,trials,suggestion};
}

export function annualHtml(data){
  const {year,bookTitles,count,map,changes,highlights,trials,suggestion}=data;
  const section=(name,body)=>'<section><h2>'+name+'</h2>'+body+'</section>';
  const block=(name,body)=>'<article><h3>'+esc(name)+'</h3>'+body+'</article>';
  const pills=names=>names.map(t=>'<span>'+esc(t)+'</span>').join(' ');
  const top=map.slice(0,10).map((x,i)=>block((i+1)+'　'+x.question,'<small>'+x.count+' 条记录</small><div>'+pills(x.titles)+'</div>')).join('');
  const rest=map.slice(10).map(x=>block(x.question,pills(x.titles))).join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<title>${year} · 我的阅读年记</title><style>
*{box-sizing:border-box}body{background:#f7f4ed;color:#233d35;margin:0;font:17px/1.8 -apple-system,"PingFang SC",sans-serif;overflow-wrap:anywhere}
main{max-width:850px;margin:auto;padding:5vw 6%}header{border-top:5px solid #225947;padding:22px 0}
h1,h2,blockquote{font-family:"Songti SC",serif}h1{font-size:clamp(32px,6vw,54px);line-height:1.2;margin:22px 0}
small,footer{color:#655849}section{border-top:1px solid #c4bda9;padding:14px 0 26px}h2{font-size:25px}
article{break-inside:avoid;padding:10px 0}h3{margin:0;font-size:18px}p{margin:6px 0}
span{display:inline-block;padding:3px 10px;margin:5px 3px 0 0;background:#e2ece2;border-radius:6px;font-size:15px;max-width:100%}
blockquote{font-size:21px;margin:12px 0;padding-left:18px;border-left:3px solid #bd793c}summary{cursor:pointer}
@media print{body{background:white}main{padding:0}details>*{display:block}}
</style><main><header><small>读书搭子　／　${year} 年度回顾</small><h1>这一年，我在追问什么？</h1>
<p>${bookTitles.length} 本书留下了 ${count} 条记录，串起 ${map.length} 个问题。</p>${pills(bookTitles)}
</header>${section('问题地图','<small>按所选记录中的出现次数排序。书名表示该问题的出处。</small>'+top+(rest?'<details><summary>其余问题</summary>'+rest+'</details>':''))}
${section('判断的前后对照','<small>只比较同书同题的相邻版本，文字不同不一定代表观点转变。</small>'+(
changes.slice(-5).reverse().map(x=>block(x.title+' · '+x.date,'<p>'+esc(x.question)+'</p><p>起初　'+esc(x.before)+'</p><p>后来　'+esc(x.after)+'</p>')).join('')||'<p>暂无可对照的记录。</p>'))}
${section('我选的金句',highlights.map(h=>'<blockquote>'+esc(h.excerpt)+'</blockquote><small>'+esc(h.title)+' · '+esc(h.source)+' · '+h.date+(h.truncated?' · 节选':'')+'</small>').join('')||'<p>这次没有选取金句。</p>')}
${section('付诸行动',trials.map(t=>block(t.task,'<p>本年已做 '+t.done+' 天，明确没做 '+t.missed+' 天。</p>'+(t.outcome?'<p>我的自评 · '+effects[t.outcome.effect]+'　'+esc(t.outcome.reflection)+'</p>':'<small>尚无本年自评。</small>'))).join('')||'<p>未选取实践记录。</p>')}
${section('下一年的阅读建议','<p>'+esc(suggestion)+'</p>')}<footer>本机私有快照 · 仅统计所选书签与实践，不代表全年读完的书目。</footer></main></html>`;
}
