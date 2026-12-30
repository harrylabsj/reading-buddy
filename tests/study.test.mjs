import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { studyPlan, parseMarkdown, selectedEvidence } from '../server/study-io.mjs';
import { studyData } from '../server/study.mjs';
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
