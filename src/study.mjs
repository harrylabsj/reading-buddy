// Serialized into the single-file workspace. All dependencies are parameters;
// no imports, dynamic code, network, browser persistence or untrusted HTML.
export function mountStudy(D, $, el, go, safe, readers) {
  const {
    today,
    days,
    books,
    notes,
    records,
    settings: { goal },
  } = D;
  const year = today.slice(0, 4),
    month = today.slice(0, 7);
  const unique = (a) => [...new Set(a.filter(Boolean))];
  const sum = (a) => a.reduce((v, n) => v + n, 0);
  const add = (box, tag, cls, text) => box.appendChild(el(tag, cls, text));
  const clear = (box) => {
    box.textContent = '';
    return box;
  };
  const line = (box, t) => add(box, 'p', 'hint', t);
  const title = (box, t) => add(box, 'h2', '', t);
  const tools = (box) => add(box, 'div', 'tools');
  const sheet = (box, t, cls = '') => {
    const x = add(box, 'section', 'sheet ' + cls);
    if (t) title(x, t);
    return x;
  };
  let activeButton = null;
  const button = (box, text, fn, cls = 'pill') => {
    const b = add(box, 'button', cls, text);
    b.addEventListener('click', () => {
      activeButton = b;
      fn();
    });
    return b;
  };
  const field = (box, label, value = '', type = 'text') => {
    const n = add(box, 'input');
    n.type = type;
    n.placeholder = label;
    n.setAttribute('aria-label', label);
    n.value = value;
    return n;
  };
  const option = (box, t, v = t) => {
    const n = add(box, 'option', '', t);
    n.value = v;
    return n;
  };
  function select(box, label, items, v, fn) {
    const s = add(box, 'select');
    s.setAttribute('aria-label', label);
    for (const i of items) option(s, i);
    s.value = v;
    s.addEventListener('change', () => fn(s.value));
    return s;
  }
  function tabs(box, items, value, choose) {
    const row = tools(box);
    for (const i of items) button(row, i, () => choose(i), i === value ? 'pill primary' : 'pill');
  }
  function group(arr, key) {
    const m = new Map();
    for (const x of arr) {
      const k = key(x);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  }
  const shift = (d, n) => new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
  const duration = (s) =>
    s == null
      ? '未记录'
      : s === 0
        ? '0 分钟'
        : s < 60
          ? s + ' 秒'
          : (s >= 3600 ? Math.floor(s / 3600) + ' 小时 ' : '') + Math.floor((s % 3600) / 60) + ' 分钟';
  function dateLabel(d) {
    const date = new Date(d);
    if (!d || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== d) return '日期未记录';
    return d + ' · 星期' + '日一二三四五六'[date.getUTCDay()];
  }
  const byId = new Map(books.map((b) => [b.id, b]));
  const all = [...notes, ...records];
  const refs = new Map(all.map((n) => [n.ref, n]));
  const byDay = group(all, (n) => n.date),
    byBook = group(all, (n) => n.bookId),
    linked = group(records, (n) => n.linked);
  for (const r of records)
    if (r.bookIds?.length > 1)
      for (const id of r.bookIds) {
        if (!byBook.has(id)) byBook.set(id, []);
        byBook.get(id).push(r);
      }
  const daysKnown = unique([...Object.keys(days), ...byDay.keys(), ...books.map((b) => b.finishDate)])
    .filter((d) => d <= today)
    .sort();
  const years = unique([
    year,
    ...daysKnown.map((d) => d.slice(0, 4)),
    ...D.annual.map((a) => String(a.year)),
    ...Object.keys(D.ten),
    ...books.map((b) => b.annual && String(b.annual.year)),
  ])
    .sort()
    .reverse();
  const shiftLabels = {
    initial: '初判',
    deepen: '深化',
    revised: '修正',
    countered: '遇反例',
    open: '存疑',
  };
  const shiftLabel = (s) => shiftLabels[s] || '共读';
  function orderedTalks(rows) {
    const talks = rows.filter((n) => n.kind === '共读');
    if (talks.length <= 1) return talks.slice();
    const byRef = new Map(talks.map((n) => [n.ref, n]));
    const children = new Map();
    const roots = [];
    for (const n of talks) {
      if (n.parent && byRef.has(n.parent) && n.parent !== n.ref) {
        if (!children.has(n.parent)) children.set(n.parent, []);
        children.get(n.parent).push(n);
      } else roots.push(n);
    }
    const byTime = (a, b) =>
      (a.savedAt || a.date).localeCompare(b.savedAt || b.date) || a.ref.localeCompare(b.ref);
    roots.sort(byTime);
    const out = [],
      visited = new Set();
    const walk = (n) => {
      if (visited.has(n.ref)) return;
      visited.add(n.ref);
      out.push(n);
      for (const child of (children.get(n.ref) || []).sort(byTime)) walk(child);
    };
    for (const root of roots) walk(root);
    for (const n of talks.slice().sort(byTime)) walk(n);
    return out;
  }
  const discussions = records
    .filter((n) => n.kind === '共读')
    .sort((a, b) => (b.savedAt || b.date).localeCompare(a.savedAt || a.date));
  const topics = new Map();
  for (const n of discussions) {
    for (const q of unique([n.topic, n.question])) {
      if (!topics.has(q)) topics.set(q, { question: q, refs: [], state: D.states[0], auto: true });
      if (!topics.get(q).refs.includes(n.ref)) topics.get(q).refs.push(n.ref);
    }
  }
  for (const t of D.topics) {
    const existing = topics.get(t.question);
    const mergedRefs = existing ? unique([...t.refs, ...existing.refs]) : t.refs;
    topics.set(t.question, { ...t, refs: mergedRefs });
  }
  const related = new Map();
  for (const t of topics.values())
    for (const id of t.refs) {
      if (!related.has(id)) related.set(id, []);
      related.get(id).push(t.question);
    }
  const excluded = new Set(D.excluded),
    stars = new Set(all.filter((n) => n.star).map((n) => n.ref));
  const counts = new Map();
  const isNote = (n) => ['笔记', '书评'].includes(n.kind);
  for (const b of books) {
    const rows = byBook.get(b.id) || [],
      talks = rows.filter((n) => n.kind === '共读');
    counts.set(b.id, {
      ideas: rows.filter((n) => isNote(n) && n.thought).length,
      talks: talks.length,
      issues: talks.filter((n) => n.next).length,
      acted: rows.some((n) => n.kind === '实践' && n.source !== '实践计划'),
      stars: rows.some((n) => n.star),
      depth: rows.length,
    });
  }
  const recent = (a, b) => b.lastDate.localeCompare(a.lastDate);
  const progress = (b) =>
    b.done ? '已读完' : b.progress == null ? '进度未记录' : '已读 ' + b.progress + '%';
  let toastTimer = null;
  function showToast(message) {
    const toast = $('copy-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    if (typeof setTimeout === 'function')
      toastTimer = setTimeout(() => {
        toast.hidden = true;
      }, 3000);
  }
  function flashCopied(btn, label = '已复制 ✓') {
    if (!btn || btn.dataset?.copied === '1') return;
    const prev = btn.textContent;
    if (btn.dataset) btn.dataset.copied = '1';
    btn.textContent = label;
    if (typeof setTimeout === 'function')
      setTimeout(() => {
        btn.textContent = prev;
        if (btn.dataset) delete btn.dataset.copied;
      }, 2000);
  }
  function openFallback(value) {
    $('request-text').value = value;
    $('handoff').hidden = false;
    const hint = $('handoff-hint'),
      copyBtn = $('copy-request');
    copyBtn.textContent = '复制这句话';
    if (hint) hint.textContent = '浏览器未允许自动复制，请复制下面这句话，切回读书搭子对话粘贴发送即可。';
    $('request-text').focus?.();
  }
  function copyOrFallback(value, btn) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(value)
        .then(() => {
          $('handoff').hidden = true;
          flashCopied(btn);
          showToast('已复制，切回读书搭子对话粘贴发送即可');
        })
        .catch(() => openFallback(value));
      return;
    }
    openFallback(value);
  }
  function ask(text) {
    const value = (D.mode === 'demo' ? '（示例体验）' : '') + text;
    const btn = activeButton;
    $('request-text').value = value;
    if (typeof window !== 'undefined' && typeof window.__READING_SEND_MESSAGE__ === 'function') {
      window
        .__READING_SEND_MESSAGE__(value)
        .then(() => {
          $('handoff').hidden = true;
          flashCopied(btn, '已发送 ✓');
          showToast('已发送到读书搭子对话');
        })
        .catch(() => copyOrFallback(value, btn));
      return;
    }
    copyOrFallback(value, btn);
  }
  function liveAction(args, { busyText = '处理中…', fallbackPrompt = '' } = {}) {
    if (typeof window !== 'undefined' && typeof window.__READING_CALL_ACTION__ === 'function') {
      const btn = activeButton;
      const prev = btn?.textContent;
      if (btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = busyText;
      }
      window
        .__READING_CALL_ACTION__(args)
        .then(({ text, data }) => {
          if (data && typeof window.__READING_RELOAD__ === 'function') window.__READING_RELOAD__(data);
          showToast(text || '已完成');
        })
        .catch((err) => {
          showToast(err?.message || '操作未完成，已保留当前内容');
        })
        .finally(() => {
          if (btn) {
            btn.disabled = false;
            if (prev != null) btn.textContent = prev;
          }
        });
      return;
    }
    if (fallbackPrompt) ask(fallbackPrompt);
  }
  if ($('dismiss-request') && !$('dismiss-request').dataset?.bound) {
    if ($('dismiss-request').dataset) $('dismiss-request').dataset.bound = '1';
    $('dismiss-request').addEventListener('click', () => ($('handoff').hidden = true));
  }
  if ($('copy-request') && !$('copy-request').dataset?.bound) {
    if ($('copy-request').dataset) $('copy-request').dataset.bound = '1';
    $('copy-request').addEventListener('click', async () => {
      const t = $('request-text');
      try {
        await navigator.clipboard.writeText(t.value);
        $('copy-request').textContent = '已复制';
      } catch {
        t.focus();
        t.select();
        $('copy-request').textContent = '已选中，请手动复制';
      }
    });
  }
  function download(name, text) {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function origin(box, url, label = '回到原文 ↗') {
    const href = safe(url);
    if (href) {
      const a = add(box, 'a', 'pill', label);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.addEventListener('click', (e) => {
        if (typeof window !== 'undefined' && typeof window.__READING_OPEN_LINK__ === 'function') {
          e.preventDefault?.();
          window.__READING_OPEN_LINK__(href).catch(() => {});
        }
      });
    }
  }
  function cover(box, b, cls = 'cover') {
    if (b.cover?.startsWith('data:image/')) {
      const img = add(box, 'img', cls);
      img.alt = b.title;
      img.src = b.cover;
      return img;
    }
    const ph = add(box, 'span', 'cover-ph ' + cls);
    add(ph, 'small', '', '封面未缓存');
    if (b.title) add(ph, 'em', '', brief(b.title, 18).text);
    return ph;
  }
  function openBook(b) {
    if (!b) return;
    go('book');
    archive(b);
  }
  function bookLine(box, b) {
    const row = button(box, '', () => openBook(b), 'spine');
    cover(row, b);
    const body = add(row, 'span');
    add(body, 'strong', '', b.title);
    add(body, 'small', '', [b.author, progress(b), b.lastDate].filter(Boolean).join(' · '));
    if (b.progress != null) {
      const p = add(body, 'progress');
      p.max = 100;
      p.value = b.progress;
      p.setAttribute('aria-label', progress(b));
    }
  }
  function batch(box, rows, render, size = 30, emptyText) {
    let i = 0;
    const list = add(box, 'div');
    const more = button(box, '继续展开', show);
    function show() {
      for (const n of rows.slice(i, i + size)) render(list, n);
      i += size;
      more.hidden = i >= rows.length;
    }
    show();
    if (!rows.length) line(list, emptyText || '当前范围没有记录。');
  }
  function textRows(n) {
    return [
      ['我的想法', isNote(n) && n.thought],
      ['共读判断', n.kind === '共读' && n.thought],
      ['我的记录', !isNote(n) && n.kind !== '共读' && n.thought],
      ['我的思路', n.reason],
      ['原文', n.quote],
      ['当时的问题', n.question],
      ['同段对照 · AI 分析', n.compare],
      ['AI 建议', n.ai],
      ['下次接着想', n.next],
      ['已保存', n.body],
    ].filter(([, v]) => v);
  }
  function entry(box, n, compact = false) {
    const row = add(box, 'article', compact ? 'entry compact' : 'entry');
    line(row, [n.date || '日期未记录', n.kind, n.source, n.chapter].filter(Boolean).join(' · '));
    const book = byId.get(n.bookId);
    if (book) button(row, '《' + (n.body ? book.title : n.title) + '》', () => openBook(book), 'book-link');
    if (!book || n.body) title(row, n.title);
    for (const [k, v] of textRows(n))
      add(row, 'p', k === '原文' ? 'quotation' : k.includes('AI') ? 'hint' : 'idea', k + '：' + v);
    const actions = tools(row);
    if (n.comparisonEvidence) line(row, '同段读友 · ' + n.comparisonEvidence);
    origin(actions, n.deepLink);
    origin(actions, n.comparisonUrl, '查看读友原始想法 ↗');
    if (
      n.quote &&
      D.mode !== 'demo' &&
      typeof window !== 'undefined' &&
      typeof window.__READING_CALL_ACTION__ === 'function'
    ) {
      const starred = stars.has(n.ref);
      button(
        actions,
        starred ? '★ 已收藏' : '☆ 收藏金句',
        () =>
          liveAction(
            { operation: 'toggle-star', ref: n.ref, on: !starred, mode: D.mode },
            { busyText: starred ? '取消中…' : '收藏中…' },
          ),
        'pill star-btn' + (starred ? ' is-starred' : ''),
      );
    }
    button(actions, '分享卡', () => share([n], n.date));
    for (const q of related.get(n.ref) ?? []) button(actions, q, () => openTopic(q));
    const details = add(row, 'details');
    add(details, 'summary', '', '出处 · ' + n.ref.slice(0, 10));
    line(details, n.ref);
    if (n.linked && refs.has(n.linked)) button(details, '查看关联来源', () => showSource(refs.get(n.linked)));
    if (!D.offlineExpert && book && isNote(n))
      button(row, '谁也在认真读这里', () => readers(book, n), 'reader-entry');
    return row;
  }
  function showSource(n, back) {
    go('book');
    const box = clear($('archive'));
    if (back)
      button(
        box,
        { notes: '‹ 笔记', today: '‹ 今天', topics: '‹ 思考' }[back] || '‹ 返回',
        () => go(back),
        'book-link',
      );
    title(box, '阅读证据');
    entry(box, n);
    for (const x of linked.get(n.ref) ?? []) entry(box, x);
  }
  function perDay(d) {
    const all = byDay.get(d) || [],
      ns = all.filter(isNote);
    return {
      all,
      quotes: ns.filter((n) => n.type === 'highlight' && n.quote).length,
      ideas: ns.filter((n) => n.thought).length,
      talk: all.filter((n) => n.kind === '共读').length,
      seconds: days[d]?.seconds,
    };
  }
  const heading = (box, t) => add(box, 'h1', '', t);
  const ago = (d) => d && d < today && d.slice(5) === today.slice(5);
  const near = (b) => !b.done && b.progress >= 80 && b.progress < 100;
  function metric(box, label, v, hint) {
    const tile = add(box, 'div');
    if (hint) tile.title = hint;
    add(tile, 'small', '', label);
    add(tile, 'strong', '', v);
  }
  function brief(text, limit = 96) {
    const s = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (s.length <= limit) return { text: s, clipped: false };
    const win = s.slice(0, limit);
    const sentence = win.match(/^[\s\S]*[。！？；]/);
    let cut = limit;
    if (sentence && sentence[0].length >= Math.floor(limit * 0.55)) cut = sentence[0].length;
    else {
      const comma = win.lastIndexOf('，');
      if (comma >= Math.floor(limit * 0.6)) cut = comma;
    }
    return { text: s.slice(0, cut).replace(/[\uD800-\uDBFF]$/, ''), clipped: true };
  }
  function bars(box, values, jump) {
    const max = Math.max(...values.map((x) => x[1] || 0), 60),
      graph = add(box, 'div', 'bars');
    const detail = add(box, 'details', 'numbers');
    add(detail, 'summary', '', '查看数据表');
    const table = add(detail, 'table');
    for (const [d, v, label] of values) {
      const t = d + ' · ' + duration(v);
      const col = button(graph, '', () => jump(d), 'column');
      col.title = t;
      col.setAttribute('aria-label', t);
      const track = add(col, 'span', 'track');
      if (v == null) add(track, 'span', 'missing', '—');
      else {
        const bar = add(track, 'i');
        bar.style.height = (100 * v) / max + '%';
        if (!v) add(track, 'span', 'missing', '0');
      }
      add(col, 'small', '', label);
      const tr = add(table, 'tr');
      add(tr, 'th', '', d);
      add(tr, 'td', '', duration(v));
    }
  }
  function home() {
    const box = clear($('home')),
      now = perDay(today);
    const week = Object.keys(days).filter((d) => d >= D.weekStart && d <= today);
    const hero = sheet(box, '', 'overview');
    const left = add(hero, 'div');
    line(left, dateLabel(today) + ' · 今日阅读');
    const headline = heading(
      left,
      now.seconds == null
        ? '今日时长未记录'
        : now.seconds < 60
          ? duration(now.seconds)
          : Math.floor(now.seconds / 60) + ' 分钟',
    );
    if (now.seconds != null) {
      headline.className = 'figure';
      const bar = add(left, 'progress');
      bar.max = goal * 60;
      bar.value = now.seconds;
      bar.setAttribute('aria-label', '每日目标进度');
    }
    line(
      left,
      '每日目标 ' +
        goal +
        ' 分钟 · ' +
        (now.seconds == null
          ? '缺失不计为零'
          : now.seconds >= goal * 60
            ? '已达成'
            : '还差 ' + Math.ceil(goal - now.seconds / 60) + ' 分钟'),
    );
    const tiles = add(hero, 'div', 'metrics');
    metric(
      tiles,
      '本周有效阅读',
      week.length ? week.filter((d) => days[d].seconds >= 60).length + ' 天' : '未记录',
    );
    const statOf = (name) => D.monthly?.readStat?.find((x) => x.stat === name)?.counts;
    const fmtCount = (v, unit) =>
      typeof v === 'number' ? v + ' ' + unit : typeof v === 'string' && v ? v : null;
    metric(
      tiles,
      '本月读完',
      fmtCount(statOf('读完'), '本') ??
        (books.some((b) => b.finishDate)
          ? books.filter((b) => b.finishDate?.startsWith(month) && b.finishDate <= today).length + ' 本'
          : '未同步'),
      '来自微信读书月度统计「读完」，不用书架进度推算月份',
    );
    metric(
      tiles,
      '本月笔记',
      fmtCount(statOf('笔记'), '条') ?? '未同步',
      '微信读书月度统计将划线与想法合计为「笔记」，不单独拆分划线与想法；未同步时不计为 0',
    );
    metric(
      tiles,
      '本月阅读天数',
      D.monthly?.readDays != null ? D.monthly.readDays + ' 天' : '未同步',
      '微信读书月度统计的阅读天数',
    );
    const primaryBook =
      byId.get(D.primaryBookId) ||
      books.find((b) => !b.done && (b.lastDate || b.progress > 0)) ||
      books[0] ||
      null;
    if (discussions.length) {
      const latest = discussions[0],
        book = byId.get(latest.bookId),
        resume = sheet(box, '', 'resume-card');
      const rhead = add(resume, 'div', 'between');
      const rtitle = add(rhead, 'div', 'resume-head');
      title(rtitle, '上次聊到哪');
      add(
        rtitle,
        'span',
        'shift-badge' + (latest.shift === 'revised' ? ' is-revised' : ''),
        shiftLabel(latest.shift),
      );
      line(rhead, `《${brief(latest.title, 24).text}》${latest.date ? ' · ' + latest.date : ''}`);
      const thought = brief(latest.thought, 80);
      add(resume, 'p', 'idea', '上次的判断　' + thought.text + (thought.clipped ? '…' : ''));
      const openQ = latest.next || latest.question;
      if (openQ) add(resume, 'p', 'resume-next', '没聊完的问题　' + openQ);
      const ractions = tools(resume);
      button(ractions, '接着聊', () => ask(`接着聊《${latest.title}》：${openQ}`), 'pill primary');
      if (book) button(ractions, '查看单书演变', () => openBook(book), 'book-link');
    } else {
      const resume = sheet(box, '', 'resume-card is-empty');
      const rhead = add(resume, 'div', 'between');
      title(rhead, '上次聊到哪');
      line(rhead, '还没有共读对话');
      line(
        resume,
        primaryBook
          ? `你最近在读《${brief(primaryBook.title, 24).text}》。把读到的一句触动或疑问发给读书搭子，开启记忆后，你的每次思考与观点演变都会自动沉淀在这里。`
          : '把最近读到的一句话或一个疑问发给读书搭子，开启记忆后，你的每次思考与观点演变都会自动沉淀在这里。',
      );
      const ractions = tools(resume);
      button(
        ractions,
        primaryBook ? `聊聊《${brief(primaryBook.title, 14).text}》` : '开始第一次共读',
        () =>
          ask(
            primaryBook
              ? `我想聊聊《${primaryBook.title}》，刚才读到一段很有感触，你先问我一个问题吧。`
              : '我想和你聊聊最近读到的一句话，先问问我在想什么吧。',
          ),
        'pill primary',
      );
      if (primaryBook) button(ractions, '查看单书档案', () => openBook(primaryBook), 'book-link');
    }
    const feature = sheet(box, '', 'feature');
    const current = new Set(discussions.slice(0, 3).map((r) => r.question));
    const rank = (n) =>
      (ago(n.date) ? 100 : 0) +
      (n.thought ? (ago(n.date) ? 50 : 10) : 0) +
      ((related.get(n.ref) || []).some((q) => current.has(q)) ? 20 : 0) +
      (n.next ? 6 : 0) +
      (n.star ? 5 : 0);
    const pool = all
      .filter(
        (n) =>
          (isNote(n) || n.kind === '共读') &&
          (n.quote || n.thought) &&
          (!n.date || n.date <= today) &&
          !excluded.has(byId.get(n.bookId)?.ref),
      )
      .sort((a, b) => rank(b) - rank(a) || b.date.localeCompare(a.date));
    function focus(n) {
      clear(feature);
      if (!n) {
        title(feature, books.length ? '挑一本，接着读' : '留住一句想再读的话');
        line(feature, books.length ? '当前选材中没有可重读的划线或想法。' : '把书名和一句摘录发给读书搭子。');
        if (books.length) button(feature, '去书房', () => go('shelf'));
        return;
      }
      const b = byId.get(n.bookId),
        head = add(feature, 'div', 'between');
      title(
        head,
        ago(n.date) ? '那年今日 · ' + (Number(year) - Number(n.date.slice(0, 4))) + ' 年前' : '旧句重逢',
      );
      const swap = tools(head),
        others = pool.filter((x) => !excluded.has(byId.get(x.bookId)?.ref));
      const i = others.indexOf(n);
      if (others.length > 1)
        button(swap, '换一句', () => focus(others[(i + 1) % others.length]), 'book-link');
      const another =
        others.slice(i + 1).find((x) => x.bookId !== n.bookId) || others.find((x) => x.bookId !== n.bookId);
      const quote = brief(n.quote || n.thought, 96);
      if (quote.clipped) button(swap, '阅读全文', () => showSource(n, 'today'), 'book-link');
      const bq = add(
        feature,
        'blockquote',
        quote.clipped ? 'clipped' : '',
        quote.text + (quote.clipped ? '…' : ''),
      );
      bq.title = '查看完整记录';
      bq.addEventListener('click', () => showSource(n, 'today'));
      line(
        feature,
        [
          !n.quote ? '我的记录' : n.source,
          '《' + brief(n.title, 28).text + (brief(n.title, 28).clipped ? '…' : '') + '》',
          b?.author,
          n.chapter,
          n.date,
        ]
          .filter(Boolean)
          .join(' · '),
      );
      if (n.quote && n.thought) {
        const thought = brief(n.thought, 56);
        add(feature, 'p', 'idea', '当时的我　' + thought.text + (thought.clipped ? '…' : ''));
      }
      const later = linked.get(n.ref)?.find((r) => r.kind === '共读');
      if (later) {
        const moreThought = brief(later.thought, 48);
        line(feature, '后来共读　' + moreThought.text + (moreThought.clipped ? '…' : ''));
      }
      const main = tools(feature);
      if (ago(n.date)) button(main, '回看那一天', () => openDay(n.date), 'book-link');
      const more = add(feature, 'details');
      add(more, 'summary', '', '更多');
      if (n.next) line(more, '待续　' + n.next);
      const a = tools(more);
      if (another) button(a, '换一本', () => focus(another));
      button(
        main,
        '接着聊',
        () => {
          const snippet = brief(n.quote || n.thought, 60);
          ask(`我想聊聊《${n.title}》里的这句话：「${snippet.text}${snippet.clipped ? '…' : ''}」`);
        },
        'pill primary',
      );
      origin(a, n.deepLink);
      if (b) button(a, '单书档案', () => openBook(b));
    }
    if (pool.length) focus(pool[0]);
    else if (books.length || records.length) focus();
    else feature.hidden = true;
    const reading = sheet(box, '接着读');
    const list = books
      .filter((b) => !b.done && (b.id === D.primaryBookId || b.lastDate || b.progress > 0))
      .sort((a, b) => Number(b.id === D.primaryBookId) - Number(a.id === D.primaryBookId) || recent(a, b));
    list.slice(0, 4).forEach((b) => bookLine(reading, b));
    if (!list.length) line(reading, '尚无在读进度。');
    button(reading, '我的书房 →', () => go('shelf'), 'book-link');
    const trace = sheet(box, '今天留下的痕迹');
    if (now.all.length) {
      for (const [id, rows] of [...group(now.all, (n) => n.bookId)].slice(0, 4)) {
        const n = rows.find((n) => n.thought) || rows[0];
        line(
          trace,
          (byId.get(id)?.title || n.title) +
            ' · ' +
            rows.length +
            ' 条 · ' +
            n.kind +
            (n.body ? ' · ' + n.source : ''),
        );
        add(trace, 'p', 'idea', (n.thought || n.quote || n.body || n.source).slice(0, 140));
      }
      button(trace, '打开今日卡片', () => openDay(today));
    } else line(trace, '今天还没有留下笔记或讨论。');
    line(box, '仅统计已载入资料 · ' + D.zone + ' 归日 · 不自动补抓');
  }
  // Books and notes share one index; only the visible page becomes DOM.
  const shelfViews = [
    ['卡片视图', '卡片', 'card-view'],
    ['封面视图', '封面', 'cover-view'],
    ['拟物视图', '拟物书架', 'shelf-view'],
  ];
  let shelfState = 'all',
    view = '卡片视图',
    sort = '最近阅读',
    smart = '全部书籍',
    category = '全部分类',
    shelfYear = '全部年份',
    activeFolderId = null,
    limit = 60;
  const shelfFolders = () => (Array.isArray(D.folders) ? D.folders : []);
  const opts = $('shelf-options'),
    pick = $('shelf-pick'),
    grid = $('shelf-grid');
  const rules = {
    全部书籍: () => true,
    最近翻开: (b) => !!b.lastDate,
    差一点读完: near,
    想法最多: (b, c) => c.ideas,
    值得重读: (b, c) => c.stars || (b.done && c.ideas),
    反复讨论: (b, c) => c.talks > 1,
    影响我的书: (b, c) => c.acted || Object.values(D.ten).some((ids) => ids.includes(b.ref)),
    待续问题: (b, c) => c.issues,
    深读榜: (b, c) => c.depth,
  };
  function shelfOptions() {
    clear(opts);
    const modes = add(opts, 'div', 'shelf-modes');
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', '书架视图');
    for (const [value, label] of shelfViews) {
      const b = button(
        modes,
        label,
        () => {
          view = value;
          shelfOptions();
          shelf();
        },
        view === value ? 'pill primary' : 'pill',
      );
      b.setAttribute('data-shelf-view', value);
      b.setAttribute('aria-pressed', String(view === value));
    }
    const advanced = add(opts, 'details');
    const summary = add(advanced, 'summary');
    const filters = tools(advanced);
    function describe() {
      const active = [smart, category, shelfYear, sort].filter(
        (x) => !['全部书籍', '全部分类', '全部年份', '最近阅读'].includes(x),
      );
      summary.textContent = ['筛选与排序', ...active].join(' · ');
    }
    describe();
    advanced.addEventListener('change', describe);
    select(filters, '智能书架', Object.keys(rules), smart, (v) => {
      smart = v;
      shelf();
    });
    select(filters, '书架排序', ['最近阅读', '进展度', '在读人数', '书名', '作者'], sort, (v) => {
      sort = v;
      shelf();
    });
    select(
      filters,
      '分类',
      [
        '全部分类',
        ...unique([...shelfFolders().map((f) => f.name), ...books.map((b) => b.category).filter(Boolean)]),
      ],
      category,
      (v) => {
        category = v;
        shelf();
      },
    );
    select(
      filters,
      '年份',
      [
        '全部年份',
        ...unique([...years, ...books.map((b) => b.lastDate.slice(0, 4))])
          .sort()
          .reverse(),
      ],
      shelfYear,
      (v) => {
        shelfYear = v;
        shelf();
      },
    );
    button(
      opts,
      '缓存原封面',
      () =>
        liveAction(
          { operation: 'cache-covers' },
          { busyText: '缓存中…', fallbackPrompt: '帮我缓存书架上的真实封面，完成后更新本地工作台。' },
        ),
      'pill cover-cache-btn',
    );
  }
  let selectedBook;
  function positionPick() {
    let last = selectedBook.parentElement;
    const top = last.offsetTop;
    while (last.nextElementSibling?.tagName === 'ARTICLE' && last.nextElementSibling.offsetTop === top)
      last = last.nextElementSibling;
    last.after(pick);
  }
  function showPick(b, face) {
    if (selectedBook) {
      selectedBook.setAttribute('aria-pressed', 'false');
      grid.after(pick);
    }
    selectedBook = b ? face : undefined;
    clear(pick).hidden = !b;
    if (!b) return;
    face.setAttribute('aria-pressed', 'true');
    positionPick();
    const info = add(pick, 'div', 'pick-info');
    button(info, '《' + b.title + '》', () => openBook(b), 'book-name');
    const count = (byBook.get(b.id) || []).filter(isNote).length;
    line(
      info,
      [
        b.author,
        progress(b),
        b.highlightCount != null || b.reviewCount != null
          ? `划线 ${b.highlightCount ?? '—'} · 想法 ${b.reviewCount ?? '—'}`
          : `${count} 条本地笔记`,
      ]
        .filter(Boolean)
        .join(' · '),
    );
    const actions = tools(pick);
    button(actions, '单书档案', () => openBook(b), 'pill primary');
    origin(actions, b.deepLink);
    if (!D.offlineExpert) button(actions, '找这本书的读友', () => readers(b));
    button(actions, '收起', () => {
      showPick();
      face.focus?.();
    });
    pick.scrollIntoView?.({ block: 'nearest' });
  }
  let boardsHost = null;
  function attachShelfBoards() {
    if (!boardsHost || view !== '拟物视图') return;
    clear(boardsHost);
    const items = [...grid.children].filter((c) => c.tagName === 'ARTICLE');
    const rows = [];
    for (const item of items) {
      if (typeof item.offsetTop !== 'number' || !item.offsetHeight) continue;
      const row = rows.find((r) => Math.abs(r.top - item.offsetTop) < 8);
      if (row) {
        row.bottom = Math.max(row.bottom, item.offsetTop + item.offsetHeight);
      } else rows.push({ top: item.offsetTop, bottom: item.offsetTop + item.offsetHeight });
    }
    for (const row of rows) {
      const board = add(boardsHost, 'div', 'shelf-board');
      board.style.top = row.bottom - 10 + 'px';
    }
  }
  if (typeof ResizeObserver !== 'undefined') {
    let width;
    new ResizeObserver(() => {
      if (!grid.clientWidth || width === grid.clientWidth) return;
      width = grid.clientWidth;
      if (selectedBook) {
        grid.after(pick);
        positionPick();
      }
      attachShelfBoards();
    }).observe(grid);
  }
  function folderPreviews(item, maxCount) {
    return item.books.filter((b) => b.cover?.startsWith('data:image/')).slice(0, maxCount);
  }
  function renderFolderCard(parent, item, hasFilter) {
    const card = add(parent, 'article', 'folder-card-wrap'),
      btn = button(
        card,
        '',
        () => {
          activeFolderId = item.folder.id;
          shelf();
        },
        'folder-card-btn',
      );
    btn.title = `打开文件夹 ${item.folder.name}，${item.books.length} 本`;
    btn.setAttribute('aria-label', btn.title);
    const stack = add(btn, 'div', 'folder-stack');
    const covers = folderPreviews(item, 3);
    if (covers.length) {
      covers.forEach((b, i) => {
        const img = add(stack, 'img', 'folder-stack-cover ' + ['is-front', 'is-mid', 'is-back'][i]);
        img.alt = '';
        img.src = b.cover;
      });
    } else add(stack, 'span', 'folder-stack-empty', '封面未缓存');
    const info = add(btn, 'div', 'folder-info'),
      titleRow = add(info, 'div', 'folder-info-title');
    add(titleRow, 'span', 'folder-icon');
    add(titleRow, 'strong', 'folder-name', item.folder.name);
    add(info, 'span', 'folder-count-line', `${item.books.length} 本`);
    add(
      info,
      'span',
      'folder-preview',
      item.books.length
        ? item.books
            .slice(0, 4)
            .map((b) => `《${b.title}》`)
            .join('')
        : '文件夹内暂无书籍',
    );
    if (hasFilter) add(info, 'span', 'folder-match', `匹配 ${item.matched} 本`);
  }
  function renderFolderCollage(parent, item, inShelf, hasFilter) {
    const card = add(parent, 'article', 'folder-tile-item'),
      btn = button(
        card,
        '',
        () => {
          activeFolderId = item.folder.id;
          shelf();
        },
        'folder-tile-btn',
      );
    btn.title = `打开文件夹 ${item.folder.name}，${item.books.length} 本`;
    btn.setAttribute('aria-label', btn.title);
    add(btn, 'span', 'folder-back');
    const coversBox = add(btn, 'div', 'folder-covers');
    const covers = folderPreviews(item, inShelf ? 3 : 4);
    coversBox.setAttribute('data-count', String(covers.length));
    coversBox.setAttribute('aria-hidden', 'true');
    for (const b of covers) {
      const cell = add(coversBox, 'span', 'folder-cell'),
        img = add(cell, 'img', 'folder-cover');
      img.alt = '';
      img.src = b.cover;
    }
    if (!covers.length) add(coversBox, 'span', 'folder-empty');
    add(coversBox, 'span', 'folder-count-badge', String(item.books.length));
    add(btn, 'strong', 'folder-grid-title', item.folder.name);
    if (hasFilter) add(btn, 'span', 'folder-match', `匹配 ${item.matched} 本`);
    const face = add(btn, 'span', 'folder-face');
    add(face, 'span', 'folder-face-name', item.folder.name);
    add(face, 'span', 'folder-face-count', `${item.books.length} 本`);
  }
  const readerText = (n) =>
    n != null && n > 0
      ? n >= 10000
        ? (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万人在读'
        : n + ' 人在读'
      : '';
  function renderBookItem(parent, b) {
    const card = add(
      parent,
      'article',
      'book-card ' + (view === '卡片视图' ? 'card-item' : view === '封面视图' ? 'cover-item' : 'shelf-item'),
    );
    const face = button(
      card,
      '',
      () => (selectedBook === face ? showPick() : showPick(b, face)),
      view === '卡片视图' ? 'card-cover-wrap' : view === '封面视图' ? 'cover-card' : 'shelf-book',
    );
    const label = [b.title, b.author, progress(b)].filter(Boolean).join(' · ');
    face.setAttribute('aria-label', label);
    face.setAttribute('aria-pressed', 'false');
    face.setAttribute('aria-controls', 'shelf-pick');
    face.title = label;
    if (view === '卡片视图') {
      cover(face, b, 'card-cover');
      const details = add(card, 'div', 'card-details');
      button(details, b.title, () => openBook(b), 'book-name card-title');
      add(details, 'p', 'card-author', b.author || '未注明作者');
      const hot = readerText(b.readerCount);
      add(
        details,
        'p',
        'card-meta',
        `划线 ${b.highlightCount ?? '—'} · 想法 ${b.reviewCount ?? '—'}${hot ? ' · ' + hot : ''}`,
      );
      add(details, 'p', 'card-meta', progress(b) + (b.lastDate ? ' · 最近阅读 ' + b.lastDate : ''));
    } else if (view === '封面视图') {
      cover(face, b, 'cover-card-img');
      add(face, 'span', 'cover-gloss');
      add(card, 'span', 'sr-only', b.title);
    } else {
      cover(face, b, 'shelf-cover');
      add(face, 'span', 'book-sheen');
      add(card, 'span', 'sr-only', b.title);
    }
  }
  function shelf(extend = false) {
    if (!extend) limit = 60;
    showPick();
    selectedBook = undefined;
    boardsHost = null;
    const folders = shelfFolders(),
      box = clear(grid),
      q = $('shelf-search').value.trim().toLowerCase();
    let activeFolder = folders.find((f) => f.id === activeFolderId) || null;
    if (!activeFolder) activeFolderId = null;
    const stamp = (b) => (shelfState === 'finished' && b.finishDate ? b.finishDate : b.lastDate);
    const categoryFolder = folders.find((f) => f.name === category),
      categoryIds = categoryFolder ? new Set(categoryFolder.bookIds.map(String)) : null;
    let rows = books.filter(
      (b) =>
        (!q || (b.title + b.author).toLowerCase().includes(q)) &&
        (shelfYear === '全部年份' || stamp(b)?.startsWith(shelfYear)) &&
        (category === '全部分类' ||
          (categoryIds ? categoryIds.has(String(b.id)) : b.category === category)) &&
        rules[smart](b, counts.get(b.id)) &&
        (shelfState === 'all' ||
          (shelfState === 'finished'
            ? b.done
            : !b.done &&
              (shelfState === 'reading'
                ? b.progress > 0 || (!!b.lastDate && b.progress == null)
                : b.progress === 0))),
    );
    let readingRecentScoped = false;
    if (
      shelfState === 'reading' &&
      !q &&
      shelfYear === '全部年份' &&
      category === '全部分类' &&
      smart === '全部书籍' &&
      !activeFolder
    ) {
      const cutoff = shift(today, -90);
      const activeRecent = rows.filter((b) => b.lastDate && b.lastDate >= cutoff);
      if (activeRecent.length) {
        rows = activeRecent.sort(recent).slice(0, 60);
        readingRecentScoped = true;
      } else if (rows.length > 30) {
        rows = rows.slice().sort(recent).slice(0, 30);
        readingRecentScoped = true;
      }
    }
    const rank = (b) => {
      const c = counts.get(b.id);
      return smart === '想法最多'
        ? c.ideas
        : smart === '深读榜'
          ? c.depth
          : smart === '反复讨论'
            ? c.talks
            : smart === '差一点读完'
              ? b.progress
              : 0;
    };
    const sortByProgress = sort === '进展度' || (shelfState === 'reading' && sort === '最近阅读');
    const sortByHot = sort === '在读人数' || (shelfState === 'unread' && sort === '最近阅读');
    const hasReaderCount = rows.some((b) => b.readerCount != null && b.readerCount > 0);
    rows.sort(
      (a, b) =>
        rank(b) - rank(a) ||
        (sortByProgress
          ? (b.progress ?? -1) - (a.progress ?? -1) || recent(a, b)
          : sortByHot
            ? (b.readerCount ?? -1) - (a.readerCount ?? -1) ||
              (b.rating ?? -1) - (a.rating ?? -1) ||
              recent(a, b)
            : sort === '书名'
              ? a.title.localeCompare(b.title, 'zh')
              : sort === '作者'
                ? a.author.localeCompare(b.author, 'zh')
                : recent(a, b)),
    );
    const hasFilter =
      shelfState !== 'all' ||
      smart !== '全部书籍' ||
      category !== '全部分类' ||
      shelfYear !== '全部年份' ||
      !!q;
    let items = [],
      folderBookCount = 0;
    if (activeFolder) {
      const ids = new Set(activeFolder.bookIds.map(String)),
        fullCount = books.filter((b) => ids.has(String(b.id))).length;
      folderBookCount = fullCount;
      items = rows.filter((b) => ids.has(String(b.id))).map((b) => ({ kind: 'book', book: b }));
      const nav = add(box, 'div', 'folder-nav'),
        headTools = tools(nav);
      button(
        headTools,
        '← 全部书架',
        () => {
          activeFolderId = null;
          shelf();
        },
        'pill',
      );
      add(headTools, 'strong', 'folder-nav-name', activeFolder.name);
      line(headTools, `文件夹内共 ${fullCount} 本 · 当前显示 ${Math.min(limit, items.length)} 本`);
    } else if (folders.length && shelfState === 'all') {
      const groupedIds = new Set(),
        folderIdSets = new Map(folders.map((f) => [f.id, new Set(f.bookIds.map(String))])),
        folderFullBooks = new Map(
          folders.map((f) => {
            const ids = folderIdSets.get(f.id);
            for (const id of ids) groupedIds.add(id);
            return [
              f.id,
              books
                .filter((b) => ids.has(String(b.id)))
                .sort((a, b) => (b.lastRead || 0) - (a.lastRead || 0)),
            ];
          }),
        ),
        loose = rows.filter((b) => !groupedIds.has(String(b.id))).map((b) => ({ kind: 'book', book: b })),
        folderItems = [];
      for (const f of folders) {
        const all = folderFullBooks.get(f.id) || [],
          matched = rows.filter((b) => folderIdSets.get(f.id).has(String(b.id))).length;
        if (hasFilter && !matched) continue;
        folderItems.push({
          kind: 'folder',
          folder: f,
          books: all,
          matched,
          recent: all.reduce((m, b) => Math.max(m, b.lastRead || 0), 0),
          title: f.name,
        });
      }
      for (const it of loose) {
        it.recent = it.book.lastRead || 0;
        it.title = it.book.title;
      }
      items = [...loose, ...folderItems].sort((a, b) =>
        sort === '书名'
          ? a.title.localeCompare(b.title, 'zh')
          : b.recent - a.recent || a.title.localeCompare(b.title, 'zh'),
      );
    } else {
      items = rows.map((b) => ({ kind: 'book', book: b }));
    }
    const visible = items.slice(0, limit),
      cachedCount = books.filter((b) => b.cover?.startsWith('data:image/')).length;
    if (activeFolder)
      $('shelf-count').textContent =
        `《${activeFolder.name}》 · 当前条件显示 ${visible.length} / ${folderBookCount} 本 · 已缓存高清原封面 ${cachedCount} 本`;
    else if (shelfState === 'reading' && sortByProgress)
      $('shelf-count').textContent =
        `${readingRecentScoped ? '最近在读' : '继续阅读'} ${rows.length} 本 · 按进展度排序 · 已缓存高清原封面 ${cachedCount} 本`;
    else if (shelfState === 'unread' && sortByHot)
      $('shelf-count').textContent = hasReaderCount
        ? `未开始 ${rows.length} 本 · 按书架热点（在读人数）排序 · 已缓存高清原封面 ${cachedCount} 本`
        : `未开始 ${rows.length} 本 · 当前快照未含在读人数，暂按最近加入排序 · 已缓存高清原封面 ${cachedCount} 本`;
    else if (folders.length && shelfState === 'all')
      $('shelf-count').textContent =
        `书架分组 ${folders.length} 个 · 显示 ${visible.length} / ${items.length} 项 · 点文件夹进入分类，点封面查看书籍详情 · 已缓存高清原封面 ${cachedCount} 本`;
    else
      $('shelf-count').textContent =
        `显示 ${visible.length} / ${rows.length} 本 · 点封面查看详情，点书名打开单书档案 · 已缓存高清原封面 ${cachedCount} 本`;
    box.className =
      view === '封面视图'
        ? 'book-grid cover-grid folder-mixed'
        : view === '拟物视图'
          ? 'book-grid cover-grid shelf-mode folder-mixed'
          : 'book-grid card-grid';
    for (const item of visible) {
      if (item.kind === 'folder') {
        if (view === '卡片视图') renderFolderCard(box, item, hasFilter);
        else renderFolderCollage(box, item, view === '拟物视图', hasFilter);
      } else renderBookItem(box, item.book);
    }
    if (view === '拟物视图' && visible.length) {
      boardsHost = add(box, 'div', 'shelf-boards');
      attachShelfBoards();
    }
    for (const tab of document.querySelectorAll('[data-shelf]'))
      tab.classList.toggle('active', tab.dataset.shelf === shelfState);
    if (!visible.length) line(box, '当前条件下没有书籍或文件夹。');
    $('shelf-more').hidden = items.length <= limit;
    $('shelf-more').textContent = folders.length && shelfState === 'all' ? '再看 60 项' : '再看 60 本';
  }
  document.querySelectorAll('[data-shelf]').forEach((b) =>
    b.addEventListener('click', () => {
      shelfState = b.dataset.shelf;
      activeFolderId = null;
      document.querySelectorAll('[data-shelf]').forEach((x) => x.classList.toggle('active', x === b));
      shelf();
    }),
  );
  $('shelf-search').addEventListener('input', () => shelf());
  $('shelf-more').addEventListener('click', () => {
    limit += 60;
    shelf(true);
  });
  function archive(b) {
    const box = clear($('archive'));
    button(box, '‹ 我的书房', () => go('shelf'));
    const head = sheet(box);
    bookLine(head, b);
    line(
      head,
      [
        b.category,
        b.publisher,
        b.finishDate && '读完 ' + b.finishDate,
        D.weekly?.valid && b.weeklySeconds != null && '本周累计 ' + duration(b.weeklySeconds),
      ]
        .filter(Boolean)
        .join(' · '),
    );
    origin(head, b.deepLink);

    const rows = (byBook.get(b.id) || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const talks = orderedTalks(rows);
    const qs = unique(rows.flatMap((n) => related.get(n.ref) || []));
    const catalog = add(box, 'div');
    let chapter = '所有章节';
    function renderEvolution(parent) {
      if (!talks.length) {
        const evo = sheet(parent, '共读演变轴', 'evolution is-empty');
        line(
          evo,
          `还没有和读书搭子聊过《${b.title}》。每次围绕这本书对话后，你的初判、深化、修正和下一问都会按时间长在这里，并清晰区分你的判断与 AI 角度。`,
        );
        button(
          evo,
          `聊聊《${brief(b.title, 14).text}》`,
          () => ask(`我想聊聊《${b.title}》，先从我最感兴趣的一个问题开始。`),
          'pill primary',
        );
        return;
      }
      const evo = sheet(parent, '共读演变轴', 'evolution');
      line(evo, `共 ${talks.length} 次共读对话 · 按讨论顺序呈现，区分个人判断与 AI 角度`);
      const list = add(evo, 'div', 'evo-list');
      for (const n of talks) {
        const step = add(list, 'article', 'evo-step' + (n.shift === 'revised' ? ' is-revised' : ''));
        const meta = add(step, 'div', 'evo-meta');
        add(meta, 'span', 'shift-badge' + (n.shift === 'revised' ? ' is-revised' : ''), shiftLabel(n.shift));
        add(meta, 'small', '', n.date || '日期未记录');
        if (n.topic) add(meta, 'small', 'evo-topic', '主题 · ' + n.topic);
        if (n.question) add(step, 'p', 'evo-q', '问题：' + n.question);
        add(step, 'p', 'idea', '我的判断：' + n.thought);
        if (n.reason) line(step, '我的思路：' + n.reason);
        if (n.ai) add(step, 'p', 'evo-ai', 'AI 提出的角度：' + n.ai);
        if (n.comparisonEvidence) line(step, '同段读友：' + n.comparisonEvidence);
        const stepActions = tools(step);
        origin(stepActions, n.comparisonUrl, '查看读友原始想法 ↗');
        button(stepActions, '详情与出处', () => showSource(n), 'book-link');
      }
      const latest = talks.at(-1);
      if (latest?.next) add(evo, 'p', 'resume-next', '当前待续：' + latest.next);
      const evoActions = tools(evo);
      button(
        evoActions,
        '接着聊',
        () => ask(`接着聊《${b.title}》${latest?.next ? `：${latest.next}` : ''}`),
        'pill primary',
      );
    }
    function section(key) {
      clear(catalog);
      tabs(catalog, ['概览', '划线', '我的想法', '共读记录', '相关主题', '书评与实践'], key, section);
      if (key === '概览') {
        renderEvolution(catalog);
        const body = sheet(catalog, '我和这本书的关系');
        line(body, `${rows.length} 条记录 · ${qs.length} 个问题 · ${counts.get(b.id).issues} 个待续提问`);
        const timeline = rows.map((n) => ({
          d: n.date,
          t: n.kind === '笔记' ? (n.thought ? '个人想法' : '划线') : n.kind === '实践' ? n.source : n.kind,
          n,
        }));
        for (const t of D.topics)
          if (qs.includes(t.question))
            timeline.push({ d: t.date, t: '主题选材 · ' + t.question, q: t.question });
        if (b.finishDate) timeline.push({ d: b.finishDate, t: '读完' });
        if (b.lastDate) timeline.push({ d: b.lastDate, t: '最近阅读' });
        batch(
          body,
          timeline.sort((a, b) => a.d.localeCompare(b.d)),
          (list, e) =>
            button(
              list,
              (e.d || '日期未记录') +
                ' · ' +
                e.t +
                (e.n ? '　' + (e.n.thought || e.n.quote || e.n.body || '').slice(0, 100) : ''),
              () => (e.n ? showSource(e.n) : e.q ? openTopic(e.q) : openDay(e.d)),
              'event',
            ),
        );
        return;
      }
      if (key === '共读记录') {
        renderEvolution(catalog);
        return;
      }
      if (key === '相关主题') {
        batch(catalog, qs, (list, q) => button(list, q, () => openTopic(q), 'event'));
        return;
      }
      const filters = {
        划线: (n) => isNote(n) && n.quote,
        我的想法: (n) => (isNote(n) && n.thought) || n.kind === '回顾',
        共读记录: (n) => n.kind === '共读',
        书评与实践: (n) => ['书评', '实践', '卡片'].includes(n.kind),
      };
      const typed = rows.filter(filters[key]);
      if (['划线', '我的想法'].includes(key)) {
        const fetched = !!b.notesFetchedAt,
          label = key === '划线' ? '划线' : '想法';
        if (fetched)
          line(
            catalog,
            `本机已载入本书笔记正文，共 ${typed.length} 条${label}。笔记修改后会新增版本，旧出处保留在详情里。`,
          );
        else {
          line(
            catalog,
            `基础同步只含书架目录与计数，不含笔记正文。目录记录本书划线 ${b.highlightCount ?? '—'} · 想法 ${b.reviewCount ?? '—'}，而本机仅载入 ${typed.length} 条${label}正文——空白不是 0。`,
          );
          if (D.mode !== 'demo')
            button(
              catalog,
              '同步这本书的笔记',
              () =>
                liveAction(
                  { operation: 'sync-notes', bookId: b.id },
                  {
                    busyText: '同步中…',
                    fallbackPrompt: `帮我同步《${b.title}》的笔记，完成后更新本地工作台。`,
                  },
                ),
              'pill primary',
            );
        }
        const chapters = unique(typed.map((n) => n.chapter));
        if (chapters.length > 1)
          select(
            catalog,
            '章节',
            ['所有章节', ...chapters],
            chapters.includes(chapter) ? chapter : '所有章节',
            (v) => {
              chapter = v;
              section(key);
            },
          );
        else chapter = '所有章节';
        batch(
          catalog,
          typed.filter((n) => chapter === '所有章节' || n.chapter === chapter),
          entry,
          30,
          fetched
            ? `本书已载入笔记中没有${label}记录。`
            : `本机还没有同步本书的笔记正文，因此无法在这里列出${label}。`,
        );
        return;
      }
      chapter = '所有章节';
      batch(catalog, typed, entry);
    }
    section('概览');
  }
  // The reading feed is intentionally separate from the full evidence picker.
  const datedNotes = notes
    .filter((n) => n.date && n.date <= today && (n.thought?.trim() || n.quote?.trim()))
    .sort((a, b) => b.date.localeCompare(a.date));
  function renderRecentSync() {
    const syncBox = $('recent-sync');
    if (syncBox) {
      clear(syncBox);
      if (D.mode !== 'demo') {
        const catalogBooks = books.filter((b) => (b.highlightCount || 0) + (b.reviewCount || 0) > 0);
        const fetchedCount = catalogBooks.filter((b) => b.notesFetchedAt).length;
        const pending = catalogBooks
          .filter((b) => !b.notesFetchedAt)
          .sort(
            (a, b) =>
              String(b.lastDate || '').localeCompare(String(a.lastDate || '')) ||
              (b.highlightCount || 0) +
                (b.reviewCount || 0) -
                ((a.highlightCount || 0) + (a.reviewCount || 0)),
          );
        if (pending.length) {
          line(
            syncBox,
            `基础同步只含书架目录与计数，不含笔记正文；当前仅 ${fetchedCount}/${catalogBooks.length} 本有笔记的书已载入正文，其余 ${pending.length} 本可按需单本载入。`,
          );
          const syncFold = add(syncBox, 'details', 'sync-fold');
          if (datedNotes.length <= 5) syncFold.open = true;
          add(syncFold, 'summary', '', `按书载入笔记正文（共 ${pending.length} 本待载入，每次仅一本）`);
          const syncTools = tools(syncFold);
          for (const b of pending.slice(0, 8)) {
            const total = (b.highlightCount || 0) + (b.reviewCount || 0);
            const short = b.title.length > 14 ? b.title.slice(0, 14) + '…' : b.title;
            button(
              syncTools,
              `载入《${short}》的笔记（目录 ${total}）`,
              () =>
                liveAction(
                  { operation: 'sync-notes', bookId: b.id },
                  {
                    busyText: '同步中…',
                    fallbackPrompt: `帮我同步《${b.title}》的笔记，完成后更新本地工作台。`,
                  },
                ),
              'pill',
            );
          }
        }
      }
    }
  }
  renderRecentSync();
  // A thought's quoted context belongs in its detail, not in the highlight feed a second time.
  const recentGroups = group(datedNotes, (n) => (n.thought?.trim() ? '想法' : '划线'));
  const recentLimits = { 想法: 10, 划线: 10 };
  let recentKind = '想法';
  const recentTabs = clear($('recent-tabs'));
  for (const kind of Object.keys(recentLimits)) {
    const tab = button(
      recentTabs,
      kind,
      () => {
        recentKind = kind;
        renderRecentNotes();
      },
      '',
    );
    tab.setAttribute('aria-controls', 'recent-notes');
  }
  function renderRecentNotes() {
    for (const tab of recentTabs.children) {
      const selected = tab.textContent === recentKind;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-pressed', String(selected));
    }
    const rows = recentGroups.get(recentKind) || [];
    const shown = rows.slice(0, recentLimits[recentKind]);
    $('recent-caption').textContent = rows.length
      ? shown.length < rows.length
        ? `已显示最近 ${shown.length} / ${rows.length} 条`
        : `最近 ${rows.length} 条`
      : `暂时没有带日期的${recentKind}。`;
    const box = clear($('recent-notes'));
    for (const n of shown) {
      const row = button(box, '', () => showSource(n, 'notes'), 'note-leaf');
      add(row, 'time', '', n.date);
      const body = add(row, 'span');
      add(body, 'strong', '', recentKind === '想法' ? n.thought.trim() : n.quote);
      add(body, 'small', '', ['《' + n.title + '》', n.chapter].filter(Boolean).join(' · '));
    }
    $('recent-more').hidden = shown.length >= rows.length;
  }
  renderRecentNotes();
  $('recent-more').addEventListener('click', () => {
    recentLimits[recentKind] += 10;
    renderRecentNotes();
  });
  const includes = (v, q) =>
    String(v || '')
      .toLowerCase()
      .includes(q);
  function matches(n, q) {
    return [
      n.title,
      byId.get(n.bookId)?.author,
      n.chapter,
      n.date,
      n.source,
      ...textRows(n).map((x) => x[1]),
      ...(related.get(n.ref) || []),
    ].some((t) => includes(t, q));
  }
  let renderNotes = () => {};
  const noteBook = $('notes-book'),
    nopts = $('note-options'),
    notesSearch = $('notes-search'),
    notesList = $('notes-list');
  if (noteBook && nopts && notesSearch && notesList) {
    option(noteBook, '所有已载入笔记', 'all');
    for (const id of unique(notes.map((n) => n.bookId)).slice(0, 1000))
      option(noteBook, byId.get(id)?.title || id, id);
    noteBook.value = 'all';
    let noteKind = '划线与想法',
      noteView = '卡片',
      noteLimit = 50,
      discussion = '全部讨论状态';
    const kindFilters = {
      划线与想法: isNote,
      全部材料: () => true,
      原书划线: (n) => isNote(n) && n.quote,
      个人想法: (n) => isNote(n) && n.thought,
      金句收藏: (n) => stars.has(n.ref) || n.previousStar,
      共读判断: (n) => n.kind === '共读',
      读书卡片: (n) => n.kind === '卡片',
      书评: (n) => n.kind === '书评',
      阅读实践: (n) => n.kind === '实践',
    };
    select(nopts, '笔记类型', Object.keys(kindFilters), noteKind, (v) => {
      noteKind = v;
      renderNotes();
    });
    select(nopts, '笔记样式', ['卡片', '列表'], noteView, (v) => {
      noteView = v;
      renderNotes();
    });
    select(nopts, '讨论状态', ['全部讨论状态', '已讨论', '未讨论'], discussion, (v) => {
      discussion = v;
      renderNotes();
    });
    const noteDate = field(nopts, '按日期筛选', '', 'date');
    const theme = field(nopts, '筛选主题');
    theme.hidden = true;
    theme.autocomplete = 'off';
    notesSearch.placeholder = '书名、作者、章节、正文';
    renderNotes = function (more = false) {
      if (!more) noteLimit = 50;
      const query = notesSearch.value.trim().toLowerCase(),
        q = theme.value.toLowerCase(),
        id = noteBook.value;
      const filtered = all.filter(
        (n) =>
          kindFilters[noteKind](n) &&
          (id === 'all' || n.bookId === id || n.bookIds?.includes(id)) &&
          (!noteDate.value || n.date === noteDate.value) &&
          (!q || related.get(n.ref)?.some((t) => includes(t, q))) &&
          (discussion === '全部讨论状态' ||
            (discussion === '已讨论') === !!(n.discussed || n.kind === '共读')) &&
          (!query || matches(n, query)),
      );
      $('notes-count').textContent =
        `显示 ${Math.min(filtered.length, noteLimit)} / ${filtered.length} 条 · 仅已载入资料` +
        (byBook.size > 1000 ? ' · 下拉最多 1000 本，可用书名检索' : '');
      const list = clear(notesList);
      for (const n of filtered.slice(0, noteLimit)) entry(list, n, noteView === '列表');
      if (!filtered.length) line(list, '没有匹配的资料。');
      $('notes-more').hidden = filtered.length <= noteLimit;
    };
    noteBook.addEventListener('change', () => renderNotes());
    for (const n of [notesSearch, theme, noteDate]) n.addEventListener('input', () => renderNotes());
    $('notes-more').addEventListener('click', () => {
      noteLimit += 50;
      renderNotes(true);
    });
  }
  $('global').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase(),
      box = clear($('search-results'));
    box.hidden = !q;
    if (!q) return;
    button(box, '关闭', () => (box.hidden = true));
    const results = [
      ...books
        .filter((b) => includes(b.title + b.author, q))
        .map((b) => ({ t: b.title, fn: () => openBook(b) })),
      ...[...topics.keys()].filter((t) => includes(t, q)).map((t) => ({ t, fn: () => openTopic(t) })),
      ...all
        .filter((n) => matches(n, q))
        .map((n) => ({
          t: [n.date, n.title, (n.thought || n.quote || n.body || n.kind).slice(0, 80)].join(' · '),
          fn: () => showSource(n),
        })),
    ];
    line(box, results.length + ' 项匹配');
    batch(box, results, (list, x) => button(list, x.t, x.fn, 'event'), 12);
  });
  const lastReading = daysKnown.filter((d) => d < today).at(-1);
  let day = lastReading || today,
    measure = '阅读时长';
  function openDay(d) {
    day = d;
    go('calendar');
  }
  function calendar() {
    const box = clear($('calendar'));
    heading(box, '阅读回顾');
    const filters = tools(box);
    const input = field(filters, '月份', day.slice(0, 7), 'month');
    input.addEventListener('change', () => {
      if (/^\d{4}-\d\d$/.test(input.value)) openDay(input.value + '-01');
    });
    if (lastReading) button(filters, '最近记录日', () => openDay(lastReading));
    button(filters, '周期复盘', () => go('review'));
    tabs(box, ['阅读时长', '划线', '想法'], measure, (m) => {
      measure = m;
      calendar();
    });
    let monthRows = [];
    if (measure !== '阅读时长') {
      const prefix = day.slice(0, 7);
      monthRows = notes
        .filter(
          (n) => n.date.startsWith(prefix) && (measure === '划线' ? n.quote?.trim() : n.thought?.trim()),
        )
        .sort((a, b) => b.date.localeCompare(a.date));
      const fetchedBooks = books.filter((b) => b.notesFetchedAt).length;
      line(
        box,
        `基础同步不含笔记正文，目前仅 ${fetchedBooks}/${books.length} 本书同步过正文。本月已载入${measure} ${monthRows.length} 条；未同步正文的书不计入，显示 — 不代表为 0。`,
      );
    }
    const grid = add(box, 'div', 'calendar');
    for (const wd of '一二三四五六日') add(grid, 'small', '', wd);
    const start = day.slice(0, 8) + '01';
    for (let d = start; d.startsWith(day.slice(0, 7)); d = shift(d, 1)) {
      const v = perDay(d),
        label =
          measure === '阅读时长'
            ? v.seconds == null
              ? '—'
              : duration(v.seconds)
            : v.all.some(isNote)
              ? String(measure === '划线' ? v.quotes : v.ideas)
              : '—';
      const hasThought = v.all.some((n) => ['共读', '卡片', '复盘', '实践'].includes(n.kind));
      const readLevel =
        v.seconds != null && v.seconds >= 1800
          ? ' has-read-deep'
          : v.seconds != null && v.seconds > 0
            ? ' has-read-light'
            : '';
      const b = button(
        grid,
        d.slice(-2),
        () => openDay(d),
        'cell' + readLevel + (hasThought ? ' has-thought' : '') + (day === d ? ' active' : ''),
      );
      if (d === start) b.style.gridColumn = String(new Date(d).getUTCDay() || 7);
      if (hasThought) {
        const dot = add(b, 'span', 'thought-dot');
        dot.title = '当天有共读或思考沉淀';
      }
      add(b, 'small', '', label);
      if (v.all.length) add(b, 'small', '', v.talk ? '共读' : '有笔记');
      b.title = d + ' · ' + label + (hasThought ? ' · 有共读/思考沉淀' : '');
    }
    line(box, '— 未记录 · 浅底色=阅读时长 · 琥珀点=有共读或思考沉淀 · 日期按 ' + D.zone + ' 归档');
    if (measure !== '阅读时长') {
      const listCard = sheet(box, `本月已载入的${measure}（${monthRows.length} 条）`);
      batch(
        listCard,
        monthRows,
        (parent, n) => {
          const row = button(parent, '', () => showSource(n, 'notes'), 'note-leaf');
          add(row, 'time', '', n.date);
          const body = add(row, 'span');
          add(body, 'strong', '', measure === '划线' ? n.quote : n.thought);
          add(body, 'small', '', ['《' + n.title + '》', n.chapter].filter(Boolean).join(' · '));
        },
        30,
        `本月本机还没有已载入的${measure}正文。下方可按目录计数选择单本书同步正文。`,
      );
      if (D.mode !== 'demo') {
        const candidates = books
          .filter((b) => !b.notesFetchedAt && (measure === '划线' ? b.highlightCount > 0 : b.reviewCount > 0))
          .sort((a, b) => String(b.lastDate || '').localeCompare(String(a.lastDate || '')))
          .slice(0, 6);
        if (candidates.length) {
          const syncFold = add(listCard, 'details', 'sync-fold');
          add(syncFold, 'summary', '', `按书同步笔记正文（共 ${candidates.length} 本待同步，每次仅一本）`);
          const syncTools = tools(syncFold);
          for (const b of candidates) {
            const total = measure === '划线' ? b.highlightCount : b.reviewCount;
            const short = b.title.length > 14 ? b.title.slice(0, 14) + '…' : b.title;
            button(
              syncTools,
              `同步《${short}》的笔记（目录 ${total}）`,
              () =>
                liveAction(
                  { operation: 'sync-notes', bookId: b.id },
                  {
                    busyText: '同步中…',
                    fallbackPrompt: `帮我同步《${b.title}》的笔记，完成后更新本地工作台。`,
                  },
                ),
              'pill',
            );
          }
        }
      }
    }
    journal();
  }
  function journal() {
    const box = clear($('journal')),
      data = perDay(day),
      rows = data.all,
      card = sheet(box, dateLabel(day));
    const completed = books.filter((b) => b.finishDate === day);
    const names = unique([
      ...rows.flatMap((n) => (n.bookIds || [n.bookId]).map((id) => byId.get(id)?.title)),
      ...completed.map((b) => b.title),
    ]);
    line(
      card,
      `本机汇编 · 未保存 · 阅读时长 ${duration(data.seconds)}${days[day]?.source ? ' · ' + days[day].source : ''}`,
    );
    line(card, names.length ? '涉及书籍　' + names.join('、') : '没有分书记录');
    for (const b of completed) button(card, '读完 · ' + b.title, () => openBook(b));
    const actions = tools(card);
    const plain = (v) =>
      String(v)
        .replace(/\s+/g, ' ')
        .replace(/[&<>\[\]`*_#|!\\]/g, (c) => '&#' + c.charCodeAt(0) + ';');
    const content = [
      '# ' + dateLabel(day),
      '阅读时长：' + duration(data.seconds),
      ...names.map((t) => '## 《' + plain(t) + '》'),
      ...rows.flatMap((n) => [
        '### ' + plain(n.title) + ' · ' + plain(n.kind) + ' · ' + plain(n.source),
        ...textRows(n).map(([k, v]) => k + '：' + plain(v)),
        '证据：' + n.ref,
      ]),
    ].join('\n\n');
    button(actions, '私藏版', () =>
      download(
        day + '-私藏.txt',
        [
          dateLabel(day),
          duration(data.seconds),
          ...names,
          ...rows.flatMap((n) => [n.title, n.source, ...textRows(n).map((pair) => pair.join('：'))]),
        ].join('\n\n'),
      ),
    );
    button(actions, '下载 Markdown', () => download(day + '.md', content));
    if (rows.length) button(actions, '制作分享版', () => share(rows, day));
    const thoughtRows = rows.filter((n) => ['共读', '卡片', '复盘', '实践'].includes(n.kind));
    const readingRows = rows.filter((n) => !['共读', '卡片', '复盘', '实践'].includes(n.kind));
    if (thoughtRows.length) {
      const tSection = sheet(box, '当天聊出的思考');
      for (const n of thoughtRows) entry(tSection, n, true);
    } else {
      const tSection = sheet(box, '当天聊出的思考', 'is-empty');
      line(
        tSection,
        names.length
          ? `这天读过《${names[0]}》，还没有和读书搭子留下共读思考。聊过之后，日历上会亮起琥珀点，思考也会自动归档在这里。`
          : '这天还没有共读或思考沉淀。在读书搭子开启记忆并聊聊读过的书，日历上就会亮起琥珀点。',
      );
      button(
        tSection,
        names.length ? `聊聊《${brief(names[0], 14).text}》` : '和搭子聊一句',
        () =>
          ask(
            names.length
              ? `我想聊聊《${names[0]}》，说说我读完后的感受。`
              : '我想和你聊聊最近读到的一句话，先问问我在想什么吧。',
          ),
        'pill',
      );
    }
    for (const [id, group] of groupRows(readingRows)) {
      const groupBox = sheet(box, byId.get(id)?.title || '已保存的卡片');
      batch(groupBox, group, entry);
    }
  }
  function groupRows(rows) {
    return group(
      rows.slice().sort((a, b) => Number(!!b.thought) - Number(!!a.thought)),
      (n) => n.bookId,
    );
  }
  let statYear = year,
    statsMode = 'monthly';
  const statsView = { weekly: 'bar', monthly: 'bar', annually: 'heatmap', overall: 'bar' };
  function stats() {
    const box = clear($('stats'));
    const modes = [
      ['weekly', '周'],
      ['monthly', '月'],
      ['annually', '年'],
      ['overall', '全部'],
    ];
    const modeLabel = modes.find(([k]) => k === statsMode)?.[1] || '月';
    const head = add(box, 'div', 'between');
    heading(head, '阅读统计');
    tabs(
      box,
      modes.map(([, label]) => label),
      modeLabel,
      (label) => {
        statsMode = modes.find(([, l]) => l === label)[0];
        stats();
      },
    );

    let src = null,
      start = '',
      end = today,
      total = null,
      readDays = null,
      dayAvg = null;
    const activeDates = (rangeStart, rangeEnd) =>
      Object.keys(days)
        .filter((d) => d >= rangeStart && d <= rangeEnd && d <= today)
        .sort();
    if (statsMode === 'weekly' || statsMode === 'monthly') {
      src = statsMode === 'weekly' ? D.weekly : D.monthly;
      start = src?.start || (statsMode === 'weekly' ? D.weekStart : month + '-01');
      end = src?.end || today;
      total = src?.totalSeconds ?? null;
      readDays = src?.readDays ?? null;
      dayAvg = src?.dayAverageReadTime ?? null;
    } else if (statsMode === 'annually') {
      const a = D.annual.find((x) => String(x.year) === statYear);
      start = statYear + '-01-01';
      end = statYear === year ? today : statYear + '-12-31';
      const ds = activeDates(start, end);
      total = a ? a.totalSeconds : ds.length ? sum(ds.map((d) => days[d].seconds)) : null;
      readDays = a?.readDays ?? (ds.length ? ds.filter((d) => days[d].seconds > 0).length : null);
    } else {
      const allDates = Object.keys(days)
        .filter((d) => d <= today)
        .sort();
      start = allDates[0] || today;
      total = allDates.length ? sum(allDates.map((d) => days[d].seconds)) : null;
      readDays = allDates.length ? allDates.filter((d) => days[d].seconds > 0).length : null;
    }
    if (end > today) end = today;
    if (start > end) start = end;
    const ds = activeDates(start, end),
      vals = ds.map((d) => days[d].seconds),
      active = ds.filter((d) => days[d].seconds > 0);

    // Hero: total reading time + average + comparison, like the Obsidian plugin.
    const hero = sheet(box, '阅读时长', 'stats-hero');
    const figure = add(
      hero,
      'div',
      'stats-figure',
      total == null
        ? '未同步'
        : total >= 3600
          ? Math.floor(total / 3600) + ' 小时 ' + Math.floor((total % 3600) / 60) + ' 分钟'
          : duration(total),
    );
    figure.setAttribute('aria-label', '总阅读时长');
    const avgSec = dayAvg ?? (vals.length ? Math.round(sum(vals) / vals.length) : null);
    const subParts = [];
    if (dayAvg != null) subParts.push('日均阅读 ' + duration(dayAvg));
    else if (avgSec != null) subParts.push('日均约 ' + duration(avgSec) + '（按已记录日计算）');
    if (src?.compare != null)
      subParts.push(
        (statsMode === 'weekly' ? '比上周日均 ' : '比上月日均 ') +
          (src.compare >= 0 ? '↑ ' : '↓ ') +
          Math.round(100 * Math.abs(src.compare)) +
          '%',
      );
    line(hero, subParts.length ? subParts.join(' · ') : '日均与环比数据在下次基础同步后显示');
    line(
      hero,
      statsMode === 'overall'
        ? start +
            ' 至今' +
            (readDays != null ? ' · 与微信读书相伴 ' + readDays + ' 天' : '') +
            '（按本机逐日记录汇总）'
        : start +
            ' 至 ' +
            end +
            (src ? ' · 数据快照 ' + String(src.fetchedAt || '').slice(0, 10) : '（按本机逐日记录汇总）'),
    );

    // KPI cards: 阅读天数 + 日均时长(非周) + 读过/读完/笔记(非周, 官方 readStat).
    const kpis = add(box, 'div', 'stats-kpis');
    const kpi = (label, value, hint) => {
      const tile = add(kpis, 'div', 'stats-kpi');
      if (hint) tile.title = hint;
      add(tile, 'small', '', label);
      add(tile, 'strong', '', value);
    };
    const elapsedDays = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1);
    kpi(
      '阅读天数',
      readDays != null ? readDays + ' 天' : '未同步',
      statsMode === 'annually' || statsMode === 'overall'
        ? '按官方年度天数或本机逐日记录'
        : '微信读书官方统计',
    );
    if (statsMode !== 'weekly')
      kpi(
        '日均时长',
        avgSec != null ? duration(avgSec) : '未同步',
        dayAvg != null ? '官方日均时长' : '按已记录日计算，含记录为零的日期',
      );
    if (statsMode !== 'weekly') {
      for (const [name, unit] of [
        ['读过', '本'],
        ['读完', '本'],
        ['笔记', '条'],
      ]) {
        const v = src?.readStat?.find((x) => x.stat === name)?.counts;
        kpi(
          name,
          typeof v === 'number' ? v + ' ' + unit : typeof v === 'string' && v ? v : '未缓存',
          '微信读书官方口径；未缓存说明当前快照来自旧版基础同步，下次同步后自动补齐',
        );
      }
    }

    // 阅读节奏
    const rhythm = sheet(box, '阅读节奏', 'stats-rhythm');
    if (!ds.length) line(rhythm, '这个时段暂无每日阅读记录');
    else {
      let longest = 0,
        streak = 0,
        prev,
        peak = null;
      for (const d of active) {
        streak = prev && shift(prev, 1) === d ? streak + 1 : 1;
        prev = d;
        longest = Math.max(streak, longest);
        if (!peak || days[d].seconds > days[peak].seconds) peak = d;
      }
      const grid = add(rhythm, 'div', 'rhythm-grid');
      for (const [label, value, note] of [
        ['最长连续阅读', longest + ' 天', '所选时段内，连续有阅读时长的天数'],
        [
          '阅读最多的一天',
          peak ? Number(peak.slice(5, 7)) + '月' + Number(peak.slice(8, 10)) + '日' : '—',
          peak ? duration(days[peak].seconds) : '暂无阅读时长',
        ],
        ['有阅读记录的天数', active.length + ' / ' + elapsedDays + ' 天', '按每日记录统计，截至今天'],
      ]) {
        const item = add(grid, 'div', 'rhythm-item');
        add(item, 'span', '', label);
        add(item, 'strong', '', value);
        add(item, 'small', '', note);
      }
    }

    // 时间序列: 柱状图 / 月历(月) / 热力图(年)
    const options = {
      weekly: [],
      monthly: [
        ['bar', '柱状图'],
        ['calendar', '月历'],
      ],
      annually: [
        ['heatmap', '热力图'],
        ['bar', '柱状图'],
      ],
      overall: [],
    }[statsMode];
    const viewNow = options.some(([k]) => k === statsView[statsMode])
      ? statsView[statsMode]
      : options[0]?.[0] || 'bar';
    const seriesTitle =
      viewNow === 'heatmap'
        ? '每日阅读时长'
        : viewNow === 'calendar'
          ? '每月阅读时长'
          : statsMode === 'annually'
            ? '每月阅读时长'
            : statsMode === 'overall'
              ? '每年阅读时长'
              : '每日阅读时长';
    const series = sheet(box, seriesTitle, 'stats-series');
    if (options.length > 1) {
      const toggle = tools(series);
      for (const [k, label] of options)
        button(
          toggle,
          label,
          () => {
            statsView[statsMode] = k;
            stats();
          },
          k === viewNow ? 'pill primary' : 'pill',
        );
    }
    const openBucket = (k) => openDay(k.length === 4 ? k + '-01-01' : k.length === 7 ? k + '-01' : k);
    if (viewNow === 'bar') {
      let values;
      if (statsMode === 'weekly' || statsMode === 'monthly') {
        values = [];
        for (let d = start; d <= end; d = shift(d, 1)) values.push([d, days[d]?.seconds, d.slice(8, 10)]);
      } else if (statsMode === 'annually') {
        const a = D.annual.find((x) => String(x.year) === statYear);
        values = Array.from({ length: 12 }, (_, i) => {
          const k = statYear + '-' + String(i + 1).padStart(2, '0'),
            localDays = Object.keys(days).filter((d) => d.startsWith(k) && d <= today);
          const v = a?.monthly?.[i] ?? (localDays.length ? sum(localDays.map((d) => days[d].seconds)) : null);
          return [k, v, i + 1 + '月'];
        });
      } else {
        const yrs = unique([
          ...D.annual.map((x) => String(x.year)),
          ...Object.keys(days).map((d) => d.slice(0, 4)),
        ]).sort();
        values = yrs.map((y) => {
          const localDays = Object.keys(days).filter((d) => d.startsWith(y));
          const a = D.annual.find((x) => String(x.year) === y);
          return [
            y,
            a?.totalSeconds ?? (localDays.length ? sum(localDays.map((d) => days[d].seconds)) : null),
            y,
          ];
        });
      }
      bars(series, values, openBucket);
      line(series, '柱高按阅读时长（秒）计算，未记录的日子留空（—），不按 0 计。');
    } else if (viewNow === 'calendar') {
      const grid = add(series, 'div', 'month-cal');
      for (const wd of '一二三四五六日') add(grid, 'small', 'cal-wd', wd);
      const prefix = start.slice(0, 7);
      const secList = ds
        .map((d) => days[d].seconds)
        .filter((v) => v > 0)
        .sort((a, b) => a - b);
      const p95 = secList.length ? secList[Math.floor((secList.length - 1) * 0.95)] : 0;
      const lv = (s) =>
        s == null
          ? 'miss'
          : s === 0
            ? 0
            : p95 <= 0
              ? 2
              : s >= p95
                ? 4
                : s >= p95 * 0.66
                  ? 3
                  : s >= p95 * 0.33
                    ? 2
                    : 1;
      const first = new Date(prefix + '-01T00:00:00Z').getUTCDay() || 7,
        lastDay = new Date(Date.UTC(Number(prefix.slice(0, 4)), Number(prefix.slice(5, 7)), 0)).getUTCDate();
      for (let dayNum = 1; dayNum <= lastDay; dayNum++) {
        const d = prefix + '-' + String(dayNum).padStart(2, '0'),
          sec = days[d]?.seconds,
          b = button(
            grid,
            String(dayNum),
            () => (d <= today ? openDay(d) : null),
            'cal-cell lv' + lv(sec) + (d > today ? ' future' : ''),
          );
        if (dayNum === 1) b.style.gridColumn = String(first);
        add(b, 'small', '', sec == null ? '—' : Math.floor(sec / 60) + '分');
        b.title = d + ' · ' + duration(sec);
        b.setAttribute('aria-label', b.title);
      }
      line(series, '颜色由浅到深按本月时长的 95 分位分 4 级 · — 表示未记录，点日期查看当天笔记。');
      const detail = add(series, 'details');
      add(detail, 'summary', '', '逐日数据表');
      const table = add(detail, 'table');
      for (let d = start; d <= end; d = shift(d, 1)) {
        const tr = add(table, 'tr');
        add(tr, 'th', '', d);
        add(tr, 'td', '', duration(days[d]?.seconds));
      }
    } else {
      line(series, '— 未记录　○ 实测为零　浅至深：不足 15 分钟 / 15–59 分钟 / 满 1 小时');
      const cells = add(series, 'div', 'heat');
      const offset = (new Date(start).getUTCDay() + 6) % 7;
      let index = offset;
      for (let d = start; d <= end && index < 373; d = shift(d, 1)) {
        const s = days[d]?.seconds,
          t = d + ' · ' + duration(s);
        const b = button(
          cells,
          s == null ? '–' : s === 0 ? '○' : '',
          () => openDay(d),
          'spot level' + (s == null ? 0 : s === 0 ? 1 : s < 900 ? 2 : s < 3600 ? 3 : 4),
        );
        b.style.gridColumn = String(Math.floor(index / 7) + 1);
        b.style.gridRow = String((index % 7) + 2);
        index++;
        if (d.endsWith('-01')) {
          const m = add(cells, 'small', '', d.slice(5, 7) + '月');
          m.style.gridColumn = b.style.gridColumn;
          m.style.gridRow = '1';
        }
        b.title = t;
        b.setAttribute('aria-label', t);
      }
      const detail = add(series, 'details');
      add(detail, 'summary', '', '逐日数据表');
      const table = add(detail, 'table');
      for (const d of ds) {
        const tr = add(table, 'tr');
        add(tr, 'th', '', d);
        add(tr, 'td', '', duration(days[d].seconds));
      }
    }

    // 阅读时长 Top N（来自官方 readLongest，封面只用本地缓存原图）
    if (src?.topBooks?.length) {
      const top = sheet(box, '阅读时长 Top ' + src.topBooks.length, 'stats-top');
      const max = Math.max(...src.topBooks.map((x) => x.readTime || 0), 1);
      src.topBooks.forEach((item, idx) => {
        const book = item.bookId ? byId.get(String(item.bookId)) : null;
        const row = add(top, 'div', 'top-row');
        add(row, 'span', 'top-rank', String(idx + 1));
        if (book?.cover?.startsWith('data:image/')) {
          const img = add(row, 'img', 'top-cover');
          img.src = book.cover;
          img.alt = item.title;
        } else add(row, 'span', 'top-cover cover-ph-mini', '封面');
        const body = add(row, 'div', 'top-body');
        if (book) button(body, item.title, () => openBook(book), 'book-link top-title');
        else add(body, 'strong', 'top-title', item.title);
        add(
          body,
          'p',
          'hint',
          [item.author, ...(item.tags || [])].filter(Boolean).join(' · ') || '作者未记录',
        );
        const track = add(body, 'div', 'top-track');
        const fill = add(track, 'i');
        fill.style.width = Math.max(2, Math.round(((item.readTime || 0) / max) * 100)) + '%';
        add(row, 'span', 'top-time', duration(item.readTime));
      });
    }

    // 偏好分析：阅读时段、分类偏好、偏好作者、偏好出版方
    const hasPref =
      src?.preferTime?.length === 24 ||
      src?.preferCategory?.length ||
      src?.preferAuthor?.length ||
      src?.preferPublisher?.length;
    if (hasPref) {
      const pref = sheet(box, '偏好分析', 'stats-pref');
      if (src.preferTime?.length === 24) {
        const boxTime = add(pref, 'div', 'pref-card pref-wide');
        add(boxTime, 'h3', '', '阅读时段分布');
        if (src.preferTimeWord) add(boxTime, 'p', 'hint', src.preferTimeWord);
        const hours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5],
          maxH = Math.max(...src.preferTime, 1),
          row = add(boxTime, 'div', 'hour-bars');
        src.preferTime.forEach((sec, i) => {
          const col = add(row, 'div', 'hour-col');
          col.title = hours[i] + ' 时 · ' + duration(sec);
          const track = add(col, 'span', 'hour-track'),
            bar = add(track, 'i');
          bar.style.height = (sec > 0 ? Math.max(4, Math.round((sec / maxH) * 100)) : 0) + '%';
          add(col, 'small', '', hours[i] % 3 === 0 || i === 0 ? hours[i] : '');
        });
        line(boxTime, '横轴从 6 时排列到次日 5 时。');
      }
      const cats = (src.preferCategory || []).filter((c) => c.readingTime > 0);
      if (cats.length) {
        const card = add(pref, 'div', 'pref-card');
        add(card, 'h3', '', '分类偏好');
        if (src.preferCategoryWord) add(card, 'p', 'hint', src.preferCategoryWord);
        const sorted = cats.slice().sort((a, b) => b.readingTime - a.readingTime),
          first = sorted.slice(0, 6),
          rest = sorted.slice(6),
          rowsCat = rest.length
            ? [
                ...first,
                { title: '其他', readingTime: sum(rest.map((c) => c.readingTime)), readingCount: null },
              ]
            : first,
          catTotal = Math.max(sum(rowsCat.map((c) => c.readingTime)), 1),
          catMax = Math.max(...rowsCat.map((c) => c.readingTime), 1);
        for (const c of rowsCat) {
          const lineRow = add(card, 'div', 'pref-row');
          add(lineRow, 'span', 'pref-name', c.title);
          const track = add(lineRow, 'div', 'pref-track');
          add(track, 'i').style.width = Math.max(2, Math.round((c.readingTime / catMax) * 100)) + '%';
          add(
            lineRow,
            'span',
            'pref-val',
            duration(c.readingTime) + ' · ' + ((100 * c.readingTime) / catTotal).toFixed(1) + '%',
          );
        }
      }
      if (src.preferAuthor?.length) {
        const card = add(pref, 'div', 'pref-card');
        add(card, 'h3', '', '偏好作者');
        const authors = src.preferAuthor.slice(0, 6),
          aMax = Math.max(...authors.map((a) => a.count), 1);
        for (const a of authors) {
          const lineRow = add(card, 'div', 'pref-row');
          add(lineRow, 'span', 'pref-name', a.name);
          const track = add(lineRow, 'div', 'pref-track');
          add(track, 'i').style.width = Math.max(2, Math.round((a.count / aMax) * 100)) + '%';
          add(lineRow, 'span', 'pref-val', a.count + ' 本');
        }
      }
      if (src.preferPublisher?.length) {
        const card = add(pref, 'div', 'pref-card');
        add(card, 'h3', '', '偏好出版方');
        const pubs = src.preferPublisher.slice(0, 20),
          pMax = Math.max(...pubs.map((p) => p.count), 1),
          cloud = add(card, 'div', 'pub-cloud');
        for (const p of pubs) {
          const tag = add(cloud, 'span', 'pub-tag', p.name);
          tag.style.fontSize = 12 + Math.round(8 * (p.count / pMax)) + 'px';
          tag.style.opacity = String(0.55 + 0.45 * (p.count / pMax));
          tag.title = p.name + ' · ' + p.count + ' 本';
        }
      }
    }

    // Secondary annual tools kept out of the main stats view.
    const more = add(box, 'details', 'sheet annual-tools');
    add(more, 'summary', '', '更多年度工具与年度成果（' + statYear + ' 年）');
    const body = add(more, 'div');
    select(body, '年度工具年份', years, statYear, (v) => {
      statYear = v;
      stats();
    });
    line(body, '年报只读本地缓存，不会为生成报告去联网刷新或补抓。');
    const timed = books
      .filter((b) => String(b.annual?.year) === statYear)
      .sort((a, b) => b.annual.seconds - a.annual.seconds)
      .slice(0, 10);
    title(body, statYear + ' 年 · 分书时长榜');
    if (timed.length)
      for (const b of timed)
        button(body, b.title + ' · ' + duration(b.annual.seconds), () => openBook(b), 'event');
    else line(body, '没有该年度的分书时长。不用周累计、上次阅读或进度推算。');
    title(body, '影响我的十本');
    const savedTen = D.ten[statYear] || [];
    if (savedTen.length)
      for (const ref of savedTen) {
        const b = books.find((x) => x.ref === ref);
        button(body, b ? b.title : '来源已缺失', () => b && openBook(b), 'event');
      }
    else line(body, '尚未保存年度十本。可以在对话里让读书搭子帮你选出并保存。');
    const tasks = tools(body);
    button(tasks, '年度书墙', () => {
      view = '封面视图';
      shelfYear = statYear;
      smart = '全部书籍';
      category = '全部分类';
      sort = '最近阅读';
      shelfState = 'finished';
      $('shelf-search').value = '';
      shelfOptions();
      shelf();
      go('shelf');
    });
    button(tasks, '年度一问', () => ask(`帮我整理 ${statYear} 年的「年度一问」选材目录。`));
    button(tasks, '生成年度报告', () => ask(`我的${statYear}年度报告`), 'pill primary');
    button(tasks, '只看统计', () => ask(`我的${statYear}年度报告，只看统计，不分析笔记正文。`));
    button(tasks, '查找已有年报', () => ask(`帮我查一下本机有没有已经生成好的 ${statYear} 年度报告。`));
  }
  let topicName = '',
    relation = '全部',
    showTools = false;
  function openTopic(q) {
    topicName = q || '';
    showTools = true;
    go('topics');
  }
  const ideas = notes
    .filter((n) => n.personal && (!n.date || n.date <= today))
    .sort((a, b) => b.date.localeCompare(a.date));
  const trails = D.thinking.trails;
  let trailIndex = 0,
    customIdeas = null,
    thinkLens = null;
  const thinkCursor = { 问号: 0, 长思考: 0, 同书脉络: 0, 跨书碰撞: 0 };
  const deepCue = /但是|其实|不过|所以|本质|意味着|如果|为什么|反而|然而|难道|或许|相比/;
  const extractQuestion = (text) => {
    const parts = String(text || '')
      .trim()
      .split(/[。！!\n]+/)
      .map((s) => s.trim())
      .filter((s) => /[？?]/.test(s) && s.length >= 6);
    if (!parts.length) return '';
    return brief(parts[0], 72).text;
  };
  const questionIdeas = ideas.filter((n) => extractQuestion(n.thought)).slice(0, 60);
  const isBookReview = (n) =>
    n.kind === '书评' || (!n.quote?.trim() && !n.chapter?.trim() && n.chapterUid == null && !n.range);
  const deepIdeas = ideas
    .filter((n) => {
      if (isBookReview(n)) return false;
      const t = n.thought.trim();
      return t.length >= 60 || (t.length >= 28 && deepCue.test(t));
    })
    .sort((a, b) => {
      const score = (n) => Math.min(n.thought.trim().length, 240) + (deepCue.test(n.thought) ? 40 : 0);
      return score(b) - score(a) || String(b.date || '').localeCompare(String(a.date || ''));
    })
    .slice(0, 60);
  const bookClusters = [
    ...group(
      ideas.filter((n) => n.bookId),
      (n) => n.bookId,
    ),
  ]
    .filter(([, rows]) => rows.length >= 3)
    .map(([bookId, rows]) => {
      const ordered = [...rows].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      const picks =
        ordered.length <= 3
          ? ordered
          : [ordered[0], ordered[Math.floor(ordered.length / 2)], ordered[ordered.length - 1]];
      return {
        bookId,
        title: byId.get(bookId)?.title || ordered[0].title,
        total: ordered.length,
        latest: ordered[ordered.length - 1].date || '',
        picks,
      };
    })
    .sort((a, b) => b.total - a.total || b.latest.localeCompare(a.latest))
    .slice(0, 20);
  const aiInsights = Array.isArray(D.aiInsights) ? D.aiInsights : [];
  function thinkingView() {
    const box = clear($('topics'));
    heading(box, '思考');
    const kept = [...topics.values()]
      .filter((t) => !t.auto && t.now)
      .sort((a, b) => b.date.localeCompare(a.date));
    if (ideas.length) {
      const aiCard = sheet(box, '', 'ai-insights' + (aiInsights.length ? '' : ' is-empty'));
      const aiHead = add(aiCard, 'div', 'between');
      line(
        aiHead,
        aiInsights.length
          ? `AI 提炼 · 待你确认 · ${aiInsights[0].date || ''}`
          : 'AI 深度提炼 · 基于你的真实笔记',
      );
      if (aiInsights.length) {
        button(
          aiHead,
          '重新分析最近笔记',
          () =>
            ask(
              '请离线抽样我最近的非书评个人想法，帮我重新提炼 3 个值得持续思考的深度问题，并保存到工作台思考页。',
            ),
          'book-link',
        );
        for (const item of aiInsights) {
          const block = add(aiCard, 'div', 'ai-insight-item');
          const sources = item.refs.map((id) => refs.get(id)).filter(Boolean);
          const bookNames = unique(sources.map((n) => `《${n.title}》`)).join('、');
          line(block, [item.kind, bookNames].filter(Boolean).join(' · '));
          title(block, item.question);
          if (item.why) line(block, item.why);
          for (const n of sources.slice(0, 3)) {
            const leaf = button(block, '', () => showSource(n, 'topics'), 'thought-leaf');
            add(leaf, 'small', '', `${n.date || '日期未记录'}　《${n.title}》`);
            add(leaf, 'span', '', brief(n.thought.trim(), 120).text);
          }
          const rowTools = tools(block);
          button(
            rowTools,
            '接着聊这个问题',
            () =>
              ask(
                `我想接着聊思考页里提炼的这个问题：「${item.question}」${bookNames ? `（涉及${bookNames}）` : ''}，帮我展开拆解一下。`,
              ),
            'pill primary',
          );
        }
      } else {
        title(aiCard, '让搭子读懂你的笔记，提炼 3 个值得持续思考的问题');
        line(
          aiCard,
          '不再用机械分词凑词。点击下方按钮，读书搭子会在当前对话里离线抽样你最近的个人想法（自动排除长书评），用大模型找出真正有张力、有反差的深度问题并沉淀到这里。',
        );
        const aiTools = tools(aiCard);
        button(
          aiTools,
          '让搭子分析笔记并提炼问题',
          () =>
            ask(
              '请离线抽样我最近的非书评个人想法，帮我提炼 3 个值得持续思考的深度问题，并保存到工作台思考页。',
            ),
          'pill primary',
        );
      }
      const lenses = [];
      if (questionIdeas.length) lenses.push('问号');
      if (deepIdeas.length) lenses.push('长思考');
      if (bookClusters.length) lenses.push('同书脉络');
      if (!thinkLens || !lenses.includes(thinkLens)) thinkLens = lenses[0] || null;
      const lensLabels = {
        问号: '留下的问号',
        长思考: '写得最认真',
        同书脉络: '同书脉络',
      };
      const card = sheet(box, '', 'thought-trail');
      if (!customIdeas && lenses.length > 1) {
        tabs(
          card,
          lenses.map((k) => lensLabels[k]),
          lensLabels[thinkLens],
          (label) => {
            thinkLens = lenses.find((k) => lensLabels[k] === label) || lenses[0];
            go('topics');
          },
        );
      }
      const head = add(card, 'div', 'between');
      let ids = [],
        headline = '',
        kicker = '',
        canCycle = false,
        cycleLabel = '换一条',
        primaryAction = null,
        refineSubject = '';
      if (customIdeas) {
        ids = customIdeas;
        kicker = '我选的想法';
        headline =
          ids.length === 1
            ? `《${refs.get(ids[0])?.title || ''}》的一条想法`
            : `已选 ${ids.length} 条想法放在一起读`;
        refineSubject = `这 ${ids.length} 条个人想法`;
        canCycle = true;
        cycleLabel = '回到推荐';
      } else if (thinkLens === '问号' && questionIdeas.length) {
        const cur = questionIdeas[thinkCursor.问号 % questionIdeas.length];
        ids = [cur.ref];
        kicker = `你自己留下的问号 · ${cur.date || '日期未记录'} · 《${cur.title}》`;
        headline = extractQuestion(cur.thought);
        canCycle = questionIdeas.length > 1;
        cycleLabel = '换一个问号';
        refineSubject = `这 1 条个人想法`;
        primaryAction = {
          label: '和搭子顺着问下去',
          prompt: `我在《${cur.title}》${cur.date ? `（${cur.date}）` : ''}里给自己留过一个问题，想和你顺着这个问题继续往下聊，先帮我拆解一下。`,
        };
      } else if (thinkLens === '长思考' && deepIdeas.length) {
        const cur = deepIdeas[thinkCursor.长思考 % deepIdeas.length];
        ids = [cur.ref];
        kicker = `写得最认真的想法 · ${cur.date || '日期未记录'} · ${cur.thought.trim().length} 字`;
        headline = `《${cur.title}》 · 回看当时这段认真写下的想法`;
        canCycle = deepIdeas.length > 1;
        cycleLabel = '换一段想法';
        refineSubject = `这 1 条个人想法`;
        primaryAction = {
          label: '请搭子找反例与深挖',
          prompt: `帮我深挖我在《${cur.title}》${cur.date ? `（${cur.date}）` : ''}里写下的这段想法：先提炼我的核心判断，再给一个有说服力的反例或不同视角。`,
        };
      } else if (thinkLens === '同书脉络' && bookClusters.length) {
        const cluster = bookClusters[thinkCursor.同书脉络 % bookClusters.length];
        ids = cluster.picks.map((n) => n.ref);
        kicker = `同书脉络 · 共留下 ${cluster.total} 条想法`;
        headline = `《${cluster.title}》里的反复琢磨`;
        canCycle = bookClusters.length > 1;
        cycleLabel = '换一本书';
        refineSubject = `这 ${ids.length} 条个人想法`;
        primaryAction = {
          label: '梳理这本书的思考脉络',
          prompt: `帮我梳理我在《${cluster.title}》里不同时间写下的这 ${ids.length} 条想法，看看我的关注点和判断有没有变化，先给一句「AI 提炼 · 待我确认」。`,
        };
      } else {
        const cur = ideas[trailIndex % ideas.length];
        ids = [cur.ref];
        kicker = '从一句想法开始';
        headline = `《${cur.title}》 · ${cur.date || '日期未记录'}`;
        canCycle = ideas.length > 1;
        cycleLabel = '换一句';
        refineSubject = `这 1 条个人想法`;
      }
      line(head, kicker);
      if (canCycle)
        button(
          head,
          cycleLabel,
          () => {
            if (customIdeas) customIdeas = null;
            else if (thinkLens && thinkLens in thinkCursor) thinkCursor[thinkLens] += 1;
            else trailIndex = (trailIndex + 1) % ideas.length;
            go('topics');
          },
          'book-link',
        );
      title(card, headline);
      for (const id of ids) {
        const n = refs.get(id);
        if (!n) continue;
        const text = n.thought.trim();
        const maxLen = ids.length === 1 ? 220 : 140;
        const excerpt = text.slice(0, maxLen).replace(/[\uD800-\uDBFF]$/, '');
        const leaf = button(card, '', () => showSource(n, 'topics'), 'thought-leaf');
        add(leaf, 'small', '', `${n.date || '日期未记录'}　《${n.title}》`);
        add(leaf, 'span', '', excerpt + (excerpt.length < text.length ? '…' : ''));
      }
      const actions = tools(card);
      if (primaryAction)
        button(actions, primaryAction.label, () => ask(primaryAction.prompt), 'pill primary');
      if (D.offlineExpert)
        button(
          actions,
          '请搭子提炼',
          () => {
            const items = ids
              .map((id) => refs.get(id))
              .filter(Boolean)
              .map((n) => `《${n.title}》${n.date ? `（${n.date}）` : ''}`);
            ask(
              `帮我提炼我在 ${items.join('、')} 里写下的${refineSubject}，先给一句「AI 提炼 · 待我确认」，本轮私密不记入记忆。`,
            );
          },
          primaryAction ? 'pill' : 'pill primary',
        );
      if (ideas.length > 1) {
        const chooser = add(card, 'details', 'thought-picker');
        add(chooser, 'summary', '', '自己选几条想法');
        const chosen = new Set();
        line(chooser, '不必有相同的词。选 1 到 10 条，放在一起读。');
        line(
          chooser,
          `自动线索只比较本机微信读书个人想法中的相同词语（${D.thinking.sampled} 条，每条最多取前 800 字）。`,
        );
        const choices = add(chooser, 'div', 'thought-choices');
        const note = line(chooser, '');
        note.setAttribute('aria-live', 'polite');
        batch(
          choices,
          ideas,
          (list, n) => {
            const row = add(list, 'label', 'choice'),
              check = add(row, 'input');
            check.type = 'checkbox';
            add(row, 'span', '', `${n.date || '日期未记录'} · 《${n.title}》　${n.thought.slice(0, 100)}`);
            check.addEventListener('change', () => {
              if (check.checked && chosen.size >= 10) {
                check.checked = false;
                note.textContent = '最多选 10 条想法。';
                return;
              }
              if (check.checked) chosen.add(n.ref);
              else chosen.delete(n.ref);
              note.textContent = `已选择 ${chosen.size} 条`;
            });
          },
          10,
        );
        button(chooser, '放在一起读', () => {
          if (!chosen.size) return (note.textContent = '请至少选一条想法。');
          customIdeas = ideas
            .filter((n) => chosen.has(n.ref))
            .map((n) => n.ref)
            .reverse();
          go('topics');
        });
      }
    } else {
      line(box, '本机还没有载入微信读书的个人想法。仅凭划线，不能判断你的看法。');
    }
    const openStates = new Set(['正在探索', '存在不同解释', '等待更多证据', '需要重新审视']);
    const openItems = [];
    const seenQuestions = new Set();
    for (const t of [...topics.values()].filter(
      (x) => (!x.auto && openStates.has(x.state)) || (x.auto && x.refs.length > 1),
    )) {
      seenQuestions.add(t.question);
      openItems.push({
        question: t.question,
        meta: t.auto
          ? `共读问题 · ${t.refs.length} 条讨论`
          : `长期问题 · ${t.state} · ${t.refs.length} 条依据`,
        summary: t.now || t.gap || refs.get(t.refs[0])?.thought || '',
        open: () => openTopic(t.question),
        askText: `接着聊这个长期问题：${t.question}`,
      });
    }
    const latestByBook = new Map();
    for (const d of discussions) if (!latestByBook.has(d.bookId)) latestByBook.set(d.bookId, d);
    for (const d of latestByBook.values()) {
      const q = d.next || d.question;
      if (!q || seenQuestions.has(q)) continue;
      seenQuestions.add(q);
      const book = byId.get(d.bookId);
      openItems.push({
        question: q,
        meta: `《${d.title}》${d.date ? ' · ' + d.date : ''} · ${shiftLabel(d.shift)}`,
        summary: d.thought,
        open: () => (book ? openBook(book) : openTopic(d.topic || d.question)),
        askText: `接着聊《${d.title}》：${q}`,
      });
    }
    const openBox = sheet(box, '还没聊完的问题', 'open-questions' + (openItems.length ? '' : ' is-empty'));
    if (openItems.length) {
      batch(
        openBox,
        openItems,
        (list, item) => {
          const row = add(list, 'div', 'open-q-row');
          const main = button(row, '', item.open, 'thought-leaf');
          add(main, 'small', '', item.meta);
          add(main, 'span', '', item.question);
          if (item.summary) add(main, 'small', 'open-q-sub', brief(item.summary, 64).text);
          button(row, '接着聊', () => ask(item.askText), 'pill');
        },
        6,
      );
    } else {
      line(
        openBox,
        '这里会自动收集你每次共读留下的「下一问」和正在探索的长期问题。和读书搭子聊过一本书后，没聊完的问题就会留在这里，方便下次随时接上。',
      );
      button(
        openBox,
        '去和搭子聊一个问题',
        () => ask('最近读书时我脑子里有个反复出现的问题，想和你一起理一理。'),
        'pill',
      );
    }
    if (kept.length) {
      const saved = sheet(box, '我留下的思考');
      batch(
        saved,
        kept,
        (list, t) => {
          const row = button(list, '', () => openTopic(t.question), 'thought-leaf');
          add(row, 'small', '', t.date + ' · ' + t.question);
          add(row, 'span', '', t.now);
        },
        5,
      );
    }
  }
  const fields = {
    support: '支持材料',
    conflict: '不同解释',
    before: '原判断',
    now: '当前倾向',
    gap: '证据缺口',
    next: '下一步实践',
  };
  function topicsView() {
    const box = clear($('topics'));
    button(
      box,
      '‹ 思考',
      () => {
        topicName = '';
        go('topics');
      },
      'book-link',
    );
    const t = topics.get(topicName);
    if (t) line(box, '以下为已保存的思考与选材，工作台只读展示；想继续讨论可带回对话。');
    const bank = sheet(box, '长期问题库');
    const filters = tools(bank);
    const list = add(bank, 'div');
    const query = field(filters, '搜索长期问题');
    query.hidden = true;
    query.autocomplete = 'off';
    const filter = select(filters, '按状态筛选', ['所有状态', ...D.states], '所有状态', renderBank);
    function renderBank() {
      batch(
        clear(list),
        [...topics.values()].filter(
          (x) =>
            (filter.value === '所有状态' || x.state === filter.value) &&
            includes(x.question, query.value.toLowerCase()),
        ),
        (parent, x) =>
          button(
            parent,
            `${x.question}　· ${x.state} · ${x.refs.length} 条${x.auto ? '（同题归组）' : ''}`,
            () => {
              openTopic(x.question);
              $('topic-detail')?.scrollIntoView?.();
            },
            'event',
          ),
        8,
      );
    }
    query.addEventListener('input', renderBank);
    renderBank();
    if (!t) return;
    const detail = sheet(box, t.question);
    detail.setAttribute('id', 'topic-detail');
    line(detail, t.state + (t.auto ? ' · 同题归组，并非读者确认' : ' · 读者选材'));
    const topicActions = tools(detail);
    button(topicActions, '带去和搭子聊', () => ask(`我想接着聊这个长期问题：${t.question}`), 'pill primary');
    const versions = D.topics.filter((x) => x.question === t.question);
    const ids = unique([...versions.flatMap((x) => x.refs), ...t.refs]);
    const evidence = ids.map((id) => refs.get(id)).filter(Boolean);
    const changed = ids.filter((id) => D.changedRefs[id]);
    if (ids.length > evidence.length + changed.length) line(detail, '部分证据已不在快照中。');
    for (const id of changed) {
      const current = refs.get(D.changedRefs[id]);
      button(
        detail,
        `《${current.title}》笔记已修改 · 核对新版（未替换原证据）`,
        () => showSource(current),
        'event',
      );
    }
    title(detail, '跨年度 · 观点时间线');
    const history = [
      ...versions.map((v) => ({ date: v.date, v })),
      ...evidence.map((n) => ({ date: n.date, n })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    batch(detail, history, (parent, { date, n, v }) => {
      if (n)
        button(
          parent,
          `${date || '日期未记录'} · ${n.title} · ${n.kind}　${(n.thought || n.quote || n.body || '').slice(0, 150)}`,
          () => showSource(n),
          'event',
        );
      else {
        title(parent, date + ' · ' + v.state);
        for (const [key, label] of Object.entries(fields)) if (v[key]) line(parent, label + '：' + v[key]);
      }
    });
    if (evidence.length) {
      const ev = sheet(box, '相关证据 · 原文与判断');
      for (const n of evidence.slice(0, 12)) entry(ev, n, true);
    }
    const canvas = sheet(box, '主题关系画布');
    select(canvas, '关系', ['全部', '观点', '共读', '实践'], relation, (v) => {
      relation = v;
      paint();
    });
    const graph = add(canvas, 'div', 'graph');
    function paint() {
      clear(graph);
      const relatedRows = [...new Set(evidence.flatMap((n) => [n, ...(linked.get(n.ref) || [])]))].filter(
        (n) => relation === '全部' || (relation === '观点' ? !!n.thought : n.kind === relation),
      );
      add(graph, 'strong', 'hub', t.question);
      const branches = add(graph, 'div');
      batch(
        branches,
        [...groupRows(relatedRows)],
        (parent, [id, rows]) => {
          const branch = add(parent, 'div', 'branch'),
            book = byId.get(id);
          if (book) button(branch, book.title, () => openBook(book), 'pill primary');
          else title(branch, '卡片');
          batch(
            branch,
            rows,
            (p, n) =>
              button(
                p,
                n.kind + ' · ' + (n.thought || n.quote || n.body || n.source).slice(0, 58),
                () => showSource(n),
                'event',
              ),
            5,
          );
        },
        8,
      );
    }
    paint();
  }
  function growth() {
    const box = clear($('growth'));
    heading(box, '我的成长');
    const summary = sheet(box, '个人认知档案');
    line(summary, '只列真实记录，不给成长打分。选择一个问题查看跨年度的证据、观点和实践。');
    const portrait = new Set(D.portraitRefs);
    const milestones = discussions.filter((n) => portrait.has(n.ref));
    for (const n of milestones)
      button(summary, n.date + ' · 画像选材 · ' + n.title, () => showSource(n), 'event');
    for (const t of [...topics.values()].slice(0, 5))
      button(summary, t.question + ' · ' + t.state, () => openTopic(t.question), 'event');
    button(summary, '问题库与认知分身', () => openTopic(topicName));
    for (const r of D.due)
      if (refs.has(r.id))
        button(summary, r.due + ' 复习 · ' + refs.get(r.id).title, () => showSource(refs.get(r.id)), 'event');
    const acts = records.filter((n) => n.kind === '实践');
    if (acts.length)
      batch(
        summary,
        acts,
        (list, n) =>
          button(
            list,
            n.date + ' · ' + n.title + ' · ' + n.source + ' ' + n.thought,
            () => showSource(n),
            'event',
          ),
        6,
      );
  }
  function share(rows, date) {
    go('share');
    const box = clear($('share'));
    heading(box, '读书分享卡');
    line(box, '只在本机生成图片。请核对预览；未选的文字不会写进图片。');
    const styles = {
      纸间: ['#f6edda', '#473425'],
      书封: ['#244e46', '#faf4df'],
      夜读: ['#202536', '#efdfb4'],
      素纸: ['#ffffff', '#252525'],
      东方水彩: ['#f5f3e7', '#2f504c'],
    };
    const controls = tools(box);
    const style = select(controls, '分享模板', Object.keys(styles), '纸间', paint);
    const credit = field(controls, '署名（可选）');
    credit.addEventListener('input', paint);
    const picks = new Map();
    const pickBox = sheet(box, '选择内容');
    const canvas = add(box, 'canvas', 'poster');
    canvas.width = 900;
    canvas.setAttribute('aria-label', '分享卡预览');
    const status = line(box, '');
    const exportBtn = button(
      box,
      '下载 PNG',
      () => {
        const a = el('a');
        a.href = canvas.toDataURL('image/png');
        a.download = '读书卡-' + (date || '摘录') + '.png';
        a.click();
      },
      'pill primary',
    );
    function paint() {
      const ctx = canvas.getContext('2d');
      const [bg, fg] = styles[style.value];
      const lines = [];
      function wrap(t, size) {
        ctx.font = `${size}px serif`;
        let buffer = '';
        for (const ch of t) {
          if (lines.length > 140) return;
          if (ch === '\n' || ctx.measureText(buffer + ch).width > 700) {
            lines.push([buffer, size]);
            buffer = '';
            if (ch === '\n') continue;
          }
          buffer += ch;
        }
        lines.push([buffer, size]);
      }
      wrap(date || '读书手记', 26);
      for (const { text, label } of picks.values()) {
        wrap(label, 25);
        wrap(text, 42);
      }
      if (credit.value) wrap('— ' + credit.value, 26);
      const bodyHeight = sum(lines.map(([, s]) => s * 1.75)),
        height = Math.max(1100, 350 + bodyHeight);
      exportBtn.disabled = !picks.size || height > 6000;
      canvas.hidden = exportBtn.disabled;
      status.textContent = !picks.size
        ? '请先选择摘录或主动勾选私人文字。'
        : height > 6000
          ? '内容过长，请减少选材。'
          : '已选 ' + picks.size + ' 段 · 预览即导出内容';
      if (exportBtn.disabled) return;
      canvas.height = height;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 900, height);
      if (style.value === '东方水彩') {
        for (const [x, y, r] of [
          [700, 110, 405],
          [140, height - 60, 480],
          [550, height - 30, 390],
        ]) {
          const wash = ctx.createRadialGradient(x, y, 0, x, y, r);
          wash.addColorStop(0, '#63998975');
          wash.addColorStop(1, '#63998900');
          ctx.fillStyle = wash;
          ctx.fillRect(0, 0, 900, height);
        }
      }
      ctx.fillStyle = fg;
      if (style.value === '书封') ctx.fillRect(42, 40, 4, height - 80);
      else if (style.value !== '素纸') ctx.fillRect(100, 144, 90, 3);
      let y = Math.max(165, (height - bodyHeight) * 0.42);
      for (const [i, [t, size]] of lines.entries()) {
        if (i) y += size * 1.75;
        ctx.font = `${size}px serif`;
        ctx.fillText(t, 100, i ? y : 100);
      }
      ctx.font = '26px serif';
      ctx.fillText('读 书 搭 子     /     ' + style.value, 100, height - 80);
    }
    batch(
      pickBox,
      rows,
      (list, n) => {
        for (const [key, text] of textRows(n)) {
          const label = add(list, 'label', 'choice'),
            c = field(label, key, '', 'checkbox');
          const meta = key + ' · ' + n.title;
          add(label, 'span', '', meta + '　' + text.slice(0, 100));
          function change() {
            if (c.checked) picks.set(c, { label: meta, text });
            else picks.delete(c);
            paint();
          }
          c.addEventListener('change', change);
          if (rows.length === 1 && key === '原文' && n.kind === '笔记') {
            c.checked = true;
            change();
          }
        }
      },
      10,
    );
    paint();
  }
  shelfOptions();
  shelf();
  renderNotes();
  home();
  return (tab) => {
    if (tab === 'topics') {
      const draw = showTools ? topicsView : thinkingView;
      showTools = false;
      draw();
    }
    ({ calendar, growth, stats })[tab]?.();
  };
}
