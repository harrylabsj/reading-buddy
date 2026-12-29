'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const r = JSON.parse($('#data').textContent);
const a = r.assets;
const st = r.stats || {};

// 东方水彩莫兰迪色板
const colors = ['#3B8C7E', '#D49A52', '#C96E5B', '#5B8DB8', '#8E7CC3', '#6F9276', '#C87D8A', '#B58B58'];
const color = i => colors[i % colors.length];

const stageThemes = [
  'radial-gradient(circle at 18% 18%,#E2EFEA 0%,#F4EFE6 52%,#ECE5DC 100%)',
  'radial-gradient(circle at 80% 20%,#F3E6D0 0%,#F5F1E9 52%,#E8F0EC 100%)',
  'radial-gradient(circle at 22% 24%,#F3DFDA 0%,#F6EFE9 52%,#EFEAE4 100%)',
  'radial-gradient(circle at 78% 24%,#DDEEEB 0%,#EFF3F8 52%,#F3EEE6 100%)',
  'radial-gradient(circle at 24% 20%,#E2E6F6 0%,#F4F2EC 52%,#F5ECE0 100%)',
  'radial-gradient(circle at 76% 20%,#ECE0F4 0%,#F5ECF0 52%,#F2EFE8 100%)',
  'radial-gradient(circle at 25% 28%,#DFEFE8 0%,#F5F1E6 52%,#F4E9DF 100%)',
  'radial-gradient(circle at 75% 28%,#DEEBF6 0%,#ECECF6 52%,#F3EBF0 100%)',
  'radial-gradient(circle at 28% 24%,#F5E3D0 0%,#E9F2EE 52%,#EFF1F4 100%)',
  'radial-gradient(circle at 72% 24%,#F2E8D4 0%,#EDF2EE 52%,#F4ECE4 100%)',
  'radial-gradient(circle at 50% 20%,#F4E2E9 0%,#EAF2EE 52%,#F5EDE0 100%)'
];

function el(tag, parent, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  parent.append(e);
  return e;
}
function button(parent, text, action, cls) {
  const b = el('button', parent, text, cls);
  b.onclick = action;
  return b;
}
function select(parent, i) {
  [...parent.querySelectorAll('button')].forEach((b, j) => b.setAttribute('aria-pressed', j === i));
}
function svg(parent, w, h) {
  const host = typeof parent === 'string' ? $(parent) : parent;
  host.replaceChildren();
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  g.setAttribute('viewBox', [0, 0, w, h].join(' '));
  host.append(g);
  return (tag, props, text) => {
    const p = document.createElementNS(g.namespaceURI, tag);
    for (const [k, v] of Object.entries(props)) p.setAttribute(k, v);
    if (text !== undefined) p.textContent = text;
    g.append(p);
    return p;
  };
}
function trimText(s, n) {
  const str = String(s || '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

// 一页一页翻页引擎
const deck = $('#deck');
const slides = $$('.slide');
const totalSlides = slides.length;
let activeSlide = 0;

const segBox = $('#story-segs');
const dotBox = $('#desk-dots');
const segs = slides.map((_, i) => {
  const s = el('span', segBox);
  s.onclick = () => goTo(i);
  return s;
});
const dots = slides.map((_, i) => {
  const d = el('span', dotBox);
  d.onclick = () => goTo(i);
  return d;
});

function setSlideState(idx) {
  activeSlide = Math.max(0, Math.min(totalSlides - 1, idx));
  slides.forEach((s, i) => s.classList.toggle('is-active', i === activeSlide));
  segs.forEach((s, i) => {
    s.classList.toggle('done', i < activeSlide);
    s.classList.toggle('active', i === activeSlide);
  });
  dots.forEach((d, i) => d.classList.toggle('active', i === activeSlide));
  $('#story-page').textContent = String(activeSlide + 1).padStart(2, '0') + ' / ' + String(totalSlides).padStart(2, '0');
  if (document.documentElement.dataset.theme === 'watercolor') {
    document.documentElement.style.setProperty('--stage-bg', stageThemes[activeSlide % stageThemes.length]);
  }
}

// 3 套视觉皮肤即时切换（同步更新分享海报配色）
let current = 0;
const themeBtns = $$('#theme-switcher button');
function applyTheme(name) {
  document.documentElement.dataset.theme = name;
  themeBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.theme === name));
  if (name === 'watercolor') {
    document.documentElement.style.setProperty('--stage-bg', stageThemes[activeSlide % stageThemes.length]);
  } else {
    document.documentElement.style.removeProperty('--stage-bg');
  }
  if (typeof draw === 'function' && $('#tabs').children.length) draw(current);
}
themeBtns.forEach(b => (b.onclick = () => applyTheme(b.dataset.theme)));
applyTheme(r.theme || 'watercolor');
function goTo(idx) {
  const target = Math.max(0, Math.min(totalSlides - 1, idx));
  slides[target].scrollIntoView({ behavior: 'smooth', block: 'start' });
}
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
        const idx = slides.indexOf(entry.target);
        if (idx >= 0) setSlideState(idx);
      }
    });
  }, { root: deck, threshold: [0.55, 0.75] });
  slides.forEach(s => io.observe(s));
}
setSlideState(0);

$('#prev-slide').onclick = () => goTo(activeSlide - 1);
$('#next-slide').onclick = () => goTo(activeSlide + 1);
$$('[data-next]').forEach(b => (b.onclick = () => goTo(activeSlide + 1)));
$$('[data-go]').forEach(b => (b.onclick = () => goTo(Number(b.dataset.go))));
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'ArrowRight') {
    e.preventDefault(); goTo(activeSlide + 1);
  } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'ArrowLeft') {
    e.preventDefault(); goTo(activeSlide - 1);
  }
});

// 追问搭子
let context = r.lead;
$('#ask').onclick = () => {
  $('aside').hidden = false;
  $('textarea').value = '结合我的阅读记录「' + context + '」，帮我找一个反例和一个值得追问的问题。';
};
$('#close').onclick = () => ($('aside').hidden = true);

/* ========== P00 封面画作：水墨远山与鎏金旭日 ========== */
(function drawCoverArt() {
  const c = svg('#cover-svg', 380, 210);
  // 细金星轨圆环
  c('circle', { cx: 190, cy: 105, r: 86, fill: 'none', stroke: 'rgba(184,130,68,0.28)', 'stroke-dasharray': '3 5' });
  c('circle', { cx: 190, cy: 105, r: 64, fill: 'none', stroke: 'rgba(43,107,95,0.16)' });
  // 暖杏旭日
  c('circle', { cx: 222, cy: 76, r: 34, fill: '#E8B87D', 'fill-opacity': '0.42' });
  c('circle', { cx: 222, cy: 76, r: 22, fill: '#D98E54', 'fill-opacity': '0.58' });
  // 三层水彩远山
  c('path', { d: 'M0 165 Q 72 96 155 138 T 380 120 L 380 210 L 0 210 Z', fill: '#5B8DB8', 'fill-opacity': '0.22' });
  c('path', { d: 'M0 176 Q 105 112 205 148 T 380 142 L 380 210 L 0 210 Z', fill: '#3B8C7E', 'fill-opacity': '0.32' });
  c('path', { d: 'M0 192 Q 95 144 195 166 T 380 158 L 380 210 L 0 210 Z', fill: '#2B6B5F', 'fill-opacity': '0.52' });
  // 极简飞鸟
  c('path', { d: 'M122 68 Q 128 62 134 68 Q 140 62 146 68', fill: 'none', stroke: '#2B6B5F', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
  c('path', { d: 'M152 54 Q 156 50 160 54 Q 164 50 168 54', fill: 'none', stroke: '#8A7A65', 'stroke-width': 1.3, 'stroke-linecap': 'round' });
  // 喜庆朱砂贺岁小印 + 暖金星芒点缀
  [[82, 40], [110, 30], [278, 36], [302, 54]].forEach(([sx, sy]) => {
    c('circle', { cx: sx, cy: sy, r: 2.2, fill: '#D49A52', 'fill-opacity': '0.75' });
  });
  c('rect', { x: 314, y: 22, width: 30, height: 30, rx: 4, fill: 'rgba(183,77,62,0.14)', stroke: '#B74D3E', 'stroke-width': 1.6 });
  c('text', { x: 329, y: 42, fill: '#B74D3E', style: 'font:bold 13px "Songti SC",serif' }, '福');
})();

/* ========== P01 收获与脱水：大型双环水彩仪表盘 ========== */
(function drawHarvestArt() {
  const g = svg('#harvest-svg', 380, 196);
  const cx = 190, cy = 98, rad = 68;
  const total = Math.max(1, r.layers.reduce((s, l) => s + l.length, 0));
  g('circle', { cx, cy, r: rad + 14, fill: 'none', stroke: 'rgba(184,130,68,0.18)', 'stroke-dasharray': '2 5' });
  g('circle', { cx, cy, r: rad, fill: 'none', stroke: 'rgba(43,107,95,0.1)', 'stroke-width': 14 });

  let start = -Math.PI / 2;
  const layerColors = ['#2B6B5F', '#D49A52', '#C96E5B'];
  r.layers.forEach((list, i) => {
    if (!list.length) return;
    const sweep = (list.length / total) * Math.PI * 2;
    const end = start + Math.max(0.08, sweep - 0.04);
    const x1 = cx + rad * Math.cos(start), y1 = cy + rad * Math.sin(start);
    const x2 = cx + rad * Math.cos(end), y2 = cy + rad * Math.sin(end);
    const large = end - start > Math.PI ? 1 : 0;
    g('path', {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rad} ${rad} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      fill: 'none', stroke: layerColors[i], 'stroke-width': 14, 'stroke-linecap': 'round'
    });
    start += sweep;
  });

  // 中央大号衬线深读浓度
  g('text', { x: cx, y: cy + 4, fill: '#1F2E2A', style: 'font:bold 36px Georgia,serif' }, r.rate);
  g('text', { x: cx, y: cy + 24, fill: '#7E8A85', style: 'font-size:11px;letter-spacing:1px' }, '年度深读浓度');

  // 左右对称统计注脚
  const leftStats = [
    ['深读厚藏', (st.deep_books ?? r.layers[0].length) + ' 本', '#2B6B5F'],
    ['进度 100%', st.finished_books == null ? '未记录' : st.finished_books + ' 本', '#5B8DB8']
  ];
  const rightStats = [
    ['划线思考', (st.total_notes ?? 0) + ' 条', '#B88244'],
    ['涉猎总数', (st.total_books ?? total) + ' 本', '#C96E5B']
  ];
  leftStats.forEach(([lbl, val, col], i) => {
    const yy = 68 + i * 64;
    g('text', { x: 48, y: yy, fill: col, style: 'font:bold 20px Georgia,serif' }, val);
    g('text', { x: 48, y: yy + 17, fill: '#7E8A85', style: 'font-size:11px' }, lbl);
  });
  rightStats.forEach(([lbl, val, col], i) => {
    const yy = 68 + i * 64;
    g('text', { x: 332, y: yy, fill: col, style: 'font:bold 20px Georgia,serif' }, val);
    g('text', { x: 332, y: yy + 17, fill: '#7E8A85', style: 'font-size:11px' }, lbl);
  });
})();

r.layers.forEach((list, i) => {
  button($('#layers'), r.labels[i] + ' · ' + list.length, () => {
    select($('#layers'), i);
    const preview = list.slice(0, 12).map(t => '《' + t + '》').join('　');
    $('#list').textContent = preview + (list.length > 12 ? ` 等共 ${list.length} 本` : '') || '本层暂无书目';
  });
});
$('#layers').children[Math.max(0, r.layers.findIndex(l => l.length))].click();

/* ========== P01b 月度阅读心律：12 个月流光面积曲线 SVG ========== */
if ($('#rhythm-svg') && r.rhythm) {
  const rh = svg('#rhythm-svg', 380, 198);
  const hrs = r.rhythm.monthly_hours || Array(12).fill(0);
  const maxH = Math.max(1, ...hrs);
  const pts = hrs.map((h, i) => [28 + i * 29.4, 152 - (h / maxH) * 106, h]);
  const lineD = pts.map(([x, y], i) => (i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : `L ${x.toFixed(1)} ${y.toFixed(1)}`)).join(' ');
  const areaD = `${lineD} L ${pts[11][0].toFixed(1)} 152 L ${pts[0][0].toFixed(1)} 152 Z`;
  rh('path', { d: areaD, fill: '#3B8C7E', 'fill-opacity': '0.2' });
  rh('path', { d: lineD, fill: 'none', stroke: '#2B6B5F', 'stroke-width': 2.6, 'stroke-linejoin': 'round' });
  pts.forEach(([x, y, h], i) => {
    rh('line', { x1: x.toFixed(1), y1: 30, x2: x.toFixed(1), y2: 152, stroke: 'rgba(136,115,88,0.12)', 'stroke-dasharray': '2 4' });
    const isPeak = r.rhythm.peak_month === i + 1;
    if (h > 0) {
      if (isPeak) rh('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 11, fill: '#D49A52', 'fill-opacity': '0.28' });
      rh('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: isPeak ? 5 : 3.4, fill: isPeak ? '#B74D3E' : '#2B6B5F', stroke: '#FAF7F1', 'stroke-width': 1.5 });
      if (isPeak || h >= maxH * 0.55) {
        rh('text', { x: x.toFixed(1), y: (y - 10).toFixed(1), fill: isPeak ? '#B74D3E' : '#4B5955', style: 'font:600 10px Georgia,serif' }, h + 'h');
      }
    }
    rh('text', { x: x.toFixed(1), y: 172, fill: '#7E8A85', style: 'font-size:10px' }, (i + 1) + '月');
  });
}

/* ========== P02 烂尾博物馆：书脊山脉进度谱 SVG ========== */
if ($('#mountain-svg') && r.exhibits.length) {
  const m = svg('#mountain-svg', 380, 172);
  // 水平基准线与三段区域标注
  m('line', { x1: 24, y1: 136, x2: 356, y2: 136, stroke: 'rgba(136,115,88,0.28)' });
  [[62, '序言区 1–15%'], [190, '半山腰 30–70%'], [316, '临门一脚 90%+']].forEach(([x, t]) => {
    m('text', { x, y: 156, fill: '#7E8A85', style: 'font-size:10.5px' }, t);
  });
  // 把每本未读完的书绘制成水彩山峰曲线
  const ex = r.exhibits;
  const cols = ['#C96E5B', '#D49A52', '#3B8C7E', '#5B8DB8'];
  ex.slice(0, 24).forEach((item, i) => {
    const pct = item[1];
    const cx = 28 + (pct / 100) * 324;
    const h = 26 + (pct / 100) * 84;
    const w = 26 + (i % 3) * 8;
    const col = pct >= 90 ? cols[0] : pct >= 35 ? cols[1] : cols[2];
    m('path', {
      d: `M ${(cx - w).toFixed(1)} 136 Q ${cx.toFixed(1)} ${(136 - h * 1.4).toFixed(1)} ${(cx + w).toFixed(1)} 136 Z`,
      fill: col, 'fill-opacity': '0.32', stroke: col, 'stroke-opacity': '0.55', 'stroke-width': 1
    });
    m('circle', { cx: cx.toFixed(1), cy: (136 - h * 0.72).toFixed(1), r: 2.8, fill: col });
  });
  m('text', { x: 190, y: 22, fill: '#4B5955', style: 'font:12px "Songti SC",serif' }, `共 ${ex.length} 本未完之书 · 进度山脉图谱`);
}

/* ========== P03 思想大陆漂移史：12 个月水彩河流图（已获赞） ========== */
const river = svg('#river', 960, 290);
const total = Array.from({ length: 12 }, (_, m) => r.rivers.reduce((s, v) => s + v.values[m], 0));
const factor = 212 / Math.max(1, ...total);
let y = total.map(t => 128 - (t * factor) / 2);
function boundary(v, reverse = false) {
  const x = n => (reverse ? 960 - n : n);
  let d = (reverse ? 'L ' : 'M ') + x(0) + ' ' + v[0] + ' H ' + x(40);
  for (let i = 1; i < 12; i++) {
    d += ' C ' + [x(80 * i), v[i - 1], x(80 * i), v[i], x(80 * i + 40), v[i]].join(' ');
  }
  return d + ' H ' + x(960);
}
for (let i = 0; i < 12; i++) {
  river('line', { x1: 40 + 80 * i, y1: 18, x2: 40 + 80 * i, y2: 250, stroke: 'rgba(43,107,95,0.09)', 'stroke-dasharray': '3 4' });
}
r.rivers.forEach(({ name, values, tips }, i) => {
  const bottom = y.map((h, m) => h + values[m] * factor);
  const d = boundary(y) + ' ' + boundary([...bottom].reverse(), true) + ' Z';
  const path = river('path', { d, fill: color(i), 'fill-opacity': '0.84', tabindex: 0, 'aria-label': name });
  function show(m) {
    if (!tips[m]) {
      $('#tip').textContent = (m + 1) + ' 月 · ' + name + ' ｜ 本月没有记录';
      return;
    }
    context = (m + 1) + ' 月 · ' + name + ' ｜ ' + tips[m];
    $('#tip').textContent = context;
  }
  path.onpointermove = path.onclick = e => {
    const box = path.ownerSVGElement.getBoundingClientRect();
    if (!box.width) return;
    show(Math.min(11, Math.max(0, Math.floor(((e.clientX - box.left) * 12) / box.width))));
  };
  path.onfocus = () => show(values.indexOf(Math.max(...values)));
  const lg = el('span', $('#legend'));
  const dot = el('i', lg);
  dot.style.background = color(i);
  lg.append(name);
  if (!i) show(values.indexOf(Math.max(...values)));
  y = bottom;
});
for (let i = 0; i < 12; i++) {
  river('text', { x: 40 + 80 * i, y: 274, fill: '#6F7D78', style: 'font-size:15px' }, (i + 1) + '月');
}
if (!r.rivers.length) $('#tip').textContent = '尚无逐日记录，留一条书签给下次。';

/* ========== P04 领域水彩气泡星云 + 同心罗盘迁徙轨迹 ========== */
(function drawDomainBubbles() {
  const b = svg('#drift-svg', 380, 156);
  const rank = (st.domain_rank && st.domain_rank.length) ? st.domain_rank.slice(0, 5) : r.land.slice(0, 5).map((k, i) => [k, 1, Math.max(15, 35 - i * 5)]);
  const spots = [[190, 78, 48], [94, 62, 36], [292, 66, 34], [116, 122, 28], [268, 122, 26]];
  rank.forEach(([name, cnt, pct], i) => {
    const [cx, cy, baseR] = spots[i];
    const rad = Math.max(24, Math.min(50, baseR));
    b('circle', { cx, cy, r: rad + 6, fill: color(i), 'fill-opacity': '0.12' });
    b('circle', { cx, cy, r: rad, fill: color(i), 'fill-opacity': '0.78' });
    b('text', { x: cx, y: cy - 2, fill: '#FFFDF8', style: 'font:600 11.5px "Songti SC",serif' }, trimText(name, 6));
    b('text', { x: cx, y: cy + 14, fill: 'rgba(255,253,248,0.88)', style: 'font:10.5px Georgia,serif' }, pct + '%');
  });
})();

const track = svg('#track', 460, 250);
[46, 82, 114].forEach(rad => track('circle', { cx: 230, cy: 125, r: rad, fill: 'none', stroke: 'rgba(43,107,95,0.12)', 'stroke-dasharray': rad === 82 ? '3 4' : '' }));
track('path', { d: 'M86 125H374 M230 22V228', stroke: 'rgba(136,115,88,0.28)' });
[[230, 14, '审美求道'], [230, 244, '实用求术'], [44, 129, '虚构想象'], [416, 129, '现实非虚构']].forEach(([x, y, t]) => {
  track('text', { x, y, fill: '#2B6B5F', style: 'font-size:12px;font-weight:600' }, t);
});
const dotsPos = r.coords.map(([k, x, y]) => [110 + x * 2.4, 212 - y * 1.74]);
track('polyline', { points: dotsPos.join(' '), fill: 'none', stroke: '#B88244', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
dotsPos.forEach(([x, y], i) => {
  track('circle', { cx: x, cy: y, r: 11, fill: color(i), 'fill-opacity': '0.2' });
  track('circle', { cx: x, cy: y, r: 5.5, fill: color(i), stroke: '#FFFDF8', 'stroke-width': 2 });
  const dy = (i === 1 || i === 2) ? 21 : -13;
  track('text', { x, y: y + dy, fill: '#1F2E2A', style: 'font-size:13px;font-weight:700' }, r.coords[i][0]);
});

/* ========== P05 年度精神圆桌：双星引力图 + 诗集引文 ========== */
const debateTabs = $('#debate-tabs');
const debateStage = $('#debate-stage');
function showDebate(idx) {
  select(debateTabs, idx);
  debateStage.replaceChildren();
  const [topic, ...entries] = r.table[idx];
  context = '圆桌命题：' + topic;

  // 绘制双星圆桌 SVG
  const rt = svg('#roundtable-svg', 380, 152);
  rt('ellipse', { cx: 190, cy: 78, rx: 144, ry: 52, fill: 'none', stroke: 'rgba(184,130,68,0.28)', 'stroke-dasharray': '4 5' });
  rt('path', { d: 'M 72 78 Q 190 20 308 78', fill: 'none', stroke: '#3B8C7E', 'stroke-width': 2, 'stroke-opacity': '0.55' });
  rt('path', { d: 'M 72 78 Q 190 136 308 78', fill: 'none', stroke: '#C96E5B', 'stroke-width': 2, 'stroke-opacity': '0.55' });
  // 左右星体
  const leftBook = (entries[0] || '').match(/《([^》]+)》/);
  const rightBook = (entries[1] || '').match(/《([^》]+)》/);
  rt('circle', { cx: 72, cy: 78, r: 28, fill: '#3B8C7E', 'fill-opacity': '0.82' });
  rt('text', { x: 72, y: 82, fill: '#FFFDF8', style: 'font:600 10.5px "Songti SC",serif' }, trimText(leftBook ? leftBook[1] : '立场甲', 5));
  rt('circle', { cx: 308, cy: 78, r: 28, fill: '#C96E5B', 'fill-opacity': '0.82' });
  rt('text', { x: 308, y: 82, fill: '#FFFDF8', style: 'font:600 10.5px "Songti SC",serif' }, trimText(rightBook ? rightBook[1] : '立场乙', 5));
  // 中央圆桌命题
  rt('circle', { cx: 190, cy: 78, r: 44, fill: '#FAF7F1', stroke: '#B88244', 'stroke-width': 1.5 });
  rt('text', { x: 190, y: 74, fill: '#1F2E2A', style: 'font:600 11px "Songti SC",serif' }, trimText(topic, 8));
  rt('text', { x: 190, y: 90, fill: '#B88244', style: 'font-size:10px' }, '圆桌交锋');

  entries.forEach((text, j) => {
    const isQ = j === entries.length - 1;
    el('div', debateStage, text, 'poetic-quote' + (isQ ? ' ask' : j === 1 ? ' alt' : ''));
  });
}
r.table.forEach((_, i) => button(debateTabs, '命题 0' + (i + 1), () => showDebate(i)));
if (r.table.length) showDebate(0);

/* ========== P06 灵魂的回响：东方线装书卷与朱砂印章 SVG ========== */
(function drawBookScroll() {
  const b = svg('#book-svg', 380, 214);
  const [,, kind, quote] = r.signals;
  // 柔和书影
  b('rect', { x: 54, y: 24, width: 278, height: 168, rx: 8, fill: 'rgba(43,107,95,0.08)' });
  // 青瓷布面书卷
  b('rect', { x: 46, y: 18, width: 282, height: 168, rx: 8, fill: '#2B6B5F' });
  b('rect', { x: 46, y: 18, width: 26, height: 168, rx: 4, fill: '#1D4D44' });
  // 传统四眼线装丝线
  [44, 84, 124, 160].forEach(yy => b('line', { x1: 46, y1: yy, x2: 72, y2: yy, stroke: '#E8CFA0', 'stroke-width': 1.4 }));
  // 宣纸暖杏腰封
  b('rect', { x: 34, y: 60, width: 306, height: 84, rx: 4, fill: '#FAF2DF', stroke: 'rgba(184,130,68,0.45)', 'stroke-width': 1.2 });
  // 分行金句
  const lines = [];
  let cur = '';
  for (const ch of String(quote || '')) {
    cur += ch;
    if (cur.length >= 15) { lines.push(cur); cur = ''; }
  }
  if (cur) lines.push(cur);
  lines.slice(0, 2).forEach((ln, idx) => {
    b('text', {
      x: 187, y: lines.length === 1 ? 108 : 96 + idx * 24,
      fill: '#24201A', style: 'font:bold 15px "Songti SC",serif'
    }, ln + (idx === 1 && lines.length > 2 ? '…' : ''));
  });
  b('text', { x: 187, y: 44, fill: '#EEDAB4', style: 'font-size:10.5px;letter-spacing:2px' }, `${r.year} · ${kind}`);
  b('text', { x: 187, y: 170, fill: 'rgba(255,253,248,0.78)', style: 'font-size:10px;letter-spacing:2px' }, '读书搭子 · 私人文集');
  // 朱砂印章
  b('rect', { x: 304, y: 112, width: 22, height: 22, rx: 2, fill: 'rgba(183,77,62,0.1)', stroke: '#B74D3E', 'stroke-width': 1.2 });
  b('text', { x: 315, y: 127, fill: '#B74D3E', style: 'font:bold 11px "Songti SC",serif' }, '印');
})();

/* ========== P07 知识的负空间：水彩星盘迷雾星云 + 花瓣四脑区 ========== */
const areas = Object.keys(r.fog);
const chosen = new Set();
let selectedFog = areas[0] || '';

function drawFogAstrolabe() {
  const f = svg('#fog-svg', 380, 226);
  const cx = 190, cy = 113;
  // 星盘轨道
  [54, 96].forEach(rad => f('circle', { cx, cy, r: rad, fill: 'none', stroke: 'rgba(43,107,95,0.16)', 'stroke-dasharray': rad === 96 ? '4 5' : '' }));
  // 中央已点亮领土
  f('circle', { cx, cy, r: 46, fill: '#2B6B5F', 'fill-opacity': '0.88' });
  f('text', { x: cx, y: cy - 8, fill: '#EEDAB4', style: 'font-size:10px;letter-spacing:1.5px' }, '已点亮领土');
  f('text', { x: cx, y: cy + 10, fill: '#FFFDF8', style: 'font:600 12px "Songti SC",serif' }, trimText((r.land[0] || '从这里出发'), 6));
  if (r.land[1]) {
    f('text', { x: cx, y: cy + 26, fill: 'rgba(255,253,248,0.82)', style: 'font-size:10px' }, trimText(r.land[1], 6) + (r.land.length > 2 ? ' 等' : ''));
  }

  // 外圈可点击迷雾星球
  areas.slice(0, 8).forEach((k, i) => {
    const ang = -Math.PI / 2 + (i * Math.PI * 2) / Math.min(8, areas.length);
    const nx = cx + Math.cos(ang) * 96;
    const ny = cy + Math.sin(ang) * 86;
    const active = k === selectedFog;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'fog-node');
    g.onclick = () => {
      route(k);
      goTo(slides.indexOf($('#s7')));
    };
    const dot = document.createElementNS(g.namespaceURI, 'circle');
    dot.setAttribute('cx', nx.toFixed(1));
    dot.setAttribute('cy', ny.toFixed(1));
    dot.setAttribute('r', active ? '28' : '24');
    dot.setAttribute('fill', active ? '#C96E5B' : '#FAF7F1');
    dot.setAttribute('stroke', active ? '#C96E5B' : 'rgba(91,141,184,0.55)');
    dot.setAttribute('stroke-width', active ? '2' : '1.4');
    if (!active) dot.setAttribute('stroke-dasharray', '3 3');
    const txt = document.createElementNS(g.namespaceURI, 'text');
    txt.setAttribute('x', nx.toFixed(1));
    txt.setAttribute('y', (ny + 4).toFixed(1));
    txt.setAttribute('fill', active ? '#FFFDF8' : '#3B544E');
    txt.setAttribute('style', 'font:600 10.5px "Songti SC",serif');
    txt.textContent = trimText(k, 5);
    g.append(dot, txt);
    $('#fog-svg svg').append(g);
  });
}

// 花瓣式四脑区均衡图
(function drawPetalRadar() {
  const p = svg('#radar', 380, 174);
  const cx = 190, cy = 87;
  [26, 48, 68].forEach(rad => p('circle', { cx, cy, r: rad, fill: 'none', stroke: 'rgba(43,107,95,0.12)' }));
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  r.radar.forEach((v, i) => {
    const len = Math.max(18, v * 0.68);
    const [dx, dy] = dirs[i];
    const [px, py] = [-dy * len * 0.38, dx * len * 0.38];
    const ex = cx + dx * len, ey = cy + dy * len;
    const d = `M ${cx} ${cy} Q ${cx + dx * len * 0.5 + px} ${cy + dy * len * 0.5 + py} ${ex} ${ey} Q ${cx + dx * len * 0.5 - px} ${cy + dy * len * 0.5 - py} ${cx} ${cy} Z`;
    p('path', { d, fill: color(i), 'fill-opacity': '0.58', stroke: color(i), 'stroke-width': 1.2 });
  });
  p('circle', { cx, cy, r: 5, fill: '#FAF7F1', stroke: '#B88244', 'stroke-width': 2 });
  [[190, 14], [308, 91], [190, 168], [72, 91]].forEach(([x, y], i) => {
    p('text', { x, y, fill: '#222D2A', style: 'font:600 11.5px "Songti SC",serif' }, r.brains[i] + ' ' + r.radar[i]);
  });
})();

/* ========== P08 无痛拓荒阶梯：三阶云梯路径 SVG + 星芒印章 ========== */
function route(k) {
  selectedFog = k;
  drawFogAstrolabe();
  const v = r.fog[k];
  if (!v) return;
  context = k + ' · ' + v.reason;
  $('#route-reason').textContent = `探索「${k}」：${v.reason}`;

  const l = svg('#ladder-svg', 380, 198);
  // 拾级而上的柔美云梯路径
  l('path', { d: 'M 54 162 C 130 162 125 102 190 102 C 255 102 250 42 326 42', fill: 'none', stroke: 'rgba(184,130,68,0.45)', 'stroke-width': 2.5, 'stroke-dasharray': '5 4' });
  const nodes = [[54, 162, '#3B8C7E'], [190, 102, '#D49A52'], [326, 42, '#C96E5B']];
  v.books.slice(0, 3).forEach((bookTitle, j) => {
    const [nx, ny, col] = nodes[j];
    l('circle', { cx: nx, cy: ny, r: 16, fill: col, 'fill-opacity': '0.18' });
    l('circle', { cx: nx, cy: ny, r: 10, fill: col });
    l('text', { x: nx, y: ny + 4, fill: '#FFFDF8', style: 'font:bold 10px Georgia,serif' }, '0' + (j + 1));
    const tx = j === 0 ? 78 : j === 1 ? 190 : 298;
    const ty = j === 0 ? 156 : j === 1 ? 74 : 20;
    const anchor = j === 0 ? 'start' : j === 1 ? 'middle' : 'end';
    l('text', { x: tx, y: ty, fill: col, 'text-anchor': anchor, style: 'font-size:10.5px;font-weight:600' }, r.steps[j]);
    l('text', { x: tx, y: ty + 16, fill: '#1F2E2A', 'text-anchor': anchor, style: 'font:600 13px "Songti SC",serif' }, trimText(bookTitle, 11));
  });
}

const starBox = $('#star-picks');
function updateStars() {
  [...starBox.children].forEach(btn => {
    const k = btn.dataset.k;
    const on = chosen.has(k);
    btn.setAttribute('aria-pressed', on);
    btn.disabled = !on && chosen.size >= 2;
    btn.textContent = (on ? '✦ ' : '✧ ') + k;
  });
  $('#status').textContent = chosen.size
    ? '已点亮 · 一月先读：' + [...chosen].map(k => r.fog[k].books[0]).join('、')
    : areas.length ? '轻触上方星芒，点亮 1–2 个明年探索方向。' : a.header;
  $$('.plan').forEach(b => (b.disabled = areas.length > 0 && !chosen.size));
}
areas.forEach((k, i) => {
  const b = el('button', starBox, '✧ ' + k, 'star-chip');
  b.dataset.k = k;
  b.onclick = () => {
    if (chosen.has(k)) chosen.delete(k);
    else if (chosen.size < 2) { chosen.add(k); route(k); }
    updateStars();
  };
  if (!i) { chosen.add(k); route(k); }
});
drawFogAstrolabe();
updateStars();

// 下载与复制工具
function download(name, blob) {
  const link = el('a', document.body);
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
const md = (name, text) => download(name + '.md', new Blob([text], { type: 'text/markdown;charset=utf-8' }));
$$('.plan').forEach(b => {
  b.onclick = () => {
    md((r.year + 1) + '_q1_reading_plan', [a.header, ...[...chosen].map(k => a.parts[k])].join('\n\n'));
    $('#notice').textContent = '已开始下载 ' + (r.year + 1) + ' Q1 拓荒微计划。';
  };
});
$('#brain').onclick = () => {
  md(r.year + '_second_brain', a.brain);
  $('#notice').textContent = '已开始下载 ' + r.year + ' 第二大脑 Markdown。';
};
if ($('#resume')) $('#resume').onclick = () => md(r.year + '_续读书签', r.recap.join('\n\n'));
async function copy(text, b) {
  const orig = b.innerHTML;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = el('textarea', document.body, text);
    try {
      t.select();
      if (!document.execCommand('copy')) {
        $('#notice').textContent = '当前环境不支持自动复制，请在弹出框或导出文件中复制。';
        return;
      }
    } finally {
      t.remove();
    }
  }
  if (b.id === 'twin') $('#notice').textContent = '已复制 ' + r.year + ' 认知分身 Prompt，去 WorkBuddy 粘贴即可对话！';
  else { b.textContent = '已复制 ✓'; setTimeout(() => (b.innerHTML = orig), 1800); }
}
$('#twin').onclick = () => copy(a.twin, $('#twin'));
$('#copy').onclick = () => copy($('textarea').value, $('#copy'));

/* ========== P10 东方画册级 1500×2000 分享海报 ========== */
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

function wrapLines(text, maxW, limit) {
  const rows = [];
  for (const para of String(text || '').split(/\r?\n/)) {
    let line = '';
    for (const ch of Array.from(para)) {
      if (ctx.measureText(line + ch).width > maxW && line) { rows.push(line); line = ''; }
      line += ch;
    }
    rows.push(line);
  }
  if (rows.length > limit) {
    rows.length = limit;
    const chars = Array.from(rows[limit - 1]);
    rows[limit - 1] = chars.slice(0, Math.max(0, chars.length - 1)).join('') + '…';
  }
  return rows;
}
function drawWash(x, y, rad, c1, c2) {
  const g = ctx.createRadialGradient(x, y, 20, x, y, rad);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1500, 2000);
}
function drawMountains(baseY) {
  ctx.save();
  ctx.fillStyle = 'rgba(91,141,184,0.14)';
  ctx.beginPath(); ctx.moveTo(60, baseY); ctx.quadraticCurveTo(420, baseY - 210, 820, baseY - 90); ctx.quadraticCurveTo(1160, baseY + 10, 1440, baseY - 140); ctx.lineTo(1440, 1940); ctx.lineTo(60, 1940); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(43,107,95,0.18)';
  ctx.beginPath(); ctx.moveTo(60, baseY + 40); ctx.quadraticCurveTo(500, baseY - 120, 940, baseY - 20); ctx.quadraticCurveTo(1240, baseY + 40, 1440, baseY - 70); ctx.lineTo(1440, 1940); ctx.lineTo(60, 1940); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawSeal(x, y, text) {
  ctx.save();
  ctx.strokeStyle = '#B74D3E'; ctx.fillStyle = 'rgba(183,77,62,0.08)'; ctx.lineWidth = 4;
  ctx.fillRect(x, y, 88, 88); ctx.strokeRect(x, y, 88, 88);
  ctx.fillStyle = '#B74D3E'; ctx.font = 'bold 32px "Songti SC",serif'; ctx.textAlign = 'center';
  ctx.fillText(text.slice(0, 2), x + 44, y + 38); ctx.fillText(text.slice(2, 4), x + 44, y + 74);
  ctx.restore();
}

function draw(i) {
  current = i; select($('#tabs'), i);
  const privacy = $('#poster-privacy');
  if (privacy) {
    privacy.textContent = i === 0
      ? '1500×2000 喜庆水彩画册海报 · 当前卡片不含私人原话与书单'
      : i === 1
        ? '隐私提示：此海报包含你的个人想法摘录，对外分享前请先确认内容'
        : '隐私提示：此海报包含你的未读完书单与进度，对外分享前请先确认内容';
  }
  const [title, ...body] = r.cards[i];
  const theme = document.documentElement.dataset.theme || 'watercolor';
  const dark = theme === 'starry';
  const mag = theme === 'magazine';
  ctx.clearRect(0, 0, 1500, 2000);

  const bg = ctx.createLinearGradient(0, 0, 1500, 2000);
  if (dark) {
    bg.addColorStop(0, '#10182B'); bg.addColorStop(0.55, '#131E34'); bg.addColorStop(1, '#191928');
  } else if (mag) {
    bg.addColorStop(0, '#F5F3EF'); bg.addColorStop(1, '#ECE9E2');
  } else {
    bg.addColorStop(0, '#FAF6EE'); bg.addColorStop(0.55, '#F2F7F4'); bg.addColorStop(1, '#F8EFE4');
  }
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1500, 2000);
  if (!mag) {
    drawWash(1240, 260, 700, dark ? 'rgba(90,140,210,0.22)' : 'rgba(176,216,204,0.52)', 'rgba(0,0,0,0)');
    drawWash(240, 1620, 680, dark ? 'rgba(228,193,120,0.18)' : 'rgba(240,208,166,0.48)', 'rgba(0,0,0,0)');
    drawMountains(1660);
  }

  const inkMain = dark ? '#FAF5E9' : '#1B2E29';
  const inkSub = dark ? 'rgba(243,239,230,0.68)' : '#7E8A85';
  const accent = dark ? '#E4C178' : mag ? '#A45D35' : '#2B6B5F';

  ctx.strokeStyle = dark ? 'rgba(228,193,120,0.42)' : 'rgba(184,130,68,0.38)'; ctx.lineWidth = 2.5; ctx.strokeRect(60, 60, 1380, 1880);

  ctx.textAlign = 'left'; ctx.fillStyle = accent; ctx.font = '600 38px system-ui,sans-serif';
  ctx.fillText('WORKBUDDY · 读书搭子', 136, 174);
  ctx.textAlign = 'right'; ctx.fillStyle = inkSub; ctx.font = '38px Georgia,serif';
  ctx.fillText(String(r.year) + ' READING POEM', 1364, 174);
  ctx.textAlign = 'left';

  ctx.fillStyle = inkMain; ctx.font = 'bold 116px "Songti SC",serif'; ctx.fillText(title, 136, 360);
  drawSeal(1272, 268, '岁末丰收');

  if (i === 0) {
    const rateNum = st.rate_num ?? 0;
    ctx.beginPath(); ctx.arc(750, 720, 210, 0, Math.PI * 2); ctx.strokeStyle = dark ? 'rgba(228,193,120,0.16)' : 'rgba(43,107,95,0.12)'; ctx.lineWidth = 34; ctx.stroke();
    ctx.beginPath(); ctx.arc(750, 720, 210, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(100, rateNum)) / 100);
    ctx.strokeStyle = accent; ctx.lineWidth = 34; ctx.lineCap = 'round'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = inkMain; ctx.font = 'bold 130px Georgia,serif'; ctx.fillText(r.rate, 750, 745);
    ctx.fillStyle = inkSub; ctx.font = '38px "Songti SC",serif'; ctx.fillText('年度深读浓度', 750, 816);

    const kpis = [['涉猎书目', (st.total_books ?? 0) + ' 本'], ['划线思考', (st.total_notes ?? 0) + ' 条'], ['思想领域', (st.domain_count ?? 0) + ' 个']];
    kpis.forEach(([lbl, val], idx) => {
      const kx = 320 + idx * 430;
      ctx.fillStyle = accent; ctx.font = 'bold 76px Georgia,serif'; ctx.fillText(val, kx, 1130);
      ctx.fillStyle = inkSub; ctx.font = '34px "Songti SC",serif'; ctx.fillText(lbl, kx, 1190);
    });
    ctx.fillStyle = inkMain; ctx.font = '50px "Songti SC",serif';
    wrapLines(body[2] || '', 1160, 2).forEach((row, j) => ctx.fillText(row, 750, 1360 + j * 76));
    ctx.textAlign = 'left';
  } else if (i === 1) {
    ctx.fillStyle = dark ? '#1C2C49' : mag ? '#242A27' : '#2B6B5F'; ctx.fillRect(240, 480, 1020, 1080);
    ctx.fillStyle = dark ? '#111C32' : '#1D4D44'; ctx.fillRect(240, 480, 86, 1080);
    ctx.fillStyle = '#FAF2DF'; ctx.fillRect(140, 770, 1220, 500);
    ctx.strokeStyle = 'rgba(184,130,68,0.45)'; ctx.lineWidth = 3; ctx.strokeRect(140, 770, 1220, 500);
    ctx.fillStyle = '#7A6242'; ctx.font = '34px "Songti SC",serif'; ctx.textAlign = 'center';
    ctx.fillText('如果 ' + r.year + ' 年的我写了一本书，腰封会印这句话', 750, 870);
    ctx.fillStyle = '#1F2E2A'; ctx.font = 'bold 70px "Songti SC",serif';
    wrapLines(body.join(' '), 1040, 3).forEach((row, j) => ctx.fillText(row, 750, 1004 + j * 98));
    ctx.textAlign = 'left';
  } else {
    ctx.textAlign = 'center';
    let top = 690;
    body.forEach((t, idx) => {
      const isLast = idx === body.length - 1;
      ctx.fillStyle = isLast ? '#B74D3E' : inkMain;
      ctx.font = (isLast ? 'italic 48px' : 'bold 58px') + ' "Songti SC",serif';
      wrapLines(t, 1020, isLast ? 3 : 1).forEach((row, j) => ctx.fillText(row, 750, top + j * 72));
      top += isLast ? 160 : 152;
    });
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = inkSub; ctx.font = '36px "Songti SC",serif';
  ctx.fillText('以统计见收获，以轨迹见变化' + (r.source.startsWith('演示版') ? ' · 演示版' : ''), 136, 1858);
  ctx.textAlign = 'right'; ctx.fillStyle = accent; ctx.font = 'bold 44px Georgia,serif';
  ctx.fillText('0' + (i + 1) + ' / 03', 1364, 1858); ctx.textAlign = 'left';
}

r.cards.forEach(([t], i) => button($('#tabs'), t, () => draw(i)));
draw(0);
$('#png').onclick = () => canvas.toBlob(blob => { if (blob) download(r.year + '_' + r.cards[current][0] + '.png', blob); }, 'image/png');
