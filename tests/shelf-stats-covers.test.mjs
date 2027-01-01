import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.READING_AUTH_MODE = 'skill';
const dataRoot = mkdtempSync(join(tmpdir(), 'reading-covers-data-'));
const configRoot = mkdtempSync(join(tmpdir(), 'reading-covers-config-'));
process.env.READING_DATA_DIR = dataRoot;
process.env.READING_CONFIG_DIR = configRoot;
process.env.WEREAD_API_KEY = '';

const { normalizePeriod, normalizeShelfFolders, validateBackup } = await import('../server/domain.mjs');
const { buildReport } = await import('../server/report.mjs');
const { cacheBookCovers, readCachedCover, isAllowedCoverUrl } = await import('../server/covers.mjs');
const { executeReport } = await import('./report-harness.mjs');

function cleanupRoots() {
  rmSync(dataRoot, { recursive: true, force: true });
  rmSync(configRoot, { recursive: true, force: true });
}
process.on('exit', cleanupRoots);

function fire(el, type) {
  for (const fn of el.listeners[type] || []) fn({ target: el });
}
function clickText(box, text) {
  let match = null;
  box.walk((n) => {
    if (!match && n.tagName === 'BUTTON' && n.textContent === text) match = n;
  });
  assert.ok(match, 'button not found: ' + text);
  fire(match, 'click');
  return match;
}
function findAll(root, fn) {
  const out = [];
  root.walk((n) => {
    if (fn(n)) out.push(n);
  });
  return out;
}

function makeRealJpeg(dir) {
  const ppm = join(dir, 'sample.ppm'),
    jpg = join(dir, 'sample.jpg');
  const w = 285,
    h = 410,
    pixels = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    pixels[i * 3] = (i % w) * 2;
    pixels[i * 3 + 1] = Math.floor(i / w);
    pixels[i * 3 + 2] = 120;
  }
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), pixels]));
  const r = spawnSync('/usr/bin/sips', ['-s', 'format', 'jpeg', ppm, '--out', jpg], { encoding: 'utf8' });
  assert.equal(r.status, 0, String(r.stderr));
  return readFileSync(jpg);
}

function fixtureProfile(coverUrl = 'https://cdn.weread.qq.com/weread/cover/81/t6_real.jpg', now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const ym = today.slice(0, 7),
    dayNum = Number(today.slice(8, 10));
  const ts = (d) => Math.floor(Date.parse(`${ym}-${String(d).padStart(2, '0')}T00:00:00+08:00`) / 1000);
  const d1 = Math.max(1, dayNum - 4),
    d2 = Math.max(2, dayNum - 3),
    d3 = Math.max(3, dayNum - 2);
  const rawMonthly = {
    totalReadTime: 3660,
    readDays: 5,
    dayAverageReadTime: 610,
    compare: 0.12,
    registTime: 1600000000,
    readTimes: { [ts(d1)]: 1200, [ts(d2)]: 0, [ts(d3)]: 1800 },
    readStat: [
      { stat: '读过', counts: 8 },
      { stat: '读完', counts: 2 },
      { stat: '笔记', counts: 47 },
    ],
    readLongest: [
      {
        book: { bookId: 'b1', title: '真实封面之书', author: '作者一', cover: coverUrl },
        readTime: 1800,
        tags: ['文学'],
      },
      { albumInfo: { name: '听书专辑', authorName: '主播甲' }, readTime: 600, tags: [] },
    ],
    preferTime: Array.from({ length: 24 }, (_, i) => (i >= 2 && i <= 5 ? 600 : 0)),
    preferTimeWord: '上午时段阅读较多',
    preferCategory: [
      { categoryTitle: '文学', readingCount: 5, readingTime: 12000 },
      { categoryTitle: '历史', readingCount: 2, readingTime: 6000 },
      { categoryTitle: '哲学', readingCount: 1, readingTime: 3000 },
      { categoryTitle: '艺术', readingCount: 1, readingTime: 2000 },
      { categoryTitle: '社科', readingCount: 1, readingTime: 1500 },
      { categoryTitle: '科普', readingCount: 1, readingTime: 1200 },
      { categoryTitle: '小说', readingCount: 1, readingTime: 900 },
      { categoryTitle: '诗歌', readingCount: 1, readingTime: 800 },
      { categoryTitle: '空时长分类', readingCount: 9, readingTime: 0 },
    ],
    preferCategoryWord: '偏爱文学类书籍',
    preferAuthor: [
      { name: '作者一', count: 3 },
      { name: '作者二', count: 1 },
    ],
    preferPublisher: [
      { name: '出版社甲', count: 4 },
      { name: '出版社乙', count: 2 },
    ],
  };
  const books = [
    {
      id: 'b1',
      title: '真实封面之书',
      author: '作者一',
      cover: coverUrl,
      progress: 42,
      done: false,
      lastRead: Math.floor(Date.now() / 1000),
      deepLink: 'https://weread.qq.com/web/reader/b1',
      rating: null,
      weeklySeconds: 600,
      reviewCount: 3,
      highlightCount: 12,
      bookmarkCount: 0,
      finishDate: null,
      notesFetchedAt: null, // 笔记正文未同步，只有目录计数
    },
    {
      id: 'b2',
      title: '另一本书',
      author: '作者二',
      cover: null,
      progress: 100,
      done: true,
      lastRead: Math.floor(Date.now() / 1000) - 86400,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: 1,
      highlightCount: 4,
      bookmarkCount: 0,
      finishDate: today,
      notesFetchedAt: today + 'T01:00:00.000Z',
    },
  ];
  return {
    schema: 1,
    mode: 'live',
    settings: { goal: 30, timeZone: 'Asia/Shanghai', primaryBookId: 'b1' },
    snapshot: {
      syncedAt: now.toISOString(),
      syncScope: 'basic',
      books,
      notes: [
        {
          id: 'n-b2',
          bookId: 'b2',
          title: '另一本书',
          chapter: '第一章',
          quote: '另一本书的划线',
          thought: '',
          date: today,
          type: 'highlight',
          deepLink: null,
        },
      ],
      weekly: normalizePeriod(
        {
          totalReadTime: 1200,
          readDays: 2,
          dayAverageReadTime: 600,
          compare: -0.05,
          readTimes: { [ts(d3)]: 1200 },
        },
        'weekly',
        'Asia/Shanghai',
        now,
      ),
      monthly: normalizePeriod(rawMonthly, 'monthly', 'Asia/Shanghai', now),
      totals: { notebookBooks: 2, notes: 20, ebooks: 2, albums: 0, articles: 0 },
      warnings: [],
    },
    cards: [],
    reflections: [],
  };
}

test('period normalization and profile schema retain official stats fields and drop unsafe covers', () => {
  const p = fixtureProfile('https://evil.example.com/fake.jpg');
  const m = p.snapshot.monthly;
  assert.equal(m.dayAverageReadTime, 610);
  assert.equal(m.compare, 0.12);
  assert.equal(m.topBooks[0].title, '真实封面之书');
  assert.equal(m.topBooks[0].cover, null, '非白名单封面地址在 normalizePeriod 阶段被清空');
  assert.equal(m.topBooks[1].title, '听书专辑');
  assert.equal(m.preferCategory.length, 8, '0 时长的分类不保留');
  assert.equal(m.preferTime.length, 24);
  const parsed = validateBackup(p, 'live');
  assert.deepEqual(parsed.snapshot.monthly.readStat, m.readStat);
  assert.deepEqual(parsed.snapshot.monthly.preferPublisher, m.preferPublisher);
  assert.equal(parsed.snapshot.weekly.dayAverageReadTime, 600);

  // Missing optional fields stay missing (never fabricated as zero).
  const bare = normalizePeriod({ totalReadTime: 600 }, 'weekly', 'Asia/Shanghai');
  assert.equal(bare.readStat, undefined);
  assert.equal(bare.compare, undefined);
  assert.equal(bare.preferTime, undefined);
});

test('local cover cache downloads only allowlisted static covers, embeds data URIs and never re-fetches cached ones', async (t) => {
  if (process.platform !== 'darwin') return t.skip('缩略图压缩依赖 macOS sips，其他平台跳过实测');
  const jpeg = makeRealJpeg(dataRoot);
  const url = 'https://cdn.weread.qq.com/weread/cover/81/t6_real.jpg',
    evil = 'https://evil.example.com/steal.jpg';
  assert.equal(isAllowedCoverUrl(url), true);
  assert.equal(isAllowedCoverUrl(evil), false);
  assert.equal(isAllowedCoverUrl('http://cdn.weread.qq.com/x.jpg'), false);

  const fetched = [];
  const mockFetch = async (u) => {
    fetched.push(String(u));
    if (String(u).includes('redirect'))
      return new Response(null, { status: 302, headers: { location: evil } });
    return new Response(jpeg, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  const p = fixtureProfile();
  const first = await cacheBookCovers({ profile: p, fetchImpl: mockFetch });
  assert.equal(first.downloaded, 1);
  assert.equal(first.attempted, 1);
  assert.deepEqual(fetched, [url.replace('/t6_', '/t7_')], '优先请求白名单 t7 高清封面 CDN');
  // Redirect handling: allow WeChat Reading COS hop, refuse redirect to arbitrary external host.
  const cosUrl = 'https://res.weread.qq.com/wrepub/ok_book_parsecover',
    badRedirectUrl = 'https://res.weread.qq.com/wrepub/bad_book_parsecover',
    cosFinal = 'https://wrco-40036.sh.gfp.tencent-cloud.com/ok/cover.jpg',
    evilFinal = 'https://evil.example.com/steal.jpg';
  const redirectHits = [];
  const redirectFetch = async (u, init) => {
    redirectHits.push(String(u));
    assert.equal(init?.redirect, 'manual');
    if (u === cosUrl) return new Response(null, { status: 302, headers: { location: cosFinal } });
    if (u === cosFinal) return new Response(jpeg, { status: 200 });
    if (u === badRedirectUrl) return new Response(null, { status: 302, headers: { location: evilFinal } });
    throw new Error('unexpected fetch ' + u);
  };
  const redirProfile = fixtureProfile(cosUrl);
  redirProfile.snapshot.books = [
    redirProfile.snapshot.books[0],
    { ...redirProfile.snapshot.books[1], cover: badRedirectUrl, id: 'b3' },
  ];
  const rr = await cacheBookCovers({ profile: redirProfile, fetchImpl: redirectFetch });
  assert.equal(rr.downloaded, 1, '微信读书 COS 重定向封面应成功缓存');
  assert.equal(rr.failed, 1, '跳往非白名单域名的封面必须失败');
  assert.ok(!redirectHits.includes(evilFinal), '绝不能向非白名单重定向目标发起请求');
  assert.ok(readCachedCover(cosUrl)?.startsWith('data:image/jpeg;base64,'));
  assert.ok(readCachedCover(url).startsWith('data:image/jpeg;base64,'));

  // Second run skips cached file without any network call.
  const offlineFetch = async () => {
    throw new Error('cached cover must not hit network');
  };
  const second = await cacheBookCovers({ profile: p, fetchImpl: offlineFetch });
  assert.equal(second.downloaded, 0);
  assert.equal(second.attempted, 0);

  // Embed into report HTML and verify no remote <img src> and no fake SVG covers.
  const { document, html } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }));
  const imgs = findAll(
    document._root,
    (n) => n.tagName === 'IMG' && String(n.src || '').startsWith('data:image/'),
  );
  assert.ok(
    imgs.some((i) => i.className === 'card-cover'),
    '书架卡片视图嵌入本地缓存的真实封面 data URI',
  );
  assert.doesNotMatch(html, /<img[^>]+src="https?:/i);
  assert.doesNotMatch(html, /data:image\/svg\+xml/);

  // CLI expert-direct covers command: requires confirm-online + task-id and caches without touching gateway.
  const dir2 = mkdtempSync(join(tmpdir(), 'reading-covers-cli-'));
  try {
    const profile2 = fixtureProfile('https://cdn.weread.qq.com/weread/cover/81/t6_cli.jpg');
    const profilePath = join(dir2, 'profile.json');
    writeFileSync(profilePath, JSON.stringify(profile2));
    const preload = join(dir2, 'mock-cdn.mjs');
    writeFileSync(
      preload,
      `import { readFileSync } from 'node:fs';
const bytes = Buffer.from(${JSON.stringify(jpeg.toString('base64'))}, 'base64');
globalThis.fetch = async (u, init) => {
  if (init?.redirect !== 'manual') throw Error('redirect must be manual so each hop is checked');
  if (!String(u).startsWith('https://cdn.weread.qq.com/')) throw Error('gateway or non-CDN request forbidden: ' + u);
  return new Response(bytes, { status: 200, headers: { 'content-type': 'image/jpeg' } });
};`,
    );
    const env = {
      ...process.env,
      READING_AUTH_MODE: 'expert-direct',
      READING_BUDDY_WR_TOKEN: 'wrk-CoverCliFixture',
      READING_DATA_DIR: dir2,
      READING_CONFIG_DIR: join(dir2, 'cfg'),
      NODE_OPTIONS: '--import=' + pathToFileURL(preload).href,
    };
    // Seed profile under the hashed account id expected by storage.accountId().
    const { createHash } = await import('node:crypto');
    const acc = createHash('sha256').update('wrk-CoverCliFixture').digest('hex').slice(0, 20);
    mkdirSync(dir2, { recursive: true });
    writeFileSync(join(dir2, `profile-${acc}.json`), JSON.stringify(profile2), { mode: 0o600 });
    assert.notEqual(profilePath, join(dir2, `profile-${acc}.json`));

    const noConfirm = spawnSync(process.execPath, ['server/expert-direct.mjs', 'covers'], {
      env,
      encoding: 'utf8',
    });
    assert.notEqual(noConfirm.status, 0, '缺少 --confirm-online 必须拒绝');
    const okRun = spawnSync(
      process.execPath,
      ['server/expert-direct.mjs', 'covers', '--confirm-online', '--task-id', 'cover-task-1'],
      { env, encoding: 'utf8' },
    );
    assert.equal(okRun.status, 0, String(okRun.stderr || okRun.stdout));
    const out = JSON.parse(okRun.stdout);
    assert.equal(out.ok, true);
    assert.equal(out.downloaded, 1);
  } finally {
    rmSync(dir2, { recursive: true, force: true });
  }
});

test('workbench is strictly read-only, shelf three views work, and highlight/thought empty tabs explain coverage', () => {
  const p = fixtureProfile();
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }));
  const get = (id) => document.getElementById(id);
  const tab = (id) =>
    fire(
      document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === id),
      'click',
    );

  // Home KPIs use official monthly readStat instead of partial note cache zeros.
  assert.match(get('home').textContent, /本月读完2 本/);
  assert.match(get('home').textContent, /本月笔记47 条/);
  assert.match(get('home').textContent, /本月阅读天数5 天/);

  // Shelf: default card view shows catalog counts and honest placeholder, never a fake cover.
  tab('shelf');
  assert.match(get('shelf-grid').textContent, /真实封面之书/);
  assert.match(get('shelf-grid').textContent, /划线 12 · 想法 3/);
  assert.match(get('shelf-grid').textContent, /封面未缓存/);
  for (const viewName of ['卡片视图', '封面视图', '拟物视图']) {
    fire(findAll(get('shelf-options'), (n) => n.getAttribute?.('data-shelf-view') === viewName)[0], 'click');
  }

  // Archive 划线 tab for a book whose notes body was never synced: explicit explanation + single-book sync prompt.
  fire(
    findAll(
      get('shelf-grid'),
      (n) => n.tagName === 'BUTTON' && n.getAttribute('aria-label')?.includes('真实封面之书'),
    )[0],
    'click',
  );
  clickText(get('shelf-pick'), '单书档案');
  clickText(get('archive'), '划线');
  assert.match(get('archive').textContent, /基础同步只含书架目录与计数，不含笔记正文/);
  assert.match(get('archive').textContent, /划线 12 · 想法 3/);
  assert.match(get('archive').textContent, /本机还没有同步本书的笔记正文/);
  clickText(get('archive'), '同步这本书的笔记');
  assert.match(get('request-text').value, /帮我同步《真实封面之书》的笔记/);
  assert.doesNotMatch(get('request-text').value, /reading_weread_|taskId|confirmed=true/);
  clickText(get('archive'), '我的想法');
  assert.match(get('archive').textContent, /基础同步只含书架目录/);

  // Calendar 划线 / 想法 tabs explain coverage rather than silently showing blanks.
  tab('calendar');
  clickText(get('page-calendar'), '划线');
  assert.match(get('page-calendar').textContent, /基础同步不含笔记正文/);
  assert.match(get('page-calendar').textContent, /不代表为 0/);
  clickText(get('page-calendar'), '想法');
  assert.match(get('page-calendar').textContent, /基础同步不含笔记正文/);

  // Read-only invariant across every page and sub-tab rendered above + thinking.
  for (const page of ['today', 'shelf', 'notes', 'topics', 'stats', 'calendar']) tab(page);
  const forbidden = new Set([
    '收藏金句',
    '选入主题',
    '写下我的判断',
    '预览保存思考',
    '预览并保存主题',
    '保存影响榜',
    '排除旧句推荐',
    '恢复旧句推荐',
    '不再推荐此书',
    'Obsidian 双链导出',
  ]);
  const badButtons = findAll(document._root, (n) => n.tagName === 'BUTTON' && forbidden.has(n.textContent));
  assert.deepEqual(
    badButtons.map((b) => b.textContent),
    [],
    '工作台不得出现任何写入按钮',
  );
  const writableAreas = findAll(
    document._root,
    (n) => n.tagName === 'TEXTAREA' && n.getAttribute('readonly') === undefined,
  );
  assert.deepEqual(writableAreas, [], '工作台不得出现任何非只读文本框（草稿输入）');
});

test('stats page renders Obsidian-style hero, KPIs, rhythm, views, Top N and preferences with honest gaps', () => {
  const generatedAt = '2026-12-31T08:00:00Z';
  const p = fixtureProfile(undefined, new Date(generatedAt));
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true, generatedAt }));
  const get = (id) => document.getElementById(id);
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'stats'),
    'click',
  );
  const stats = get('stats');
  // 月模式 Hero 与 KPI
  assert.match(stats.textContent, /1 小时 1 分钟/);
  assert.match(stats.textContent, /日均阅读 10 分钟/);
  assert.match(stats.textContent, /比上月日均 ↑ 12%/);
  assert.match(stats.textContent, /读过/);
  assert.match(stats.textContent, /8 本/);
  assert.match(stats.textContent, /47 条/);
  // 阅读节奏三项
  for (const label of ['最长连续阅读', '阅读最多的一天', '有阅读记录的天数'])
    assert.ok(stats.textContent.includes(label));
  // Top N + 封面占位 + 偏好分析（含「其他」聚合，0 时长分类不出现）
  assert.match(stats.textContent, /阅读时长 Top 2/);
  assert.match(stats.textContent, /真实封面之书/);
  assert.match(stats.textContent, /听书专辑/);
  assert.match(stats.textContent, /偏好分析/);
  assert.match(stats.textContent, /上午时段阅读较多/);
  assert.match(stats.textContent, /其他/);
  assert.doesNotMatch(stats.textContent, /空时长分类/);
  assert.match(stats.textContent, /偏爱文学类书籍/);
  assert.match(stats.textContent, /作者一/);
  assert.match(stats.textContent, /出版社甲/);

  // 视图切换：月历 -> 年热力图 -> 年缺省 readStat 显示未缓存而非 0
  clickText(stats, '月历');
  assert.ok(findAll(get('stats'), (n) => (n.className || '').includes('cal-cell')).length >= 28);
  clickText(get('stats'), '年');
  assert.match(get('stats').textContent, /未缓存/);
  clickText(get('stats'), '热力图');
  assert.equal(findAll(get('stats'), (n) => (n.className || '').startsWith('spot level')).length, 365);

  // 周模式不显示 读过/读完/笔记 KPI 块
  clickText(get('stats'), '周');
  assert.match(get('stats').textContent, /比上周日均 ↓ 5%/);
});

test('annual heatmap stops at January 1 in the reader timezone', () => {
  const generatedAt = '2026-12-31T16:30:00Z';
  const p = fixtureProfile(undefined, new Date(generatedAt));
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true, generatedAt }));
  fire(document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'stats'), 'click');
  const stats = document.getElementById('stats');
  clickText(stats, '年');
  clickText(stats, '热力图');
  assert.equal(findAll(stats, (n) => (n.className || '').startsWith('spot level')).length, 1);
});

test('calendar 划线 / 想法 tabs list loaded notes and offer single-book note sync', () => {
  const p = fixtureProfile();
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }));
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'calendar'),
    'click',
  );
  clickText(document.getElementById('page-calendar'), '划线');
  const calText = document.getElementById('calendar').textContent;
  assert.match(calText, /本月已载入的划线（1 条）/);
  assert.match(calText, /另一本书的划线/);
  clickText(document.getElementById('calendar'), '同步《真实封面之书》的笔记（目录 12）');
  assert.match(document.getElementById('request-text').value, /帮我同步《真实封面之书》的笔记/);
  assert.doesNotMatch(document.getElementById('request-text').value, /reading_weread_|taskId|confirmed=true/);
  clickText(document.getElementById('page-calendar'), '想法');
  assert.match(document.getElementById('calendar').textContent, /本月已载入的想法（0 条）/);
});

test('shelf archive folders persist, HD covers take priority, and three views group by WeRead folders', async (t) => {
  if (process.platform !== 'darwin') return t.skip('缩略图压缩依赖 macOS sips');
  const p = fixtureProfile();
  const folders = normalizeShelfFolders({
    archive: [{ name: '文学小说', bookIds: [p.snapshot.books[1].id, p.snapshot.books[0].id, 12345] }],
  });
  assert.deepEqual(folders, [
    { id: 'folder-0', name: '文学小说', bookIds: [p.snapshot.books[1].id, p.snapshot.books[0].id, '12345'] },
  ]);
  p.snapshot.folders = folders;
  p.snapshot.books[0].cover = 'https://cdn.weread.qq.com/weread/cover/81/t6_folderprio_b1.jpg';
  p.snapshot.books[1].cover = 'https://cdn.weread.qq.com/weread/cover/81/t6_b2.jpg';
  assert.equal(validateBackup(JSON.parse(JSON.stringify(p)), 'live').snapshot.folders.length, 1);

  const jpeg = makeRealJpeg(mkdtempSync(join(tmpdir(), 'hd-cover-test-')));
  const urlB1 = p.snapshot.books[0].cover,
    urlB2 = p.snapshot.books[1].cover;
  const t7B1 = urlB1.replace('/t6_', '/t7_'),
    t7B2 = urlB2.replace('/t6_', '/t7_');
  const requested = [];
  const mockFetch = async (u) => {
    requested.push(String(u));
    return new Response(jpeg, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  p.snapshot.books.push({
    ...p.snapshot.books[1],
    id: 'b-outside',
    cover: 'https://cdn.weread.qq.com/weread/cover/81/t6_outside.jpg',
    lastRead: Math.floor(Date.now() / 1000) + 99999,
  });
  const r = await cacheBookCovers({ profile: p, limit: 2, fetchImpl: mockFetch });
  assert.equal(r.downloaded, 2);
  assert.deepEqual(
    new Set(requested),
    new Set([t7B2, t7B1]),
    '按文件夹预览优先级拉取 t7 高清封面，组外最新书不抢先',
  );

  const { buildReport } = await import('../server/report.mjs');
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }));
  const get = (id) => document.getElementById(id);
  const tab = (id) =>
    fire(
      document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === id),
      'click',
    );
  tab('shelf');

  // 卡片视图：顶层是文件夹卡（叠放封面 + 名称 + N 本 + 预览），点进文件夹后显示夹内书籍与返回栏。
  const folderBtn = findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-card-btn')[0];
  assert.ok(folderBtn, '默认卡片视图按书架分组显示文件夹卡');
  assert.match(folderBtn.textContent, /文学小说/);
  assert.match(folderBtn.textContent, /2 本/);
  assert.match(folderBtn.textContent, /《/);
  assert.equal(folderBtn.title, '打开文件夹 文学小说，2 本');
  assert.equal(findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'card-cover-wrap').length, 1, '未分组书籍保留在顶层');
  fire(folderBtn, 'click');
  assert.ok(findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-nav').length === 1);
  assert.match(get('shelf-count').textContent, /《文学小说》/);
  const bookFaces = findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'card-cover-wrap');
  assert.equal(bookFaces.length, 2);
  assert.ok(
    findAll(
      get('shelf-grid'),
      (n) =>
        n.tagName === 'IMG' &&
        n.getAttribute?.('class') === 'card-cover' &&
        String(n.src).startsWith('data:image/jpeg'),
    ).length >= 2,
    '夹内书籍内嵌高清本地封面',
  );
  clickText(get('shelf-grid'), '← 全部书架');

  // 封面视图：2×2 拼图 + 本数角标。
  fire(findAll(get('shelf-options'), (n) => n.getAttribute?.('data-shelf-view') === '封面视图')[0], 'click');
  const collage = findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-covers')[0];
  assert.ok(collage);
  assert.equal(collage.getAttribute('data-count'), '2');

  fire(findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-tile-btn')[0], 'click');
  clickText(get('shelf-grid'), '← 全部书架');
  assert.equal(findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-tile-btn').length, 1);

  // 拟物视图：白盒正面显示分类名与本数。
  fire(findAll(get('shelf-options'), (n) => n.getAttribute?.('data-shelf-view') === '拟物视图')[0], 'click');
  assert.equal(
    findAll(get('shelf-grid'), (n) => n.getAttribute?.('class') === 'folder-face-name')[0].textContent,
    '文学小说',
  );
  assert.ok(urlB2 && readCachedCover(urlB2)?.startsWith('data:image/jpeg'));
});

test('cover throttling stops the queue and never falls back to another size', async () => {
  const books = Array.from({ length: 10 }, (_, i) => ({
    id: String(i), cover: 'https://cdn.weread.qq.com/cover/t6_throttle' + i + '.jpg',
  }));
  const calls = [];
  const result = await cacheBookCovers({
    profile: { snapshot: { books } },
    fetchImpl: async (url) => {
      calls.push(url);
      return new Response(null, { status: 429 });
    },
  });
  assert.equal(result.limited, true);
  assert.equal(result.attempted, 4);
  assert.equal(result.remaining, 6);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((url) => url.includes('/t7_')));
});

test('fallback average counts recorded dates including explicit zero, never calendar gaps', () => {
  const p = fixtureProfile();
  p.snapshot.weekly = null;
  const m = p.snapshot.monthly;
  delete m.dayAverageReadTime;
  m.start = '2026-01-01';
  m.end = '2026-01-31';
  m.totalSeconds = 6000;
  m.days = { '2026-01-02': 2400, '2026-01-20': 3600 };
  const statsText = () => {
    const { document } = executeReport(buildReport(p, { offlineExpert: true, generatedAt: '2026-01-31T08:00:00Z' }));
    fire(document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'stats'), 'click');
    return document.getElementById('stats').textContent;
  };
  assert.match(statsText(), /日均约 50 分钟（按已记录日计算）/);
  m.days['2026-01-03'] = 0;
  assert.match(statsText(), /日均约 33 分钟（按已记录日计算）/);
  m.days = {};
  assert.doesNotMatch(statsText(), /日均约/);
});

test('thinking page omits 更多工具 and 浏览已载入资料 and skill guidance matches the report', () => {
  const html = buildReport(fixtureProfile(), { offlineExpert: true });
  const skill = readFileSync('experts/reading-buddy-expert/skills/reading-buddy/SKILL.md', 'utf8');
  assert.doesNotMatch(html + skill, /去选材料|page-materials|back-to-thinking|浏览已载入资料/);
  const topics = html.split('id="page-topics"')[1].split('</section>')[0];
  assert.doesNotMatch(topics, /<summary>浏览已载入资料<\/summary>|id="notes-book"/);
});
