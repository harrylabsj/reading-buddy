import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  demoProfile,
  newProfile,
  periodRange,
  validateBackup,
  mergeBackup,
  dayKey,
  shiftDay,
} from '../server/domain.mjs';
import { localReview } from '../server/local-review.mjs';

const dir = mkdtempSync(join(tmpdir(), 'reading-history-'));
Object.assign(process.env, {
  READING_DATA_DIR: dir,
  READING_CONFIG_DIR: dir,
  READING_AUTH_MODE: 'skill',
  WEREAD_API_KEY: 'wrk-historyFixture',
  READING_GATEWAY_PACE_MS: '0',
});
const { runCli } = await import('../server/cli.mjs');
const { readProfile, saveProfile, learnedSkillVersion } = await import('../server/storage.mjs');
const { action } = await import('../server/service.mjs');
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  rmSync(dir, { recursive: true, force: true });
});
async function cli(...args) {
  let result;
  const capture = (text) => {
    result = JSON.parse(text);
  };
  const code = await runCli(args, { stdout: capture, stderr: capture });
  return { code, ...result };
}
function gateway(req) {
  const payload = {
    '/readdata/detail': { totalReadTime: 0, readDays: 0, readTimes: {} },
    '/shelf/sync': { books: [] },
    '/user/notebooks': { books: [], totalBookCount: 0, totalNoteCount: 0 },
  };
  return Response.json(payload[req.api_name]);
}

test('simultaneous upgrade responses retry each rejected request using the actual wire version', async () => {
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  const rejected = [],
    accepted = [];
  globalThis.fetch = async (_, options) => {
    const req = JSON.parse(options.body);
    const key = req.mode || req.api_name;
    if (req.skill_version === '1.0.5') {
      rejected.push(key);
      if (rejected.length === 3) release();
      await barrier;
      return Response.json({ upgrade_info: { latest_version: '1.0.7' } });
    }
    accepted.push([key, req.skill_version]);
    return gateway(req);
  };
  const result = await cli('sync');
  assert.equal(result.code, 0, result.error?.message);
  assert.equal(rejected.length, 3);
  assert.deepEqual(
    accepted.sort(),
    ['/shelf/sync', '/user/notebooks', 'monthly', 'weekly'].map((key) => [key, '1.0.7']),
  );
  assert.equal(learnedSkillVersion(), '1.0.7');
  assert.deepEqual(result.warnings, []);
});

test('calendar periods handle Monday, year boundaries, leap February and invalid custom ranges', () => {
  assert.deepEqual(periodRange('2026-12-29', 'last-week'), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(periodRange('2025-01-06', 'last-week'), { start: '2024-12-30', end: '2025-01-05' });
  assert.deepEqual(periodRange('2024-03-01', 'last-month'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(periodRange('2026-01-01', 'last-month'), { start: '2025-12-01', end: '2025-12-31' });
  assert.deepEqual(periodRange('2026-01-01', 'yesterday'), { start: '2025-12-31', end: '2025-12-31' });
  assert.deepEqual(periodRange('2026-01-01', 'today'), { start: '2026-01-01', end: '2026-01-01' });
  for (const request of [
    { period: 'custom' },
    { period: 'custom', start: '2026-02-29', end: '2026-03-01' },
    { period: 'custom', start: '2025-12-31', end: '2025-12-30' },
    { period: 'custom', start: '2026-01-01', end: '2027-01-01' },
    { period: 'weekly', start: '2026-01-01' },
  ]) {
    assert.throws(() => localReview(newProfile(), request, '2026-12-29'));
  }
});

const month = {
  start: '2026-12-01',
  end: '2026-12-29',
  totalSeconds: 99999,
  readDays: 16,
  fetchedAt: '2026-12-29T01:00:00.000Z',
  source: 'fixture',
  days: { '2026-12-20': 700, '2026-12-21': 60, '2026-12-23': 0, '2026-12-27': 59, '2026-12-28': 800 },
};
test('last week counts only covered days, explicitly zero and boundary records without leaking selected content', () => {
  const p = demoProfile();
  p.snapshot.monthly = structuredClone(month);
  p.snapshot.weekly = null;
  p.snapshot.notes[0].date = '2026-12-21';
  p.snapshot.notes[0].quote = 'PRIVATE';
  p.snapshot.notes[1].date = '2026-12-28';
  p.snapshot.notes[2].date = '2026-12-20';
  p.snapshot.books[0].finishDate = '2026-12-27';
  p.cards = [
    { id: 'inside', kind: 'card', title: '周日', updatedAt: '2026-12-27T15:59:59Z', body: 'PRIVATE' },
    { id: 'outside', kind: 'card', title: '周一', updatedAt: '2026-12-27T16:00:00Z', body: 'OUTSIDE' },
  ];
  const run = (opts) => localReview(p, { period: 'last-week', ...opts }, '2026-12-29');
  const index = run({});
  assert.equal(index.availableCards, 1);
  assert.equal(index.availableNotes, 1);
  assert.match(index.body, /上周阅读复盘/);
  assert.match(index.body, /3\/7/);
  assert.match(index.body, /山间来信/);
  assert.doesNotMatch(JSON.stringify(index), /PRIVATE|OUTSIDE|99999/);
  assert.equal(index.stats.totalSeconds, null);
  assert.equal(index.stats.recordedSeconds, 119);
  assert.equal(index.stats.recordedReadDays, 1);
  assert.throws(() => run({ cardIds: ['outside'] }), /周期/);
  assert.throws(() => run({ noteIds: [p.snapshot.notes[1].id] }), /周期/);
  assert.match(run({ noteIds: [p.snapshot.notes[0].id] }).body, /PRIVATE/);
});

test('CLI and service keep daily history through rollover, custom range, save, merge and timezone change', async () => {
  const p = demoProfile();
  p.mode = 'live';
  p.snapshot.weekly = null;
  const start = '2024-02-28',
    end = '2024-03-01';
  p.snapshot.monthly = {
    ...month,
    start: '2024-02-01',
    end: '2024-02-29',
    fetchedAt: '2024-02-29T15:00:00.000Z',
    days: { [start]: 60, '2024-02-29': 0 },
  };
  saveProfile('live', p);
  globalThis.fetch = async (_, opts) => gateway(JSON.parse(opts.body));
  assert.equal((await cli('sync')).code, 0);
  const cmd = ['review', '--period', 'custom', '--start', start, '--end', end];
  const partial = await cli(...cmd);
  assert.equal(partial.code, 0, partial.error?.message);
  assert.equal(partial.stats.recordedSeconds, 60);
  assert.equal(partial.stats.totalSeconds, null);
  assert.match(partial.body, /2\/3/);
  const backup = structuredClone(p);
  backup.snapshot.monthly = { ...month, start: end, end, days: { [end]: 90 } };
  const merged = mergeBackup(readProfile(), validateBackup(backup, 'live'));
  saveProfile('live', merged);
  const full = await cli(...cmd);
  assert.equal(full.stats.totalSeconds, 150);
  assert.equal(full.stats.readDays, 2);
  assert.deepEqual(full.range, { start, end });
  assert.equal(
    (await cli('save-card', '--kind', full.kind, '--title', full.title, '--body', full.body)).code,
    0,
  );
  const saved = readProfile().cards[0];
  assert.equal(saved.reviewPeriod, 'custom');
  assert.equal(saved.kind, 'weekly');
  assert.equal((await cli('review', '--period', 'last-week', '--start', start)).code, 2);
  await action('/api/settings', 'live', { ...merged.settings, timeZone: 'UTC' });
  const missing = await cli(...cmd);
  assert.equal(missing.stats.recordedSeconds, null);
  assert.equal(missing.stats.coveredDays, 0);
  assert.doesNotMatch(missing.body, /0分钟/);
});

test('online review scopes selected notes and completion dates to the requested range and keeps zero distinct', async () => {
  const p = demoProfile();
  p.mode = 'live';
  const today = dayKey(),
    yesterday = shiftDay(today, -1);
  p.snapshot.weekly = {
    ...month,
    start: yesterday,
    end: today,
    days: { [yesterday]: 0 },
    fetchedAt: '2026-12-29T02:00:00.000Z',
  };
  p.snapshot.monthly = { ...p.snapshot.weekly, days: { [yesterday]: 999 }, fetchedAt: month.fetchedAt };
  p.snapshot.notes[0].date = yesterday;
  p.snapshot.notes[0].quote = 'IN_SCOPE';
  p.snapshot.notes[1].date = today;
  p.snapshot.notes[1].quote = 'OUT_OF_SCOPE';
  p.snapshot.books[0].finishDate = today;
  saveProfile('live', p);
  const run = (...args) => cli('review', '--period', 'yesterday', ...args);
  const summary = await run();
  assert.equal(summary.code, 0);
  assert.equal(summary.stats.totalSeconds, 0);
  assert.equal(summary.stats.readDays, 0);
  assert.doesNotMatch(JSON.stringify(summary), /IN_SCOPE|OUT_OF_SCOPE/);
  assert.doesNotMatch(summary.body, /山间来信/);
  assert.match((await run('--note-ids', 'demo-note-0')).body, /IN_SCOPE/);
  assert.equal((await run('--note-ids', 'demo-note-1')).code, 2);
});

test('late older upgrade hint cannot roll back a version already accepted by another request', async () => {
  const { gatewayCall, activeSkillVersion } = await import('../server/weread.mjs?late-hint');
  const baseline = activeSkillVersion();
  const calls = [];
  let release, started;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  const sent = new Promise((resolve) => {
    started = resolve;
  });
  globalThis.fetch = async (_, options) => {
    const req = JSON.parse(options.body);
    calls.push([req.mode, req.skill_version]);
    if (req.skill_version === baseline) {
      if (req.mode === 'weekly') {
        started();
        await waiting;
      }
      return Response.json({ upgrade_info: { latest_version: req.mode === 'weekly' ? '1.0.8' : '1.0.9' } });
    }
    return gateway(req);
  };
  const slow = gatewayCall('/readdata/detail', { mode: 'weekly' });
  await sent;
  try {
    await gatewayCall('/readdata/detail', { mode: 'monthly' });
  } finally {
    release();
  }
  await slow;
  assert.deepEqual(calls, [
    ['weekly', baseline],
    ['monthly', baseline],
    ['monthly', '1.0.9'],
    ['weekly', '1.0.9'],
  ]);
  assert.equal(learnedSkillVersion(), '1.0.9');
});

test('history retains the latest 730 measured dates, respects timezone boundaries and is idempotent', () => {
  const p = demoProfile();
  p.snapshot.weekly = null;
  const end = '2024-12-31';
  p.snapshot.monthly = {
    ...month,
    start: shiftDay(end, -730),
    end,
    days: Object.fromEntries(Array.from({ length: 731 }, (_, i) => [shiftDay(end, -i), i])),
  };
  const older = structuredClone(p);
  older.snapshot.monthly.days = {};
  const merged = mergeBackup(older, p);
  const rows = merged.snapshot.dailyHistory;
  assert.equal(Object.keys(rows).length, 730);
  assert.equal(rows[end].seconds, 0);
  assert.equal(rows[shiftDay(end, -730)], undefined);
  assert.deepEqual(mergeBackup(merged, p), merged);
  const other = newProfile('demo');
  other.settings.timeZone = 'UTC';
  const result = mergeBackup(other, validateBackup(merged, 'demo'));
  assert.equal(result.snapshot.dailyHistory, undefined);
  assert.equal(result.snapshot.monthly, null);
});
