import test from 'node:test';
import { periodRange } from '../server/review-period.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeReport } from './report-harness.mjs';

// 在同进程加载 report 生成器前，先隔离 Skill 模式的数据/配置目录。
process.env.READING_AUTH_MODE = 'skill';
process.env.READING_DATA_DIR = mkdtempSync(join(tmpdir(), 'reading-report-dom-data-'));
process.env.READING_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'reading-report-dom-config-'));
const { buildReport } = await import('../server/report.mjs');
const { demoReaders } = await import('../server/readers.mjs');

function fire(el, type, extra = {}) {
  for (const fn of el.listeners[type] || []) fn({ target: el, ...extra });
}

/** 生成报告并在迷你 DOM 中真实执行其页内脚本，返回可操作文档。 */
function renderReport(
  profile,
  { mode = 'demo', offlineExpert = false, clipboard, includeGrowth = false } = {},
) {
  const html = buildReport(profile, { mode, offlineExpert, includeGrowth });
  return executeReport(html, clipboard);
}

function syntheticProfile() {
  const now = new Date().toISOString();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const books = [
    {
      id: 'a',
      title: '进度之书',
      author: '作者甲',
      cover: 'https://wf.qpic.com/a.png',
      progress: 42,
      done: false,
      lastRead: 1,
      deepLink: 'https://weread.qq.com/web/reader/a',
      rating: null,
      weeklySeconds: 600,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: now,
    },
    {
      id: 'b',
      title: '未知进度之书',
      author: '作者乙',
      cover: null,
      progress: null,
      done: false,
      lastRead: 2,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'c',
      title: '已读完之书',
      author: '作者丙',
      cover: null,
      progress: 100,
      done: true,
      lastRead: 3,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: today,
      notesFetchedAt: null,
    },
    {
      id: 'd',
      title: '零进度之书',
      author: '作者丁',
      cover: null,
      progress: 0,
      done: false,
      lastRead: 4,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'e',
      title: '坏链接之书',
      author: '作者戊',
      cover: 'https://evil.example.com/x.png',
      progress: 5,
      done: false,
      lastRead: 5,
      deepLink: 'https://evil.example.com/steal',
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'f',
      title: '协议外封面之书',
      author: '作者己',
      cover: 'javascript:alert(1)',
      progress: 5,
      done: false,
      lastRead: 6,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    ...Array.from({ length: 130 }, (_, i) => ({
      id: 'bulk-' + i,
      title: '批量书' + i,
      author: '作者',
      cover: null,
      progress: 10,
      done: false,
      lastRead: 100 + i,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    })),
  ];
  const notes = [
    {
      id: 'n1',
      bookId: 'a',
      title: '进度之书',
      chapter: '第一章',
      quote: '划线的原文',
      thought: '',
      date: today,
      type: 'highlight',
      deepLink: 'https://weread.qq.com/web/reader/a',
    },
    {
      id: 'n2',
      bookId: 'a',
      title: '进度之书',
      chapter: '第二章',
      quote: '',
      thought: '只有想法没有划线',
      date: today,
      type: 'thought',
      deepLink: null,
    },
    {
      id: 'n3',
      bookId: 'a',
      title: '进度之书',
      chapter: '第三章',
      quote: '原文与想法同在',
      thought: '我的想法同在',
      date: today,
      type: 'thought',
      deepLink: null,
    },
    {
      id: 'evil-1',
      bookId: 'a',
      title: '</script><script>alert(1)</script>',
      chapter: '<img src=x onerror=alert(1)>',
      quote: '"><script>alert(2)</script>',
      thought: "'--></style><iframe onload=alert(3)>",
      date: today,
      type: 'thought',
      deepLink: 'https://evil.example.com/x',
    },
  ];
  return {
    schema: 1,
    mode: 'demo',
    settings: { goal: 30, timeZone: 'Asia/Shanghai', primaryBookId: 'a' },
    snapshot: {
      syncedAt: now,
      books,
      notes,
      weekly: {
        start: today,
        end: today,
        totalSeconds: 600,
        readDays: 1,
        days: { [today]: 600 },
        fetchedAt: now,
        source: '测试',
      },
      monthly: {
        start: today.slice(0, 8) + '01',
        end: today,
        totalSeconds: 600,
        readDays: 1,
        days: { [today]: 600 },
        fetchedAt: now,
        source: '测试',
      },
      totals: { notebookBooks: 1, notes: 4, ebooks: books.length, albums: 0, articles: 0 },
      warnings: [],
    },
    cards: [
      {
        id: 'card-1',
        title: '已存卡片',
        body: '卡片正文',
        kind: 'card',
        createdAt: now,
        updatedAt: now,
        noteIds: [],
        origin: 'local',
      },
    ],
    reflections: [],
  };
}

test('report UI: shelf cards show progress text and initial rendering is bounded with working paging', () => {
  const { document } = renderReport(syntheticProfile());
  const grid = document.getElementById('shelf-grid');
  const rendered = () => grid.children.filter((c) => c.tagName === 'ARTICLE');
  assert.ok(rendered().length === 60, '首屏最多渲染 60 本，实际 ' + rendered().length);
  assert.ok(
    rendered().some((c) => c.textContent.includes('已读 42%')),
    '书架卡片必须显示阅读进度',
  );
  const more = document.getElementById('shelf-more');
  assert.equal(more.hidden, false, '130+ 本书时“再看 60 本”应可用');
  fire(more, 'click');
  assert.ok(rendered().length === 120, '点击后应渲染 120 本');
  fire(more, 'click');
  assert.equal(more.hidden, true, '全部渲染后加载按钮应隐藏');
});

test('report UI: unread filter excludes unknown progress; search works and resets paging', () => {
  const { document } = renderReport(syntheticProfile());
  const grid = document.getElementById('shelf-grid');
  const titles = () => grid.textContent;
  const unreadTab = document.querySelectorAll('[data-shelf]').find((b) => b.dataset.shelf === 'unread');
  fire(unreadTab, 'click');
  assert.ok(!titles().includes('未知进度之书'), '进度未知不得计入“未开始”');
  assert.ok(titles().includes('零进度之书'), '确为 0 进度的书应在“未开始”');
  assert.ok(!titles().includes('已读完之书'), '已读完不得计入“未开始”');
  const allTab = document.querySelectorAll('[data-shelf]').find((b) => b.dataset.shelf === 'all');
  fire(allTab, 'click');
  const search = document.getElementById('shelf-search');
  search.value = '批量书1';
  fire(search, 'input');
  assert.ok(titles().includes('批量书1') && !titles().includes('进度之书'), '搜索应只保留匹配书名');
  const more = document.getElementById('shelf-more');
  assert.ok(more.hidden, '匹配数 ≤60 时加载按钮应隐藏（分页计数已重置）');
});

test('report UI: notes keep thought-only content and the book filter can switch back to all', () => {
  const { document } = renderReport(syntheticProfile());
  const list = document.getElementById('notes-list');
  assert.ok(list.textContent.includes('只有想法没有划线'), '无划线的想法笔记必须显示想法正文');
  assert.ok(list.textContent.includes('我的想法同在'), '划线+想法的笔记必须显示想法');
  assert.ok(list.textContent.includes('我的想法：我的想法同在'), '同时存在时应标注为“我的想法”');
  const sel = document.getElementById('notes-book');
  assert.equal(sel.children[0].value, 'all', '首项必须是 value="all" 的“所有已载入笔记”');
  assert.ok(!sel.children.some((o) => o.value === 'b'), '下拉只列有已载入笔记的书');
  // 选中具体书再切回“所有”
  sel.value = 'a';
  fire(sel, 'change');
  assert.ok(document.getElementById('notes-count').textContent.includes('4 / 4'), '选书后只显示该书笔记');
  sel.value = 'all';
  fire(sel, 'change');
  assert.ok(
    document.getElementById('notes-list').textContent.includes('只有想法没有划线'),
    '切回 all 必须恢复显示全部笔记',
  );
  // 搜索只命中想法正文
  const search = document.getElementById('notes-search');
  search.value = '只有想法';
  fire(search, 'input');
  assert.ok(document.getElementById('notes-count').textContent.trim().startsWith('显示 1 / 1'));
});

test('report UI: malicious note payload is present only as inert text; links and covers are sanitized', () => {
  const p = syntheticProfile();
  p.snapshot.books.unshift(
    {
      id: 'short-cover-6',
      title: '六字域封面',
      author: '甲',
      cover: 'https://foo.io/x.png',
      progress: 5,
      done: false,
      lastRead: 7,
      deepLink: 'https://attacker.com/phish',
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'short-cover-7',
      title: '七字域封面',
      author: '乙',
      cover: 'https://evil.cc/x.png',
      progress: 5,
      done: false,
      lastRead: 8,
      deepLink: 'https://i.weread.qq.com/web/reader/ok',
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'short-cover-8',
      title: '八字域封面',
      author: '丙',
      cover: 'https://evil.com/x.png',
      progress: 5,
      done: false,
      lastRead: 9,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
    {
      id: 'demo-jpeg',
      title: '示例封面书',
      author: '丁',
      cover: '/assets/demo-book.jpg',
      progress: 5,
      done: false,
      lastRead: 10,
      deepLink: null,
      rating: null,
      weeklySeconds: null,
      reviewCount: null,
      highlightCount: null,
      bookmarkCount: null,
      finishDate: null,
      notesFetchedAt: null,
    },
  );
  const { document, opened, html } = renderReport(p);
  assert.match(html, /Content-Security-Policy/);
  const list = document.getElementById('notes-list');
  assert.ok(list.textContent.includes('</script><script>alert(1)</script>'), '负载必须完整呈现为纯文本');
  assert.ok(list.textContent.includes('<img src=x onerror=alert(1)>'));
  const liveTags = [];
  list.walk((el) => {
    if (['SCRIPT', 'IFRAME', 'IMG'].includes(el.tagName)) liveTags.push(el.tagName);
  });
  assert.deepEqual(liveTags, [], '笔记区域不得生成 script/iframe/img 元素');
  switchShelf(document, '封面视图');
  // 封面白名单：不允许的 https 主机与 javascript: 协议都显示「封面未缓存」朴素占位，绝不伪造设计封面
  assert.ok(!list.textContent.includes('https://evil.example.com/x'), '恶意 deepLink 不得以链接形式出现');
  const grid = document.getElementById('shelf-grid');
  const cards = grid.children.filter((c) => c.tagName === 'ARTICLE');
  for (const title of ['协议外封面之书', '六字域封面', '七字域封面', '八字域封面']) {
    const card = cards.find((c) => c.textContent.includes(title));
    assert.ok(card.textContent.includes('封面未缓存'), title + ' 必须降级为封面未缓存占位');
    assert.doesNotMatch(card.textContent, /本机排版|暂不可用/);
  }
  const jpegCard = cards.find((c) => c.textContent.includes('示例封面书'));
  const jpgImgs = [];
  jpegCard.walk((el) => {
    if (el.tagName === 'IMG') jpgImgs.push(el);
  });
  assert.equal(jpgImgs.length, 1, '内嵌 JPEG 演示封面必须正常渲染');
  assert.match(jpgImgs[0].src, /^data:image\//);
  // 点封面只显示本机详情条，原文链接经 safeLink 白名单过滤，不自动 window.open
  const pick = document.getElementById('shelf-pick');
  const pickLinks = () => {
    const links = [];
    pick.walk((el) => {
      if (el.tagName === 'A') links.push(el);
    });
    return links;
  };
  for (const title of ['六字域封面', '坏链接之书']) {
    const card = cards.find((c) => c.textContent.includes(title));
    fire(
      card.children.find((n) => n.tagName === 'BUTTON'),
      'click',
    );
    assert.equal(pickLinks().length, 0, title + ' 的非白名单 deepLink 不得生成链接');
    clickText(pick, '收起');
  }
  const sub = cards.find((c) => c.textContent.includes('七字域封面'));
  fire(
    sub.children.find((n) => n.tagName === 'BUTTON'),
    'click',
  );
  assert.equal(pickLinks().length, 1, '合法 weread.qq.com 子域名应允许原文链接');
  assert.equal(pickLinks()[0].href, 'https://i.weread.qq.com/web/reader/ok');
  assert.equal(pickLinks()[0].rel, 'noopener noreferrer');
  clickText(pick, '收起');
  assert.deepEqual(opened, [], '浏览书架不得自动 window.open 外链');
});

test('reader UI ranks by content, switches evidence views, and keeps demo readers unlinked', () => {
  const p = syntheticProfile();
  p.readerDiscoveries = [demoReaders()];
  const { document } = renderReport(p),
    grid = document.getElementById('reader-grid');
  assert.ok(grid.children[0].textContent.includes('山间读者'));
  assert.ok(!grid.textContent.includes('作者推荐位'));
  assert.ok(grid.textContent.includes('42 个赞'));
  assert.ok(!grid.textContent.includes('点赞数未提供'));
  const resonance = document
    .querySelectorAll('[data-reader-view]')
    .find((b) => b.dataset.readerView === 'resonance');
  fire(resonance, 'click');
  assert.ok(grid.textContent.includes('AI 建议'));
  assert.ok(grid.textContent.includes('十分钟'));
  assert.ok(grid.children[0].textContent.includes('山间读者'));
  assert.ok(!grid.textContent.includes('作者推荐位'));
  const links = [];
  grid.walk((el) => {
    if (el.tagName === 'A') links.push(el);
  });
  assert.equal(links.length, 0);
  const perspective = document
    .querySelectorAll('[data-reader-view]')
    .find((b) => b.dataset.readerView === 'perspective');
  fire(perspective, 'click');
  assert.ok(grid.textContent.includes('翻页的人'));
});

test('reader UI book and note entry create scoped requests, empty views do not fabricate matches', () => {
  const p = syntheticProfile();
  p.readerDiscoveries = [];
  const { document } = renderReport(p, { mode: 'live' });
  const shelf = document.getElementById('shelf-grid'),
    book = shelf.children.find((c) => c.tagName === 'ARTICLE');
  fire(
    book.children.find((c) => c.className.includes('card-cover-wrap')),
    'click',
  );
  clickText(document.getElementById('shelf-pick'), '找这本书的读友');
  assert.ok(document.getElementById('page-readers').classList.contains('active'));
  assert.ok(document.getElementById('reader-request').value.includes('进度之书'));
  assert.ok(document.getElementById('reader-grid').textContent.includes('还没有读友发现记录'));
  const note = document.getElementById('notes-list').children[0];
  fire(
    note.children.find((c) => c.className === 'reader-entry'),
    'click',
  );
  assert.ok(document.getElementById('reader-request').value.includes('划线的原文'));
  assert.ok(document.getElementById('reader-request').value.includes('找不到时不要替换'));
});

test('reader content and AI reasons render as text and unsafe links never appear', () => {
  const p = syntheticProfile(),
    s = demoReaders();
  s.demo = false;
  s.candidates[0].content = '<img src=x onerror=alert(1)> </script><script>bad()</script>';
  s.candidates[0].url = 'javascript:alert(1)';
  p.readerDiscoveries = [s];
  const { document } = renderReport(p, { mode: 'live' }),
    grid = document.getElementById('reader-grid');
  assert.ok(grid.textContent.includes('<img src=x'));
  const dangerous = [];
  grid.walk((el) => {
    if (['SCRIPT', 'IFRAME', 'IMG'].includes(el.tagName) || el.href?.startsWith('javascript:'))
      dangerous.push(el);
  });
  assert.equal(dangerous.length, 0);
});

test('workspace does not turn a missing reader timestamp into 1970 or an invalid date', () => {
  for (const stamp of [null, undefined, 'bad-date']) {
    const p = syntheticProfile(),
      session = demoReaders();
    session.fetchedAt = stamp;
    p.readerDiscoveries = [session];
    const { document } = renderReport(p, { mode: 'live' });
    const coverage = document.getElementById('reader-coverage').textContent;
    assert.match(coverage, /时间未记录/);
    assert.doesNotMatch(coverage, /1970|Invalid Date/);
  }
});

test('workspace feedback is one opt-in footer mailto with no reader data', () => {
  const p = syntheticProfile();
  p.snapshot.notes[0].deepLink = 'mailto:other@example.org?bcc=untrusted';
  for (const offlineExpert of [true, false])
    for (const mode of ['live', 'demo']) {
      const { document, opened } = renderReport(p, { offlineExpert, mode });
      const links = document
        .querySelectorAll('a[href]')
        .filter((n) => n.getAttribute('href').startsWith('mailto:'));
      assert.equal(links.length, 1);
      const [link] = links;
      assert.equal(link.parentElement.tagName, 'FOOTER');
      assert.equal(link.textContent, '邮件反馈');
      assert.equal(
        decodeURIComponent(link.getAttribute('href')),
        'mailto:1711496337@qq.com?subject=读书搭子使用反馈',
      );
      assert.deepEqual(opened, []);
    }
});

test('workspace uses Beijing time across midnight and puts the backup notice below the footer', () => {
  const p = syntheticProfile();
  p.settings.timeZone = 'America/New_York';
  p.snapshot.syncedAt = '2026-12-30T22:16:55.332Z';
  p.snapshot.warnings = ['部分数据未载入'];
  const html = buildReport(p, { offlineExpert: true, generatedAt: '2026-12-30T22:18:05.623Z' });
  assert.ok(html.includes('生成于 2026-12-31 06:18:05（北京时间）'));
  const notice = html.indexOf('<div class="notice" role="status">2026-12-31 06:16:55（北京时间）</div>');
  assert.ok(notice > html.indexOf('</footer>') && notice < html.indexOf('</main>'));
  assert.ok(!html.includes('补充新材料可贴摘录'));
  assert.ok(!html.includes('这份备份可能不完整'));
  const demo = buildReport(p, { mode: 'demo', offlineExpert: true });
  assert.ok(demo.indexOf('这是独立的示例工作台') < demo.indexOf('id="page-today"'));
});

test('offline workspace switches local review periods and hides stale statistics and unusable actions', () => {
  const p = syntheticProfile();
  p.snapshot.weekly.end = '2001-01-01';
  p.snapshot.warnings = ['请同步以刷新'];
  p.snapshot.syncedAt = '2001-01-01T00:00:00.000Z';
  const { document, html } = renderReport(p, { mode: 'live', offlineExpert: true });
  const get = (id) => document.getElementById(id);
  assert.match(html, /2001-01-01 08:00:00（北京时间）/);
  assert.doesNotMatch(html.split('<script>')[0], /请同步以刷新|连接微信读书|待同步/);
  assert.equal(get('notes-count'), null);
  assert.doesNotMatch(get('shelf-grid').textContent, /找这本书的读友|待同步/);
  assert.equal(get('notes-list'), null);
  assert.equal(
    document.querySelectorAll('[data-tab]').some((b) => b.dataset.tab === 'readers'),
    false,
  );
  assert.equal(get('open-review'), null);
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'review'),
    'click',
  );
  assert.ok(get('page-review').classList.contains('active'));
  assert.match(get('local-weekly').textContent, /已存卡片/);
  assert.ok(get('rv-stats').hidden);
  assert.equal(get('local-weekly').hidden, false);
  assert.equal(get('local-monthly').hidden, true);
  fire(
    document.querySelectorAll('[data-period]').find((b) => b.dataset.period === 'monthly'),
    'click',
  );
  assert.equal(get('local-weekly').hidden, true);
  assert.equal(get('local-monthly').hidden, false);
  assert.equal(get('rv-stats').hidden, false);
  assert.match(get('rv-total').textContent, /10分钟/);
  assert.doesNotMatch(get('local-monthly').textContent, /卡片正文|原文与想法同在/);
});

test('workspace history switches dates, partial time and dated completions together', () => {
  for (const offlineExpert of [true, false]) {
    const profile = syntheticProfile();
    const { start, end } = periodRange(profile.snapshot.weekly.end, 'last-week');
    profile.snapshot.dailyHistory = { [start]: { seconds: 480, fetchedAt: new Date().toISOString() } };
    profile.snapshot.books[0].finishDate = end;
    const { document } = renderReport(profile, { mode: 'live', offlineExpert });
    const get = (id) => document.getElementById(id);
    fire(
      document.querySelectorAll('[data-period]').find((b) => b.dataset.period === 'last-week'),
      'click',
    );
    if (offlineExpert) {
      assert.equal(get('local-last-week').hidden, false);
      assert.equal(get('local-weekly').hidden, true);
    }
    assert.match(get('rv-total').textContent, /已记录 8分钟/);
    assert.ok(get('rv-caption').textContent.includes(start + ' — ' + end));
    assert.match(get('rv-caption').textContent, /1\/7/);
    assert.match(get('rv-finished').textContent, /进度之书/);
    fire(
      document.querySelectorAll('[data-period]').find((b) => b.dataset.period === 'today'),
      'click',
    );
    assert.match(get('rv-total').textContent, /10分钟/);
    assert.match(get('rv-caption').textContent, /1\/1/);
    assert.doesNotMatch(get('rv-finished').textContent, /进度之书/);
  }
});

function readingProfile() {
  const p = syntheticProfile();
  p.snapshot = null;
  p.cards = [];
  p.bookmarkEntries = [
    {
      key: 'manual-a',
      id: 'revision-1',
      title: '门灯',
      parent: null,
      savedAt: '2026-12-11T15:00:00Z',
      judgment: '私有判断',
      nextQuestion: '私有问题',
      question: '原来的问题',
      source: { kind: 'manual', excerpt: '私有摘录' },
    },
  ];
  return p;
}
test('bookmark counts are scoped by book, revision and profile day in both workspace variants', () => {
  const p = readingProfile();
  const [first] = p.bookmarkEntries;
  const render = (offlineExpert) =>
    renderReport(p, { includeGrowth: true, mode: 'live', offlineExpert }).html.split('<script>')[0];
  for (const offline of [true, false]) {
    assert.match(render(offline), /已记录 1 条想法/);
    assert.doesNotMatch(render(offline), /已续谈|在 1 天里有记录/);
  }
  p.bookmarkEntries.push({ ...first, key: 'manual-b', id: 'another', savedAt: '2026-12-10T15:00:00Z' });
  p.bookmarkEntries.push({ ...first, parent: first.id, id: 'revision-2', savedAt: '2026-12-11T15:59:59Z' });
  p.bookmarkEntries.push({ ...first });
  for (const offline of [true, false]) {
    assert.match(render(offline), /已记录 2 条想法/);
    assert.doesNotMatch(render(offline), /在 2 天里有记录|已续谈|✓<\/span><span>另一天/);
  }
  p.bookmarkEntries.push({
    ...first,
    parent: 'revision-2',
    id: 'revision-3',
    savedAt: '2026-12-11T16:00:00Z',
  });
  for (const offline of [true, false]) assert.match(render(offline), /已记录 3 条想法 · 在 2 天里有记录/);
  assert.match(render(false), /✓<\/span><span>另一天/);
  p.settings.timeZone = 'UTC';
  assert.doesNotMatch(render(false), /在 2 天里有记录|✓<\/span><span>另一天/);
  p.bookmarkEntries.push({
    ...first,
    parent: 'revision-3',
    id: 'revision-4',
    savedAt: '2026-12-12T00:01:00Z',
  });
  p.settings.timeZone = 'Asia/Shanghai';
  assert.match(render(true), /已记录 4 条想法 · 在 2 天里有记录/);
});
test('offline prompts only copy book title and task after click and have a manual fallback', async () => {
  const p = readingProfile(),
    writes = [];
  const { document } = renderReport(p, {
    includeGrowth: true,
    mode: 'live',
    offlineExpert: true,
    clipboard: { writeText: async (text) => writes.push(text) },
  });
  const buttons = document.querySelectorAll('[data-prompt]');
  assert.equal(buttons.length, 5);
  assert.deepEqual(writes, []);
  for (const b of buttons) await b.listeners.click[0]();
  assert.equal(writes[0], '接着聊《门灯》');
  assert.match(writes[4], /四周/);
  assert.match(writes[1], /《门灯》.*看法变了吗.*选两条/);
  assert.match(writes[2], /《门灯》.*每周一问/);
  assert.match(writes[3], /书评论点.*选择《门灯》.*核对出处/);
  assert.doesNotMatch(writes.join(''), /私有|revision-|manual-a/);
  assert.match(document.getElementById('prompt-status').textContent, /已复制/);
  const fallback = renderReport(p, { includeGrowth: true, mode: 'live', offlineExpert: true }).document;
  const field = fallback.getElementById('manual-prompt');
  let focused = false,
    selected = false;
  field.focus = () => {
    focused = true;
  };
  field.select = () => {
    selected = true;
  };
  await fallback.querySelectorAll('[data-prompt]')[0].listeners.click[0]();
  assert.equal(field.value, '接着聊《门灯》');
  assert.ok(!field.hidden && focused && selected);
  assert.match(fallback.getElementById('prompt-status').textContent, /手动复制/);
  p.bookmarkEntries[0].title = '门灯" onclick="bad()<script>bad()</script>';
  const escaped = renderReport(p, { includeGrowth: true, mode: 'live', offlineExpert: true }).html;
  assert.doesNotMatch(escaped, / onclick="bad|<script>bad/);
});
test('workspace offers a fictional example only as an option and changes entry points when notes exist', () => {
  const p = readingProfile();
  p.bookmarkEntries = [];
  const prompts = () =>
    renderReport(p, { includeGrowth: true, mode: 'live', offlineExpert: true })
      .document.querySelectorAll('[data-prompt]')
      .map((b) => b.dataset.prompt);
  assert.match(prompts()[0], /陪我读一句/);
  assert.equal(prompts()[1], '看虚构示例');
  p.snapshot = syntheticProfile().snapshot;
  assert.match(prompts()[1], /先让我选书和笔记/);
});

function findIn(root, fn) {
  let match;
  root.walk((node) => {
    if (!match && fn(node)) match = node;
  });
  assert.ok(match, 'missing node: ' + fn);
  return match;
}
function switchShelf(document, view) {
  const map = {
    卡片视图: '卡片视图',
    卡片: '卡片视图',
    封面视图: '封面视图',
    封面: '封面视图',
    拟物视图: '拟物视图',
    拟物: '拟物视图',
    拟物书架: '拟物视图',
    实体书架: '拟物视图',
  };
  const value = map[view] || view;
  const btn = findIn(
    document.getElementById('shelf-options'),
    (n) => n.getAttribute('data-shelf-view') === value,
  );
  fire(btn, 'click');
}
function maybeFind(root, fn) {
  let match = null;
  root.walk((node) => {
    if (!match && fn(node)) match = node;
  });
  return match;
}
function clickText(box, text) {
  fire(
    findIn(box, (n) => n.tagName === 'BUTTON' && n.textContent === text),
    'click',
  );
}
test('studio: actual dates, missing time, resumable selection, chapter filters and year wall', () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    today = s.weekly.end,
    yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  s.weekly = s.monthly = null;
  s.dailyHistory = { [yesterday]: { seconds: 0, fetchedAt: s.syncedAt } };
  s.notes[1].date = Number(today.slice(0, 4)) - 1 + today.slice(4);
  s.notes[1].thought = '一年前的私人原话';
  const { document, html } = renderReport(p, { offlineExpert: true, mode: 'live' }),
    get = (id) => document.getElementById(id),
    tab = (id) =>
      fire(
        document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === id),
        'click',
      );
  assert.doesNotMatch(html, /wf.qpic.cn|<img[^>]+src="http/);
  assert.match(get('home').textContent, /今日时长未记录[\s\S]*那年今日[\s\S]*一年前的私人原话/);
  clickText(get('home'), '单书档案');
  clickText(get('archive'), '我的想法');
  assert.match(get('archive').textContent, /一年前的私人原话/);
  const chapter = findIn(get('archive'), (n) => n.getAttribute('aria-label') === '章节');
  chapter.value = '第二章';
  fire(chapter, 'change');
  assert.doesNotMatch(get('archive').textContent, /我的想法同在/);
  assert.doesNotMatch(get('archive').textContent, /选入主题|收藏金句|排除旧句推荐|年度十本/);
  tab('today');
  clickText(get('home'), '回看那一天');
  assert.match(get('journal').textContent, /一年前的私人原话/);
  tab('stats');
  clickText(get('stats'), '全部');
  assert.match(get('stats').textContent, /0 分钟/);
  assert.match(get('stats').textContent, /没有该年度的分书时长/);
  clickText(get('stats'), '年度书墙');
  assert.match(get('shelf-grid').textContent, /已读完之书/);
  assert.doesNotMatch(get('shelf-grid').textContent, /进度之书/);
  get('global').value = '一年前的私人原话';
  fire(get('global'), 'input');
  assert.match(get('search-results').textContent, /1 项匹配/);
});

test('studio: question history is evidence based and distinguishes discussion from original text', () => {
  const p = readingProfile(),
    first = p.bookmarkEntries[0];
  first.source = { kind: 'discussion', quote: '' };
  first.discussion = { assistant: '模型判断' };
  first.id = 'a'.repeat(64);
  p.bookmarkEntries.push({
    ...first,
    key: 'manual-other',
    id: 'b'.repeat(64),
    title: '另一册',
    savedAt: '2025-01-05T04:00:00Z',
    judgment: '不同判断',
  });
  const { document } = renderReport(p, { offlineExpert: true, mode: 'live' });
  const get = (id) => document.getElementById(id);
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'topics'),
    'click',
  );
  assert.doesNotMatch(get('topics').textContent, /更多工具|问题库与跨书对照/);
  fire(
    findIn(get('topics'), (n) => n.tagName === 'BUTTON' && n.textContent.includes(first.question)),
    'click',
  );
  const detail = findIn(get('topics'), (n) => n.id === 'topic-detail');
  const text = detail.textContent;
  assert.match(text, /2025-01-05[\s\S]*2026-12-11/);
  assert.match(get('topics').textContent, /主题关系画布/);
  assert.match(text, /不同判断/);
  assert.match(get('topics').textContent, /AI 建议：模型判断/);
  assert.doesNotMatch(get('topics').textContent, /原文：模型判断|原文：不同判断/);
  assert.doesNotMatch(get('topics').textContent, /预览并保存主题|Obsidian 双链导出/);
});

test('studio: large local library stays paged and never embeds a remote cover', () => {
  const p = syntheticProfile();
  const seed = p.snapshot.books[0];
  p.snapshot.books.push(
    ...Array.from({ length: 10000 }, (_, i) => ({ ...seed, id: 'large-' + i, title: '合成书-' + i })),
  );
  const { document, html } = renderReport(p, { offlineExpert: true, mode: 'live' });
  assert.equal(document.getElementById('shelf-grid').children.length, 60);
  assert.doesNotMatch(html, /wf.qpic.cn|<img[^>]*src="https?:/);
  const search = document.getElementById('shelf-search');
  search.value = '合成书-9999';
  fire(search, 'input');
  assert.equal(document.getElementById('shelf-grid').children.length, 1);
});

test('studio: past-self letter editor and recent card panel are removed from workspace and entries', () => {
  const p = syntheticProfile(),
    n = p.snapshot.notes[1];
  n.date = '2001-02-03';
  n.thought = '以前的想法';
  const { document, html } = renderReport(p, { offlineExpert: true, mode: 'live' }),
    get = (id) => document.getElementById(id);
  const home = get('home').textContent;
  assert.doesNotMatch(home, /和过去的自己聊聊|我依然认同|我的看法变了|最近读书卡片|本机临时汇编/);
  assert.match(home, /接着读[\s\S]*今天留下的痕迹/);
  assert.doesNotMatch(home, /阅读节奏/);
  assert.doesNotMatch(html, /最近读书卡片/);
});

test('studio: real-cover shelf has card/cover/shelf views, inline details and no fake covers', () => {
  const p = syntheticProfile();
  const { document, opened, html } = renderReport(p, { mode: 'live', offlineExpert: true });
  const get = (id) => document.getElementById(id),
    grid = get('shelf-grid'),
    pick = get('shelf-pick');
  const viewBtns = () => {
    const out = [];
    get('shelf-options').walk((n) => {
      if (n.getAttribute && n.getAttribute('data-shelf-view')) out.push(n);
    });
    return out;
  };
  assert.equal(viewBtns().length, 3);
  assert.deepEqual(
    viewBtns().map((b) => b.getAttribute('data-shelf-view')),
    ['卡片视图', '封面视图', '拟物视图'],
  );
  assert.equal(viewBtns()[0].getAttribute('aria-pressed'), 'true');
  assert.ok(grid.classList.contains('card-grid'));
  assert.equal(grid.children.length, 60);
  grid.children.forEach((c, i) => (c.offsetTop = Math.floor(i / 3) * 150));
  const card0 = grid.children.find((c) => c.tagName === 'ARTICLE'),
    face = card0.children.find((c) => c.tagName === 'BUTTON');
  assert.equal(face.getAttribute('class'), 'card-cover-wrap');
  assert.match(face.textContent, /封面未缓存/, '未缓存封面只显示朴素占位，绝不画假封面');
  assert.equal(face.style.backgroundImage, undefined);
  clickText(get('shelf-options'), '缓存原封面');
  assert.match(get('request-text').value, /帮我缓存书架上的真实封面/);
  assert.doesNotMatch(get('request-text').value, /reading_weread_|taskId|confirmed=true/);
  assert.equal(get('handoff').hidden, false);
  fire(face, 'click');
  assert.deepEqual(opened, []);
  assert.equal(face.getAttribute('aria-pressed'), 'true');
  assert.match(pick.textContent, /进度之书.*已读 42%.*4 条本地笔记/);
  assert.equal(findIn(pick, (n) => n.tagName === 'A').href, p.snapshot.books[0].deepLink);
  clickText(pick, '单书档案');
  assert.match(get('archive').textContent, /我和这本书的关系/);
  clickText(get('archive'), '‹ 我的书房');
  const card1 = grid.children.find((c, i) => c.tagName === 'ARTICLE' && i > 0),
    second = card1.children.find((c) => c.tagName === 'BUTTON');
  fire(second, 'click');
  assert.equal(face.getAttribute('aria-pressed'), 'false');
  assert.match(pick.textContent, /进度未记录/);
  assert.doesNotMatch(pick.textContent, /回到原文/);
  switchShelf(document, '封面');
  assert.ok(grid.classList.contains('cover-grid'));
  assert.ok(!grid.classList.contains('card-grid'));
  assert.ok(grid.textContent.includes('划线') === false, '封面视图保持简洁不显示计数文字');
  switchShelf(document, '拟物书架');
  assert.ok(grid.classList.contains('shelf-mode'));
  switchShelf(document, '卡片');
  assert.ok(grid.classList.contains('card-grid'));
  fire(
    document.querySelectorAll('[data-shelf]').find((n) => n.dataset.shelf === 'finished'),
    'click',
  );
  assert.ok(pick.hidden);
  assert.ok(grid.textContent.includes('已读完之书'));
  assert.doesNotMatch(html, /wf\.qpic\.cn|<img[^>]+src="http/);
});

test('studio: search fields are hidden without hiding the shelf filters or mobile stats', () => {
  const { document } = renderReport(syntheticProfile(), { offlineExpert: true });
  const get = (id) => document.getElementById(id);
  assert.notEqual(get('global').getAttribute('hidden'), undefined);
  assert.notEqual(get('shelf-search').parent.getAttribute('hidden'), undefined);
  assert.equal(get('notes-search'), null);
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'topics'),
    'click',
  );
  assert.doesNotMatch(get('page-topics').textContent, /更多工具|浏览已载入资料/);
  assert.match(get('shelf-options').textContent, /筛选与排序/);
  assert.ok(
    document
      .querySelectorAll('[data-tab]')
      .some((b) => b.dataset.tab === 'stats' && b.textContent === '统计'),
  );
});

function openStudyPage(profile, page) {
  const { document, opened, html } = renderReport(profile, { mode: 'live', offlineExpert: true });
  const get = (id) => document.getElementById(id),
    tab = (id) =>
      fire(
        document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === id),
        'click',
      );
  tab(page);
  return { get, tab, opened, data: JSON.parse(html.match(/window\.__READING_REPORT__=(.*);<\/script>/)[1]) };
}

test('studio: thinking starts with cross-book reader words and saves only the chosen judgment and refs', async () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    seed = s.notes[1];
  s.notes = [
    { ...seed, date: '2023-02-01', thought: '等待，是把时间还给别人。', quote: '不随提炼发送的书摘' },
    {
      ...seed,
      id: 'second',
      date: '2024-02-01',
      bookId: 'b',
      title: '潮汐表',
      thought: '有些等待，本身就是在做准备。',
    },
    { ...s.notes[0], quote: '等待的书中原文' },
  ];
  const { get, opened, data } = openStudyPage(p, 'topics'),
    box = get('topics');
  assert.match(box.textContent, /AI 深度提炼.*让搭子分析笔记并提炼问题/s);
  assert.doesNotMatch(box.textContent, /跨书线索|书中原文|不随提炼|主题关系画布|预览并保存主题/);
  const refs = data.notes.slice(0, 2).map((n) => n.ref);
  clickText(box, '请搭子提炼');
  const request = get('request-text').value;
  assert.match(request, /帮我提炼我在.*个人想法/);
  assert.match(request, /AI 提炼 · 待我确认/);
  assert.doesNotMatch(request, /study read|thoughtsOnly|[a-f0-9]{64}|时间还给别人|在做准备|书摘/);
  assert.doesNotMatch(box.textContent, /写下我的判断|预览保存思考|草稿仅在本页保留/);
  const textareas = [];
  box.walk((n) => {
    if (n.tagName === 'TEXTAREA') textareas.push(n);
  });
  assert.equal(textareas.length, 0, '思考页不得有草稿文本框');
  assert.deepEqual(opened, []);
  assert.equal(p.study, undefined);
  // 保存 LLM 提炼的 AI 待确认问题卡，应在顶部展示并支持一键深聊与重新分析
  const { saveAiInsights, studyPlan } = await import('../server/study-io.mjs');
  saveAiInsights(p, {
    items: [
      {
        question: '等待究竟是被动消耗，还是主动蓄力？',
        why: '你在两本书里对「等待」给出了截然不同的态度。',
        kind: '跨书张力',
        refs,
      },
    ],
  });
  const withAi = openStudyPage(p, 'topics').get('topics');
  assert.match(withAi.textContent, /AI 提炼 · 待你确认.*重新分析最近笔记.*等待究竟是被动消耗，还是主动蓄力？.*接着聊这个问题/s);
  // 已保存的思考仍只读展示；工作台本身不提供新增/编辑表单
  const payload = {
    kind: 'topic',
    topic: { question: '等与不等', now: '我可以先准备，不急着要回答。', state: '已有初步判断', refs },
  };
  const plan = studyPlan(p, payload, 'test');
  plan.apply(plan.revision);
  assert.match(openStudyPage(p, 'topics').get('topics').textContent, /我留下的思考.*等与不等.*不急着要回答/s);
});

test('studio: single idea, no personal thoughts and manual selection across different wording', () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    [quote, seed] = s.notes;
  s.notes = [quote, { ...seed, date: '2999-01-01' }];
  assert.match(openStudyPage(p, 'topics').get('topics').textContent, /仅凭划线/);
  s.notes.push({ ...seed, id: 'undated', date: '' });
  assert.match(openStudyPage(p, 'topics').get('topics').textContent, /从一句想法开始.*日期未记录/s);
  s.notes = Array.from({ length: 11 }, (_, i) => ({
    ...seed,
    id: 't' + i,
    thought: i ? '停一下。' + i : '先听听。',
  }));
  const { get, data } = openStudyPage(p, 'topics'),
    box = get('topics');
  assert.doesNotMatch(box.textContent, /跨书线索/);
  const chooser = findIn(box, (n) => n.className === 'thought-picker');
  clickText(chooser, '继续展开');
  const checks = [];
  chooser.walk((n) => {
    if (n.type === 'checkbox') checks.push(n);
  });
  assert.equal(checks.length, 11);
  for (const c of checks) {
    c.checked = true;
    fire(c, 'change');
  }
  assert.equal(checks[10].checked, false);
  assert.match(chooser.textContent, /最多选 10 条/);
  for (const c of checks.slice(2, 10)) {
    c.checked = false;
    fire(c, 'change');
  }
  clickText(chooser, '放在一起读');
  assert.match(box.textContent, /我选的想法/);
  clickText(box, '请搭子提炼');
  const customReq = get('request-text').value;
  assert.match(customReq, /帮我提炼我在.*这 2 条个人想法/);
  assert.doesNotMatch(customReq, /study read|thoughtsOnly|[a-f0-9]{64}/);
  clickText(box, '回到推荐');
  assert.equal(get('handoff').hidden, true);
});

test('studio: thinking page surfaces reader questions, deep thoughts, book clusters and semantic cross-book prompts without cliché templates', () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    seed = s.notes[1];
  s.notes = [
    {
      ...seed,
      id: 'q1',
      bookId: 'xt',
      title: '乡土中国',
      date: '2026-12-20',
      thought: '熟人社会的信任机制，搬到陌生人城市里为什么会失效？这值得再想想。',
    },
    {
      ...seed,
      id: 'd1',
      bookId: 'xt',
      title: '乡土中国',
      chapter: '礼治秩序',
      date: '2026-12-21',
      thought:
        '其实礼治并不是没有规则，而是把规则内化成了日常习惯，所以一旦环境剧烈变化，习惯本身反而会成为阻力，让人难以迅速适应新秩序。',
    },
    {
      ...seed,
      id: 'rev1',
      bookId: 'cx',
      title: '长书评之书',
      chapter: '',
      quote: '',
      chapterUid: undefined,
      range: undefined,
      date: '2026-12-24',
      thought:
        '这是一篇很长的整本书评，但是因为没有挂在具体章节或原文划线上，所以不应出现在写得最认真的单段想法推荐里，以免长书评把真正读书时的细腻想法挤掉。'.repeat(
          3,
        ),
    },
    {
      ...seed,
      id: 'c3',
      bookId: 'xt',
      title: '乡土中国',
      date: '2026-12-22',
      thought: '差序格局下，每个人的边界都是流动的。',
    },
    {
      ...seed,
      id: 'x2',
      bookId: 'cx',
      title: '潮汐表',
      date: '2026-12-23',
      thought: '有些地方虽然安静，但边界感很清晰。',
    },
  ];
  const { get } = openStudyPage(p, 'topics'),
    box = get('topics');
  assert.match(box.textContent, /让搭子分析笔记并提炼问题/);
  assert.match(box.textContent, /留下的问号.*写得最认真.*同书脉络/s);
  assert.doesNotMatch(box.textContent, /跨书碰撞|跨书线索/);
  assert.match(box.textContent, /熟人社会的信任机制，搬到陌生人城市里为什么会失效？/);
  assert.match(box.textContent, /和搭子顺着问下去/);
  assert.doesNotMatch(box.textContent, /写下「.*」时，我想的是同一件事吗/);
  clickText(box, '写得最认真');
  assert.match(box.textContent, /请搭子找反例与深挖/);
  const deepLeaf = findIn(box, (n) => n.className === 'thought-leaf');
  assert.match(deepLeaf.textContent, /礼治并不是没有规则/);
  assert.doesNotMatch(deepLeaf.textContent, /长书评之书/);
  clickText(box, '同书脉络');
  assert.match(box.textContent, /《乡土中国》里的反复琢磨.*梳理这本书的思考脉络/s);
});

test('studio: notes defaults to thoughts, separates highlights and keeps pagination on return', () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    [seed] = s.notes;
  s.notes = Array.from({ length: 13 }, (_, i) => ({
    ...seed,
    id: String(i),
    quote: '原文第' + (i + 1) + '条',
    date: '2023-01-' + String(i + 1).padStart(2, '0'),
  }));
  Object.assign(s.notes[12], { type: 'thought', thought: '最近的个人想法' });
  s.notes.push({ ...seed, id: 'missing', date: '' }, { ...seed, id: 'future', date: '2999-01-01' });
  const { get } = openStudyPage(p, 'notes'),
    list = get('recent-notes'),
    tabs = get('recent-tabs'),
    more = get('recent-more');
  assert.deepEqual(tabs.children.map((b) => b.textContent), ['想法', '划线']);
  assert.equal(tabs.children[0].getAttribute('aria-pressed'), 'true');
  assert.equal(list.children.length, 1);
  assert.match(list.textContent, /最近的个人想法/);
  assert.doesNotMatch(list.textContent, /原文第|划线的原文|卡片正文/);
  assert.equal(more.hidden, true);
  fire(list.children[0], 'click');
  assert.match(get('archive').textContent, /最近的个人想法.*原文第13条/s);
  clickText(get('archive'), '‹ 笔记');
  assert.ok(get('page-notes').classList.contains('active'));
  clickText(tabs, '划线');
  assert.equal(tabs.children[1].getAttribute('aria-pressed'), 'true');
  assert.match(get('recent-caption').textContent, /10 \/ 12/);
  assert.deepEqual(
    list.children.map((n) => n.children[0].textContent),
    s.notes.slice(2, 12).reverse().map((n) => n.date),
  );
  assert.doesNotMatch(list.textContent, /最近的个人想法|原文第13条|划线的原文/);
  assert.equal(more.hidden, false);
  fire(more, 'click');
  assert.equal(list.children.length, 12);
  assert.equal(more.hidden, true);
  fire(list.children[11], 'click');
  assert.match(get('archive').textContent, /原文第1条/);
  clickText(get('archive'), '‹ 笔记');
  assert.equal(list.children.length, 12);
  clickText(tabs, '想法');
  assert.equal(list.children.length, 1);
  clickText(tabs, '划线');
  assert.equal(list.children.length, 12);
});

test('studio: WeRead markup stays out of note previews and evidence without losing the original link', () => {
  const p = syntheticProfile();
  const url = 'weread://bestbookmark?bookId=a&chapterUid=49&rangeStart=51&rangeEnd=68';
  const quote = `[某位[插图]老师的影响，值得反思[插图]](<${url}>)`;
  const note = { ...p.snapshot.notes[0], quote, deepLink: url };
  p.snapshot.notes = [note];
  const { get } = openStudyPage(p, 'notes');
  const list = get('recent-notes');
  assert.equal(list.children.length, 0);
  assert.match(get('recent-caption').textContent, /暂时没有带日期的想法/);
  clickText(get('recent-tabs'), '划线');
  assert.match(list.textContent, /某位老师的影响，值得反思/);
  assert.doesNotMatch(list.textContent, /插图|weread:|\[|\]/);
  fire(list.children[0], 'click');
  const detail = get('archive');
  assert.match(detail.textContent, /原文：某位老师的影响，值得反思/);
  assert.doesNotMatch(detail.textContent, /插图|weread:|\[|\]/);
  assert.equal(findIn(detail, (n) => n.tagName === 'A' && n.textContent.includes('回到原文')).href, url);
  assert.equal(note.quote, quote);
});

test('studio: unwrap only WeRead bookmarks, preserving other brackets and explicit links', () => {
  const p = syntheticProfile();
  const url = 'weread://bestbookmark?bookId=a&chapterUid=49';
  const other = '[参考](https://example.org)';
  p.snapshot.notes = [
    { ...p.snapshot.notes[1], thought: `我的[判断]：[第一行\n第二行](${url})，${other}` },
    { ...p.snapshot.notes[0], quote: `[甲](<${url}>)与[乙](${url})` },
  ];
  const { data } = openStudyPage(p, 'notes');
  assert.equal(data.notes[0].thought, `我的[判断]：第一行\n第二行，${other}`);
  assert.equal(data.notes[0].deepLink, url);
  assert.equal(data.notes[1].quote, '甲与乙');
  assert.equal(data.notes[1].deepLink, p.snapshot.notes[1].deepLink);
});

test('studio: notes page explains basic-sync coverage and offers one-click single-book note load', () => {
  const p = syntheticProfile();
  p.snapshot.books.push({
    bookId: 'pending-book',
    title: '乡土中国',
    author: '费孝通',
    highlightCount: 5,
    reviewCount: 2,
    notesFetchedAt: null,
  });
  p.snapshot.notes = p.snapshot.notes.slice(0, 2);
  const { get } = openStudyPage(p, 'notes');
  const syncBox = get('recent-sync');
  assert.match(syncBox.textContent, /基础同步只含书架目录与计数，不含笔记正文/);
  assert.match(syncBox.textContent, /载入《乡土中国》的笔记（目录 7）/);
});

test('studio: today omits daily question widget while day review keeps the original discussion', () => {
  const p = syntheticProfile();
  p.bookmarkEntries = [
    { ...readingProfile().bookmarkEntries[0], savedAt: p.snapshot.syncedAt, question: '什么时候应该先听？' },
  ];
  const { get } = openStudyPage(p, 'today');
  assert.doesNotMatch(get('home').textContent, /今日一问|值得继续/);
  clickText(get('home'), '打开今日卡片');
  assert.match(get('journal').textContent, /什么时候应该先听/);
  assert.doesNotMatch(get('page-calendar').textContent, /今日一问|下次接续|那年今日|今天/);
});

test('studio: growth is hidden without leaving navigation, local files or dangling home links', () => {
  const profile = syntheticProfile();
  for (const offlineExpert of [true, false]) {
    const { document, html } = renderReport(profile, { offlineExpert });
    assert.ok(!document.querySelectorAll('[data-tab]').some((b) => b.dataset.tab === 'growth'));
    assert.equal(document.getElementById('page-growth'), null);
    assert.doesNotMatch(html, /私人阅读教练|复制规划提问|id="open-review"/);
    assert.doesNotMatch(html, /本地资料与 Obsidian|导入指南|导出选定证据|go\('growth'\)/);
  }
  const legacy = renderReport(profile, { includeGrowth: true, offlineExpert: true });
  assert.match(legacy.document.getElementById('page-growth').textContent, /私人阅读教练.*复制规划提问/s);
  const p = readingProfile();
  p.bookmarkEntries = [];
  assert.doesNotMatch(openStudyPage(p, 'today').get('home').textContent, /导入指南|本地 Markdown/);
});

test('workspace starts with useful escaped HTML when srcdoc blocks both scripts and enhances only after mount', () => {
  const p = syntheticProfile(),
    s = p.snapshot;
  s.books[0].title = '纸书 </section><img src=x onerror=bad()>';
  s.notes[0].quote = '摘录 </script><script>bad()</script>';
  const html = buildReport(p, { mode: 'live', offlineExpert: true });
  const staticPage = html.split('<script>')[0];
  const fallback = staticPage.match(/<section id="workspace-preview"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(fallback, 'a blocked inline script does not trigger noscript');
  assert.match(fallback, /浏览器/);
  assert.match(fallback, /纸书 &lt;\/section&gt;/);
  assert.match(fallback, /摘录 &lt;\/script&gt;/);
  assert.doesNotMatch(fallback, /<script|<img|<button|href=|卡片正文/);
  assert.match(staticPage, /id="workspace-interactive" hidden/);
  const { document } = executeReport(html);
  assert.equal(document.getElementById('workspace-preview').hidden, true);
  assert.equal(document.getElementById('workspace-interactive').hidden, false);
  assert.equal(document.getElementById('workspace-nav').hidden, false);
  const empty = readingProfile();
  empty.bookmarkEntries = [];
  assert.match(buildReport(empty, { offlineExpert: true }).split('<script>')[0], /当前空间尚未载入阅读资料/);
});

test('studio: monthly note metrics never show partial note cache as zero, and long quotes are brief with full view', () => {
  const p = syntheticProfile(),
    s = p.snapshot,
    today = s.weekly.end;
  const longText = '乐子像一瓶醉得快的烈酒，调剂着生活。'.repeat(14) + '结尾不应该挤进首页卡片。';
  s.notes = [
    {
      id: 'nov-1',
      bookId: 'a',
      title: '长标题之书'.repeat(12),
      chapter: '',
      quote: '',
      thought: longText,
      date: '2026-11-30',
      type: 'thought',
      deepLink: null,
    },
  ];
  s.books.forEach((b) => {
    b.highlightCount = 12;
    b.reviewCount = 2;
    b.notesFetchedAt = null;
  });
  const { get } = openStudyPage(p, 'today');
  const tiles = get('home').textContent;
  assert.match(tiles, /本月笔记未同步/);
  assert.doesNotMatch(tiles, /本月划线0 条|本月想法0 条/);
  const feature = findIn(get('home'), (n) => n.className === 'sheet feature');
  const bq = findIn(feature, (n) => n.tagName === 'BLOCKQUOTE');
  assert.ok(bq.textContent.length <= 97, 'blockquote should be <= 97 chars: ' + bq.textContent.length);
  assert.match(bq.textContent, /…$/);
  assert.doesNotMatch(bq.textContent, /结尾不应该挤进首页卡片/);
  clickText(feature, '阅读全文');
  assert.ok(get('archive').textContent.includes('结尾不应该挤进首页卡片'));
  clickText(get('archive'), '‹ 今天');
  assert.ok(get('page-today').classList.contains('active'));
  // Complete note coverage allows a true zero (or exact count) once per-book bodies are synced.
  const p2 = syntheticProfile();
  p2.snapshot.books.forEach((b) => {
    b.highlightCount = 0;
    b.reviewCount = 0;
    b.notesFetchedAt = today + 'T01:00:00.000Z';
  });
  p2.snapshot.notes = [];
  p2.snapshot.monthly.readStat = [
    { stat: '读完', counts: 0 },
    { stat: '笔记', counts: 0 },
  ];
  assert.match(openStudyPage(p2, 'today').get('home').textContent, /本月笔记0 条/);
});

test('studio: resume card, book evolution timeline, open questions and dual-track calendar render chat沉淀', () => {
  const p = syntheticProfile(),
    today = p.snapshot.weekly.end;
  const book = p.snapshot.books[0];
  const firstId = 'a'.repeat(64),
    secondId = 'b'.repeat(64);
  p.bookmarkEntries = [
    {
      id: firstId,
      parent: null,
      key: 'weread-' + book.id,
      title: book.title,
      savedAt: today + 'T01:00:00.000Z',
      question: '慢下来会错过什么？',
      judgment: '最初觉得慢下来会落后。',
      nextQuestion: '哪些事值得慢？',
      shift: 'initial',
      topic: '节奏与专注',
      discussion: { reasoning: '总在看别人进度', assistant: '可以区分长期和短期目标。' },
      source: { kind: 'discussion', quote: '' },
    },
    {
      id: secondId,
      parent: firstId,
      key: 'weread-' + book.id,
      title: book.title,
      savedAt: today + 'T03:00:00.000Z',
      question: '慢下来会错过什么？',
      judgment: '后来认为慢下来反而能看清关键问题。',
      nextQuestion: '明天先给哪件事留白？',
      shift: 'revised',
      topic: '节奏与专注',
      discussion: { reasoning: '返工反而更耗时间', assistant: '挑一件重要决定延后半天。' },
      source: { kind: 'discussion', quote: '' },
    },
  ];
  const { get, tab } = openStudyPage(p, 'today');
  const hasClass = (cls) => (n) => String(n.className || '').split(/\s+/).includes(cls);
  const resume = findIn(get('home'), hasClass('resume-card'));
  assert.ok(resume, 'home should render resume card when discussions exist');
  assert.match(resume.textContent, /上次聊到哪/);
  assert.match(resume.textContent, /修正/);
  assert.match(resume.textContent, /明天先给哪件事留白？/);

  clickText(resume, '查看单书演变');
  const evo = findIn(get('archive'), hasClass('evolution'));
  assert.ok(evo, 'book archive should render evolution timeline');
  const collect = (node, pred, acc = []) => {
    if (pred(node)) acc.push(node);
    for (const c of node.children || []) collect(c, pred, acc);
    return acc;
  };
  const steps = collect(evo, hasClass('evo-step'));
  assert.equal(steps.length, 2);
  assert.match(steps[0].textContent, /初判[\s\S]*最初觉得慢下来会落后/);
  assert.match(steps[1].textContent, /修正[\s\S]*后来认为慢下来反而能看清关键问题/);
  assert.match(steps[1].textContent, /AI 提出的角度：挑一件重要决定延后半天/);
  assert.doesNotMatch(evo.textContent, /导出.*Obsidian/);

  tab('topics');
  const openBox = findIn(get('topics'), hasClass('open-questions'));
  assert.ok(openBox, 'thinking page should render open questions');
  assert.match(openBox.textContent, /还没聊完的问题/);
  assert.match(openBox.textContent, /明天先给哪件事留白？/);

  tab('calendar');
  assert.ok(
    findIn(get('calendar'), hasClass('thought-dot')),
    'calendar should mark days with discussion/thought records',
  );
  fire(
    findIn(
      get('calendar'),
      (n) => n.tagName === 'BUTTON' && n.textContent.startsWith(today.slice(-2)),
    ),
    'click',
  );
  assert.match(get('journal').textContent, /当天聊出的思考/);
});

test('studio: empty discussion state still surfaces warm entry guides with plain-language prompts', () => {
  const p = syntheticProfile();
  p.bookmarkEntries = [];
  p.cards = [];
  const { get, tab } = openStudyPage(p, 'today');
  const hasClass = (cls) => (n) => String(n.className || '').split(/\s+/).includes(cls);
  const resume = findIn(get('home'), hasClass('resume-card'));
  assert.ok(resume, 'empty discussion state should still render resume guide card');
  assert.match(resume.textContent, /上次聊到哪[\s\S]*还没有共读对话/);
  clickText(resume, '查看单书档案');
  const evo = findIn(get('archive'), hasClass('evolution'));
  assert.ok(evo, 'empty book should still render evolution timeline guide');
  assert.match(evo.textContent, /共读演变轴[\s\S]*还没有和读书搭子聊过/);
  tab('topics');
  const openBox = findIn(get('topics'), hasClass('open-questions'));
  assert.ok(openBox, 'empty thinking page should still render open questions guide');
  assert.match(openBox.textContent, /还没聊完的问题[\s\S]*自动收集你每次共读留下的/);
  clickText(openBox, '去和搭子聊一个问题');
  assert.doesNotMatch(get('request-text').value, /reading_weread_|taskId|confirmed=true|study /);
  tab('calendar');
  assert.match(get('journal').textContent, /当天聊出的思考[\s\S]*琥珀点/);
});

test('studio: silent clipboard copy skips handoff modal and shows toast; failure falls back to modal', async () => {
  const p = syntheticProfile();
  let copied = '';
  const { document } = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }), {
    writeText: async (text) => {
      copied = text;
    },
  });
  const get = (id) => document.getElementById(id);
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'topics'),
    'click',
  );
  const btn = findIn(get('topics'), (n) => n.tagName === 'BUTTON' && n.textContent === '请搭子提炼');
  fire(btn, 'click');
  await new Promise((r) => setTimeout(r, 10));
  assert.match(copied, /帮我提炼我在.*个人想法/);
  assert.doesNotMatch(copied, /study read|thoughtsOnly|[a-f0-9]{64}/);
  assert.equal(get('handoff').hidden, true, 'silent copy should not pop up the handoff modal');
  assert.equal(btn.textContent, '已复制 ✓');
  assert.equal(get('copy-toast').hidden, false);
  assert.match(get('copy-toast').textContent, /已复制，切回读书搭子对话粘贴发送即可/);

  const failing = executeReport(buildReport(p, { mode: 'live', offlineExpert: true }), {
    writeText: async () => {
      throw Error('denied');
    },
  });
  const getF = (id) => failing.document.getElementById(id);
  fire(
    failing.document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'topics'),
    'click',
  );
  clickText(getF('topics'), '请搭子提炼');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(getF('handoff').hidden, false, 'denied clipboard should fall back to manual copy modal');
});

test('studio: shelf reading tab lists recent books sorted by progress descending', () => {
  const p = syntheticProfile();
  const nowSec = Math.floor(Date.parse(p.snapshot.weekly.end + 'T08:00:00Z') / 1000);
  const oldSec = Math.floor(Date.parse('2023-01-10T08:00:00Z') / 1000);
  const seed = p.snapshot.books[0];
  p.snapshot.books = [
    { ...seed, id: 'old-95', title: '两年前弃坑的书', progress: 95, done: false, lastRead: oldSec },
    { ...seed, id: 'recent-30', title: '今天刚开的书', progress: 30, done: false, lastRead: nowSec },
    { ...seed, id: 'recent-75', title: '上周读大半的书', progress: 75, done: false, lastRead: nowSec - 5 * 86400 },
    { ...seed, id: 'done-100', title: '已读完的书', progress: 100, done: true, lastRead: nowSec },
    { ...seed, id: 'unread-0', title: '还没翻开的书', progress: 0, done: false, lastRead: nowSec },
  ];
  const { get } = openStudyPage(p, 'shelf');
  clickText(get('shelf-tabs'), '继续阅读');
  const gridText = get('shelf-grid').textContent;
  assert.match(get('shelf-count').textContent, /最近在读 2 本 · 按进展度排序/);
  assert.ok(gridText.includes('上周读大半的书'));
  assert.ok(gridText.includes('今天刚开的书'));
  assert.ok(gridText.indexOf('上周读大半的书') < gridText.indexOf('今天刚开的书'));
  assert.doesNotMatch(gridText, /两年前弃坑的书|已读完的书|还没翻开的书/);
});

test('studio: reading, unread and finished shelf tabs show flat book covers (no folders) and unread sorts by readerCount', () => {
  const p = syntheticProfile();
  const nowSec = Math.floor(Date.parse(p.snapshot.weekly.end + 'T08:00:00Z') / 1000);
  const seed = p.snapshot.books[0];
  p.snapshot.books = [
    { ...seed, id: 'r1', title: '在读书一', progress: 40, done: false, lastRead: nowSec },
    { ...seed, id: 'u1', title: '冷门未读书', progress: 0, done: false, lastRead: nowSec, readerCount: 120 },
    { ...seed, id: 'u2', title: '热门未读书', progress: 0, done: false, lastRead: nowSec - 86400, readerCount: 25000 },
    { ...seed, id: 'f1', title: '已读完书', progress: 100, done: true, lastRead: nowSec },
  ];
  p.snapshot.folders = [{ id: 'folder-0', name: '收藏书单', bookIds: ['r1', 'u1', 'u2', 'f1'] }];
  const { get } = openStudyPage(p, 'shelf');
  // 全部页签仍展示文件夹
  assert.match(get('shelf-grid').textContent, /收藏书单/);
  // 继续阅读 / 未开始 / 已读完 均直接展示单本书封面，不显示文件夹
  for (const label of ['继续阅读', '未开始', '已读完']) {
    clickText(get('shelf-tabs'), label);
    assert.doesNotMatch(get('shelf-grid').textContent, /收藏书单/, `${label} 不应展示文件夹`);
  }
  clickText(get('shelf-tabs'), '未开始');
  const unreadText = get('shelf-grid').textContent;
  assert.match(get('shelf-count').textContent, /按书架热点（在读人数）排序/);
  assert.ok(unreadText.includes('热门未读书'));
  assert.ok(unreadText.includes('冷门未读书'));
  assert.ok(unreadText.indexOf('热门未读书') < unreadText.indexOf('冷门未读书'));
});
