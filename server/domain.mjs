import {studySchema} from './study-schema.mjs';
import {shiftDay,periodRange,reviewPeriods,retainDays,validDate} from './review-period.mjs';
export {shiftDay,periodRange};
import {coachSchema} from './coach-schema.mjs';
import {actionsSchema} from './action-schema.mjs';
import {practiceSchema} from './practice-schema.mjs';
import {portraitSchema} from './portrait.mjs';
import { z } from 'zod';
import { bookmarkEntrySchema } from './bookmarks.mjs';
import {readerSessionSchema} from './readers-schema.mjs';

// Catalog scans usually format thousands of dates in one zone. Keep only
// the last formatter so switching profiles cannot grow a global zone cache.
let lastDayFormat;
export function dayKey(date = new Date(), zone = 'Asia/Shanghai') {
  if (!lastDayFormat || lastDayFormat.zone !== zone) {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
    lastDayFormat = { zone, formatter };
  }
  return lastDayFormat.formatter.format(date);
}
export const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export const safeSlice = (value, max) => String(value ?? '').slice(0, Math.max(0, max)).replace(/[\uD800-\uDBFF]$/, '');
export const normalizeText = value => String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
export function safeLink(value) {
  if (typeof value !== 'string') return null;
  try { const u = new URL(value); return u.protocol === 'weread:' || (u.protocol === 'https:' && (u.hostname === 'weread.qq.com' || u.hostname.endsWith('.weread.qq.com'))) ? value : null; } catch { return null; }
}
export function safeCover(value) {
  if (typeof value !== 'string') return null;
  try { const u = new URL(value); return u.protocol === 'https:' && ['qpic.cn', 'qq.com', 'qlogo.cn'].some(h => u.hostname === h || u.hostname.endsWith('.' + h)) ? value : null; } catch { return null; }
}
export function normalizePeriod(raw, mode, zone, now = new Date()) {
  const today = dayKey(now, zone), range = periodRange(today, mode), days = {};
  for (const [k, v] of Object.entries(raw.readTimes || {})) {
    let d; const stamp = Number(k);
    try { d = Number.isFinite(stamp) && stamp > 0 ? dayKey(new Date(stamp > 1e12 ? stamp : stamp * 1000), zone) : k.slice(0, 10); } catch { continue; }
    if (validDate(d) && d >= range.start && d <= today && finite(v) !== null) days[d] = v;
  }
  const out = { ...range, totalSeconds: finite(raw.totalReadTime), readDays: finite(raw.readDays), days, fetchedAt: now.toISOString(), source: '微信读书' };
  // Optional detail fields returned by /readdata/detail. Keep only what the server
  // actually returned — never synthesize missing counts or preferences.
  if (finite(raw.dayAverageReadTime) !== null) out.dayAverageReadTime = finite(raw.dayAverageReadTime);
  if (typeof raw.compare === 'number' && Number.isFinite(raw.compare)) out.compare = raw.compare;
  if (finite(raw.registTime) !== null) out.registTime = finite(raw.registTime);
  const readTimes = Object.fromEntries(Object.entries(raw.readTimes || {}).filter(([k, v]) => Number.isFinite(Number(k)) && Number(k) > 0 && finite(v) !== null));
  if (Object.keys(readTimes).length) out.readTimes = readTimes;
  if (Array.isArray(raw.readStat)) {
    const readStat = raw.readStat.filter(x => x && typeof x.stat === 'string' && x.stat.trim()).slice(0, 20).map(x => ({ stat: safeSlice(x.stat, 30), counts: typeof x.counts === 'number' && finite(x.counts) !== null ? x.counts : safeSlice(x.counts, 20) }));
    if (readStat.length) out.readStat = readStat;
  }
  if (Array.isArray(raw.readLongest)) {
    const topBooks = raw.readLongest.slice(0, 10).map(item => {
      const b = item?.book || {}, a = item?.albumInfo || {};
      return { bookId: b.bookId != null ? String(b.bookId).slice(0, 120) : '', title: safeSlice(b.title || a.name || '', 200), author: safeSlice(b.author || a.authorName || '', 200), cover: safeCover(b.cover || a.cover || ''), readTime: finite(item?.readTime) ?? 0, tags: Array.isArray(item?.tags) ? item.tags.map(t => safeSlice(t, 40)).filter(Boolean).slice(0, 5) : [] };
    }).filter(x => x.title);
    if (topBooks.length) out.topBooks = topBooks;
  }
  if (Array.isArray(raw.preferTime) && raw.preferTime.length === 24 && raw.preferTime.every(v => finite(v) !== null)) out.preferTime = raw.preferTime.map(Number);
  if (typeof raw.preferTimeWord === 'string' && raw.preferTimeWord.trim()) out.preferTimeWord = safeSlice(raw.preferTimeWord, 80);
  if (Array.isArray(raw.preferCategory)) {
    const cats = raw.preferCategory.filter(x => x && finite(x.readingTime) > 0 && (x.categoryTitle || x.title)).slice(0, 20).map(x => ({ title: safeSlice(x.categoryTitle || x.title, 60), readingCount: finite(x.readingCount), readingTime: finite(x.readingTime) }));
    if (cats.length) out.preferCategory = cats;
  }
  if (typeof raw.preferCategoryWord === 'string' && raw.preferCategoryWord.trim()) out.preferCategoryWord = safeSlice(raw.preferCategoryWord, 80);
  if (Array.isArray(raw.preferAuthor)) {
    const authors = raw.preferAuthor.filter(x => x && x.name && finite(x.count) !== null).slice(0, 20).map(x => ({ name: safeSlice(x.name, 100), count: finite(x.count) }));
    if (authors.length) out.preferAuthor = authors;
  }
  if (Array.isArray(raw.preferPublisher)) {
    const pubs = raw.preferPublisher.filter(x => x && x.name && finite(x.count) !== null).slice(0, 30).map(x => ({ name: safeSlice(x.name, 100), count: finite(x.count) }));
    if (pubs.length) out.preferPublisher = pubs;
  }
  return out;
}
export function normalizeShelf(raw, notebookRows = [], previous = []) {
  const old = new Map(previous.map(b => [b.id, b])), notes = new Map(notebookRows.map(b => [String(b.bookId), b]));
  return (raw.books || []).map(item => {
    const id = String(item.bookId), n = notes.get(id), prior = old.get(id);
    const progress = n ? finite(n.readingProgress) : prior?.progress ?? null;
    const done = item.finishReading === 1 || n?.markedStatus === 1 || progress === 100;
    return { id, title: safeSlice(item.title || n?.book?.title || '未命名书籍', 1000), author: safeSlice(item.author || n?.book?.author || '', 1000), cover: safeCover(item.cover || n?.book?.cover) || prior?.cover || null,
      progress, done, lastRead: finite(item.readUpdateTime), deepLink: safeLink(item.deepLink) || prior?.deepLink || null,
      rating: finite(item.newRating ?? n?.book?.newRating) ?? prior?.rating ?? null,
      readerCount: finite(item.readingCount ?? item.readerCount ?? item.totalReadCount ?? n?.book?.readingCount) ?? prior?.readerCount ?? null,
      weeklySeconds: null, reviewCount: n ? finite(n.reviewCount) : prior?.reviewCount ?? null,
      highlightCount: n ? finite(n.noteCount) : prior?.highlightCount ?? null, bookmarkCount: n ? finite(n.bookmarkCount) : prior?.bookmarkCount ?? null,
      finishDate: prior?.finishDate || null, notesFetchedAt: prior?.notesFetchedAt || null,
      noteRevision: n && [n.sort,n.noteCount,n.reviewCount].every(Number.isSafeInteger) ? [n.sort,n.noteCount,n.reviewCount].join(':') : null,
      detailFetchedAt: prior?.detailFetchedAt || null, notesSync: prior?.notesSync || null };
  }).sort((a, b) => (b.lastRead || 0) - (a.lastRead || 0));
}
export function normalizeShelfFolders(raw) {
  if (!Array.isArray(raw?.archive)) return [];
  return raw.archive.slice(0, 500).map((f, i) => ({
    id: `folder-${i}`,
    name: safeSlice(f?.name || `书单 ${i + 1}`, 120) || `书单 ${i + 1}`,
    bookIds: Array.isArray(f?.bookIds)
      ? [...new Set(f.bookIds.map(String))].filter(id => id && id.length <= 120).slice(0, 5000)
      : [],
  }));
}

const iso = z.string().datetime();
const nullableNumber = z.number().finite().nonnegative().nullable();
const periodSchema = z.object({ start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), totalSeconds: nullableNumber, readDays: nullableNumber, days: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.number().finite().nonnegative()), fetchedAt: iso, source: z.string().max(80),
  dayAverageReadTime: nullableNumber.optional(), compare: z.number().finite().optional(), registTime: nullableNumber.optional(),
  readTimes: z.record(z.string().max(20), z.number().finite().nonnegative()).optional(),
  readStat: z.array(z.object({ stat: z.string().max(30), counts: z.union([z.number().finite().nonnegative(), z.string().max(20)]) })).max(20).optional(),
  topBooks: z.array(z.object({ bookId: z.string().max(120), title: z.string().max(200), author: z.string().max(200), cover: z.string().max(3000).nullable(), readTime: z.number().finite().nonnegative(), tags: z.array(z.string().max(40)).max(5) })).max(10).optional(),
  preferTime: z.array(z.number().finite().nonnegative()).length(24).optional(), preferTimeWord: z.string().max(80).optional(),
  preferCategory: z.array(z.object({ title: z.string().max(60), readingCount: nullableNumber, readingTime: z.number().finite().nonnegative() })).max(20).optional(), preferCategoryWord: z.string().max(80).optional(),
  preferAuthor: z.array(z.object({ name: z.string().max(100), count: z.number().finite().nonnegative() })).max(20).optional(),
  preferPublisher: z.array(z.object({ name: z.string().max(100), count: z.number().finite().nonnegative() })).max(30).optional()
}).nullable();
const historySchema = z.record(z.iso.date(), z.object({seconds:z.number().finite().nonnegative(),fetchedAt:iso})).refine(rows=>Object.keys(rows).length<=730);
const bookSchema = z.object({ id: z.string().min(1).max(120), title: z.string().max(1000), author: z.string().max(1000), cover: z.string().max(3000).nullable(), progress: z.number().min(0).max(100).nullable(), done: z.boolean(), lastRead: nullableNumber, deepLink: z.string().max(3000).nullable(), rating: nullableNumber, readerCount: nullableNumber.optional(), weeklySeconds: nullableNumber, reviewCount: nullableNumber, highlightCount: nullableNumber, bookmarkCount: nullableNumber, finishDate: z.string().nullable(), notesFetchedAt: z.string().nullable(),
  noteRevision:z.string().max(80).nullish(), detailFetchedAt: iso.nullable().optional(), notesSync: z.object({catalog:z.string().max(80).nullish(),complete:z.boolean(),cursor:z.union([z.string(),z.number()]).nullable(),reviewIds:z.array(z.string()).max(100000),lastCompleteAt:iso.nullable(),reason:z.string().nullable()}).nullable().optional() });
export const noteSchema = z.object({ id: z.string().min(1).max(200), bookId: z.string().max(120), title: z.string().max(1000), chapter: z.string().max(1000), quote: z.string().max(50000), thought: z.string().max(50000), date: z.string().max(40), chapterUid:z.number().int().nonnegative().optional(), range:z.string().max(80).optional(), type: z.enum(['highlight', 'thought']), deepLink: z.string().max(3000).nullable() });
export const settingsSchema = z.object({ goal: z.number().int().min(5).max(600), timeZone: z.string().refine(v => { try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; } }), primaryBookId: z.string().max(120).nullable() });
export const cardSchema = z.object({ id: z.string().min(1).max(100), title: z.string().min(1).max(200), body: z.string().min(1).max(100000), createdAt: iso, updatedAt: iso, kind: z.enum(['card','weekly','monthly']), reviewPeriod:z.enum(reviewPeriods).optional(), noteIds: z.array(z.string().max(200)).max(100), origin: z.enum(['local', 'workbuddy']) });
const annualStat=z.object({year:z.number().int().min(2015).max(9998),syncedAt:iso,
  totalSeconds:z.number().nonnegative(),readDays:z.number().int().min(0).max(366).nullable(),
  monthly:z.array(z.number().nonnegative().nullable()).length(12)});
export const profileSchema = z.object({ study:studySchema.optional(), schema: z.literal(1), annualStats:z.array(annualStat).max(200).optional(), portrait:portraitSchema.optional(), practice:practiceSchema.optional(), actions:actionsSchema.optional(), coach:coachSchema.optional(), favorites:z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(1000).optional(), mode: z.enum(['live', 'demo']), settings: settingsSchema,
  snapshot: z.object({ syncedAt: iso, syncScope:z.enum(['basic','full']).optional(), books: z.array(bookSchema).max(20000), folders: z.array(z.object({ id: z.string().max(40), name: z.string().max(120), bookIds: z.array(z.string().max(120)).max(5000) })).max(500).optional(), notes: z.array(noteSchema).max(100000), weekly: periodSchema, monthly: periodSchema, dailyHistory: historySchema.optional(), totals: z.object({ notebookBooks: nullableNumber, notes: nullableNumber, ebooks: nullableNumber, albums: nullableNumber, articles: nullableNumber }), warnings: z.array(z.string().max(500)).max(30) }).nullable(),
  bookmarkEntries:z.array(bookmarkEntrySchema).max(10000).default([]), readerDiscoveries:z.array(readerSessionSchema).max(10).default([]), cards: z.array(cardSchema).max(10000), reflections: z.array(z.object({ noteId: z.string().max(200), text: z.string().max(10000), updatedAt: iso })).max(50000) });
export function newProfile(mode = 'live') { return { schema: 1, mode, settings: { goal: 30, timeZone: 'Asia/Shanghai', primaryBookId: null }, snapshot: null, bookmarkEntries:[], readerDiscoveries:[], cards: [], reflections: [] }; }
export function validateBackup(raw, expectedMode) {
  const parsed = profileSchema.parse(raw);
  if (parsed.mode !== expectedMode) throw Object.assign(new Error('示例数据与个人数据不能混合导入，请切换对应模式。'),{status:400});
  if(parsed.favorites){
    const present=new Set(parsed.bookmarkEntries.filter(b=>b.source.kind==='manual'||b.source.quote).map(b=>b.id));
    if(new Set(parsed.favorites).size!==parsed.favorites.length||parsed.favorites.some(id=>!present.has(id)))
      throw Object.assign(new Error('金句来源缺失或重复。'),{status:400});
  }
  if(parsed.coach?.plan){
    // Restoring a plan does not authorize use of the destination's preferences.
    Object.assign(parsed.coach.plan,{usePortrait:false,usePractice:false,useActions:false});
  }
  if(parsed.actions){
    const present=new Set(parsed.bookmarkEntries.map(b=>b.id));
    if(parsed.actions.some(a=>!present.has(a.sourceId)))throw Object.assign(new Error('实践来源不在备份中。'),{status:400});
  }
  if(parsed.practice){
    const present=new Set(parsed.bookmarkEntries.map(b=>b.id));
    if(parsed.practice.items.some(x=>!present.has(x.id)))
      throw Object.assign(new Error('复习计划引用的讨论记录不在这份备份中。'),{status:400});
    // A restored file must never authorize reminders on the destination.
    parsed.practice.reminders=false;
    parsed.practice.lastNotice=null;
  }
  if(parsed.portrait?.selection){
    const present=new Set(parsed.bookmarkEntries.map(b=>b.id));
    if(parsed.portrait.selection.ids.some(id=>!present.has(id)))
      throw Object.assign(new Error('画像引用的讨论记录不在这份备份中。'),{status:400});
  }
  if (parsed.snapshot) {
    for (const b of parsed.snapshot.books) { b.deepLink = safeLink(b.deepLink); b.cover = parsed.mode === 'demo' && (b.cover === '/assets/demo-book.jpg' || b.cover === '/assets/demo-book.png') ? b.cover : safeCover(b.cover); }
    for (const n of parsed.snapshot.notes) n.deepLink = safeLink(n.deepLink);
  }
  for(const session of parsed.readerDiscoveries)for(const c of session.candidates)c.url=safeLink(c.url);
  return parsed;
}
// Basic sync, book detail and per-book note refreshes advance independently.
function mergeSnapshots(current, incoming) {
  if (!current || !incoming) return current ?? incoming;
  const time = stamp => Date.parse(stamp) || 0;
  const [shelf, other] = time(incoming.syncedAt) > time(current.syncedAt)
    ? [incoming, current] : [current, incoming];
  const otherBooks = new Map(other.books.map(b => [b.id, b]));
  const noteSources = new Map();
  const books = shelf.books.map(row => {
    const book = {...row}, alt = otherBooks.get(row.id);
    if (time(alt?.detailFetchedAt) > time(row.detailFetchedAt)) {
      // The shelf sync also updates progress, cover and reading status.
      const keys = ['detailFetchedAt','rating','readerCount','finishDate'];
      if (time(alt.detailFetchedAt) > time(shelf.syncedAt)) keys.push('progress','done','cover','deepLink');
      for (const key of keys) {
        book[key] = alt[key] ?? row[key];
      }
    }
    const useOther = time(alt?.notesFetchedAt) > time(row.notesFetchedAt);
    if (useOther) {
      book.notesFetchedAt = alt.notesFetchedAt;
      book.notesSync = alt.notesSync ?? null;
    }
    noteSources.set(book.id, {
      preferred: useOther ? other : shelf,
      // Only a completed pass with a strictly newer timestamp proves a deletion.
      replace: book.notesSync?.complete && time(book.notesFetchedAt) > time(useOther ? row.notesFetchedAt : alt?.notesFetchedAt)
    });
    return book;
  });
  // Keep orphaned notes too: a basic shelf refresh can drop a book, not its history.
  const byBook = new Map();
  for (const source of [shelf, other]) {
    for (const note of source.notes) {
      const rule = noteSources.get(note.bookId);
      if (rule?.replace && rule.preferred !== source) continue;
      if (!byBook.has(note.bookId)) byBook.set(note.bookId, new Map());
      const rows = byBook.get(note.bookId);
      if (!rows.has(note.id) || rule?.preferred === source) rows.set(note.id, note);
    }
  }
  const notes = [...byBook.values()].flatMap(rows => [...rows.values()])
    .sort((a,b) => b.date.localeCompare(a.date));
  return {...shelf, books, notes, dailyHistory:retainDays(shelf,other)};
}

export function mergeBackup(current, incoming) {
  const merge = (a, b, key, stamp = 'updatedAt') => {
    const map = new Map(a.map(x => [x[key], x]));
    for (const x of b) { const old = map.get(x[key]); if (!old || x[stamp] > old[stamp]) map.set(x[key], x); }
    return [...map.values()];
  };
  // Daily aggregates have already been bucketed in the source time zone.
  const snapshot = current.settings.timeZone===incoming.settings.timeZone ? incoming.snapshot :
    incoming.snapshot && {...incoming.snapshot, weekly:current.snapshot?.weekly??null,
      monthly:current.snapshot?.monthly??null, dailyHistory:current.snapshot?.dailyHistory};
  // Keep this space's preferences, including explicit deletion, on merge.
  return { ...current,
    ...(current.study || !incoming.study ? {} : {study:incoming.study}),
    ...(current.favorites || !incoming.favorites ? {} : {favorites:incoming.favorites}),
    ...(current.coach || !incoming.coach ? {} : {coach:incoming.coach}),
    ...(current.actions || !incoming.actions ? {} : {actions:incoming.actions}),
    ...(current.practice || !incoming.practice ? {} : {practice:incoming.practice}),
    ...(current.portrait || !incoming.portrait ? {} : {portrait:incoming.portrait}),
    ...(incoming.annualStats?{annualStats:merge(current.annualStats??[],incoming.annualStats,'year','syncedAt')}:{}),
    snapshot: mergeSnapshots(current.snapshot, snapshot),
    bookmarkEntries:merge(current.bookmarkEntries||[],incoming.bookmarkEntries||[],'id','savedAt'),
    readerDiscoveries:merge(current.readerDiscoveries||[],incoming.readerDiscoveries||[],'id','fetchedAt').sort((a,b)=>b.fetchedAt.localeCompare(a.fetchedAt)).slice(0,10),
    cards: merge(current.cards, incoming.cards, 'id'), reflections: merge(current.reflections, incoming.reflections, 'noteId') };
}
export function demoProfile(zone = 'Asia/Shanghai') {
  const p = newProfile('demo'), now = new Date(), today = dayKey(now,zone), range = periodRange(today), dayCount = Math.round((Date.parse(today) - Date.parse(range.start)) / 86400000) + 1;
  const vals = [30, 25, 40, 35, 20, 15, 20], days = Object.fromEntries(Array.from({ length: dayCount }, (_, i) => [shiftDay(range.start, i), vals[i] * 60]));
  const book = { id: 'demo-mountain', title: '山间来信', author: '林禾', cover: '/assets/demo-book.jpg', progress: 42, done: false, lastRead: Math.floor(now.getTime()/1000), deepLink: null, rating: null, weeklySeconds: Object.values(days).reduce((a,b)=>a+b,0), reviewCount: 2, highlightCount: 3, bookmarkCount: 0, finishDate: null, notesFetchedAt: now.toISOString() };
  const notes = ['把日常过好，就是一种不平凡。', '山不只是风景，也是一种与自己的对话。', '时间从不匆忙，匆忙的是我们。'].map((quote,i)=>({id:'demo-note-'+i,bookId:book.id,title:book.title,chapter:'第 '+(i+1)+' 章 · 示例摘录',quote,thought:'',date:shiftDay(today,-i),type:'highlight',deepLink:null}));
  const weekly = {...range,days,totalSeconds:Object.values(days).reduce((a,b)=>a+b,0),readDays:dayCount,fetchedAt:now.toISOString(),source:'示例数据'};
  p.settings.primaryBookId=book.id;p.settings.timeZone=zone;
  p.snapshot={syncedAt:now.toISOString(),books:[book],notes,weekly,monthly:{...weekly,start:today.slice(0,8)+'01'},totals:{notebookBooks:1,notes:5,ebooks:1,albums:0,articles:0},warnings:[]};
  return p;
}
export const duration = seconds => seconds === null || seconds === undefined ? '暂不可用' : (Math.floor(seconds/3600) ? Math.floor(seconds/3600)+'小时' : '') + Math.round(seconds%3600/60)+'分钟';
export function cardDraft(notes, reflection, today) {
  const source = notes.map(n => [`### 《${n.title}》`, n.chapter, n.quote ? '> '+n.quote.replaceAll('\n','\n> ') : '', n.thought ? '**原有想法**\n\n'+n.thought : '',n.truncated?'（摘录已截取，完整文本仍保存在本机）':'', `来源：${n.date || '日期未提供'}${n.deepLink ? '\n'+n.deepLink : ''}`].filter(Boolean).join('\n\n')).join('\n\n');
  return `# ${reflection.trim() ? '我的读书卡片' : '阅读摘录整理'}\n\n${today}\n\n${source}\n\n## 我的理解\n\n${reflection.trim() || '（写下你自己的理解）'}\n\n## 专家分析\n\n（依据摘录提出解释或追问，标注 AI 建议）\n\n## 下一步行动\n\n（只选一个下一次阅读时可以完成的行动）\n\n---\n根据所选笔记在本机整理；未使用 AI 改写。`;
}
