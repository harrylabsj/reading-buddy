import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { studyPlan, parseMarkdown, selectedEvidence } from '../server/study-io.mjs';
import { studyData, thoughtTrails } from '../server/study.mjs';
import { appendBookmark } from '../server/bookmarks.mjs';
import { demoProfile, newProfile, validateBackup } from '../server/domain.mjs';

test('import is local, nonrecursive and rejects traversal, plugin folders and linked paths', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'local-vault-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const note = join(dir, 'book.md');
  writeFileSync(note, '---\nbookId: x\n---\n# 读书笔记\n> hello\n');
  const p = newProfile();
  const plan = (path) => studyPlan(p, { kind: 'import', paths: [path] }, 'A');
  const plugin = join(dir, '.obsidian');
  mkdirSync(plugin);
  for (const path of ['https://example.invalid', plugin, dir + '/../book.md', 'book.md', '/'])
    assert.throws(() => plan(path));
  if (process.platform !== 'win32') {
    symlinkSync(note, join(dir, 'link.md'));
    assert.throws(() => plan(join(dir, 'link.md')));
    symlinkSync(dir, join(dir, 'redirect'));
    assert.throws(() => plan(join(dir, 'redirect', 'book.md')));
  }
  const valid = plan(note);
  assert.equal(p.study, undefined);
  valid.apply(valid.revision);
  assert.equal(studyData(p).notes[0].date, '');
  assert.equal(readdirSync(plugin).length, 0);
});

test('Markdown dates, quotes, links and durations are explicit, not inferred from totals', () => {
  const d = parseMarkdown(
    'date: 2026-03-01\n累计阅读时长：1小时\n## 《书》\n> 句子\n💭 心得\n## 冥想\n不收集',
    'reading.md',
  );
  assert.deepEqual(d.days, []);
  assert.equal(d.notes[0].date, '2026-03-01');
  assert.equal(d.notes[0].thought, '心得');
  const b = parseMarkdown(
    '---\nbookId: x\ntitle: 记录\nreadingTime: 800\n---\n# 高亮划线\n## 开头\n> 句子 ^hi\n⏱ 2026-02-30 [无效](https://example.invalid)\n# 我的书评\n一点看法',
    'book.md',
  );
  assert.equal(b.notes[0].chapter, '开头');
  assert.equal(b.notes[0].date, '');
  assert.equal(b.notes[0].source, 'book.md#^hi');
  assert.equal(b.notes[0].deepLink, null);
  assert.equal(b.notes[1].review, true);
  assert.equal(b.books[0].annual, undefined);
});

test('workbench: selection, exclusion, favorites and annual picks persist without modifying snapshot', () => {
  const p = demoProfile();
  p.mode = 'live';
  const original = structuredClone(p.snapshot);
  const data = studyData(p),
    book = data.books[0],
    first = data.notes[0];
  const save = (input) => {
    const op = studyPlan(p, input, 'A');
    op.apply(op.revision);
  };
  assert.throws(() => save({ kind: 'ten', year: 2026, books: [book.ref, book.ref] }));
  save({ kind: 'ten', year: 2026, books: [book.ref] });
  save({ kind: 'exclude', ref: book.ref, on: true });
  save({ kind: 'star', ref: first.ref, on: true });
  const d = studyData(validateBackup(p, 'live'));
  assert.deepEqual(d.excluded, [book.ref]);
  assert.equal(d.notes[0].star, true);
  assert.deepEqual(d.ten[2026], [book.ref]);
  assert.deepEqual(p.snapshot, original);
  p.snapshot.notes[0].quote = 'A'.repeat(10000);
  assert.throws(() => selectedEvidence(p, { refs: [first.ref] }));
  const [evidence] = selectedEvidence(p, { refs: [studyData(p).notes[0].ref] });
  assert.ok(evidence.truncated);
  assert.equal(evidence.quote.length, 800);
});

test('workspace dates use reader zone; annual totals never backfill missing days', () => {
  const p = demoProfile();
  p.snapshot.weekly = p.snapshot.monthly = null;
  p.settings.timeZone = 'Asia/Shanghai';
  p.snapshot.notes[0].date = '2025-12-31T16:30:00Z';
  p.annualStats = [{ year: 2026, totalSeconds: 600, monthly: Array(12).fill(null) }];
  const d = studyData(p);
  assert.equal(d.notes[0].date, '2026-01-01');
  assert.deepEqual(d.days, {});
});

test('dialogue letters are no longer writable or rendered, while legacy data parses safely', () => {
  const p = demoProfile();
  p.mode = 'live';
  const past = studyData(p).notes[1];
  p.study = {
    dialogues: [
      {
        ref: past.ref,
        originalDate: past.date,
        date: '2026-12-30',
        stance: '还没想好',
        reply: '历史回信',
        title: past.title,
      },
    ],
  };
  const backup = validateBackup(structuredClone(p), 'live');
  assert.equal(
    backup.study.dialogues.length,
    1,
    'legacy letters survive backup validation without data loss',
  );
  const data = studyData(backup);
  assert.ok(!('dialogueChoices' in data));
  assert.ok(!data.records.some((r) => r.kind === '时光回信'));
  assert.throws(() => studyPlan(p, { kind: 'dialogue' }, 'A'));
  assert.throws(() => studyPlan(p, { kind: 'unknown' }, 'A'));
});

test('thinking: only distinct personal wording across books creates a lead, never an excerpt or a future note', () => {
  const today = '2026-12-31';
  const a = {
    personal: true,
    date: '2025-01-02',
    ref: 'a',
    bookId: 'one',
    thought: '等待，有时是把做决定的时间还给别人。',
  };
  const b = { ...a, date: today, ref: 'b', bookId: 'two', thought: '有些等待，本身就是在做准备。' };
  const find = (rows) => thoughtTrails(rows, today).trails;
  assert.deepEqual(find([b, a, { ...a, ref: 'earlier', date: '2024-10-11', thought: '等待是一场修行。' }]), [
    { phrase: '等待', refs: ['a', 'b'] },
  ]);
  for (const change of [
    { personal: false },
    { bookId: a.bookId },
    { date: '2027-01-01' },
    { thought: a.thought },
    { thought: '只谈海洋。', quote: '等待' },
    { thought: '。'.repeat(800) + '等待' },
  ])
    assert.deepEqual(find([a, { ...b, ...change }]), []);
  assert.equal(find([{ ...a, date: '' }, b]).length, 1);
  assert.deepEqual(
    find([
      { ...a, thought: '人的无法为了如此重新。' },
      { ...b, thought: '人的无法为了如此重新。' },
    ]),
    [],
  );
  const many = Array.from({ length: 500 }, (_, i) => ({ ...b, ref: String(i) }));
  assert.deepEqual(thoughtTrails([a, ...many], today), { sampled: 500, trails: [] });
});

test('thinking: scoped read includes only selected WeRead thoughts, with bounds and stale source checks', () => {
  const p = demoProfile(),
    s = p.snapshot,
    seed = s.notes[0];
  const thoughts = Array.from({ length: 11 }, (_, i) => ({
    ...seed,
    id: 'personal-' + i,
    type: 'thought',
    thought: `写下${i}。` + '风'.repeat(1200),
    quote: '不能随想法送出',
  }));
  s.notes = [
    ...thoughts,
    { ...seed, thought: '旧版划线里的文字' },
    { ...seed, id: 'empty', type: 'thought', thought: '   ' },
  ];
  p.study = { notes: [{ ...thoughts[0], id: 'local', thought: '导入的想法', source: 'Markdown' }] };
  const { notes } = studyData(p);
  const refs = notes.map((n) => n.ref);
  const read = (refs) => selectedEvidence(p, { refs, thoughtsOnly: true });
  const subset = read(refs.slice(0, 10));
  assert.equal(subset.length, 10);
  for (const [i, item] of subset.entries()) {
    assert.equal(item.ref, refs[i]);
    assert.equal(item.title, seed.title);
    assert.equal(item.date, seed.date);
    assert.equal(item.thought, thoughts[i].thought.slice(0, 800));
    assert.equal(item.truncated, true);
    assert.ok(!('quote' in item || 'ai' in item || 'source' in item));
  }
  assert.equal(selectedEvidence(p, { refs: [refs[0]] })[0].quote, thoughts[0].quote);
  assert.throws(() => read(refs.slice(0, 11)), /最多讨论十条/);
  assert.equal(refs.length, 14);
  for (const id of refs.slice(11)) assert.throws(() => read([refs[0], id]), /个人想法/);
  s.notes[0].thought = '改过的正文';
  assert.throws(() => read([refs[0]]), /重新选材/);
});

test('Markdown re-import previews explicit corrections, including zero, and preserves omitted fields and notes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'study-update-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const p = newProfile(),
    plan = () => studyPlan(p, { kind: 'import', paths: [dir] }, 'space');
  const put = (metadata, seconds, quote) => {
    writeFileSync(join(dir, 'book.md'), `---\nbookId: one\n${metadata}\n---\n# 高亮划线\n> ${quote} ^same\n`);
    writeFileSync(join(dir, 'day.md'), `---\ndate: 2026-09-01\ndailySeconds: ${seconds}\n---\n`);
  };
  put('title: 初始书名\nauthor: 作者\nprogress: 25\nreadingYear: 2026\nannualSeconds: 800', 900, '旧摘录');
  const first = plan();
  first.apply(first.revision);
  put('progress: 100%\nfinishDate: 2026-09-01\nreadingYear: 2026\nannualSeconds: 500', 0, '新版摘录');
  const preview = plan();
  for (const k of ['books', 'days'])
    assert.deepEqual(preview.details[k], { added: 0, updated: 1, skipped: 0 });
  assert.equal(preview.details.notes.skipped, 1);
  assert.equal(p.study.books[0].progress, 25);
  assert.equal(p.study.days[0].seconds, 900);
  assert.throws(() => preview.apply(first.revision));
  preview.apply(preview.revision);
  const book = p.study.books[0];
  assert.equal(book.title, '初始书名');
  assert.equal(book.author, '作者');
  assert.equal(book.progress, 100);
  assert.equal(book.finishDate, '2026-09-01');
  assert.equal(book.annual.seconds, 500);
  assert.equal(p.study.days[0].seconds, 0);
  assert.equal(p.study.notes[0].quote, '旧摘录');
  for (const k of ['books', 'days'])
    assert.deepEqual(plan().details[k], { added: 0, updated: 0, skipped: 1 });
  assert.equal(p.snapshot, null);
});

test('edited WeRead notes preserve old-version navigation but require fresh evidence for reads and exports', () => {
  const p = demoProfile();
  p.mode = 'live';
  const original = p.snapshot.notes[1];
  original.id = 't-reader';
  original.type = 'thought';
  original.thought = '旧判断';
  const old = studyData(p).notes[1];
  const apply = (input) => {
    const plan = studyPlan(p, input, 'space');
    plan.apply(plan.revision);
  };
  apply({ kind: 'star', ref: old.ref, on: true });
  apply({ kind: 'topic', topic: { question: '旧问题', state: '正在探索', refs: [old.ref] } });
  original.thought = '与旧版不同';
  const current = studyData(validateBackup(p, 'live'));
  const next = current.notes[1];
  assert.notEqual(next.ref, old.ref);
  assert.equal(current.changedRefs[old.ref], next.ref);
  assert.equal(next.star, undefined);
  assert.equal(next.previousStar, true);
  assert.deepEqual(current.topics[0].refs, [old.ref]);
  assert.throws(() => selectedEvidence(p, { refs: [old.ref], thoughtsOnly: true }), /重新选材/);
  assert.throws(
    () => studyPlan(p, { kind: 'export', refs: [old.ref], directory: tmpdir() }, 'space'),
    /重新选材/,
  );
  const revised = structuredClone(p);
  const confirmStar = studyPlan(revised, { kind: 'star', ref: next.ref, on: true }, 'space');
  confirmStar.apply(confirmStar.revision);
  assert.deepEqual(revised.study.star, [next.ref]);
  original.bookId = 'another-book';
  assert.deepEqual(studyData(p).changedRefs, {});
});

test('bookmark shift and topic stay optional, propagate to studyData, and export structured Obsidian FrontMatter', (t) => {
  const outDir = mkdtempSync(join(tmpdir(), 'obsidian-thought-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const p = demoProfile();
  p.mode = 'live';
  const book = p.snapshot.books[0];
  const first = appendBookmark(
    p,
    {
      bookId: book.id,
      parent: null,
      question: '慢下来会错过机会吗？',
      judgment: '一开始我担心慢下来会被落下。',
      nextQuestion: '哪些事其实不怕慢？',
      shift: 'initial',
      topic: '节奏与焦虑',
    },
    { reasoning: '平时总在赶进度', assistant: '可以区分可逆和不可逆的决定。' },
  );
  const second = appendBookmark(
    p,
    {
      bookId: book.id,
      parent: first.id,
      question: '慢下来会错过机会吗？',
      judgment: '后来发现真正重要的判断反而需要停顿。',
      nextQuestion: '下周哪件事可以刻意留白一天？',
      shift: 'revised',
      topic: '节奏与焦虑',
    },
    { reasoning: '对比了两次匆忙决定后的返工', assistant: '试着把重要决定推迟 24 小时。' },
  );
  assert.throws(() =>
    appendBookmark(
      p,
      {
        bookId: book.id,
        parent: second.id,
        question: 'q',
        judgment: 'j',
        nextQuestion: 'n',
        shift: 'invalid-shift',
      },
      {},
    ),
  );
  const validated = validateBackup(p, 'live');
  const data = studyData(validated);
  const talks = data.records.filter((r) => r.kind === '共读');
  assert.equal(talks.length, 2);
  const secondRow = talks.find((r) => r.ref === second.id);
  assert.equal(secondRow.parent, first.id);
  assert.equal(secondRow.shift, 'revised');
  assert.equal(secondRow.topic, '节奏与焦虑');

  const plan = studyPlan(
    validated,
    { kind: 'export', directory: outDir, refs: [first.id, second.id], question: '节奏与焦虑' },
    'space',
  );
  plan.apply(plan.revision);
  const exportedFiles = readdirSync(plan.details.target);
  const evidenceFile = exportedFiles.find((name) => name.includes(second.id.slice(0, 16)));
  assert.ok(evidenceFile);
  const md = readFileSync(join(plan.details.target, evidenceFile), 'utf8');
  assert.match(md, /^---\ntype: reading-buddy-note\nsource: "读书搭子"\n/);
  assert.match(md, /books:\n  - "山间来信"/);
  assert.match(md, /共读 \/ 修正 \/ 讨论摘要/);
  assert.match(md, /长期问题：节奏与焦虑/);
  assert.match(md, /我的判断：后来发现真正重要的判断反而需要停顿。/);
  assert.match(md, /AI 建议（非本人观点）：试着把重要决定推迟 24 小时。/);
});

test('thinking: sampleThoughts excludes book reviews and saveAiInsights validates refs and persists ai-drafts', async () => {
  const { sampleThoughts, saveAiInsights } = await import('../server/study-io.mjs');
  const p = demoProfile(),
    s = p.snapshot,
    seed = s.notes[0];
  s.notes = [
    {
      ...seed,
      type: 'thought',
      id: 'ok1',
      bookId: 'b1',
      title: '书甲',
      chapter: '第一章',
      quote: '原文甲',
      date: '2026-12-01',
      thought: '为什么我们在面对不确定性时，反而更依赖旧规则？',
    },
    {
      ...seed,
      type: 'thought',
      id: 'ok2',
      bookId: 'b2',
      title: '书乙',
      chapter: '第二章',
      quote: '原文乙',
      date: '2026-12-02',
      thought: '其实规则本身不是枷锁，把规则当成唯一答案才是。',
    },
    {
      ...seed,
      type: 'thought',
      id: 'rev1',
      bookId: 'b3',
      title: '整本书评',
      chapter: '',
      quote: '',
      chapterUid: undefined,
      range: undefined,
      date: '2026-12-03',
      thought: '这是一篇非常长的整本书评。'.repeat(20),
    },
  ];
  const sample = sampleThoughts(p, { limit: 10, perBook: 2 });
  assert.equal(sample.sampled, 2);
  assert.equal(sample.booksCovered, 2);
  assert.ok(sample.items.every((x) => x.title !== '整本书评'));
  const refs = sample.items.map((x) => x.ref);
  assert.throws(
    () =>
      saveAiInsights(p, {
        items: [{ question: '假问题', why: '', kind: '跨书张力', refs: ['a'.repeat(64)] }],
      }),
    /微信读书个人想法/,
  );
  const saved = saveAiInsights(p, {
    items: [
      {
        question: '旧规则在不确定性里究竟是护栏还是枷锁？',
        why: '两本书里你同时看到了规则的安抚作用与僵化风险。',
        kind: '跨书张力',
        refs,
      },
    ],
  });
  assert.equal(saved.count, 1);
  const projected = studyData(p).aiInsights;
  assert.equal(projected.length, 1);
  assert.equal(projected[0].source, 'ai-draft');
  assert.deepEqual(projected[0].refs, refs);
});
