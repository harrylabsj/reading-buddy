import { z } from 'zod';
import { basename, join, resolve, dirname, isAbsolute, parse } from 'node:path';
import {
  lstatSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  realpathSync,
  openSync,
  closeSync,
  unlinkSync,
  rmdirSync,
} from 'node:fs';
import { dayKey, safeLink } from './domain.mjs';
import { validDate } from './review-period.mjs';
import { literal } from './reading-journey.mjs';
import { invalid } from './cross-read.mjs';
import { studySchema, annotations, references, dialogueChoices } from './study-schema.mjs';
import { studyData, digest, rememberNoteKeys } from './study.mjs';

const local = z.string().min(1).max(4096);
const request = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('import'), paths: z.array(local).min(1).max(100) }).strict(),
  z
    .object({
      kind: z.literal('export'),
      directory: local,
      refs: references,
      question: z.string().trim().min(1).max(1000).optional(),
    })
    .strict(),
  ...annotations.options,
]);
function checked(input) {
  if (!isAbsolute(input) || /^[\\/]{2}|(?:^|[\\/])(?:\.\.|\.obsidian)(?:[\\/]|$)|[\x00-\x1f]/i.test(input))
    invalid('请指定本地绝对路径，不能读取插件目录。');
  const file = resolve(input);
  if (file === parse(file).root) invalid('请限定具体目录。');
  for (let cur = file; cur !== dirname(cur); cur = dirname(cur)) {
    // macOS system aliases for temporary folders, not user-controlled links.
    if (process.platform === 'darwin' && ['/var', '/tmp'].includes(cur)) continue;
    const stat = lstatSync(cur, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) invalid('路径不存在或包含符号链接。');
  }
  return realpathSync(file);
}
const validDay = (s) => (validDate(s?.slice(0, 10)) ? s.slice(0, 10) : undefined);
export function parseMarkdown(text, name) {
  text = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
  const head = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const f = Object.fromEntries(
    [...(head?.[1] || '').matchAll(/^([\w-]+):[ \t]*(.*)$/gm)].map(([, k, v]) => [
      k,
      v.trim().replace(/^['"]|['"]$/g, ''),
    ]),
  );
  const headerLines = head ? head[0].split('\n').length - 1 : 0;
  const lines = text.slice(head?.[0].length ?? 0).split('\n');
  const daily = validDay(f.date || text.match(/^date:[ \t]*(\d{4}-\d\d-\d\d)/m)?.[1] || name);
  const result = { books: [], notes: [], days: [] };
  if (!f.bookId && !daily) return result;
  function book(title, id) {
    const b = {
      title,
      id,
      author: f.author || '',
      category: f.category || undefined,
      publisher: f.publisher || undefined,
      progress: /^\d+(?:\.\d+)?%?$/.test(f.progress) ? parseFloat(f.progress) : null,
      lastDate: validDay(f.lastReadDate),
      finishDate: validDay(f.finishDate),
    };
    if (/^\d{4}$/.test(f.readingYear) && /^\d+$/.test(f.annualSeconds))
      b.annual = { year: +f.readingYear, seconds: +f.annualSeconds };
    result.books.push(b);
    return b;
  }
  let current = f.bookId ? book(f.title || basename(name, '.md'), f.bookId) : null;
  if (!current) {
    const m = text.match(
      /^(?:[-*># ]*)?(?:今日)?阅读时长[：:][ \t]*(?:(\d+)\s*小时)?[ \t]*(?:(\d+)\s*分钟)?[ \t]*$/m,
    );
    const seconds = /^\d+$/.test(f.dailySeconds)
      ? +f.dailySeconds
      : m && (m[1] || m[2])
        ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60
        : null;
    if (seconds != null && seconds <= 86400) result.days.push({ date: daily, seconds });
  }
  let chapter = '',
    section = '',
    quote = [],
    thought = [],
    stamp = '',
    link = null,
    block = '',
    start = 1,
    inThought = false;
  function flush() {
    const q = quote.join('\n').trim(),
      t = thought.join('\n').trim(),
      date = stamp || (!f.bookId && daily) || '';
    if (current && (q || t))
      result.notes.push({
        id: digest(current.id, block || [chapter, date, q, t]),
        bookId: current.id,
        chapter,
        quote: q,
        thought: t,
        date,
        source: name + (block ? '#^' + block : ':' + start),
        deepLink: link,
        review: section === '我的书评',
      });
    quote = [];
    thought = [];
    stamp = '';
    link = null;
    block = '';
    inThought = false;
  }
  let fenced = false;
  for (const [i, line] of lines.entries()) {
    let s = line.trim();
    if (/^```|^~~~/.test(s)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || !s || s === '---' || s.startsWith('![')) continue;
    if (!f.bookId && /^\*\*《.+》\*\*$/.test(s)) s = '## ' + s.slice(2, -2);
    if (s.startsWith('#')) {
      flush();
      const title = s.replace(/^#+\s*/, ''),
        group = title.match(/《([^》]+)》/);
      if (!f.bookId && group) {
        current = book(group[1], 'daily:' + digest(group[1]));
        section = '日报';
        chapter = '';
      } else if (
        /^(高亮划线|读书笔记|划线评论|我的书评|今日书摘|划线摘录|我的想法|读书想法|共读讨论|今日一问|下次接续)/.test(
          title,
        )
      ) {
        section = title.replace(/[ （(].*$/, '');
        chapter = '';
      } else if (/^# /.test(s) || /运动|冥想/.test(title)) {
        section = '';
        chapter = '';
      } else chapter = title;
      continue;
    }
    if (!section || ['共读讨论', '今日一问', '下次接续'].includes(section)) continue;
    if (!quote.length && !thought.length) start = i + 1 + headerLines;
    const anchor = s.match(/\^([\w-]+)\s*$/);
    if (anchor) {
      block = anchor[1];
      s = s.slice(0, anchor.index).trim();
    }
    const url = s.match(/(?:https:\/\/|weread:\/\/)[^\s)\]<>]+/);
    if (url) link = safeLink(url[0]) || link;
    const mark = s.match(/⏱\uFE0F?\s*(\d{4}-\d\d-\d\d)/);
    if (mark) {
      stamp = validDay(mark[1]) || '';
      flush();
      continue;
    }
    if (!s || /^\[.*\]\(|^>\s*\[!|^https?:|^weread:/.test(s)) continue;
    const quoted = s.startsWith('>');
    s = s.replace(/^[>\s*-]+/, '').trim();
    if (/^(💭|我的想法[：:]|心得[：:])/.test(s)) {
      inThought = true;
      s = s.replace(/^(💭\s*|我的想法[：:]|心得[：:])/, '');
    } else if (quoted || /^原文[：:]/.test(s)) {
      if (inThought) flush();
      inThought = false;
      s = s.replace(/^原文[：:]/, '');
    }
    if (!s) continue;
    if (
      inThought ||
      (!quoted && ['读书笔记', '划线评论', '我的想法', '读书想法', '我的书评'].includes(section))
    )
      thought.push(s);
    else if (quoted || ['高亮划线', '今日书摘', '划线摘录', '日报'].includes(section)) quote.push(s);
  }
  flush();
  return result;
}
function load(paths) {
  const files = new Set(),
    out = { books: [], notes: [], days: [] };
  let bytes = 0;
  for (const path of paths) {
    const root = checked(path);
    if (lstatSync(root).isDirectory()) {
      for (const ent of readdirSync(root, { withFileTypes: true }))
        if (ent.isFile() && !ent.name.startsWith('.') && /\.md$/i.test(ent.name))
          files.add(join(root, ent.name));
    } else files.add(root);
  }
  if (files.size > 2000) invalid('请将范围缩小到 2000 份 Markdown 以内。');
  for (const file of [...files].sort()) {
    const stat = lstatSync(file);
    bytes += stat.size;
    if (!stat.isFile() || !file.toLowerCase().endsWith('.md') || stat.size > 2e6 || bytes > 50e6)
      invalid('仅支持普通 Markdown，每份不超过 2 MB，总计不超过 50 MB。');
    const parsed = parseMarkdown(readFileSync(file, 'utf8'), basename(file));
    for (const k of Object.keys(out)) out[k].push(...parsed[k]);
  }
  if (!out.books.length && !out.days.length) invalid('没有识别到书籍或日报，请检查模板与日期。');
  return out;
}

// Only generated keys form filenames and wikilinks. Imported text is always literal.
function vaultFiles(rows, question, books) {
  const pages = new Map(),
    prefix =
      '读书-' +
      digest(
        rows.map((r) => r.ref),
        question,
      ).slice(0, 12) +
      '-';
  function page(key, title) {
    if (!pages.has(key)) pages.set(key, { title: literal(title), links: new Set(), body: [] });
    return pages.get(key);
  }
  for (const r of rows) {
    const keys = ['索引'];
    page('索引', '选定的阅读档案');
    if (question) {
      keys.push('主题', '问题');
      page('主题', '主题书摘');
      page('问题', question);
    }
    if (r.date) {
      keys.push('日报-' + r.date, '年度-' + r.date.slice(0, 4));
      page(keys.at(-2), r.date);
      page(keys.at(-1), r.date.slice(0, 4) + ' 年阅读档案');
    }
    for (const id of r.bookIds ?? (r.bookId ? [r.bookId] : [])) {
      const key = '书籍-' + digest(id).slice(0, 16);
      keys.push(key);
      page(key, books.get(id)?.title || r.title);
    }
    const evidence = '证据-' + r.ref.slice(0, 16),
      node = page(evidence, r.title);
    node.body.push(
      r.ref +
        ' · ' +
        (r.date || '日期未记录') +
        ' · ' +
        literal([r.kind, r.source, r.chapter].filter(Boolean).join(' / ')),
    );
    for (const [k, label] of Object.entries({
      quote: '摘录',
      thought: '我的记录',
      letter: '写给当时的我',
      question: '问题',
      reason: '我的思路',
      ai: 'AI 建议',
      next: '待续',
      body: '卡片',
    }))
      if (r[k]) node.body.push(label + '：' + literal(r[k]));
    for (const key of keys) {
      pages.get(key).links.add(evidence);
      node.links.add(key);
      if (key !== '索引') {
        pages.get(key).links.add('索引');
        pages.get('索引').links.add(key);
      }
    }
  }
  return [...pages].map(([key, p]) => ({
    name: prefix + key + '.md',
    text:
      [
        '# ' + p.title,
        ...p.body,
        ...[...p.links].map((k) => '[[' + prefix + k + ']] ' + pages.get(k).title),
      ].join('\n\n') + '\n',
  }));
}
// Only explicit metadata is a correction. Missing fields must not clear past observations.
function mergeImport(kind, previous, item) {
  if (kind === 'notes') return false;
  const fields =
    kind === 'days'
      ? ['seconds']
      : ['author', 'publisher', 'category', 'progress', 'lastDate', 'finishDate', 'annual'];
  let changed = false;
  for (const key of fields) {
    const value = item[key];
    if (value == null || value === '') continue;
    const prior = previous[key];
    if (key === 'annual' && prior && prior.year !== value.year)
      invalid('同一本书的年度时长属于不同年份，请分开核对，未覆盖已有年份。');
    if (key === 'annual' ? prior?.seconds === value.seconds : prior === value) continue;
    previous[key] = value;
    changed = true;
  }
  return changed;
}

// Reserve the destination exclusively. Never recursively delete files left there by another writer.
function writeVault(target, files) {
  mkdirSync(target, { mode: 0o700 });
  const created = [];
  try {
    for (const file of files) {
      const path = join(target, file.name);
      const fd = openSync(path, 'wx', 0o600);
      created.push(path);
      try {
        writeFileSync(fd, file.text);
      } finally {
        closeSync(fd);
      }
    }
  } catch (error) {
    for (const path of created) {
      try {
        unlinkSync(path);
      } catch {
        /* Keep the original write error. */
      }
    }
    try {
      rmdirSync(target);
    } catch {
      /* Nonempty directories are never removed. */
    }
    throw error;
  }
}

export function studyPlan(p, raw, identity) {
  const req = request.parse(raw),
    s = studySchema.parse(p.study ?? {});
  const data = studyData(p),
    rows = new Map([...data.notes, ...data.records].map((n) => [n.ref, n])),
    books = new Map(data.books.map((b) => [b.ref, b]));
  const pick = (id) => rows.get(id) ?? invalid('材料已变化，请从当前工作台重新选材。');
  const day = dayKey(new Date(), p.settings.timeZone);
  let details = req,
    files,
    target;
  if (req.kind === 'import') {
    const loaded = load(req.paths);
    details = {};
    for (const k of ['books', 'notes', 'days']) {
      const key = k === 'days' ? 'date' : 'id',
        existing = new Map(s[k].map((r) => [r[key], r]));
      const seen = new Set();
      let added = 0,
        updated = 0,
        skipped = 0;
      for (const item of loaded[k]) {
        const id = item[key];
        const previous = existing.get(id);
        if (previous) {
          if (mergeImport(k, previous, item)) {
            if (seen.has(id)) invalid('同批材料包含冲突的书籍或日报数据，请核对后分批导入。');
            updated++;
          } else skipped++;
          seen.add(id);
          continue;
        }
        seen.add(id);
        existing.set(id, item);
        s[k].push(item);
        added++;
      }
      details[k] = { added, updated, skipped };
    }
    details.sample = loaded.books.slice(0, 10).map((b) => b.title);
    details.sourceRevision = digest(loaded);
  } else if (req.kind === 'export') {
    const dir = checked(req.directory);
    if (!lstatSync(dir).isDirectory()) invalid('请选择现有的本地目标目录。');
    files = vaultFiles(req.refs.map(pick), req.question, new Map(data.books.map((b) => [b.id, b])));
    target = join(dir, basename(files[0].name, '.md'));
    if (lstatSync(target, { throwIfNoEntry: false })) invalid('目标已存在，不覆盖，请换目录。');
    details = {
      target,
      count: files.length,
      preview: files.map((f) => ({ name: f.name, characters: f.text.length })),
      evidence: req.refs.map((id) => {
        const { title, date, kind, source } = pick(id);
        return { title, date, kind, source };
      }),
    };
  } else if (req.kind === 'dialogue') {
    const original = pick(req.ref);
    const hasThought = !!original.thought?.trim();
    if (
      !['笔记', '书评', '共读'].includes(original.kind) ||
      original.date !== req.originalDate ||
      original.date >= day ||
      (!hasThought && !original.quote?.trim())
    )
      invalid('请选择有明确过去日期的划线、想法或共读记录。');
    if (!dialogueChoices[hasThought ? 'thought' : 'quote'].includes(req.stance))
      invalid('请按原记录选择回应，只有划线时不能推断当年的立场。');
    const { kind, ...input } = req;
    const item = { ...input, date: day, title: original.title };
    const duplicate = s.dialogues.some(
      (d) =>
        d.ref === item.ref &&
        d.date === day &&
        d.stance === item.stance &&
        d.reply === item.reply &&
        d.letter === item.letter,
    );
    if (!duplicate) s.dialogues.push(item);
    details = { kind, ...item, added: duplicate ? 0 : 1 };
  } else if (req.kind === 'topic') {
    req.topic.refs.forEach(pick);
    s.topics.push({ ...req.topic, date: day });
  } else if (req.kind === 'ten') {
    if (req.books.some((id) => !books.has(id))) invalid('请选择本空间的书。');
    s.ten[req.year] = req.books;
  } else {
    if (req.kind === 'exclude' ? !books.has(req.ref) : !pick(req.ref).quote)
      invalid('请选择本空间书籍或可核对的摘录。');
    const set = new Set(s[req.kind]);
    // Confirming the new version supersedes older favorites of that same note only.
    if (req.kind === 'star' && req.on)
      for (const prior of set) if (data.changedRefs[prior] === req.ref) set.delete(prior);
    if (req.on) set.add(req.ref);
    else set.delete(req.ref);
    s[req.kind] = [...set];
  }
  if (['star', 'dialogue', 'topic'].includes(req.kind)) rememberNoteKeys(s, data.notes);
  const next = studySchema.parse(s),
    revision = digest(identity, p, req, details, files, next);
  return {
    details,
    revision,
    apply(confirm) {
      if (confirm !== revision) invalid('空间、位置、内容或修订已变化，请重新预览并确认。');
      if (!files) {
        p.study = next;
        return;
      }
      writeVault(target, files);
    },
  };
}

// Resolve only explicitly chosen evidence, with a shared bound on model-visible text.
export function selectedEvidence(profile, raw) {
  const { refs, thoughtsOnly } = z
    .object({ refs: references, thoughtsOnly: z.literal(true).optional() })
    .strict()
    .parse(raw);
  if (refs.length > 10) invalid('每次最多讨论十条证据。');
  const data = studyData(profile);
  const byRef = new Map([...data.notes, ...data.records].map((r) => [r.ref, r]));
  return refs.map((ref) => {
    const row = byRef.get(ref) ?? invalid('来源不存在或已变更，请重新选材。');
    if (thoughtsOnly && !row.personal) invalid('仅可提炼当前空间微信读书里的个人想法。');
    let remaining = Math.min(3600, Math.floor(12000 / refs.length));
    const result = { ref, date: row.date, kind: row.kind, truncated: false };
    for (const key of thoughtsOnly
      ? ['title', 'chapter', 'thought']
      : [
          'title',
          'source',
          'chapter',
          'thought',
          'letter',
          'quote',
          'question',
          'next',
          'reason',
          'ai',
          'body',
        ]) {
      const value = row[key];
      if (!value) continue;
      result[key] = value.slice(
        0,
        Math.min(remaining, ['title', 'source', 'chapter'].includes(key) ? 120 : 800),
      );
      remaining -= result[key].length;
      if (value.length > result[key].length) result.truncated = true;
    }
    return result;
  });
}
