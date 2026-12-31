import { createHash } from 'node:crypto';
import { compareReading, comparisonInput, comparisonRecord } from './reading-comparison.mjs';
import { z } from 'zod';
const safeSlice = (v, n) => String(v ?? '').slice(0, Math.max(0, n)).replace(/[\uD800-\uDBFF]$/, '');

const text = max => z.string().trim().min(1).max(max);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const revisionId = z.string().regex(/^[a-f0-9]{64}$/);
export const bookmarkShifts = ['initial', 'deepen', 'revised', 'countered', 'open'];
const fields = {
  question: text(500),
  judgment: text(1500),
  nextQuestion: text(500),
  shift: z.enum(bookmarkShifts).optional(),
  topic: text(200).optional()
};

export const bookmarkEntrySchema = z.object({
  id: revisionId,
  parent: revisionId.nullable(),
  key: text(210),
  title: text(1000),
  savedAt: z.string().datetime(),
  ...fields,
  comparison: comparisonRecord.optional(),
  discussion: z.object({reasoning:text(1500).optional(),assistant:text(800).optional()}).optional(),
  source: z.discriminatedUnion('kind', [
    z.object({ kind:z.literal('discussion'), quote:z.literal('') }),
    z.object({ kind: z.literal('manual'), excerpt: text(2000) }),
    z.object({
      kind: z.literal('note'), noteId: text(200), chapter: z.string().max(1000),
      quote: z.string().max(800), thought: z.string().max(800), truncated: z.boolean()
    })
  ])
});

const inputSchema = z.object({
  title: text(1000).optional(), bookId: text(120).optional(),
  parent: revisionId.nullable(), ...fields, comparison: comparisonInput.optional(),
  excerpt: text(2000).optional(), noteId: text(200).optional()
}).strict();

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const timeOf = stamp => Date.parse(stamp) || 0;
const newest = (a, b) => (timeOf(b.savedAt) - timeOf(a.savedAt)) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

// A restored archive can include the same revision ID more than once.
// Deduplicate by ID, keeping the copy with the latest savedAt timestamp.
export function dedupeBookmarkEntries(entries = []) {
  const byId = new Map();
  for (const entry of entries) {
    const prior = byId.get(entry.id);
    if (!prior || timeOf(entry.savedAt) > timeOf(prior.savedAt)) byId.set(entry.id, entry);
  }
  return [...byId.values()];
}

export function listBookmarks(entries) {
  const books = new Map();
  for (const entry of dedupeBookmarkEntries(entries)) {
    const prior = books.get(entry.key);
    if (!prior || newest(entry, prior) < 0) books.set(entry.key, entry);
  }
  return [...books.values()].sort(newest);
}

// Count saved observations, never page opens. A restored archive can include a
// revision more than once. Keep only the latest copy of each ID within its book.
export function bookmarkActivity(entries, timeZone = 'Asia/Shanghai') {
  const dates = new Intl.DateTimeFormat('en-CA', {timeZone, year:'numeric', month:'2-digit', day:'2-digit'});
  const books = new Map();
  for (const {key,id,savedAt} of entries) {
    if (!books.has(key)) books.set(key,new Map());
    const revisions = books.get(key);
    if (!revisions.has(id) || timeOf(savedAt) > timeOf(revisions.get(id))) revisions.set(id,savedAt);
  }
  const activity = new Map();
  for (const [key,revisions] of books) {
    const days = new Set();
    for (const stamp of revisions.values()) days.add(dates.format(new Date(stamp)));
    activity.set(key,{entryCount:revisions.size, recordDays:days.size});
  }
  return activity;
}

export function bookmarkHistory(entries, key) {
  const history = dedupeBookmarkEntries(entries).filter(entry => entry.key === key).sort(newest);
  if (!history.length) throw fail('当前空间没有这本书的读书讨论。', 404);
  return history;
}

// Called inside updateProfile so parent validation and appending share one file lock.
export function appendBookmark(profile, raw, discussion) {
  const input = inputSchema.parse(raw);
  if (Boolean(input.title) === Boolean(input.bookId))
    throw fail('请提供书名或已选书架书籍的 ID，两者选一。');
  if (!discussion && (Boolean(input.excerpt) === Boolean(input.noteId) || (input.noteId && !input.bookId)))
    throw fail('请提供手工摘录，或指定书架书籍及该书的一条笔记。');

  const key = input.bookId ? 'weread-' + input.bookId : 'manual-' + digest(input.title.normalize('NFC'));
  const { parent, question, judgment, nextQuestion, shift, topic } = input;
  const identity = [key, parent, question, judgment, nextQuestion, input.noteId ?? null, input.excerpt ?? null];
  if (input.comparison) identity.push(input.comparison);
  if (discussion) identity.push(discussion);
  if (shift) identity.push(['shift', shift]);
  if (topic) identity.push(['topic', topic]);
  const id = digest(identity);
  const priorSave = profile.bookmarkEntries.find(entry => entry.id === id);
  if (priorSave) return priorSave;

  // Keep archive-wide revision deduplication, but only rank this book.
  let latest;
  for (const entry of dedupeBookmarkEntries(profile.bookmarkEntries)) {
    if (entry.key === key && (!latest || newest(entry, latest) < 0)) latest = entry;
  }
  if ((latest?.id ?? null) !== parent)
    throw fail('讨论记录已有其他进展。请先恢复最新判断，再确认要追加的内容。', 409);
  const book = input.bookId && profile.snapshot?.books.find(b => b.id === input.bookId);
  const result = input.comparison && compareReading(profile, input.comparison);
  if (result && result.status !== 'compared') throw fail('请选择一条已经核对的不同读法。');
  const comparison = result?.record;
  if (comparison && (input.bookId ? comparison.bookId !== input.bookId : comparison.title !== input.title))
    throw fail('对读来自另一本书，请核对书名或书籍 ID。');
  const title = input.title ?? book?.title ?? latest?.title ?? comparison?.title;
  if (!title) throw fail('当前书架中没有这本书。', 404);
  let source = discussion ? {kind:'discussion',quote:''} : { kind: 'manual', excerpt: input.excerpt };
  if (input.noteId) {
    const note = profile.snapshot?.notes.find(n => n.id === input.noteId && n.bookId === input.bookId);
    if (!note) throw fail('当前书籍中没有选定的笔记。', 404);
    if (comparison && ((note.chapterUid !== undefined && note.chapterUid !== comparison.chapterUid) ||
        (note.range && note.range !== comparison.range)))
      throw fail('所选笔记与对读段落的位置不一致。');
    if (!note.quote.trim() && !note.thought.trim()) throw fail('所选笔记没有可用文字。');
    const quote = safeSlice(note.quote, 800), thought = safeSlice(note.thought, 800);
    source = {
      kind: 'note', noteId: note.id, chapter: safeSlice(note.chapter, 1000),
      quote, thought,
      truncated: quote.length < note.quote.length || thought.length < note.thought.length
    };
  }
  if (comparison) {
    const passage = source.kind === 'note' ? source.quote : source.excerpt;
    if (!passage.includes(comparison.anchor) ||
        !(passage.includes(input.comparison.excerpt) || input.comparison.excerpt.includes(passage)))
      throw fail('此讨论记录的摘录与对读原文不一致。');
  }
  const savedAt = new Date(Math.max(Date.now(), latest ? Date.parse(latest.savedAt) + 1 : 0)).toISOString();
  const entry = bookmarkEntrySchema.parse({ id, parent, key, title, question, judgment, nextQuestion, ...(shift ? { shift } : {}), ...(topic ? { topic } : {}), source, savedAt, comparison, discussion });
  profile.bookmarkEntries.push(entry);
  return entry;
}
