import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { expertVersion } from '../server/versions.mjs';

const root = resolve('.');
const todayKey = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

test.before(() => {
  // Always build a fresh temporary-signed test package (never --release, never touches release zip).
  const packed = spawnSync(process.execPath, ['scripts/package-expert.mjs'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(packed.status, 0, packed.stderr);
});

test('explicit workbench open syncs once, reuses the 15-minute cache and opens via pure offline cache', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'reading-open-sync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const zip = join(root, `dist/expert/reading-buddy-expert-${expertVersion}.zip`);
  assert.equal(spawnSync('unzip', ['-q', zip, '-d', dir]).status, 0);
  const base = join(dir, 'plugins/marketplaces/my-experts/plugins/reading-buddy-expert');
  mkdirSync(join(base, '..'), { recursive: true });
  renameSync(join(dir, 'reading-buddy-expert'), base);

  const plugin = JSON.parse(readFileSync(join(base, '.codebuddy-plugin/plugin.json')));
  const m = JSON.parse(readFileSync(join(base, plugin.dependencies.mcpServers))).mcpServers[
    'reading-buddy-weread'
  ];
  const agent = readFileSync(join(base, plugin.agents[0]), 'utf8');
  const skill = readFileSync(join(base, 'skills/reading-buddy-local/SKILL.md'), 'utf8');
  for (const text of [agent, skill]) {
    assert.match(text, /先尝试更新一次基础缓存再打开/);
    assert.ok(text.includes('reading_weread_sync(confirmed=true,taskId=该编号)'));
    assert.ok(text.includes('reading_weread_cache(command="workspace",args=["--open"])'));
    assert.match(text, /15 分钟/);
    assert.doesNotMatch(text, /年报、提醒、复盘、打开工作台不得触发后台刷新/);
  }

  const mock = join(dir, 'mock-basic.mjs');
  const calls = join(dir, 'calls.jsonl');
  const coverCalls = join(dir, 'cover-calls.jsonl');
  writeFileSync(calls, '');
  writeFileSync(coverCalls, '');
  // Generate one tiny real JPEG thumbnail source with sips for static CDN mock responses.
  const ppm = join(dir, 'px.ppm'), jpg = join(dir, 'px.jpg');
  const px = Buffer.alloc(60 * 90 * 3, 110);
  writeFileSync(ppm, Buffer.concat([Buffer.from('P6\n60 90\n255\n'), px]));
  assert.equal(spawnSync('/usr/bin/sips', ['-s', 'format', 'jpeg', ppm, '--out', jpg]).status, 0);
  const jpgB64 = readFileSync(jpg).toString('base64');
  writeFileSync(
    mock,
    `
import { appendFileSync } from 'node:fs';
const today = ${JSON.stringify(todayKey())};
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://cdn.weread.qq.com/')) {
    if (init?.redirect !== 'manual' || init?.headers?.Authorization) throw Error('cover fetch must forbid redirects and auth headers');
    appendFileSync(${JSON.stringify(coverCalls)}, String(url) + '\\n');
    return new Response(Buffer.from(${JSON.stringify(jpgB64)}, 'base64'), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  }
  const p = JSON.parse(init.body);
  if (url !== 'https://i.weread.qq.com/api/agent/gateway' || init.headers.Authorization !== 'Bearer wrk-OpenSyncFixture')
    throw Error('unexpected request');
  appendFileSync(${JSON.stringify(calls)}, p.api_name + ':' + (p.mode || '') + '\\n');
  if (p.api_name === '/readdata/detail')
    return Response.json({ totalReadTime: p.mode === 'weekly' ? 540 : 5400, readDays: 1, readTimes: { [today]: 540 }, readLongest: [] });
  if (p.api_name === '/shelf/sync') return Response.json({ books: [{ bookId: 'b1', title: '今日之书', cover: 'https://cdn.weread.qq.com/weread/cover/1/t6_cover.jpg' }] });
  if (p.api_name === '/user/notebooks')
    return Response.json({ books: [{ bookId: 'b1', readingProgress: 30 }], totalBookCount: 1, totalNoteCount: 0 });
  throw Error('unexpected api ' + p.api_name);
};
`,
  );

  const c = new Client({ name: 'open-workspace-check', version: '1.0.0' });
  const tr = new StdioClientTransport({
    command: process.execPath,
    args: m.args,
    cwd: '/',
    env: {
      WORKBUDDY_CONFIG_DIR: dir,
      READING_BUDDY_WR_TOKEN: 'wrk-OpenSyncFixture',
      WEREAD_API_KEY: '',
      READING_CONFIG_DIR: join(dir, 'cfg'),
      READING_DATA_DIR: join(dir, 'data'),
      READING_OFFLINE_GUARD: '1',
      NODE_OPTIONS:
        '--import=' +
        pathToFileURL(join(root, 'tests/offline-guard.mjs')).href +
        ' --import=' +
        pathToFileURL(mock).href,
    },
  });
  try {
    await c.connect(tr);
    const listed = await c.listTools();
    assert.equal(listed.tools.length, 7);
    const desc = Object.fromEntries(listed.tools.map((tool) => [tool.name, tool.description]));
    assert.match(desc.reading_weread_sync, /打开本地阅读工作台.*15 分钟/);
    assert.match(desc.reading_weread_cache, /先按流程调用一次 reading_weread_sync/);

    const call = async (name, args) => {
      const r = await c.callTool({ name: 'reading_weread_' + name, arguments: args });
      return {
        isError: !!r.isError,
        data: r.isError ? r.content[0].text : JSON.parse(r.content[0].text),
      };
    };
    const { data: st } = await call('status', {});
    const lines = () => readFileSync(calls, 'utf8').split('\n').filter(Boolean);

    const first = await call('sync', { confirmed: true, taskId: st.taskId });
    assert.equal(first.isError, false, JSON.stringify(first.data));
    assert.equal(first.data.cached, false);
    assert.equal(lines().length, 4, lines().join(','));

    const second = await call('sync', { confirmed: true, taskId: st.taskId });
    assert.equal(second.data.cached, true);
    assert.equal(lines().length, 4, 'cached repeat open must make zero network calls');

    const ws = await call('cache', { command: 'workspace', args: [] });
    assert.equal(ws.isError, false, JSON.stringify(ws.data));
    assert.ok(!ws.data.path.includes('unconnected'));
    const html = readFileSync(ws.data.path, 'utf8');
    const d = JSON.parse(html.match(/window\.__READING_REPORT__=(.*);<\/script>/)[1]);
    assert.equal(d.days[todayKey()].seconds, 540);
    assert.equal(lines().length, 4, 'cache workspace must not issue network requests');

    // Explicit cover caching via target="covers" hits only the static CDN (0 gateway calls, no auth header),
    // reuses cached thumbnails on repeat, and gets embedded into the offline workspace as data: URIs.
    const cov1 = await call('sync', { confirmed: true, taskId: st.taskId, target: 'covers' });
    assert.equal(cov1.isError, false, JSON.stringify(cov1.data));
    assert.equal(cov1.data.downloaded, 1, JSON.stringify(cov1.data));
    assert.equal(lines().length, 4, 'covers target must make zero skill gateway requests');
    assert.equal(readFileSync(coverCalls, 'utf8').trim().split('\n').length, 1);
    const cov2 = await call('sync', { confirmed: true, taskId: st.taskId, target: 'covers' });
    assert.equal(cov2.data.attempted, 0);
    assert.equal(cov2.data.downloaded, 0);
    assert.equal(readFileSync(coverCalls, 'utf8').trim().split('\n').length, 1, 'cached cover is never re-downloaded');
    const wsWithCover = await call('cache', { command: 'workspace', args: [] });
    const html2 = readFileSync(wsWithCover.data.path, 'utf8');
    assert.match(html2, /data:image\/jpeg;base64,/);
    assert.equal(lines().length, 4, 'offline workspace generation still makes zero gateway requests');

    assert.equal((await call('cache', { command: 'workspace', args: ['--open', '--sync'] })).isError, true);
    assert.equal((await call('sync', { confirmed: false, taskId: st.taskId })).isError, true);
    assert.equal(lines().length, 4);
  } finally {
    await c.close();
  }
});
