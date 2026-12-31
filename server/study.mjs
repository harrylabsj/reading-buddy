import { createHash } from 'node:crypto';
import { dayKey, safeLink } from './domain.mjs';
import { comparisonLink } from './reading-comparison.mjs';
import { dedupeBookmarkEntries } from './bookmarks.mjs';
import { collectDays, validDate } from './review-period.mjs';
import { dialogueChoices, states } from './study-schema.mjs';
export const digest = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

// Keep versioned refs for reads, exports and confirmations. Stable keys are only navigation hints.
const weReadKey = (n) => digest('weread-note', n.bookId, n.id);
const versionRef = (n, content) => digest('note', n.bookId, n.id, content);
export function rememberNoteKeys(study, notes) {
  if (!study) return;
  const referenced = new Set([
    ...study.star,
    ...study.dialogues.map((d) => d.ref),
    ...study.topics.flatMap((t) => t.refs),
  ]);
  if (study.noteKeys)
    for (const ref of Object.keys(study.noteKeys)) if (!referenced.has(ref)) delete study.noteKeys[ref];
  if (!referenced.size) return;
  for (const n of notes) {
    if (!/^[ht]-.+/.test(n.id)) continue;
    const ref = n.ref ?? versionRef(n, digest(n.bookId, n.date, n.chapter, n.quote, n.thought));
    if (referenced.has(ref)) (study.noteKeys ??= {})[ref] = weReadKey(n);
  }
}

// The connector owns snapshot. Imported material is additive and survives refreshes.
export function studySources(p) {
  const zone = p.settings.timeZone,
    s = p.study;
  function date(stamp) {
    if (!stamp) return '';
    if (validDate(stamp)) return stamp;
    if (typeof stamp === 'string' && !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(stamp)) return '';
    const d = new Date(typeof stamp === 'number' && stamp < 1e12 ? stamp * 1000 : stamp);
    return Number.isFinite(+d) ? dayKey(d, zone) : '';
  }
  const books = new Map(),
    notes = [],
    days = collectDays(p.snapshot);
  function addBook(id, title, extra = {}) {
    if (!books.has(id))
      books.set(id, {
        id,
        ref: digest('book', id),
        title,
        author: '',
        progress: null,
        done: false,
        lastDate: '',
        ...extra,
      });
    return books.get(id);
  }
  for (const b of p.snapshot?.books ?? [])
    addBook(b.id, b.title, {
      author: b.author,
      cover: b.cover,
      progress: b.progress,
      done: b.done,
      highlightCount: b.highlightCount,
      reviewCount: b.reviewCount,
      weeklySeconds: b.weeklySeconds,
      lastDate: date(b.lastRead),
      lastRead: b.lastRead,
      finishDate: date(b.finishDate),
      deepLink: safeLink(b.deepLink),
    });
  for (const b of s?.books ?? []) {
    const book = addBook(b.id, b.title, { ...b, lastDate: b.lastDate ?? '', done: !!b.finishDate });
    for (const key of ['author', 'category', 'publisher', 'lastDate', 'finishDate', 'annual'])
      if (!book[key] && b[key]) book[key] = b[key];
    if (book.progress == null) book.progress = b.progress;
    if (book.finishDate) book.done = true;
  }
  const seen = new Set();
  function addNote(n, local) {
    const b = books.get(n.bookId) ?? addBook(n.bookId, n.title ?? '未标注书名');
    const d = date(n.date),
      content = digest(n.bookId, d, n.chapter, n.quote, n.thought);
    if (local && seen.has(content)) return;
    seen.add(content);
    notes.push({
      id: n.id,
      ref: local ? digest('md', n.bookId, n.id, content) : versionRef(n, content),
      bookId: n.bookId,
      title: n.title ?? b.title,
      chapter: n.chapter,
      quote: n.quote,
      thought: n.thought,
      personal: !local && n.type === 'thought' && !!n.thought?.trim(),
      date: d,
      chapterUid: n.chapterUid,
      range: n.range,
      type: n.type ?? (n.thought ? 'thought' : 'highlight'),
      deepLink: safeLink(n.deepLink),
      source: local ? n.source : '本地笔记',
      kind: n.review ? '书评' : '笔记',
    });
  }
  for (const n of p.snapshot?.notes ?? []) addNote(n, false);
  for (const n of s?.notes ?? []) addNote(n, true);
  for (const d of s?.days ?? []) days[d.date] ??= { seconds: d.seconds, source: 'Markdown' };
  return { books, notes, days, addBook, date };
}

export function studyData(p, cover = () => null) {
  const { books, notes, days, addBook, date } = studySources(p);
  const records = [],
    byNote = new Map(notes.map((n) => [n.id, n])),
    byDiscussion = new Map();
  const favorite = new Set(p.favorites),
    star = new Set(p.study?.star);
  const changedRefs = {};
  if (p.study?.noteKeys) {
    const current = new Map();
    for (const note of notes) {
      if (!/^[ht]-.+/.test(note.id)) continue;
      const key = weReadKey(note);
      current.set(key, current.has(key) ? null : note);
    }
    for (const [old, key] of Object.entries(p.study.noteKeys)) {
      const note = current.get(key);
      if (!note || old === note.ref) continue;
      changedRefs[old] = note.ref;
      if (star.has(old)) note.previousStar = true;
    }
  }
  for (const b of dedupeBookmarkEntries(p.bookmarkEntries)) {
    const id = b.key.startsWith('weread-') ? b.key.slice(7) : 'discussion:' + b.key;
    const book = addBook(id, b.title),
      n = byNote.get(b.source.noteId);
    const row = {
      kind: '共读',
      ref: b.id,
      bookId: book.id,
      title: b.title,
      date: date(b.savedAt),
      question: b.question,
      thought: b.judgment,
      next: b.nextQuestion,
      reason: b.discussion?.reasoning,
      ai: b.discussion?.assistant,
      quote: b.source.excerpt || b.source.quote,
      chapter: b.source.chapter,
      source:
        b.source.kind === 'discussion' ? '讨论摘要' : b.source.kind === 'manual' ? '手工摘录' : '选定笔记',
      star: favorite.has(b.id),
      compare: b.comparison?.difference,
      comparisonUrl: b.comparison ? comparisonLink(b.comparison) : undefined,
      comparisonEvidence: b.comparison ? `${b.comparison.name}：“${b.comparison.evidence}”` : undefined,
    };
    if (n && n.bookId === id) {
      row.linked = n.ref;
      row.deepLink = n.deepLink;
      n.discussed = true;
    }
    byDiscussion.set(row.ref, row);
    records.push(row);
  }
  if (p.study?.dialogues?.length) {
    const sources = new Map([...notes, ...records].map((n) => [n.ref, n]));
    for (const d of p.study.dialogues) {
      const original = sources.get(d.ref);
      const available = original?.date === d.originalDate;
      records.push({
        kind: '时光回信',
        ref: digest('dialogue', d),
        linked: available ? d.ref : undefined,
        revised: available ? undefined : changedRefs[d.ref],
        bookId: available ? original.bookId : undefined,
        title: d.title,
        date: d.date,
        source:
          `${d.stance} · 回望 ${d.originalDate}` +
          (available ? '' : changedRefs[d.ref] ? ' · 原笔记已修改，回信对应旧版' : ' · 原记录已不在快照中'),
        thought: d.reply,
        letter: d.letter,
      });
    }
  }
  for (const a of p.actions ?? []) {
    const b = byDiscussion.get(a.sourceId);
    if (!b) continue;
    const add = (d, body, tag) =>
      records.push({
        kind: '实践',
        ref: digest(a.id, d, body, tag),
        linked: b.ref,
        bookId: b.bookId,
        title: b.title,
        date: d,
        thought: body,
        source: tag,
      });
    add(a.start, a.task + ' · ' + a.measure, '实践计划');
    for (const l of a.logs) add(l.date, l.note, l.done ? '已实践' : '未实践');
    if (a.outcome) add(a.outcome.date, a.outcome.reflection, '实践复盘');
  }
  for (const r of p.reflections ?? []) {
    const n = byNote.get(r.noteId);
    if (n)
      records.push({
        kind: '回顾',
        ref: digest('reflection', r),
        bookId: n.bookId,
        title: n.title,
        linked: n.ref,
        date: date(r.updatedAt),
        thought: r.text,
        source: '个人回顾',
      });
  }
  for (const c of p.cards ?? []) {
    const ids = [...new Set((c.noteIds ?? []).map((id) => byNote.get(id)?.bookId).filter(Boolean))];
    records.push({
      kind: c.kind === 'card' ? '卡片' : '复盘',
      ref: digest('card', c.id, c.updatedAt, c.body),
      title: c.title,
      bookId: ids.length === 1 ? ids[0] : undefined,
      bookIds: ids,
      date: date(c.updatedAt),
      body: c.body,
      source: c.origin === 'workbuddy' ? '已保存 · WorkBuddy 草稿' : '已保存 · 本机',
    });
  }
  for (const n of notes.concat(records)) if (star.has(n.ref)) n.star = true;
  return {
    books: [...books.values()].map((b) => ({ ...b, cover: cover(b.cover) })),
    notes,
    days,
    records,
    states,
    dialogueChoices,
    zone: p.settings.timeZone,
    annual: p.annualStats ?? [],
    topics: p.study?.topics ?? [],
    changedRefs,
    excluded: p.study?.exclude ?? [],
    ten: p.study?.ten ?? {},
    portraitRefs: p.portrait?.selection?.ids ?? [],
    due: (p.practice?.items ?? []).filter((i) => !i.paused && i.due).map(({ id, due }) => ({ id, due })),
    plans: (p.actions ?? [])
      .filter((a) => a.status === 'active')
      .map(({ task, start, end, sourceId }) => ({ task, start, end, sourceId })),
  };
}

// Match only the reader's own WeRead text. A shared phrase is a lead, not a shared position.
export function thoughtTrails(notes, today) {
  const personal = notes
    .filter((n) => n.personal && (!n.date || n.date <= today))
    .sort((a, b) => b.date.localeCompare(a.date));
  const sample = personal.slice(0, 500);
  const index = new Map();
  const stop = new Set(
    '自己 我们 你们 他们 这个 那个 这些 那些 什么 为什么 怎么 如何 一个 一种 觉得 认为 还是 有些 有时 有点 其实 应该 必须 时候 这样 那样 很多 可能 可以 不能 不会 不同 不是 就是 只是 没有 但是 所以 因为 如果 然后 已经 比较 需要 知道 能够 看到 事情 对于 关于 现在 一直 非常 真的 今天 这本 作者 书中 阅读 这里 思考 问题 想法 的是 也是 而是 而不是 以及 本身 一下 还有 之前 之后 只有 才能 重要 读书'.split(
      ' ',
    ),
  );
  const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
  const seen = new Set();
  for (const n of sample) {
    const text = n.thought.trim().slice(0, 800);
    if (seen.has(text) || !n.bookId) continue;
    seen.add(text);
    let previous = '';
    for (const { segment: word, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike || stop.has(word) || !/^(?:\p{Script=Han}{2,10}|[A-Za-z]{4,24})$/u.test(word)) {
        previous = '';
        continue;
      }
      for (const phrase of previous ? [previous + word, word] : [word]) {
        if (!index.has(phrase)) index.set(phrase, new Map());
        const byBook = index.get(phrase);
        if (!byBook.has(n.bookId)) byBook.set(n.bookId, n.ref);
      }
      previous = word;
    }
  }
  const trails = [];
  const ranked = [...index]
    .filter(([, byBook]) => byBook.size > 1)
    .sort(([a, x], [b, y]) => y.size - x.size || b.length - a.length);
  for (const [phrase, byBook] of ranked) {
    const refs = [...byBook.values()].slice(0, 3).reverse();
    if (trails.some((t) => t.phrase.includes(phrase) || refs.every((id) => t.refs.includes(id)))) continue;
    trails.push({ phrase, refs });
    if (trails.length === 6) break;
  }
  return { trails, sampled: sample.length };
}

// Ephemeral review projection, never written back to the connector snapshot.
export function reviewProfile(profile, data) {
  if (!profile.study?.books.length && !profile.study?.days.length && !profile.study?.notes.length)
    return profile;
  const sources = data ?? studySources(profile);
  const originals = new Map((profile.snapshot?.books ?? []).map((book) => [book.id, book]));
  return {
    ...profile,
    snapshot: {
      ...profile.snapshot,
      notes: sources.notes,
      books: [...sources.books.values()].map((b) => {
        const { cover, ref, ...book } = b;
        return { ...originals.get(b.id), ...book };
      }),
      dailyHistory: sources.days,
    },
  };
}
