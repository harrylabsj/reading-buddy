import test from 'node:test';import assert from 'node:assert/strict';
import {dayKey,periodRange,normalizePeriod,normalizeShelf,validateBackup,mergeBackup,demoProfile,safeLink,cardDraft} from '../server/domain.mjs';
test('timezone day boundary and Monday week boundary',()=>{assert.equal(dayKey(new Date('2026-09-12T23:30:00Z'),'Asia/Shanghai'),'2026-09-13');assert.deepEqual(periodRange('2026-09-13'),{start:'2026-09-07',end:'2026-09-13'});assert.equal(periodRange('2026-09-14').start,'2026-09-14');});
test('period total is authoritative, sparse days do not become zero',()=>{const p=normalizePeriod({totalReadTime:9000,readTimes:{'2026-09-12':600,'2026-09-13':900}},'weekly','Asia/Shanghai',new Date('2026-09-12T10:00:00Z'));assert.equal(p.totalSeconds,9000);assert.equal(p.days['2026-09-12'],600);assert.equal(p.days['2026-09-11'],undefined);assert.equal(p.days['2026-09-13'],undefined);assert.equal(p.readDays,null);});
test('one percent is one percent, missing progress stays unknown',()=>{const rows=normalizeShelf({books:[{bookId:'a',title:'A'},{bookId:'b',title:'B'}]},[{bookId:'a',readingProgress:1,markedStatus:0}]);assert.equal(rows[0].progress,1);assert.equal(rows[0].done,false);assert.equal(rows[1].progress,null);assert.equal(rows[1].reviewCount,null);});
test('official notebook markedStatus=1 and shelf finish are recognized independently',()=>{assert.equal(normalizeShelf({books:[{bookId:'a'}]},[{bookId:'a',markedStatus:1}])[0].done,true);assert.equal(normalizeShelf({books:[{bookId:'b',finishReading:1}]})[0].done,true);});
test('unsafe and fabricated external links are removed',()=>{assert.equal(safeLink('javascript:alert(1)'),null);assert.equal(safeLink('https://weread.qq.com.attacker.test/a'),null);assert.equal(safeLink('https://weread.qq.com/web/reader/x'),'https://weread.qq.com/web/reader/x');});
test('backup roundtrip validates schema and strips unknown secret fields',()=>{const p=demoProfile();assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(p)),'demo'),p);p.secret='should not survive';assert.equal(validateBackup(p,'demo').secret,undefined);assert.throws(()=>validateBackup(p,'live'));assert.throws(()=>validateBackup({...p,settings:{...p.settings,goal:-1}},'demo'));});
test('merge is idempotent and protects newer user edits',()=>{const p=demoProfile(),c={id:'one',title:'新',body:'新内容',createdAt:'2026-09-10T00:00:00Z',updatedAt:'2026-09-12T00:00:00Z',kind:'card',noteIds:[],origin:'local'};p.cards=[c];const older=structuredClone(p);older.cards[0].body='旧';older.cards[0].updatedAt='2026-09-11T00:00:00Z';const merged=mergeBackup(p,older);assert.equal(merged.cards[0].body,'新内容');assert.deepEqual(mergeBackup(merged,older),merged);});
test('card draft preserves source and does not invent personal reflections',()=>{const p=demoProfile(),draft=cardDraft(p.snapshot.notes.slice(0,1),'','2026-09-12');assert.match(draft,/阅读摘录整理/);assert.match(draft,/写下你自己的理解/);assert.match(draft,/第 1 章/);assert.match(draft,/未使用 AI 改写/);});

const syncMeta=(complete,stamp)=>({complete,cursor:complete?null:'next',reviewIds:[],lastCompleteAt:complete?stamp:null,reason:complete?null:'page-limit'});
test('backup merges shelf, detail and notes on independent clocks in either direction',()=>{
  const local=demoProfile(), backup=structuredClone(local);
  const early='2026-12-01T00:00:00.000Z',middle='2026-12-02T00:00:00.000Z',late='2026-12-28T00:00:00.000Z';
  local.snapshot.syncedAt=early;
  Object.assign(local.snapshot.books[0],{notesFetchedAt:late,notesSync:syncMeta(true,late),detailFetchedAt:late,progress:75,rating:90});
  backup.snapshot.syncedAt=middle;
  backup.snapshot.syncScope='basic';
  Object.assign(backup.snapshot.books[0],{title:'更新的书名',notesFetchedAt:null,detailFetchedAt:null});
  backup.snapshot.notes=[];
  for(const [a,b] of [[local,backup],[backup,local]]){
    const merged=mergeBackup(a,validateBackup(b,'demo'));
    const book=merged.snapshot.books[0];
    assert.equal(book.title,'更新的书名');
    assert.equal(book.progress,75);
    assert.equal(book.rating,90);
    assert.equal(book.detailFetchedAt,late);
    assert.equal(book.notesFetchedAt,late);
    assert.equal(book.notesSync.complete,true);
    assert.deepEqual(merged.snapshot.notes,local.snapshot.notes);
    assert.deepEqual(mergeBackup(merged,b),merged);
  }
  assert.equal(backup.snapshot.notes.length,0);
});

test('partial and legacy backups cannot delete notes; only a newer complete pass can reconcile removals per book',()=>{
  const local=demoProfile(), backup=structuredClone(local);
  const early='2026-01-01T00:00:00.000Z',late='2026-02-01T00:00:00.000Z';
  local.snapshot.syncedAt=early;
  local.snapshot.books[0].notesFetchedAt=early;
  local.snapshot.notes.push({...local.snapshot.notes[0],id:'other',bookId:'other'});
  backup.snapshot.syncedAt=late;
  const book=backup.snapshot.books[0];
  book.notesFetchedAt=late;
  backup.snapshot.notes=[{...local.snapshot.notes[0],quote:'更新过'}];
  for(const meta of [undefined,syncMeta(false,late)]){
    book.notesSync=meta;
    const merged=mergeBackup(local,backup);
    assert.equal(merged.snapshot.notes.length,4);
    assert.equal(merged.snapshot.notes[0].quote,'更新过');
    assert.equal(merged.snapshot.books[0].notesSync?.cursor,meta?.cursor);
    assert.deepEqual(mergeBackup(merged,backup),merged);
  }
  book.notesSync=syncMeta(true,late);
  backup.snapshot.notes=[];
  for(const [a,b] of [[local,backup],[backup,local]]){
    assert.deepEqual(mergeBackup(a,b).snapshot.notes.map(n=>n.id),['other']);
  }
});

test('deduplicated bookmark archives work across portrait, annual, journey, revisit and localReview; negative noteExcerpts budget does not leak', async () => {
  const { portrait } = await import('../server/portrait.mjs');
  const { annual } = await import('../server/reading-assets.mjs');
  const { readingJourney } = await import('../server/reading-journey.mjs');
  const { revisit } = await import('../server/reading-revisit.mjs');
  const { localReview } = await import('../server/local-review.mjs');
  const { noteExcerpts } = await import('../server/selection.mjs');
  const { normalizePeriod } = await import('../server/domain.mjs');
  const p = demoProfile();
  const id = 'd'.repeat(64);
  p.bookmarkEntries = [
    { id, parent: null, key: 'manual-dup', title: '副本之书', savedAt: '2026-12-28T01:00:00.000Z', question: '旧问题', judgment: '旧判断', nextQuestion: '旧下一问', source: { kind: 'manual', excerpt: '旧摘录' } },
    { id, parent: null, key: 'manual-dup', title: '副本之书', savedAt: '2026-12-28T05:00:00.000Z', question: '新问题', judgment: '新判断', nextQuestion: '新下一问', source: { kind: 'manual', excerpt: '新摘录' } },
  ];
  const savedPortrait = portrait(p, 'save', { ids: [id], genres: ['文学'], topics: ['时间'], style: 'question' }, 'new');
  assert.equal(savedPortrait.selection.ids.length, 1);
  assert.equal(portrait(p, 'show').books[0].title, '副本之书');
  assert.equal(annual(p, 'report', { year: 2026, ids: [id] }).count, 1);
  assert.match(readingJourney(p, 'manual-dup', [id]).markdown, /新判断/);
  assert.equal(revisit(p, 'manual-dup', [id]).question, '新下一问');
  const dedupedReview = localReview(p, { period: 'custom', start: '2026-12-28', end: '2026-12-28', bookmarkIds: [id, id] }, '2026-12-29');
  assert.equal(dedupedReview.bookmarkIds.length, 1);
  assert.match(dedupedReview.body, /新判断/);
  const neg = noteExcerpts([{ title: '书', chapter: '章', quote: '私密原文', thought: '私密想法' }], -5);
  assert.equal(neg[0].quote, '');
  assert.equal(neg[0].thought, '');
  const period = normalizePeriod({ totalReadTime: 60, readTimes: { '2026-12-2a': 60, '2026-12-29': 60 } }, 'weekly', 'Asia/Shanghai', new Date('2026-12-29T12:00:00+08:00'));
  assert.deepEqual(Object.keys(period.days), ['2026-12-29']);
});

test('dayKey switches profiles across New Year and recovers after invalid zones', () => {
  const instant = new Date('2026-12-31T16:00:00Z');
  assert.equal(dayKey(instant), '2027-01-01');
  assert.equal(dayKey(instant, 'America/Los_Angeles'), '2026-12-31');
  assert.throws(() => dayKey(instant, 'Invalid/Zone'), RangeError);
  assert.equal(dayKey(instant, 'America/Los_Angeles'), '2026-12-31');
  assert.equal(dayKey(instant), '2027-01-01');
});
