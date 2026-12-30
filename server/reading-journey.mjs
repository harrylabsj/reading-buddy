import {bookmarkHistory} from './bookmarks.mjs';
import {dayKey,normalizeText} from './domain.mjs';

function invalid(message){ throw Object.assign(new Error(message),{status:400}); }

// Keep personal material literal when a Markdown reader renders the export.
export const literal = text => text.replace(/\s+/gu,' ').trim()
  .replace(/[\\`*_{}[\]()#+.!|~$-]/gu,'\\$&')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function readingJourney(profile,key,ids=[],offset=0){
  if(!Number.isInteger(offset)||offset<0) invalid('翻页偏移量必须是非负整数。');
  const rows=bookmarkHistory(profile.bookmarkEntries,key).reverse();
  const date=row=>dayKey(new Date(row.savedAt),profile.settings.timeZone);
  const title=rows.at(-1).title;
  if(!ids.length){
    const items=rows.slice(offset,offset+20).map((row,i)=>({id:row.id,number:offset+i+1,date:date(row)}));
    return {title,items,total:rows.length,nextOffset:offset+20<rows.length?offset+20:null};
  }
  const wanted=new Set(ids);
  const selected=rows.filter(row=>wanted.has(row.id));
  if(ids.length>10 || wanted.size!==ids.length || selected.length!==ids.length)
    invalid('请选择同一本书的 1 至 10 条不同记录。');
  const first=selected[0], last=selected.at(-1);
  const same=normalizeText(first.judgment)===normalizeText(last.judgment);
  const heading=selected.length===1?'共读起点':'观点变化卡';
  const lines=['# '+heading+' · 《'+literal(title)+'》'];
  if(selected.length>1) lines.push(same?'首尾判断文字相同，可对照依据。':'首尾表述不同，你的看法变了吗？');
  for(const [index,row] of selected.entries()){
    const s=row.source;
    const label=s.kind==='manual'?'手工摘录':'划线'+(s.chapter?' · '+literal(s.chapter):'');
    const quote=s.kind==='manual'?s.excerpt:s.quote;
    lines.push('## '+date(row)+' · '+(selected.length===1?'当时':index===0?'起初':row===last?'最近一次选材':'后来'),
      '**共读问题**　'+literal(row.question),'**我的判断**　'+literal(row.judgment));
    if(row.discussion?.reasoning) lines.push('**我的思路**　'+literal(row.discussion.reasoning));
    if(row.discussion?.assistant) lines.push('**AI 提出的角度**　'+literal(row.discussion.assistant));
    if(quote) lines.push('**'+label+'**　'+literal(quote));
    if(s.thought) lines.push('**我的批注**　'+literal(s.thought));
    if(s.truncated) lines.push('此处仅为节选。');
    lines.push('**下次想问**　'+literal(row.nextQuestion));
  }
  const markdown=lines.join('\n\n')+'\n';
  if(markdown.length>12000) invalid('材料超过长度上限，请分批选取。');
  return {title,ids:selected.map(row=>row.id),markdown};
}
