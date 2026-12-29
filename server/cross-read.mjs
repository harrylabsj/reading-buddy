import {z} from 'zod';
import {literal} from './reading-journey.mjs';
import {dayKey,normalizeText} from './domain.mjs';
import {dedupeBookmarkEntries} from './bookmarks.mjs';

export const recordId=z.string().regex(/^[a-f0-9]{64}$/);
export const uniqueIds=(max,min=1)=>z.array(recordId).min(min).max(max).refine(a=>new Set(a).size===a.length);
export function invalid(message){throw Object.assign(new Error(message),{status:400});}
export function selectRows(profile,ids){
  const index=new Map(dedupeBookmarkEntries(profile.bookmarkEntries).map(r=>[r.id,r]));
  return ids.map(id=>index.get(id)??invalid('部分记录不在当前空间，请重新选材。'));
}
export const excerpt=row=>row.source.kind==='manual'?row.source.excerpt:row.source.quote;

const request=z.object({
  theme:z.string().trim().min(1).max(160),ids:uniqueIds(12,2),
  insights:z.array(z.object({
    kind:z.enum(['共同点','互补','分歧','待核实']),text:z.string().trim().min(1).max(500),refs:uniqueIds(12,2)
  }).strict()).max(8).default([])
}).strict();

export function crossRead(profile,input){
  const {theme,ids,insights}=request.parse(input);
  const rows=selectRows(profile,ids);
  const books=new Map(rows.map(r=>[r.key,r.title]));
  if(books.size<2)invalid('跨书思考至少需要两本不同的书。');
  const lines=['# '+literal(theme),'## 主题阅读路线',[...books.values()].map(t=>'《'+literal(t)+'》').join(' → ')];
  const sources=rows.map((r,i)=>({ref:'S'+(i+1),id:r.id,title:r.title}));
  for(const [i,r] of rows.entries()){
    const date=dayKey(new Date(r.savedAt),profile.settings.timeZone);
    const s=r.source;
    lines.push('## '+sources[i].ref+' · 《'+literal(r.title)+'》 · '+date,
      '共读问题　'+literal(r.question),'我的判断　'+literal(r.judgment));
    if(excerpt(r))lines.push((s.kind==='manual'?'手工摘录':'划线'+(s.chapter?' · '+literal(s.chapter):''))+'　'+literal(excerpt(r)));
    if(s.thought)lines.push('原有批注　'+literal(s.thought));
    if(s.truncated)lines.push('材料为节选。');
  }
  const groups=new Map();
  for(const [i,r] of rows.entries()){
    const question=normalizeText(r.question);
    if(!groups.has(question))groups.set(question,[]);
    groups.get(question).push(i);
  }
  const linked=indices=>new Set(indices.map(i=>rows[i].key)).size>=2;
  const refs=indices=>indices.map(i=>sources[i].ref).join('、');
  for(const [q,indices] of groups)if(linked(indices))lines.push('跨书同题 · '+refs(indices)+'　'+literal(q));
  if(insights.length)lines.push('## 跨书对照 · AI 解读');
  for(const item of insights){
    const indices=item.refs.map(id=>ids.indexOf(id));
    if(indices.includes(-1)||!linked(indices))invalid('每条解读须引用选定范围内的至少两本书。');
    lines.push('**'+item.kind+' · '+refs(indices)+'**　'+literal(item.text));
  }
  lines.push('## 下一问','关于“'+literal(theme)+'”，哪一种情境会让其中一条判断不再成立？');
  const markdown=lines.join('\n\n')+'\n';
  if(markdown.length>12000)invalid('对照材料过长，请减少所选条目。');
  return {sources,bookCount:books.size,markdown};
}
