import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { studyPlan, parseMarkdown, selectedEvidence } from '../server/study-io.mjs';
import { studyData, thoughtTrails } from '../server/study.mjs';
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

test('time letters only accept a dated past source and preserve independent versions', () => {
  const p = demoProfile();
  p.mode = 'live';
  const snapshot = structuredClone(p.snapshot);
  const [today, past] = studyData(p).notes;
  const input = {
    kind: 'dialogue',
    ref: past.ref,
    originalDate: past.date,
    stance: '今天我认同',
    reply: '经历过才懂',
    letter: '慢一点',
  };
  const plan = (changes = {}) => studyPlan(p, { ...input, ...changes }, 'A');
  for (const changes of [
    { ref: today.ref, originalDate: today.date },
    { originalDate: '2000-01-01' },
    { stance: '我依然认同' },
    { reply: '   ' },
    { letter: 'x'.repeat(1001) },
    { date: past.date },
  ])
    assert.throws(() => plan(changes));
  const first = plan();
  assert.equal(first.details.date, today.date);
  assert.equal(p.study, undefined);
  assert.throws(() => plan({ reply: '另一条' }).apply(first.revision));
  first.apply(first.revision);
  const repeat = plan();
  assert.equal(repeat.details.added, 0);
  repeat.apply(repeat.revision);
  const next = plan({ stance: '还没想好', reply: '需要更多例子' });
  next.apply(next.revision);
  const records = studyData(validateBackup(p, 'live')).records;
  assert.deepEqual(
    records.map((r) => r.thought),
    ['经历过才懂', '需要更多例子'],
  );
  assert.ok(records.every((r) => r.linked === past.ref && r.bookId === past.bookId));
  assert.notEqual(records[0].ref, records[1].ref);
  assert.equal(selectedEvidence(p, { refs: [records[0].ref] })[0].letter, '慢一点');
  assert.deepEqual(p.snapshot, snapshot);
  p.snapshot.notes[1].quote = '替换后的原文';
  assert.throws(() => plan());
  const orphan = studyData(p).records[0];
  assert.equal(orphan.linked, undefined);
  assert.match(orphan.source, /原记录已不在快照中/);
  assert.equal(orphan.thought, '经历过才懂');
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
