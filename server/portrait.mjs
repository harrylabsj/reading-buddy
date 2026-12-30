import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {dedupeBookmarkEntries} from './bookmarks.mjs';

const tags=z.array(z.string().trim().min(1).max(48)).max(8)
  .refine(tags=>new Set(tags).size===tags.length,'标签不能重复');
const selection=z.object({
  ids:z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(60)
    .refine(ids=>new Set(ids).size===ids.length),
  genres:tags,topics:tags,style:z.enum(['question','compare','apply','neutral'])
}).strict();
export const portraitSchema=z.object({
  revision:z.string().uuid(),selection:selection.nullable()
}).strict();

const invalid=message=>{throw Object.assign(new Error(message),{status:400});};
export const styles={question:'一次只问一个问题',compare:'对照不同解释',apply:'联系日常实践',neutral:'跟随本次提问'};
const normalize=s=>String(s??'').normalize('NFC').replace(/\s+/gu,' ').trim();

function describe(profile,s){
  const wanted=new Set(s.ids);
  const rows=dedupeBookmarkEntries(profile.bookmarkEntries).filter(b=>wanted.has(b.id))
    .sort((a,b)=>(Date.parse(a.savedAt)-Date.parse(b.savedAt))||(a.id<b.id?-1:a.id>b.id?1:0));
  if(rows.length!==wanted.size) invalid('部分讨论记录不在当前空间，请重新选择。');
  const books=new Map(), questions=new Map();
  for(const row of rows){
    if(!books.has(row.key)) books.set(row.key,{key:row.key,title:row.title,ids:[],comparisons:[]});
    const book=books.get(row.key);
    book.ids.push(row.id);
    const question=normalize(row.question);
    if(!questions.has(question)) questions.set(question,[]);
    questions.get(question).push(row.id);
    const earlier=rows.find(b=>b.id===row.parent && b.key===row.key);
    if(earlier && normalize(earlier.question)===question && normalize(earlier.judgment)!==normalize(row.judgment))
      book.comparisons.push([earlier.id,row.id]);
  }
  const recurring=[...questions].filter(([,ids])=>ids.length>1).map(([question,ids])=>({question,ids}));
  const byCount=[...books.values()].sort((a,b)=>b.ids.length-a.ids.length);
  const suggestion=recurring.length?'选一个反复出现的问题，看看不同记录给出了哪些依据。':
    s.style==='apply'?'选一条判断，想一个明天能试的小行动。':
    s.style==='compare'?'选一段话，试着为另一种解释找依据。':'选一句刚读到的话，说说为什么停下来。';
  return {selection:s,styleLabel:styles[s.style],books:byCount,recurring,suggestion};
}

export function portrait(profile,action='show',input,revision){
  const current=profile.portrait;
  const previous=current?.revision??'new';
  if(action==='show'){
    if(input!==undefined||revision!==undefined)invalid('查看画像不需要附加参数。');
    return current?.selection?{state:'saved',revision:previous,...describe(profile,current.selection)}:
      {state:'empty',revision:previous};
  }
  if(!['preview','save','clear'].includes(action))invalid('请选择 show、preview、save 或 clear。');
  if(action!=='preview' && revision!==previous)invalid('画像已变化，请重新查看并核对。');
  if(action==='clear'){
    if(input!==undefined||!current?.selection)invalid('没有可清除的画像或参数不符。');
    profile.portrait={revision:randomUUID(),selection:null};
    return {state:'cleared',revision:profile.portrait.revision};
  }
  const s=selection.parse(input);
  if(!s.ids.length&&!s.genres.length&&!s.topics.length&&s.style==='neutral')invalid('请选择讨论记录或填写阅读偏好。');
  const result=describe(profile,s);
  if(action==='preview')return {state:'preview',revision:previous,...result};
  profile.portrait={revision:randomUUID(),selection:s};
  return {state:'saved',revision:profile.portrait.revision,...result};
}
