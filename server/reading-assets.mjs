import {z} from 'zod';
import {dayKey} from './domain.mjs';
import {uniqueIds,selectRows,excerpt,invalid} from './cross-read.mjs';
import {effects} from './reading-actions.mjs';

const year=z.number().int().min(1000).max(9999);
const catalog=z.object({year,offset:z.number().int().min(0).default(0)}).strict();
const selection=z.object({year,ids:uniqueIds(500),actionIds:z.array(z.string().uuid()).max(100).default([]),
  quoteIds:uniqueIds(100,0).default([])}).strict();
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const norm=s=>s.trim().replace(/\s+/gu,' ');
const date=(p,row)=>dayKey(new Date(row.savedAt),p.settings.timeZone);
const quoteFor=(p,r)=>({id:r.id,title:r.title,date:date(p,r),excerpt:excerpt(r),
  source:r.source.kind==='manual'?'手工摘录':r.source.chapter||'划线',truncated:!!r.source.truncated});

export function quotes(p,op,input){
  if(op==='list'){
    const {offset}=z.object({offset:z.number().int().min(0).default(0)}).strict().parse(input);
    const all=p.favorites??[];
    return {total:all.length,items:selectRows(p,all.slice(offset,offset+20)).map(r=>({
      id:r.id,title:r.title,date:date(p,r)})),nextOffset:offset+20<all.length?offset+20:null};
  }
  const {ids}=z.object({ids:uniqueIds(20)}).strict().parse(input);
  const rows=selectRows(p,ids);
  const existing=new Set(p.favorites??[]);
  if(op==='show'){
    if(ids.some(id=>!existing.has(id)))invalid('请只选择收藏过的金句。');
    return {quotes:rows.map(r=>quoteFor(p,r))};
  }
  if(op==='add'){
    if(rows.some(r=>!excerpt(r)?.trim()))invalid('没有可核对的摘录，不能将批注当作原文。');
    ids.forEach(id=>existing.add(id));
    if(existing.size>1000)invalid('金句库已达 1000 条上限。');
  }else if(op==='remove')ids.forEach(id=>existing.delete(id));
  else invalid('请选择 list、show、add 或 remove。');
  p.favorites=[...existing];
  return {total:existing.size};
}

export function annual(p,op,input){
  const req=(op==='catalog'?catalog:selection).parse(input);
  const within=s=>s?.startsWith(req.year+'-');
  const records=p.bookmarkEntries.filter(r=>within(date(p,r))).sort((a,b)=>a.savedAt.localeCompare(b.savedAt));
  const actions=(p.actions??[]).filter(a=>within(a.start)||within(a.outcome?.date)||a.logs.some(l=>within(l.date)));
  if(op==='catalog'){
    const page=a=>a.slice(req.offset,req.offset+30);
    return {year:req.year,records:page(records).map(r=>({id:r.id,title:r.title,date:date(p,r),starred:p.favorites?.includes(r.id)??false})),
      actions:page(actions).map(a=>({id:a.id,sourceId:a.sourceId,start:a.start,end:a.end})),
      nextOffset:req.offset+30<Math.max(records.length,actions.length)?req.offset+30:null};
  }
  if(op!=='report')invalid('请选择 catalog 或 report。');
  const ids=new Set(req.ids);
  const rows=records.filter(r=>ids.has(r.id));
  const chosen=actions.filter(a=>req.actionIds.includes(a.id));
  if(rows.length!==ids.size||chosen.length!==req.actionIds.length)invalid('材料重复、缺失或不属于所选年份。');
  if(req.quoteIds.some(id=>!ids.has(id)||!p.favorites?.includes(id)))invalid('请选择本年度已选书签中的收藏金句。');

  const questions=new Map(),books=new Map(),bookCounts=new Map(),changes=[],byId=new Map(rows.map(r=>[r.id,r]));
  const monthly=Array.from({length:12},(_,i)=>({month:i+1,count:0,titles:new Set(),questions:new Set()}));
  const openLoops=new Map();

  for(const row of rows){
    const q=norm(row.question);
    const d=date(p,row);
    const m=Math.max(0,Math.min(11,Number(d.slice(5,7))-1));
    books.set(row.key,row.title);
    bookCounts.set(row.title,(bookCounts.get(row.title)??0)+1);
    monthly[m].count++;
    monthly[m].titles.add(row.title);
    if(q)monthly[m].questions.add(q);
    if(row.nextQuestion?.trim()){
      openLoops.set(row.key,{title:row.title,date:d,question:row.nextQuestion.trim(),judgment:row.judgment||''});
    }
    if(!questions.has(q))questions.set(q,{question:q,links:new Map(),count:0});
    const point=questions.get(q);
    point.links.set(row.key,row.title);
    point.count++;
    const parent=byId.get(row.parent);
    if(parent&&parent.key===row.key&&norm(parent.question)===q&&norm(parent.judgment)!==norm(row.judgment))
      changes.push({title:row.title,question:q,before:parent.judgment,after:row.judgment,date:d});
  }

  const map=[...questions.values()].sort((a,b)=>b.count-a.count).map(x=>({question:x.question,titles:[...x.links.values()],count:x.count}));
  const trials=chosen.map(a=>{
    const logs=a.logs.filter(l=>within(l.date));
    return {task:a.task,done:logs.filter(l=>l.done).length,missed:logs.filter(l=>!l.done).length,
      outcome:within(a.outcome?.date)?a.outcome:null};
  });
  const highlights=req.quoteIds.map(id=>quoteFor(p,byId.get(id)));
  const next=map.find(x=>x.titles.length>1)??map[0];
  const suggestion='围绕“'+next.question+'”，'+(next.titles.length>1?'从这几本书中各找一条反例，再比较判断。':'找一本持不同观点的书，试着反驳原来的判断。');

  // 认知深度分层（仅统计所选书签）
  const deepBooks=[...bookCounts.entries()].filter(([,c])=>c>=2).sort((a,b)=>b[1]-a[1]).map(([t,c])=>({title:t,count:c}));
  const lightBooks=[...bookCounts.entries()].filter(([,c])=>c<2).map(([t,c])=>({title:t,count:c}));
  const focusRatio=books.size?Math.round((deepBooks.length/books.size)*100):0;
  const concentration=rows.length&&map.length?Math.round((map[0].count/rows.length)*100):0;
  const bandQuote=(highlights[0]?.excerpt)||rows[rows.length-1]?.judgment||next.question;
  const peakMonth=[...monthly].sort((a,b)=>b.count-a.count)[0];

  return {
    year:req.year,
    bookTitles:[...books.values()],
    count:rows.length,
    map,
    changes,
    highlights,
    trials,
    suggestion,
    insights:{
      focusRatio,
      concentration,
      deepBooks,
      lightBooks,
      openLoops:[...openLoops.values()].slice(-6).reverse(),
      monthly:monthly.map(x=>({month:x.month,count:x.count,titles:[...x.titles],topQuestion:[...x.questions][0]||''})),
      peakMonth:peakMonth?.count?peakMonth.month:null,
      bandQuote
    }
  };
}

function buildMonthlySvg(monthly){
  const max=Math.max(1,...monthly.map(m=>m.count));
  const pts=monthly.map((m,i)=>{
    const x=34+i*30;
    const h=Math.round((m.count/max)*112);
    return {x,y:146-h,h,m};
  });
  const areaTop=pts.map((p,i)=>(i===0?`M ${p.x} ${p.y}`:`L ${p.x} ${p.y}`)).join(' ');
  const area=`${areaTop} L ${pts[pts.length-1].x} 146 L ${pts[0].x} 146 Z`;
  const bars=pts.map(p=>{
    const active=p.m.count>0;
    return `<line x1="${p.x}" y1="26" x2="${p.x}" y2="146" stroke="rgba(255,255,255,0.06)" stroke-dasharray="3 4"/>`
      +(active?`<circle cx="${p.x}" cy="${p.y}" r="9" fill="rgba(240,201,122,0.22)"/><circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#f0c97a" stroke="#0c1724" stroke-width="1.5"/>`:'')
      +`<text x="${p.x}" y="168" fill="rgba(248,245,239,0.68)" font-size="11" text-anchor="middle">${p.m.month}月</text>`;
  }).join('');
  return `<svg viewBox="0 0 400 182" aria-label="1至12月思考潮汐图">
<defs><linearGradient id="tide" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#34d399" stop-opacity="0.72"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0.06"/></linearGradient></defs>
<path d="${area}" fill="url(#tide)"/><path d="${areaTop}" fill="none" stroke="#34d399" stroke-width="2.5" stroke-linejoin="round"/>${bars}</svg>`;
}

export function annualHtml(data){
  const {year,bookTitles,count,map,changes,highlights,trials,suggestion,insights={}}=data;
  const focusRatio=insights.focusRatio??0;
  const concentration=insights.concentration??0;
  const deepBooks=insights.deepBooks??[];
  const lightBooks=insights.lightBooks??[];
  const openLoops=insights.openLoops??[];
  const monthly=insights.monthly??Array.from({length:12},(_,i)=>({month:i+1,count:0,titles:[],topQuestion:''}));
  const peakMonth=insights.peakMonth??null;
  const bandQuote=insights.bandQuote||highlights[0]?.excerpt||map[0]?.question||'这一年，我在追问什么？';

  const pills=names=>names.map(t=>`<span class="pill">${esc(t)}</span>`).join('');
  const totalSlides=10;
  const segs=idx=>Array.from({length:totalSlides},(_,j)=>`<a class="seg${j<idx?' done':j===idx?' active':''}" href="#p${j}" aria-label="第${j+1}页"></a>`).join('');

  const slide=(idx,theme,act,num,title,body,isLast=false)=>{
    const nextHref=isLast?'#p0':`#p${idx+1}`;
    const nextText=isLast?'重温封面 ↺':'下滑 / 点击下一页 ↓';
    const pageNo=String(idx+1).padStart(2,'0')+' / '+String(totalSlides).padStart(2,'0');
    return `<section class="slide ${theme}" id="p${idx}">
<div class="story-bar"><div class="story-segs">${segs(idx)}</div><div class="story-top"><span><b>读书搭子</b> · ${year} 年度认知年鉴</span><span class="story-page">${pageNo}</span></div></div>
<div class="slide-body">${act?`<div class="act-tag">${act}</div>`:''}${num?`<h2><i>${num}</i>${esc(title)}</h2>`:''}${body}</div>
<div class="swipe-hint"><a class="next-pill" href="${nextHref}">${nextText}</a></div>
</section>`;
  };

  // P0 封面
  const p0=`<section class="slide t-cover" id="p0">
<div class="story-bar"><div class="story-segs">${segs(0)}</div><div class="story-top"><span><b>读书搭子</b> · WorkBuddy</span><span class="story-page">01 / ${totalSlides}</span></div></div>
<div class="cover-wrap">
<div class="kicker">WORKBUDDY · 读书搭子 · ${year}</div>
<h1>这一年，<br>我在追问什么<span>？</span></h1>
<p class="cover-sub">不数时长，只看你这一年被什么重塑了。</p>
<div class="card card-gold"><p class="lead">${bookTitles.length} 本书留下了 ${count} 条思考记录，串起 ${map.length} 个核心问题。</p><div class="pill-wrap" style="margin-top:8px">${pills(bookTitles.slice(0,8))}</div></div>
<div class="cover-acts">
<a href="#p1"><span>第一幕</span><b>向内挤水分</b></a>
<a href="#p3"><span>第二幕</span><b>向后看演化</b></a>
<a href="#p6"><span>第三幕</span><b>向外照盲区</b></a>
<a href="#p9"><span>终章</span><b>反凡尔赛分享</b></a>
</div>
<a class="start-btn" href="#p1">开启 ${year} 年度认知年鉴 ↓</a>
</div>
</section>`;

  // P1 01 思考脱水报告
  const deepW=Math.max(12,focusRatio);
  const lightW=Math.max(12,100-focusRatio);
  const p1=slide(1,'t-1','第一幕 · 向内挤水分','01','思考脱水报告',`
<div class="card card-gold">
<div class="metric-big"><span class="muted">深度聚焦书目占比</span><span class="metric-num">${focusRatio}%</span></div>
<p class="lead">所选 ${bookTitles.length} 本书中，有 ${deepBooks.length} 本让你停下来留下了 2 条以上思考记录。</p>
<div class="energy-bar"><div style="flex:${deepW};background:linear-gradient(90deg,#34d399,#f0c97a)"></div><div style="flex:${lightW};background:rgba(255,255,255,.22)"></div></div>
</div>
<div class="card"><h3>深度聚焦 · ${deepBooks.length} 本</h3><div class="pill-wrap">${deepBooks.length?deepBooks.map(b=>`<span class="pill pill-gold">${esc(b.title)} · ${b.count}条</span>`).join(''):'<p class="muted">每本书目前留下 1 条起点记录。</p>'}</div></div>
<div class="card"><h3>轻度停留 · ${lightBooks.length} 本</h3><div class="pill-wrap">${lightBooks.length?lightBooks.map(b=>`<span class="pill">${esc(b.title)}</span>`).join(''):'<p class="muted">所选书目全部进入了深度反复思考。</p>'}</div></div>`);

  // P2 02 待续书签展柜
  const p2=slide(2,'t-2','第一幕 · 向内挤水分','02','待续书签展柜',openLoops.length?`
<p class="muted">左右滑动展柜，重温那些你在合上书时留给未来的问题。</p>
<div class="museum-rail">${openLoops.map(x=>`<article class="exhibit"><div class="exhibit-top"><b>待续问题</b><strong>${esc(x.date.slice(5))}</strong></div><h3>《${esc(x.title)}》</h3><p class="q-line">“${esc(x.question)}”</p>${x.judgment?`<p class="muted">当时判断：${esc(x.judgment)}</p>`:''}</article>`).join('')}</div>
<details class="recap-box"><summary>3 分钟前情提要 · 从最近一条接上</summary><div class="recap-inner"><p><strong>《${esc(openLoops[0].title)}》</strong>（${esc(openLoops[0].date)}）</p><p>第一分钟：重读你留下的问题——“${esc(openLoops[0].question)}”</p><p>第二分钟：核对你当时的判断——${esc(openLoops[0].judgment||'先回到那一页原文')}</p><p>第三分钟：回到对话对读书搭子说“接着聊上次那本书”，继续推演。</p></div></details>`:`<div class="card"><p class="lead">本次所选记录里暂无未完待续的问题，随时贴一句新摘录开启下一段共读。</p></div>`);

  // P3 03 思考潮汐河流图
  const activeMonths=monthly.filter(m=>m.count>0);
  const p3=slide(3,'t-3','第二幕 · 向后看演化','03','月度思考潮汐图',`
<p class="muted">按所选书签记录日期绘制 1–12 月思考密度曲线，一眼看见你的年度节奏。</p>
<div class="viz-box">${buildMonthlySvg(monthly)}</div>
<div class="card card-gold"><h3>${peakMonth?`思考最高峰 · ${peakMonth} 月`:'全年节奏平缓'}</h3><p class="muted">${activeMonths.length?`全年在 ${activeMonths.length} 个月份留下了思考足迹，最活跃月份聚焦在 ${activeMonths.find(m=>m.month===peakMonth)?.titles.map(t=>'《'+esc(t)+'》').join('、')||''}。`:'所选记录集中在单一时间点。'}</p></div>
<div class="mini-grid">${activeMonths.slice(-4).map(m=>`<div class="mini-item"><b>${m.month} 月 · ${m.count} 条</b>　${m.titles.map(t=>'《'+esc(t)+'》').join(' ')}${m.topQuestion?`<div class="muted">追问：${esc(m.topQuestion)}</div>`:''}</div>`).join('')}</div>`);

  // P4 04 问题地图（精神圆桌）
  const topMap=map.slice(0,6).map((x,i)=>`<article class="debate-entry"><b>0${i+1} · ${x.count} 条记录</b><h3>${esc(x.question)}</h3><div class="pill-wrap">${pills(x.titles)}</div></article>`).join('');
  const restMap=map.slice(6).map(x=>`<div class="mini-item">${esc(x.question)} · ${x.titles.map(t=>esc(t)).join(' / ')}</div>`).join('');
  const p4=slide(4,'t-4','第二幕 · 向后看演化','04','问题地图 · 精神圆桌',`
<p class="muted">按出现次数排序的核心命题。当同一个问题串起多本书，你的跨书圆桌就开始了。</p>
<div class="debate-list">${topMap||'<div class="card"><p class="muted">暂无可汇总的问题。</p></div>'}</div>
${restMap?`<details class="recap-box"><summary>查看其余 ${map.length-6} 个问题</summary><div class="recap-inner">${restMap}</div></details>`:''}`);

  // P5 05 判断的前后对照 & 年度个人腰封
  const changeCards=changes.slice(-4).reverse().map(x=>`<article class="card"><div class="exhibit-top"><b>${esc(x.title)}</b><span class="muted">${esc(x.date)}</span></div><p class="muted">${esc(x.question)}</p><div class="diff-box"><p><span>起初</span>${esc(x.before)}</p><p><span>后来</span>${esc(x.after)}</p></div></article>`).join('');
  const p5=slide(5,'t-5','第二幕 · 向后看演化','05','判断演变与个人腰封',`
<div class="book-stage"><div class="book"><div class="book-top">${year} · 年度个人腰封</div><blockquote>${esc(bandQuote)}</blockquote><div class="book-foot">读书搭子 · 私人文集</div></div></div>
<p class="muted">只比较同书同题的相邻版本，文字不同不一定代表观点转变。</p>
${changeCards||'<div class="card"><p class="muted">本次选材暂无可对照的前后判断，多记几次想法就能看见思维的转向。</p></div>'}`);

  // P6 06 我选的金句 & 知识的负空间
  const quoteCards=highlights.slice(0,3).map(h=>`<article class="card card-gold"><blockquote class="inline-q">“${esc(h.excerpt)}”</blockquote><p class="muted">${esc(h.title)} · ${esc(h.source)} · ${esc(h.date)}${h.truncated?' · 节选':''}</p></article>`).join('');
  const p6=slide(6,'t-6','第三幕 · 向外照盲区','06','收藏金句与认知负空间',`
${quoteCards||'<div class="card"><p class="muted">这次没有选取金句，下次可先用 quotes add 收藏击中你的原句。</p></div>'}
<div class="fog-map"><div class="fog-land">已点亮命题<br>${esc(map.slice(0,3).map(x=>x.question).join(' / ')||'从这里出发')}</div>
<div class="fog-pill">寻找反例视角</div><div class="fog-pill">跨学科对照</div><div class="fog-pill">回溯经典年代</div><div class="fog-pill">真实世界验证</div></div>
<div class="card"><p class="muted">议题集中度提示：第一命题占本次选材的 <b>${concentration}%</b>。越是聚焦的思考，越值得主动引入一片“反方迷雾”来保持弹性。</p></div>`);

  // P7 07 付诸行动 & 下一年拓荒建议
  const trialCards=trials.map(t=>`<article class="card"><h3>${esc(t.task)}</h3><p class="muted">本年已做 <b>${t.done}</b> 天，明确没做 <b>${t.missed}</b> 天。</p>${t.outcome?`<p class="muted">我的自评 · ${effects[t.outcome.effect]}：${esc(t.outcome.reflection)}</p>`:'<p class="muted">尚无本年自评。</p>'}</article>`).join('');
  const p7=slide(7,'t-7','第三幕 · 向外照盲区','07','付诸行动与下一年建议',`
<div class="card card-gold"><h3>下一年的拓荒建议</h3><p class="lead">${esc(suggestion)}</p></div>
<div class="step-cards">
<div class="step-card"><b>STEP 01 · 无痛敲门砖</b><p>挑一本篇幅轻巧、与你今年核心问题立场相反的小书，周末推开新门。</p></div>
<div class="step-card"><b>STEP 02 · 跨书对照</b><p>回到对话使用“跨书思考”，把两本不同书的书签放上同一张圆桌。</p></div>
<div class="step-card"><b>STEP 03 · 试行一周</b><p>把最打动你的一条想法转成 7 天阅读实践，用真实生活验证书里的判断。</p></div>
</div>
${trialCards||'<div class="card"><p class="muted">未选取实践记录。</p></div>'}`);

  // P8 08 行动资产与本机沉淀
  const p8=slide(8,'t-8','终章 · 从看过到拥有','08','带回 WorkBuddy 继续追问',`
<p class="lead">年度报告的终点不是关掉页面，而是让这些选定的思考成为新一年的起点。</p>
<div class="card"><h3>推荐追问词（复制发给读书搭子）</h3>
<div class="mini-grid">
<div class="mini-item">“围绕「${esc(map[0]?.question||'我今年最关心的问题')}」，帮我找一个反例和一本唱反调的书。”</div>
<div class="mini-item">“把今年《${esc(bookTitles[0]||'我读过的书')}》的共读书签整理成一篇带出处的书评。”</div>
<div class="mini-item">“按我今年的阅读节奏，帮我制定一个 ${year+1} 年第一季度的轻松阅读计划。”</div>
</div></div>
<div class="card"><p class="muted">本机私有快照 · 零网络请求 · 仅统计本次明确选定的书签、金句与实践，不代表全年读完的书目，也不会向外发送任何私人笔记。</p></div>`);

  // P9 09 反凡尔赛杂志分享卡（纯 CSS 3:4 海报）
  const p9=slide(9,'t-9','终章 · 反凡尔赛分享','09','杂志分享卡（截屏即发）',`
<p class="muted">专为手机竖屏优化的 3:4 杂志海报卡片，直接截屏即可分享至朋友圈或小红书（分享前请确认私人内容）。</p>
<div class="poster-card">
<div class="poster-head"><span>WORKBUDDY · 读书搭子</span><span>${year} ANNUAL</span></div>
<div class="poster-title">年度认知体检单</div>
<div class="poster-metrics">
<div><small>所选书目</small><strong>${bookTitles.length} 本</strong></div>
<div><small>思考记录</small><strong>${count} 条</strong></div>
<div><small>深度聚焦</small><strong>${focusRatio}%</strong></div>
</div>
<div class="poster-band"><small>如果 ${year} 年的我写了一本书</small><p>“${esc(bandQuote)}”</p></div>
<div class="poster-foot"><span>不数时长，只看被什么重塑</span><span>${year}</span></div>
</div>`,true);

  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<title>${year} · 我的年度认知年鉴</title><style>
*{box-sizing:border-box}
:root{--ink:#f8f5ef;--soft:rgba(248,245,239,.8);--mute:rgba(248,245,239,.58);--gold:#f0c97a;--emerald:#34d399;--coral:#fb7185;--glass:rgba(255,255,255,.08);--border:rgba(255,255,255,.16);--serif:"Songti SC","STSong","Noto Serif CJK SC",serif;--sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:radial-gradient(circle at 20% 20%,#143532 0%,#0b1319 55%,#07090d 100%);color:var(--ink);font:15px/1.65 var(--sans);-webkit-font-smoothing:antialiased}
.stage{width:100%;height:100dvh;display:flex;align-items:center;justify-content:center}
.phone{position:relative;width:100%;height:100dvh;overflow:hidden;background:#0c1418}
@media(min-width:680px){.phone{width:min(430px,92vw);height:min(856px,92dvh);border-radius:36px;border:1px solid rgba(255,255,255,.18);box-shadow:0 32px 90px rgba(0,0,0,.68),0 0 0 8px rgba(255,255,255,.04)}}
.deck{width:100%;height:100%;overflow-y:auto;overflow-x:hidden;scroll-snap-type:y mandatory;scroll-behavior:smooth;scrollbar-width:none}
.deck::-webkit-scrollbar{display:none}
.slide{position:relative;isolation:isolate;width:100%;height:100%;min-height:100%;scroll-snap-align:start;scroll-snap-stop:always;padding:56px 20px 58px;display:flex;flex-direction:column;overflow:hidden}
.slide::before,.slide::after{content:"";position:absolute;border-radius:50%;filter:blur(70px);z-index:-1;pointer-events:none;opacity:.58}
.slide::before{width:300px;height:300px;top:-80px;right:-90px}.slide::after{width:260px;height:260px;bottom:-80px;left:-80px}
.t-cover{background:linear-gradient(155deg,#0d2524 0%,#0b141a 52%,#1b1322 100%)}.t-cover::before{background:#10b981}.t-cover::after{background:#f59e0b}
.t-1{background:linear-gradient(160deg,#1a1712 0%,#121c1d 55%,#0e1217 100%)}.t-1::before{background:#f59e0b}.t-1::after{background:#14b8a6}
.t-2{background:linear-gradient(160deg,#251314 0%,#161218 55%,#0f131a 100%)}.t-2::before{background:#fb7185}.t-2::after{background:#f59e0b}
.t-3{background:linear-gradient(160deg,#0c2224 0%,#0d1623 55%,#12121f 100%)}.t-3::before{background:#2dd4bf}.t-3::after{background:#38bdf8}
.t-4{background:linear-gradient(160deg,#1f132a 0%,#151221 55%,#111820 100%)}.t-4::before{background:#c084fc}.t-4::after{background:#fb7185}
.t-5{background:linear-gradient(160deg,#0e241f 0%,#13181e 55%,#211618 100%)}.t-5::before{background:#34d399}.t-5::after{background:#f0c97a}
.t-6{background:linear-gradient(160deg,#0c1324 0%,#111428 55%,#1b1224 100%)}.t-6::before{background:#38bdf8}.t-6::after{background:#a855f7}
.t-7{background:linear-gradient(160deg,#231710 0%,#111e1d 55%,#0e141b 100%)}.t-7::before{background:#fb923c}.t-7::after{background:#2dd4bf}
.t-8{background:linear-gradient(160deg,#131d1f 0%,#181523 55%,#1c1612 100%)}.t-8::before{background:#f0c97a}.t-8::after{background:#34d399}
.t-9{background:linear-gradient(160deg,#161321 0%,#0f1a1f 55%,#1f1512 100%)}.t-9::before{background:#f472b6}.t-9::after{background:#f0c97a}
.story-bar{position:absolute;top:0;left:0;right:0;padding:13px 16px 8px;background:linear-gradient(180deg,rgba(6,10,14,.65),transparent)}
.story-segs{display:flex;gap:4px;margin-bottom:8px}
.seg{flex:1;height:3px;border-radius:99px;background:rgba(255,255,255,.22);display:block}
.seg.done,.seg.active{background:linear-gradient(90deg,var(--gold),#fff3d1)}
.seg.active{box-shadow:0 0 8px rgba(240,201,122,.8)}
.story-top{display:flex;justify-content:space-between;font-size:11.5px;color:var(--soft);letter-spacing:.06em}
.story-top b,.story-page{color:var(--gold)}
.slide-body{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:11px;padding-bottom:14px;scrollbar-width:none}
.slide-body::-webkit-scrollbar{display:none}
.cover-wrap{flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px}
.kicker{display:inline-block;width:fit-content;padding:4px 12px;border-radius:99px;font-size:11.5px;letter-spacing:.12em;background:rgba(240,201,122,.14);border:1px solid rgba(240,201,122,.36);color:var(--gold)}
h1{margin:0;font-family:var(--serif);font-size:40px;line-height:1.2;background:linear-gradient(135deg,#fffdf8 10%,#f5d999 60%,#f4a261 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
h1 span{-webkit-text-fill-color:var(--coral)}
.cover-sub{margin:0;font-family:var(--serif);font-size:17px;color:var(--soft)}
.cover-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cover-acts a{display:flex;justify-content:space-between;align-items:center;padding:9px 11px;border-radius:12px;background:var(--glass);border:1px solid var(--border);color:var(--ink);text-decoration:none;font-size:12px}
.cover-acts b{color:var(--gold);font-family:var(--serif)}
.start-btn{display:block;text-align:center;text-decoration:none;padding:13px 16px;border-radius:99px;background:linear-gradient(135deg,#f0c97a,#e09f4c);color:#1a1309;font-weight:700;font-size:14.5px;letter-spacing:.08em}
.act-tag{font-size:11px;letter-spacing:.14em;color:var(--gold)}
h2{margin:0 0 2px;font-family:var(--serif);font-size:24px;line-height:1.25;display:flex;align-items:baseline;gap:8px;color:#fffdf8}
h2 i{font-style:italic;font-family:Georgia,serif;font-size:20px;color:var(--gold)}
h3{margin:0 0 4px;font-family:var(--serif);font-size:15.5px;color:#fff5e0}
.lead{margin:0;font-family:var(--serif);font-size:15.5px;color:var(--soft)}
.muted{margin:0;font-size:12.5px;color:var(--mute);line-height:1.6}
.card{padding:13px 14px;border-radius:16px;background:var(--glass);border:1px solid var(--border)}
.card-gold{background:linear-gradient(135deg,rgba(240,201,122,.16),rgba(255,255,255,.05));border-color:rgba(240,201,122,.34)}
.metric-big{display:flex;justify-content:space-between;align-items:baseline}
.metric-num{font-family:Georgia,serif;font-size:44px;font-weight:700;line-height:1;color:var(--gold)}
.energy-bar{height:12px;border-radius:99px;display:flex;gap:3px;overflow:hidden;background:rgba(255,255,255,.08);padding:2px;margin-top:10px}
.energy-bar>div{border-radius:99px}
.pill-wrap{display:flex;flex-wrap:wrap;gap:6px}
.pill{display:inline-block;padding:4px 10px;border-radius:99px;font-size:12px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.14);color:var(--soft)}
.pill-gold{background:rgba(240,201,122,.16);border-color:rgba(240,201,122,.38);color:#fff2cc}
.museum-rail{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 6px;scroll-snap-type:x mandatory;scrollbar-width:none}
.museum-rail::-webkit-scrollbar{display:none}
.exhibit{flex:0 0 218px;scroll-snap-align:start;padding:13px;border-radius:16px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16);display:flex;flex-direction:column;gap:6px}
.exhibit-top{display:flex;justify-content:space-between;align-items:center;gap:6px}
.exhibit b{font-size:11px;padding:2px 8px;border-radius:99px;background:rgba(251,113,133,.22);color:#fda4af}
.exhibit strong{font-family:Georgia,serif;font-size:13px;color:var(--gold)}
.q-line{margin:0;font-size:13px;color:#fff2cc;font-family:var(--serif)}
details.recap-box{border-radius:15px;background:rgba(240,201,122,.12);border:1px solid rgba(240,201,122,.32);padding:11px 13px}
details.recap-box summary{cursor:pointer;font-family:var(--serif);font-size:14.5px;color:var(--gold);font-weight:600}
.recap-inner{margin-top:8px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--soft)}
.recap-inner p{margin:0}
.viz-box{padding:8px 6px 4px;border-radius:16px;background:rgba(5,10,16,.38);border:1px solid rgba(255,255,255,.12)}
svg{width:100%;display:block}
.mini-grid,.debate-list,.step-cards{display:flex;flex-direction:column;gap:8px}
.mini-item,.step-card{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);font-size:12.5px;color:var(--soft)}
.step-card b{display:block;font-size:11px;color:var(--gold);margin-bottom:3px}
.step-card p{margin:0}
.debate-entry{padding:11px 13px;border-radius:14px;background:rgba(255,255,255,.08);border-left:3px solid var(--gold);display:flex;flex-direction:column;gap:6px}
.debate-entry b{font-size:11px;color:var(--gold)}
.book-stage{display:flex;justify-content:center;padding:4px 0}
.book{width:min(82%,268px);padding:22px 0 16px;text-align:center;color:#f5efe2;background:linear-gradient(145deg,#1d4d44,#0d2622);border-radius:4px 12px 12px 4px;border-left:9px solid #091d1a;box-shadow:5px 4px 0 #e6d8b9,9px 7px 0 #1b3d37,0 18px 36px rgba(0,0,0,.5);transform:perspective(760px) rotateY(-10deg)}
.book-top{font-size:11px;letter-spacing:.14em;color:var(--gold)}
.book blockquote{margin:14px 0 12px;padding:14px 12px;font-family:var(--serif);font-size:16px;font-weight:700;color:#1f1912;background:linear-gradient(135deg,#f6e2b3,#e4be74)}
.book-foot{font-size:11px;letter-spacing:.16em;color:rgba(248,245,239,.72)}
.diff-box{margin-top:6px;display:flex;flex-direction:column;gap:5px;font-size:12.5px}
.diff-box p{margin:0;color:var(--soft)}.diff-box span{display:inline-block;padding:1px 7px;margin-right:6px;border-radius:6px;background:rgba(240,201,122,.2);color:var(--gold);font-size:11px}
.inline-q{margin:0 0 6px;padding-left:12px;border-left:3px solid var(--gold);font-family:var(--serif);font-size:15.5px;color:#fff8e8}
.fog-map{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:10px;border-radius:16px;background:radial-gradient(circle,rgba(56,189,248,.16),rgba(10,16,30,.5));border:1px solid rgba(148,163,184,.24)}
.fog-land{grid-column:1/3;padding:14px 10px;border-radius:18px;text-align:center;font-family:var(--serif);font-size:13px;color:#ecfdf5;background:linear-gradient(135deg,rgba(16,185,129,.3),rgba(56,189,248,.2));border:1px solid rgba(52,211,153,.5)}
.fog-pill{padding:8px;border-radius:12px;text-align:center;font-size:12px;color:#cbd5e1;background:rgba(148,163,184,.12);border:1px dashed rgba(203,213,225,.34)}
.poster-card{aspect-ratio:3/4;width:min(100%,310px);margin:0 auto;padding:18px;border-radius:18px;background:linear-gradient(150deg,#0f2625 0%,#141a26 55%,#211613 100%);border:1px solid rgba(240,201,122,.5);box-shadow:0 20px 44px rgba(0,0,0,.55);display:flex;flex-direction:column;justify-content:space-between}
.poster-head,.poster-foot{display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.1em;color:var(--gold)}
.poster-title{font-family:var(--serif);font-size:26px;font-weight:700;color:#fffdf8}
.poster-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.poster-metrics div{padding:10px 6px;border-radius:12px;background:rgba(255,255,255,.07);text-align:center;border:1px solid rgba(240,201,122,.2)}
.poster-metrics small{display:block;font-size:10.5px;color:var(--mute)}.poster-metrics strong{font-family:Georgia,serif;font-size:18px;color:var(--gold)}
.poster-band{padding:14px 12px;border-radius:12px;background:linear-gradient(135deg,#f6e2b3,#dfa958);color:#22180e}
.poster-band small{font-size:10.5px;opacity:.78;display:block;margin-bottom:4px}.poster-band p{margin:0;font-family:var(--serif);font-size:15px;font-weight:700;line-height:1.5}
.swipe-hint{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center}
.next-pill{text-decoration:none;padding:5px 14px;border-radius:99px;font-size:11.5px;letter-spacing:.08em;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);color:var(--soft)}
p,div,blockquote,span{overflow-wrap:anywhere}
@media print{html,body,.stage,.phone,.deck{height:auto;overflow:visible;background:#fff;color:#111}.slide{height:auto;min-height:0;page-break-after:always;color:#111}.story-bar,.swipe-hint{display:none}}
</style><div class="stage"><div class="phone"><main class="deck">${p0}${p1}${p2}${p3}${p4}${p5}${p6}${p7}${p8}${p9}</main></div></div></html>`;
}
