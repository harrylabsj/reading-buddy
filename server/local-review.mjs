import {reviewPeriods,reviewLabels,inRange,reviewStats,coverageText} from './review-period.mjs';
import {z} from 'zod';
import {dayKey, duration, periodRange, safeSlice, normalizeText} from './domain.mjs';
import {dedupeBookmarkEntries} from './bookmarks.mjs';
import {noteCatalog} from './selection.mjs';

const ids = z.array(z.string().min(1)).max(20).default([]);
const request = z.object({
  period: z.enum(reviewPeriods), start:z.string().optional(), end:z.string().optional(), offset: z.number().int().min(0).default(0),
  bookmarkIds: ids, cardIds: ids, noteIds: ids, priorIds: ids
}).strict();
function invalid(message) { throw Object.assign(new Error(message), {status:400}); }

// The directory carries only identifiers, titles and dates. Never fall back to all
// entries if a requested identifier is missing from the current profile or period.
export function localReview(profile, input, today = dayKey(new Date(), profile.settings.timeZone)) {
  const {period, offset, bookmarkIds, cardIds, noteIds, priorIds} = request.parse(input);
  const range = periodRange(today, period, input);
  const label = reviewLabels[period];
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone:profile.settings.timeZone, year:'numeric', month:'2-digit', day:'2-digit'
  });
  const date = stamp => formatter.format(new Date(stamp));
  const inside = day => inRange(day,range);
  const byTime = (a,b) => (Date.parse(a.savedAt) - Date.parse(b.savedAt)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const entries = dedupeBookmarkEntries(profile.bookmarkEntries || []).sort(byTime);
  const bookmarks = entries.filter(b => inside(date(b.savedAt)));
  const cards = profile.cards.filter(c => c.kind === 'card' && inside(date(c.updatedAt)));
  const notes = (profile.snapshot?.notes || []).filter(n => inside(n.date));
  const page = rows => rows.slice(offset,offset+30);
  const total = Math.max(bookmarks.length,cards.length,notes.length);
  const byId = new Map(entries.map(b => [b.id,b]));
  const bookmarkCatalog = page(bookmarks).map(({id,title,savedAt,parent,key}) => {
    const prior = byId.get(parent);
    return {id,title:safeSlice(title,200),date:date(savedAt),
      ...(prior && prior.key === key && date(prior.savedAt) < range.start ? {priorId:prior.id} : {})};
  });
  const cardCatalog = page(cards).map(c => ({id:c.id,title:c.title,date:date(c.updatedAt)}));
  const pick = (rows, requested) => {
    const wanted = new Set(requested);
    const found = rows.filter(row => wanted.has(row.id));
    if (found.length !== wanted.size) invalid('所选材料不存在或不在本次复盘周期内。');
    return found;
  };
  const chosen = pick(bookmarks,bookmarkIds);
  const prior = priorIds.length ? pick(entries.filter(b => date(b.savedAt) < range.start &&
    chosen.some(c => c.parent === b.id && c.key === b.key)),priorIds) : [];
  const selectedCards = pick(cards,cardIds);
  const selectedNotes = pick(notes,noteIds);
  const count = chosen.length + prior.length + selectedCards.length + selectedNotes.length;
  if (count > 20) invalid('每次至多选 20 条材料，请分批复盘。');

  const title = label+'阅读复盘';
  const parts = ['# '+title, range.start+' — '+range.end];
  const stats = count ? null : reviewStats(profile.snapshot,period,range);
  const finished = (profile.snapshot?.books || []).filter(b => inside(b.finishDate));
  if (stats) {
    const coverage=coverageText(stats);
    if (coverage) parts.push(coverage);
    if (stats.totalSeconds != null) parts.push('阅读时长　'+duration(stats.totalSeconds));
    else if (stats.source==='daily') parts.push('已记录时长　'+duration(stats.recordedSeconds));
    if (stats.readDays != null) parts.push('有效阅读天数　'+stats.readDays+' 天');
    else if (stats.source==='daily') parts.push('已记录的有效阅读天数　'+stats.recordedReadDays+' 天');
  }
  if (!count && finished.length) parts.push('已核对的读完记录　'+finished.slice(0,30).map(b=>'《'+safeSlice(b.title,200)+'》').join('、'));
  const summary = '读书讨论 '+bookmarks.length+' 条 · 读书卡片 '+cards.length+' 张 · 笔记 '+notes.length+' 条';
  const hint = total ? '请选出想回顾的讨论记录、读书卡片或笔记。' : label+'还没有可选材料。贴一句你读过的话，就可以开始回顾。';
  let remaining = 12000, truncated = false;
  const take = (text, limit=800) => {
    if (!text) return '';
    const excerpt = safeSlice(text, Math.min(limit, remaining));
    remaining -= excerpt.length;
    if (excerpt.length < text.length) truncated = true;
    return excerpt || '（已达节选上限）';
  };
  if (!count) parts.push(summary,hint);
  const groups = new Map();
  for (const entry of [...prior,...chosen]) {
    if (!groups.has(entry.key)) groups.set(entry.key,[]);
    groups.get(entry.key).push(entry);
  }
  const seen = new Set();
  const normalize = normalizeText;
  for (const rows of groups.values()) {
    const last = rows.at(-1);
    const lines = ['## 《'+safeSlice(last.title,200)+'》', '共读问题　'+take(last.question,500)];
    for (const [i,entry] of rows.entries()) {
      const {source,judgment} = entry;
      const when = prior.includes(entry) ? '此前' : rows.length === 1 ? '我的判断' : i === 0 ? '起初' : '后来';
      lines.push(when+'（'+date(entry.savedAt)+'）　'+take(judgment,1500));
      if(entry.discussion?.reasoning) lines.push('我的思路　'+take(entry.discussion.reasoning));
      if(entry.discussion?.assistant) lines.push('AI 提出的角度　'+take(entry.discussion.assistant));
      seen.add(normalize(judgment));
      const quote = source.kind === 'manual' ? source.excerpt : source.quote;
      if (quote) {
        seen.add(normalize(quote));
        const sourceLabel=source.kind==='manual'?'手工摘录':'划线'+(source.chapter?' · '+safeSlice(source.chapter,120):'');
        lines.push(sourceLabel+'　'+take(quote));
      }
      if (source.thought) lines.push('原有批注　'+take(source.thought));
      if (source.truncated) truncated=true;
    }
    if((period==='weekly'||period==='last-week') && rows.length>1 && !truncated && normalize(rows[0].question)===normalize(last.question)){
      lines.push(normalize(rows[0].judgment)===normalize(last.judgment)
        ? '首尾判断文字相同，哪条依据让你更确定？'
        : '首尾表述不同，哪些想法改变了，哪些仍然保留？');
    }
    lines.push('下次接着想　'+take(last.nextQuestion,500));
    parts.push(lines.join('\n\n'));
  }
  for (const n of selectedNotes) {
    const lines = ['## 《'+safeSlice(n.title,200)+'》 '+safeSlice(n.chapter,120)];
    if (chosen.some(b=>b.source.kind==='note' && b.source.noteId===n.id &&
        b.source.quote===safeSlice(n.quote,800) && b.source.thought===safeSlice(n.thought,800))) continue;
    if (n.quote) seen.add(normalize(n.quote));
    if (n.thought) seen.add(normalize(n.thought));
    if (n.quote) lines.push('原文摘录　'+take(n.quote));
    if (n.thought) lines.push('我的想法　'+take(n.thought));
    parts.push(lines.join('\n\n'));
  }
  for (const c of selectedCards) {
    const key = normalize(c.body);
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push('## 读书卡片 · '+c.title+'（'+date(c.updatedAt)+'）'+(c.origin==='workbuddy'?' · AI 整理':'')+'\n\n'+take(c.body,2000));
  }
  if (truncated) parts.push('仅展示节选，部分材料可能未显示。请缩小范围分批回顾。');
  return {title,kind:period,range,stats,body:parts.join('\n\n'),summary,hint,
    scope:count?'selected-materials':'catalog',truncated,
    noteCatalog:noteCatalog(page(notes)),bookmarkCatalog,cardCatalog,
    availableNotes:notes.length,availableBookmarks:bookmarks.length,availableCards:cards.length,
    catalogTruncated:offset+30<total,nextOffset:offset+30<total?offset+30:null,
    noteIds:selectedNotes.map(n=>n.id),bookmarkIds:chosen.map(b=>b.id),cardIds:selectedCards.map(c=>c.id),
    priorIds:prior.map(b=>b.id),syncedAt:profile.snapshot?.syncedAt??null};
}
