import {effects} from './reading-actions.mjs';
import {escapeText as esc,seascape,cardImage,cardLines} from './annual-card.mjs';

const book=title=>`《${esc(title)}》`;
const books=titles=>titles.map(book).join('、');
const day=d=>`${Number(d.slice(5,7))} 月 ${Number(d.slice(8))} 日`;
const elapsed=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
const fold=(title,body)=>`<details><summary>${title}</summary>${body}</details>`;
const aside=(label,body)=>`<article><small>${label}</small><p>${esc(body)}</p></article>`;

// Prefer a verified revision pair, then the same question across books, then
// repeat occurrences. A one-off is simply a dated bookmark, not a trend.
function lead({map,changes,entries}){
  const changed=new Set(changes.map(c=>c.question));
  const topic=map.find(t=>changed.has(t.question))??map.find(t=>t.titles.length>1)??
    map.find(t=>t.count>1)??map.find(t=>t.question===entries.at(-1).question);
  const rows=entries.filter(r=>r.question===topic.question);
  const pair=changes.findLast(c=>c.question===topic.question);
  const first=pair?{date:pair.beforeDate,title:pair.title,judgment:pair.before}:rows[0];
  const last=pair?{date:pair.date,title:pair.title,judgment:pair.after}:rows.at(-1);
  const gap=elapsed(first.date,last.date);
  const caption=topic.titles.length>1?`我把同一个问题带进了 ${topic.titles.length} 本书。`:
    topic.count>1?`在这本书里，我问了它 ${topic.count} 次。`:`${day(first.date)}，我在书里停了一下。`;
  const heading=rows.length===1?'那天，我这样写。':gap>0?`隔了 ${gap} 天，<br>我又问了一遍。`:'同一天，<br>写下的两笔。';
  return {topic,first,last,caption,heading,pair};
}

function cover(year,{topic,caption}){
  const long=Array.from(topic.question).length>36;
  return `<header id="top" class="cover">
    <div class="mast"><span><b>${year}</b>　年度阅读报告</span><span>读书搭子</span></div>
    <div class="headline"><p>${caption}</p><h1${long?' class="long"':''}>${esc(topic.question).replace(/([，；：])/gu,'$1<wbr>')}</h1></div>
    ${seascape()}
    <nav><a href="#memory">翻开手记 ↓</a><a href="#send">给朋友出一题 ↓</a></nav>
  </header>`;
}

function memory({topic,heading,first,last,pair}){
  const note=(row,label)=>aside(`${label}　/　${day(row.date)}　${book(row.title)}`,row.judgment);
  return `<section class="memory" id="memory">
    <small class="rubric">年度一问　/　私人手记</small>
    <h2>${heading}</h2>
    ${note(first,topic.count>1?'前一笔':'我的想法')}
    ${topic.count>1?`<details class="second"><summary><span>猜猜我后来写了什么？</span><span>收起后一笔</span></summary>${note(last,'后一笔')}</details>`:''}
    ${topic.titles.length>1?`<p class="source">这个问题出现过的书：${books(topic.titles)}</p>`:''}
    ${pair?'<p class="source">两条相连的讨论记录，记录了你当时的想法。再读一遍，你会改掉哪个词？</p>':''}
    <a class="continue" href="#shelf">翻到这一年的讨论记录 ↓</a>
  </section>`;
}

function shelf({year,count,bookTitles,map,entries,highlights,trials,changes,insights,suggestion},story){
  const active=insights.monthly.filter(m=>m.count);
  const other=changes.filter(c=>c!==story.pair).reverse();
  const months=active.map(m=>fold(`${m.month} 月 · ${m.count} 条`,entries.filter(r=>Number(r.date.slice(5,7))===m.month)
    .map(r=>aside(`${day(r.date)}　${book(r.title)}<br>${esc(r.question)}`,r.judgment)).join(''))).join('');
  const section=(title,items,render)=>items.length?fold(`${title}　${items.length}`,items.map(render).join('')):'';
  const next=insights.openLoops[0];
  return `<section class="shelf" id="shelf">
    <div class="archive">
      <small class="rubric">${year}　/　讨论记录索引</small>
      <h2>${count} 条讨论记录里，<br>有 ${map.length} 个问题。</h2>
      <p class="source">只收录这次选的 ${bookTitles.length} 本书，按讨论记录日期排列。书目不代表读完的数量。</p>
      ${fold(`按月份翻阅　${active.length}`,months)}
      ${section('问题与书目',map,t=>aside(`${t.count} 条　/　${books(t.titles)}`,t.question))}
      ${section('其他前后对照',other,c=>`<article><small>${book(c.title)} · ${esc(c.question)}</small><p>${day(c.beforeDate)}　${esc(c.before)}</p><p>${day(c.date)}　${esc(c.after)}</p></article>`)}
      ${section('我选的摘录',highlights,h=>aside(`${book(h.title)} · ${esc(h.source)} · ${day(h.date)}${h.truncated?' · 节选':''}`,h.excerpt))}
      ${section('从书里带到生活里',trials,t=>`<article><small>做了 ${t.done} 天 · 明确没做 ${t.missed} 天</small><p>${esc(t.task)}</p>${t.outcome?`<p>我的自评 · ${esc(effects[t.outcome.effect]||'未标注')}：${esc(t.outcome.reflection)}</p>`:''}</article>`)}
    </div>
    <div class="next">
      <small class="rubric">写给 ${year+1}　/　留一页空白</small>
      <h2>${next?esc(next.question):'明年，换个角度再读一次？'}</h2>
      ${next?`<p class="source">${day(next.date)}　${book(next.title)} · 讨论记录里的下一问</p>`:''}
      ${insights.openLoops.length>1?section('其他待续问题',insights.openLoops.slice(1),x=>aside(`${day(x.date)}　${book(x.title)}`,x.question)):''}
      ${fold('读书搭子建议',`<p>${esc(suggestion)}</p>`)}
    </div>
  </section>`;
}

function invitation({year,map},story,render){
  // Use only complete questions that fit the print; never cut off a qualifier.
  const options=[{label:'不带原文',kicker:'年度一问',lines:['哪一本书，','最像你认识的我？'],caption:'给我回个书名吧，我会去翻翻。'}];
  const topics=[story.topic,...map.filter(t=>t!==story.topic)];
  for(const t of topics){
    const lines=cardLines(t.question);
    if(!lines)continue;
    const gap=t===story.topic?elapsed(story.first.date,story.last.date):0;
    const kicker=gap>0?`隔了 ${gap} 天，我又问了一遍`:t.titles.length>1?`我问了 ${t.titles.length} 本书`: '我的年度一问';
    options.push({label:t===story.topic?'封面问题':`问题 ${options.length}`,lines,kicker,caption:'只用一本书的名字，你会怎么答？'});
    if(options.length===4)break;
  }
  const cards=options.map((option,i)=>{
    const {lines,caption,label,kicker}=option;
    const {src,ext}=cardImage(year,option,render);
    return `<input type="radio" id="choice${i}" name="card" autocomplete="off" ${i===0?'checked':''}>
      <label for="choice${i}">${label}</label>
      <figure><img width="1080" height="1440" src="${src}" alt="${esc(kicker)} · ${esc(lines.join(''))} ${caption}">
        <figcaption><a download="${year}-年度一问-${i}.${ext}" href="${src}">保存这张卡 · ${ext.toUpperCase()} ↓</a>
        <p>${i===0?'这张卡不含个人记录。':'卡面含所选问题，发出前请检查全文。'}<br>${ext==='png'?'也可长按图片保存。':'可直接截取卡面。'}别转发整份私藏报告。</p></figcaption>
      </figure>`;
  }).join('');
  return `<section id="send" class="send">
    <div><small class="rubric">年度一问　/　寄给朋友</small><h2>用一个问题，<br>换一本书。</h2>
    <p>${options.length>1?'选一张卡发给朋友。收到的书名，就是明年的第一份私人书单。':'原问题太长或不适合排进卡面，换个问法，向朋友借一本书。'}</p></div>
    <fieldset><legend>选择卡面</legend>${cards}</fieldset>
  </section>`;
}

export function annualHtml(data,render){
  const story=lead(data);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'">
  <title>${data.year} · 年度一问｜读书搭子</title><style>${styles}</style></head>
  <body><main><div class="spread">${cover(data.year,story)}${memory(story)}</div>${shelf(data,story)}${invitation(data,story,render)}
  <footer><span>读书搭子　/　本机私藏 · ${data.year}</span><a href="#top">回到封面 ↑</a></footer></main></body></html>`;
}

const styles=`
*{box-sizing:border-box}
:root{--ink:#10233e;--paper:#fff5df;--rust:#a1391e;--sun:#ff7246;--rule:#10233e38;--serif:'Songti SC',STSong,SimSun,'Noto Serif CJK SC',serif}
body{margin:0;background:#dad6ca;color:var(--ink);font:16px/1.75 -apple-system,'PingFang SC','Microsoft YaHei',sans-serif;overflow-wrap:anywhere}
main{max-width:1060px;margin:3vw auto;box-shadow:0 20px 60px #24201924;background:var(--paper)}
.spread,.shelf,.send{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.cover,.memory,.archive,.next,.send>div{padding:9%;min-width:0}
h1,h2,p,figure{margin:0}
h1,h2,article p{font-family:var(--serif)}
h1,h2{text-wrap:balance;line-height:1.32;letter-spacing:.02em}
h1{font-size:clamp(36px,4vw,52px);word-break:keep-all}h1.long{font-size:26px}
h2{font-size:clamp(30px,3.5vw,44px);margin:28px 0}
a{color:inherit;text-underline-offset:5px;text-decoration-thickness:1px}
a:hover,summary:hover{opacity:.8}
.cover{background:var(--ink);color:#fff0cc;display:flex;flex-direction:column;position:relative;padding-bottom:5%}
.cover:before{content:'';background:var(--sun);position:absolute;top:0;right:29%;width:22px;height:58px;clip-path:polygon(0 0,100% 0,100% 100%,50% 82%,0 100%)}
.mast,nav,footer{display:flex;justify-content:space-between;align-items:center;font-size:13px;letter-spacing:.08em;gap:12px}
.mast{border-bottom:1px solid #fff0cc66;padding-bottom:12px}.mast b{font:italic 26px Georgia,serif;letter-spacing:0}
.headline{margin:12% 0 5%;flex:1}.headline p{color:#ffaf71;font-size:15px;margin-bottom:15px}
.cover svg{display:block;margin:0 -10.975%;width:121.95%;height:auto}nav{margin-top:6%}nav a{padding:8px 0;text-decoration:none}nav a:last-child{color:#ffaf71}
.memory{background:linear-gradient(90deg,#482f0b12,transparent 5%);display:flex;flex-direction:column}
small,.source,figcaption p{font-size:14px;color:#55574f;line-height:1.7}
.rubric{display:block;font-size:13px;letter-spacing:.15em;font-weight:600;color:var(--rust)}
article{border-top:1px solid var(--rule);padding:18px 0}
article p{font-size:20px;line-height:1.8;margin-top:8px;white-space:pre-wrap}
.memory article p{font-size:clamp(21px,2vw,26px)}
.source{margin:12px 0}.continue{margin-top:auto;padding-top:26px;font-size:14px;align-self:flex-start}
details{border-top:1px solid var(--rule)}summary{list-style:none;display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:16px 0;font-weight:600}
summary::-webkit-details-marker{display:none}summary:after{content:'＋';font-size:19px}details[open]>summary:after{content:'−'}
details details{margin-left:16px}details>p{padding-bottom:22px}
.second{color:var(--rust);border-bottom:1px solid var(--rule);margin:10px 0 16px}
.second[open] summary span:first-child,.second:not([open]) summary span+span{display:none}
.second article{color:var(--ink)}.second article p{text-decoration:underline;text-decoration-color:#ec9773;text-underline-offset:6px}
.shelf{border-top:1px solid var(--rule)}.next{background:#f6e5c5}.shelf .source{margin-bottom:26px}
.next h2{font-size:clamp(26px,3vw,37px)}
.send{background:#193653;color:var(--paper);align-items:start}.send .rubric{color:#ffaf71}.send>div p{max-width:23em;color:#e1e1d8}
fieldset{padding:8% 7%;min-width:0;border:0;margin:0;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px}
legend,input{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
label{font-size:14px;padding:8px 10px;cursor:pointer;border-bottom:2px solid transparent}
input:checked+label{color:#ffaf71;border-color:currentColor}input:focus-visible+label{outline:2px solid currentColor}
figure{display:none;width:100%;order:1;text-align:center;margin-top:18px}input:checked+label+figure{display:block}
img{display:block;width:100%;height:auto;margin:auto;box-shadow:0 16px 36px #071e3488}
figcaption a{display:inline-block;margin:24px 0 12px;padding:10px 22px;background:var(--paper);color:var(--ink);text-decoration:none;font-weight:600}
figcaption p{color:#e1e1d8;font-size:13px}footer{padding:24px 5%;letter-spacing:0}
@media(max-width:760px){main{margin:0 auto;max-width:540px}.spread,.shelf,.send{display:block}.memory{background:none}.send>div{padding-bottom:0}fieldset{padding:5% 5% 9%}.cover:before{height:44px}h1{font-size:clamp(32px,9.6vw,46px)}.mast,nav,footer{font-size:12px;letter-spacing:0}.mast b{font-size:22px}label{font-size:13px;padding:10px 6px}}
@media print{body,main{margin:0;background:white;box-shadow:none}*{print-color-adjust:exact}.spread,.shelf,.send{display:block}nav,.continue,label,figcaption,footer{display:none}.cover,.send,article{break-inside:avoid}.send{break-before:page}.send>div{display:none}fieldset{padding:0}img{width:72%;box-shadow:none}}
`;
