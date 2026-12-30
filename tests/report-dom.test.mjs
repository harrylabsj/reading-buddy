import test from 'node:test';
import {periodRange} from '../server/review-period.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';

// 在同进程加载 report 生成器前，先隔离 Skill 模式的数据/配置目录。
process.env.READING_AUTH_MODE='skill';
process.env.READING_DATA_DIR=mkdtempSync(join(tmpdir(),'reading-report-dom-data-'));
process.env.READING_CONFIG_DIR=mkdtempSync(join(tmpdir(),'reading-report-dom-config-'));
const {buildReport}=await import('../server/report.mjs');
const {demoReaders}=await import('../server/readers.mjs');

/* ---------- 极简 DOM（仅实现本报告脚本用到的 API） ---------- */
class El{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parent=null;this.attributes={};this.listeners={};this.style={};this.dataset={};this._text='';}
  set className(v){this.attributes.class=v;}
  get className(){return this.attributes.class||'';}
  setAttribute(k,v){this.attributes[k]=String(v);if(k.startsWith('data-')){const key=k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());this.dataset[key]=String(v);}}
  getAttribute(k){return this.attributes[k];}
  appendChild(n){n.parent=this;this.children.push(n);return n;}
  replaceWith(n){if(!this.parent)return;const i=this.parent.children.indexOf(this);if(i>=0){this.parent.children[i]=n;n.parent=this.parent;}}
  addEventListener(t,fn){(this.listeners[t]??=[]).push(fn);}
  get classList(){const el=this;return{toggle(c,force){const set=new Set((el.className||'').split(/\s+/).filter(Boolean));const on=force===undefined?!set.has(c):!!force;on?set.add(c):set.delete(c);el.className=[...set].join(' ');return on;},add(c){this.toggle(c,true);},remove(c){this.toggle(c,false);},contains(c){return (el.className||'').split(/\s+/).includes(c);}};}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  set textContent(v){this.children=[];this._text=String(v??'');}
  get value(){return this.attributes.value??this._value??'';}
  set value(v){this._value=String(v);}
  get hidden(){return !!this._hidden;}
  set hidden(v){this._hidden=!!v;}
  get disabled(){return !!this._disabled;}
  set disabled(v){this._disabled=!!v;}
  get id(){return this.attributes.id||'';}
  walk(fn){fn(this);for(const c of this.children)c.walk&&c.walk(fn);}
}
class TextNode{constructor(t){this._text=String(t);this.children=[];this.parent=null;}get textContent(){return this._text;}}

function parseHtml(html){
  const root=new El('root');
  const stack=[root];
  const voidTags=new Set(['IMG','INPUT','META','BR','LINK','HR','SOURCE']);
  const re=/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while((m=re.exec(html))){
    const [,closing,tag,attrText,selfClose,text]=m;
    if(text!==undefined){if(text.trim())stack[stack.length-1].appendChild(new TextNode(text));continue;}
    if(closing){for(let i=stack.length-1;i>0;i--)if(stack[i].tagName===tag.toUpperCase()){stack.length=i;break;}continue;}
    const el=new El(tag);
    const attrRe=/([\w-]+)(?:="([^"]*)")?/g;let a;
    while((a=attrRe.exec(attrText||'')))el.setAttribute(a[1],a[2]??'');
    stack[stack.length-1].appendChild(el);
    if(!selfClose&&!voidTags.has(el.tagName))stack.push(el);
  }
  return root;
}
function matches(el,sel){
  if(!(el instanceof El))return false;
  const m=sel.match(/^(?:([a-z][\w-]*))?((?:\.[\w-]+)*)\[([\w-]+)\]$/)||sel.match(/^(?:([a-z][\w-]*))?((?:\.[\w-]+)+)$/);
  if(!m)return false;
  const tag=m[1],classes=(m[2]||'').split('.').filter(Boolean),attr=m[3];
  if(tag&&el.tagName!==tag.toUpperCase())return false;
  const have=(el.className||'').split(/\s+/);
  if(classes.some(c=>!have.includes(c)))return false;
  if(attr&&!(attr in el.attributes))return false;
  return true;
}
function makeDocument(root){
  const all=[];root.walk(el=>{if(el instanceof El)all.push(el);});
  return {
    _root:root,
    getElementById:id=>all.find(el=>el.attributes.id===id)||null,
    querySelector:sel=>all.find(el=>matches(el,sel))||null,
    querySelectorAll:sel=>all.filter(el=>matches(el,sel)),
    createElement:tag=>new El(tag),
    createTextNode:t=>new TextNode(t),
  };
}
function fire(el,type,extra={}){for(const fn of el.listeners[type]||[])fn({target:el,...extra});}

/** 生成报告并在迷你 DOM 中真实执行其页内脚本，返回可操作文档。 */
function renderReport(profile,{mode='demo',offlineExpert=false,clipboard}={}){
  const html=buildReport(profile,{mode,offlineExpert});
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  assert.ok(scripts.length>=2,'报告应包含数据与交互两段脚本');
  const root=parseHtml(html);
  const document=makeDocument(root);
  const opened=[];
  const sandbox={document,open:url=>{opened.push(url);},URL}; // URL 在浏览器中原生存在；vm 裸上下文需显式提供
  if(clipboard)sandbox.navigator={clipboard};
  sandbox.window=sandbox;
  const context=vm.createContext(sandbox);
  for(const code of scripts)vm.runInContext(code,context);
  return {document,opened,html};
}

function syntheticProfile(){
  const now=new Date().toISOString();
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const books=[
    {id:'a',title:'进度之书',author:'作者甲',cover:'https://wf.qpic.com/a.png',progress:42,done:false,lastRead:1,deepLink:'https://weread.qq.com/web/reader/a',rating:null,weeklySeconds:600,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:now},
    {id:'b',title:'未知进度之书',author:'作者乙',cover:null,progress:null,done:false,lastRead:2,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'c',title:'已读完之书',author:'作者丙',cover:null,progress:100,done:true,lastRead:3,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:today,notesFetchedAt:null},
    {id:'d',title:'零进度之书',author:'作者丁',cover:null,progress:0,done:false,lastRead:4,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'e',title:'坏链接之书',author:'作者戊',cover:'https://evil.example.com/x.png',progress:5,done:false,lastRead:5,deepLink:'https://evil.example.com/steal',rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'f',title:'协议外封面之书',author:'作者己',cover:'javascript:alert(1)',progress:5,done:false,lastRead:6,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,finishDate:null,notesFetchedAt:null},
    ...Array.from({length:130},(_,i)=>({id:'bulk-'+i,title:'批量书'+i,author:'作者',cover:null,progress:10,done:false,lastRead:100+i,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null})),
  ];
  const notes=[
    {id:'n1',bookId:'a',title:'进度之书',chapter:'第一章',quote:'划线的原文',thought:'',date:today,type:'highlight',deepLink:'https://weread.qq.com/web/reader/a'},
    {id:'n2',bookId:'a',title:'进度之书',chapter:'第二章',quote:'',thought:'只有想法没有划线',date:today,type:'thought',deepLink:null},
    {id:'n3',bookId:'a',title:'进度之书',chapter:'第三章',quote:'原文与想法同在',thought:'我的想法同在',date:today,type:'thought',deepLink:null},
    {id:'evil-1',bookId:'a',title:'</script><script>alert(1)</script>',chapter:'<img src=x onerror=alert(1)>',quote:'"><script>alert(2)</script>',thought:'\'--></style><iframe onload=alert(3)>',date:today,type:'thought',deepLink:'https://evil.example.com/x'},
  ];
  return {schema:1,mode:'demo',settings:{goal:30,timeZone:'Asia/Shanghai',primaryBookId:'a'},
    snapshot:{syncedAt:now,books,notes,
      weekly:{start:today,end:today,totalSeconds:600,readDays:1,days:{[today]:600},fetchedAt:now,source:'测试'},
      monthly:{start:today.slice(0,8)+'01',end:today,totalSeconds:600,readDays:1,days:{[today]:600},fetchedAt:now,source:'测试'},
      totals:{notebookBooks:1,notes:4,ebooks:books.length,albums:0,articles:0},warnings:[]},
    cards:[{id:'card-1',title:'已存卡片',body:'卡片正文',kind:'card',createdAt:now,updatedAt:now,noteIds:[],origin:'local'}],
    reflections:[]};
}

test('report UI: shelf cards show progress text and initial rendering is bounded with working paging',()=>{
  const {document}=renderReport(syntheticProfile());
  const grid=document.getElementById('shelf-grid');
  const rendered=()=>grid.children.filter(c=>c.tagName==='ARTICLE');
  assert.ok(rendered().length===60,'首屏最多渲染 60 本，实际 '+rendered().length);
  assert.ok(rendered().some(c=>c.textContent.includes('已读 42%')),'书架卡片必须显示阅读进度');
  const more=document.getElementById('shelf-more');
  assert.equal(more.hidden,false,'130+ 本书时“再看 60 本”应可用');
  fire(more,'click');
  assert.ok(rendered().length===120,'点击后应渲染 120 本');
  fire(more,'click');
  assert.equal(more.hidden,true,'全部渲染后加载按钮应隐藏');
});

test('report UI: unread filter excludes unknown progress; search works and resets paging',()=>{
  const {document}=renderReport(syntheticProfile());
  const grid=document.getElementById('shelf-grid');
  const titles=()=>grid.textContent;
  const unreadTab=document.querySelectorAll('[data-shelf]').find(b=>b.dataset.shelf==='unread');
  fire(unreadTab,'click');
  assert.ok(!titles().includes('未知进度之书'),'进度未知不得计入“未开始”');
  assert.ok(titles().includes('零进度之书'),'确为 0 进度的书应在“未开始”');
  assert.ok(!titles().includes('已读完之书'),'已读完不得计入“未开始”');
  const allTab=document.querySelectorAll('[data-shelf]').find(b=>b.dataset.shelf==='all');
  fire(allTab,'click');
  const search=document.getElementById('shelf-search');
  search.value='批量书1';fire(search,'input');
  assert.ok(titles().includes('批量书1')&&!titles().includes('进度之书'),'搜索应只保留匹配书名');
  const more=document.getElementById('shelf-more');
  assert.ok(more.hidden,'匹配数 ≤60 时加载按钮应隐藏（分页计数已重置）');
});

test('report UI: notes keep thought-only content and the book filter can switch back to all',()=>{
  const {document}=renderReport(syntheticProfile());
  const list=document.getElementById('notes-list');
  assert.ok(list.textContent.includes('只有想法没有划线'),'无划线的想法笔记必须显示想法正文');
  assert.ok(list.textContent.includes('我的想法同在'),'划线+想法的笔记必须显示想法');
  assert.ok(list.textContent.includes('我的想法：我的想法同在'),'同时存在时应标注为“我的想法”');
  const sel=document.getElementById('notes-book');
  assert.equal(sel.children[0].value,'all','首项必须是 value="all" 的“所有已载入笔记”');
  assert.ok(!sel.children.some(o=>o.value==='b'),'下拉只列有已载入笔记的书');
  // 选中具体书再切回“所有”
  sel.value='a';fire(sel,'change');
  assert.ok(document.getElementById('notes-count').textContent.includes('4 / 4'),'选书后只显示该书笔记');
  sel.value='all';fire(sel,'change');
  assert.ok(document.getElementById('notes-list').textContent.includes('只有想法没有划线'),'切回 all 必须恢复显示全部笔记');
  // 搜索只命中想法正文
  const search=document.getElementById('notes-search');
  search.value='只有想法';fire(search,'input');
  assert.ok(document.getElementById('notes-count').textContent.trim().startsWith('显示 1 / 1'));
});

test('report UI: malicious note payload is present only as inert text; links and covers are sanitized',()=>{
  const p=syntheticProfile();
  p.snapshot.books.unshift(
    {id:'short-cover-6',title:'六字域封面',author:'甲',cover:'https://foo.io/x.png',progress:5,done:false,lastRead:7,deepLink:'https://attacker.com/phish',rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'short-cover-7',title:'七字域封面',author:'乙',cover:'https://evil.cc/x.png',progress:5,done:false,lastRead:8,deepLink:'https://i.weread.qq.com/web/reader/ok',rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'short-cover-8',title:'八字域封面',author:'丙',cover:'https://evil.com/x.png',progress:5,done:false,lastRead:9,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
    {id:'demo-jpeg',title:'示例封面书',author:'丁',cover:'/assets/demo-book.jpg',progress:5,done:false,lastRead:10,deepLink:null,rating:null,weeklySeconds:null,reviewCount:null,highlightCount:null,bookmarkCount:null,finishDate:null,notesFetchedAt:null},
  );
  const {document,opened,html}=renderReport(p);
  assert.match(html,/Content-Security-Policy/);
  const list=document.getElementById('notes-list');
  assert.ok(list.textContent.includes('</script><script>alert(1)</script>'),'负载必须完整呈现为纯文本');
  assert.ok(list.textContent.includes('<img src=x onerror=alert(1)>'));
  const liveTags=[];list.walk(el=>{if(['SCRIPT','IFRAME','IMG'].includes(el.tagName))liveTags.push(el.tagName);});
  assert.deepEqual(liveTags,[],'笔记区域不得生成 script/iframe/img 元素');
  // 封面白名单：不允许的 https 主机与 javascript: 协议都用占位符
  assert.ok(!list.textContent.includes('https://evil.example.com/x'),'恶意 deepLink 不得以链接形式出现');
  // 书架中的坏封面/坏链接（包括 6/7/8 字符和 12 字符短域名绕过回归）
  const grid=document.getElementById('shelf-grid');
  const cards=grid.children.filter(c=>c.tagName==='ARTICLE');
  const badCover=cards.find(c=>c.textContent.includes('协议外封面之书'));
  assert.ok(badCover.textContent.includes('封面暂不可用'),'javascript: 封面必须降级为占位符');
  for(const title of ['六字域封面','七字域封面','八字域封面']){
    const card=cards.find(c=>c.textContent.includes(title));
    assert.ok(card.textContent.includes('封面暂不可用'),title+' 必须被封面白名单拦截');
  }
  const jpegCard=cards.find(c=>c.textContent.includes('示例封面书'));
  assert.ok(!jpegCard.textContent.includes('封面暂不可用'),'内嵌 JPEG 演示封面必须正常渲染');
  const phishCard=cards.find(c=>c.textContent.includes('六字域封面'));
  assert.equal(phishCard.children.find(c=>c.tagName==='BUTTON').disabled,true,'12 字符攻击域名必须被链接白名单拦截');
  const subDomainCard=cards.find(c=>c.textContent.includes('七字域封面'));
  const subBtn=subDomainCard.children.find(c=>c.tagName==='BUTTON');
  assert.equal(subBtn.disabled,false,'合法 weread.qq.com 子域名应允许打开');
  fire(subBtn,'click');
  const badLink=cards.find(c=>c.textContent.includes('坏链接之书'));
  const btn=badLink.children.find(c=>c.tagName==='BUTTON');
  assert.equal(btn.disabled,true,'非微信读书域名 deepLink 不得可点击');
  const goodLink=cards.find(c=>c.textContent.includes('进度之书'));
  const goodBtn=goodLink.children.find(c=>c.tagName==='BUTTON');
  fire(goodBtn,'click');
  assert.deepEqual(opened,['https://i.weread.qq.com/web/reader/ok','https://weread.qq.com/web/reader/a'],'只允许打开微信读书域名及其合法子域名链接');
});

test('reader UI ranks by content, switches evidence views, and keeps demo readers unlinked',()=>{
 const p=syntheticProfile();p.readerDiscoveries=[demoReaders()];
 const {document}=renderReport(p),grid=document.getElementById('reader-grid');
 assert.ok(grid.children[0].textContent.includes('山间读者'));assert.ok(!grid.textContent.includes('作者推荐位'));
 assert.ok(grid.textContent.includes('42 个赞'));
 assert.ok(!grid.textContent.includes('点赞数未提供'));
 const resonance=document.querySelectorAll('[data-reader-view]').find(b=>b.dataset.readerView==='resonance');fire(resonance,'click');
 assert.ok(grid.textContent.includes('AI 建议'));assert.ok(grid.textContent.includes('十分钟'));
 assert.ok(grid.children[0].textContent.includes('山间读者'));assert.ok(!grid.textContent.includes('作者推荐位'));
 const links=[];grid.walk(el=>{if(el.tagName==='A')links.push(el);});assert.equal(links.length,0);
 const perspective=document.querySelectorAll('[data-reader-view]').find(b=>b.dataset.readerView==='perspective');fire(perspective,'click');assert.ok(grid.textContent.includes('翻页的人'));
});

test('reader UI book and note entry create scoped requests, empty views do not fabricate matches',()=>{
 const p=syntheticProfile();p.readerDiscoveries=[];
 const {document}=renderReport(p,{mode:'live'});
 const shelf=document.getElementById('shelf-grid'),book=shelf.children.find(c=>c.tagName==='ARTICLE');
 fire(book.children.find(c=>c.className==='reader-entry'),'click');
 assert.ok(document.getElementById('page-readers').classList.contains('active'));
 assert.ok(document.getElementById('reader-request').value.includes('进度之书'));
 assert.ok(document.getElementById('reader-grid').textContent.includes('还没有读友发现记录'));
 const note=document.getElementById('notes-list').children[0];fire(note.children.find(c=>c.className==='reader-entry'),'click');
 assert.ok(document.getElementById('reader-request').value.includes('划线的原文'));
 assert.ok(document.getElementById('reader-request').value.includes('找不到时不要替换'));
});

test('reader content and AI reasons render as text and unsafe links never appear',()=>{
 const p=syntheticProfile(),s=demoReaders();s.demo=false;s.candidates[0].content='<img src=x onerror=alert(1)> </script><script>bad()</script>';s.candidates[0].url='javascript:alert(1)';p.readerDiscoveries=[s];
 const {document}=renderReport(p,{mode:'live'}),grid=document.getElementById('reader-grid');assert.ok(grid.textContent.includes('<img src=x'));
 const dangerous=[];grid.walk(el=>{if(['SCRIPT','IFRAME','IMG'].includes(el.tagName)||el.href?.startsWith('javascript:'))dangerous.push(el);});assert.equal(dangerous.length,0);
});

test('workspace uses Beijing time across midnight and puts the backup notice below the footer',()=>{
  const p=syntheticProfile();
  p.settings.timeZone='America/New_York';
  p.snapshot.syncedAt='2026-12-30T22:16:55.332Z';
  p.snapshot.warnings=['部分数据未载入'];
  const html=buildReport(p,{offlineExpert:true,generatedAt:'2026-12-30T22:18:05.623Z'});
  assert.ok(html.includes('生成于 2026-12-31 06:18:05（北京时间）'));
  const notice=html.indexOf('已有备份快照 · 2026-12-31 06:16:55（北京时间）');
  assert.ok(notice>html.indexOf('</footer>') && notice<html.indexOf('</main>'));
  assert.equal(html.split('已有备份快照').length,2);
  assert.ok(html.indexOf('这份备份可能不完整')>notice);
  const demo=buildReport(p,{mode:'demo',offlineExpert:true});
  assert.ok(demo.indexOf('这是独立的示例工作台')<demo.indexOf('id="page-today"'));
});

test('offline workspace switches local review periods and hides stale statistics and unusable actions',()=>{
  const p=syntheticProfile();
  p.snapshot.weekly.end='2001-01-01';
  p.snapshot.warnings=['请同步以刷新'];
  p.snapshot.syncedAt='2001-01-01T00:00:00.000Z';
  const {document,html}=renderReport(p,{mode:'live',offlineExpert:true});
  const get=id=>document.getElementById(id);
  assert.match(html,/已有备份快照 · 2001-01-01/);
  assert.doesNotMatch(html.split('<script>')[0],/请同步以刷新|连接微信读书|待同步/);
  assert.doesNotMatch(get('notes-count').textContent,/同步/);
  assert.doesNotMatch(get('shelf-grid').textContent,/找这本书的读友|待同步/);
  assert.doesNotMatch(get('notes-list').textContent,/谁也在认真读这里/);
  assert.equal(document.querySelectorAll('[data-tab]').some(b=>b.dataset.tab==='readers'),false);
  fire(get('open-review'),'click');
  assert.ok(get('page-review').classList.contains('active'));
  assert.match(get('local-weekly').textContent,/已存卡片/);
  assert.ok(get('rv-stats').hidden);
  assert.equal(get('local-weekly').hidden,false);
  assert.equal(get('local-monthly').hidden,true);
  fire(document.querySelectorAll('[data-period]').find(b=>b.dataset.period==='monthly'),'click');
  assert.equal(get('local-weekly').hidden,true);
  assert.equal(get('local-monthly').hidden,false);
  assert.equal(get('rv-stats').hidden,false);
  assert.match(get('rv-total').textContent,/10分钟/);
  assert.doesNotMatch(get('local-monthly').textContent,/卡片正文|原文与想法同在/);
});

test('workspace history switches dates, partial time and dated completions together',()=>{
  for(const offlineExpert of [true,false]){
    const profile=syntheticProfile();
    const {start,end}=periodRange(profile.snapshot.weekly.end,'last-week');
    profile.snapshot.dailyHistory={[start]:{seconds:480,fetchedAt:new Date().toISOString()}};
    profile.snapshot.books[0].finishDate=end;
    const {document}=renderReport(profile,{mode:'live',offlineExpert});
    const get=id=>document.getElementById(id);
    fire(document.querySelectorAll('[data-period]').find(b=>b.dataset.period==='last-week'),'click');
    if(offlineExpert){assert.equal(get('local-last-week').hidden,false);assert.equal(get('local-weekly').hidden,true);}
    assert.match(get('rv-total').textContent,/已记录 8分钟/);
    assert.ok(get('rv-caption').textContent.includes(start+' — '+end));
    assert.match(get('rv-caption').textContent,/1\/7/);
    assert.match(get('rv-finished').textContent,/进度之书/);
    fire(document.querySelectorAll('[data-period]').find(b=>b.dataset.period==='today'),'click');
    assert.match(get('rv-total').textContent,/10分钟/);
    assert.match(get('rv-caption').textContent,/1\/1/);
    assert.doesNotMatch(get('rv-finished').textContent,/进度之书/);
  }
});

function readingProfile(){
 const p=syntheticProfile();
 p.snapshot=null;
 p.cards=[];
 p.bookmarkEntries=[{
   key:'manual-a',id:'revision-1',title:'门灯',parent:null,savedAt:'2026-12-11T15:00:00Z',
   judgment:'私有判断',nextQuestion:'私有问题',question:'原来的问题',source:{kind:'manual',excerpt:'私有摘录'}
 }];
 return p;
}
test('bookmark counts are scoped by book, revision and profile day in both workspace variants',()=>{
 const p=readingProfile();
 const [first]=p.bookmarkEntries;
 const render=offlineExpert=>renderReport(p,{mode:'live',offlineExpert}).html.split('<script>')[0];
 for(const offline of [true,false]){
  assert.match(render(offline),/已记录 1 条想法/);
  assert.doesNotMatch(render(offline),/已续谈|在 1 天里有记录/);
 }
 p.bookmarkEntries.push({...first,key:'manual-b',id:'another',savedAt:'2026-12-10T15:00:00Z'});
 p.bookmarkEntries.push({...first,parent:first.id,id:'revision-2',savedAt:'2026-12-11T15:59:59Z'});
 p.bookmarkEntries.push({...first});
 for(const offline of [true,false]){
  assert.match(render(offline),/已记录 2 条想法/);
  assert.doesNotMatch(render(offline),/在 2 天里有记录|已续谈|✓<\/span><span>另一天/);
 }
 p.bookmarkEntries.push({...first,parent:'revision-2',id:'revision-3',savedAt:'2026-12-11T16:00:00Z'});
 for(const offline of [true,false])assert.match(render(offline),/已记录 3 条想法 · 在 2 天里有记录/);
 assert.match(render(false),/✓<\/span><span>另一天/);
 p.settings.timeZone='UTC';
 assert.doesNotMatch(render(false),/在 2 天里有记录|✓<\/span><span>另一天/);
 p.bookmarkEntries.push({...first,parent:'revision-3',id:'revision-4',savedAt:'2026-12-12T00:01:00Z'});
 p.settings.timeZone='Asia/Shanghai';
 assert.match(render(true),/已记录 4 条想法 · 在 2 天里有记录/);
});
test('offline prompts only copy book title and task after click and have a manual fallback',async()=>{
 const p=readingProfile(),writes=[];
 const {document}=renderReport(p,{mode:'live',offlineExpert:true,clipboard:{writeText:async text=>writes.push(text)}});
 const buttons=document.querySelectorAll('[data-prompt]');
 assert.equal(buttons.length,5);
 assert.deepEqual(writes,[]);
 for(const b of buttons)await b.listeners.click[0]();
 assert.equal(writes[0],'接着聊《门灯》');
 assert.match(writes[4],/四周/);
 assert.match(writes[1],/《门灯》.*看法变了吗.*选两条/);
 assert.match(writes[2],/《门灯》.*每周一问/);
 assert.match(writes[3],/书评论点.*选择《门灯》.*核对出处/);
 assert.doesNotMatch(writes.join(''),/私有|revision-|manual-a/);
 assert.match(document.getElementById('prompt-status').textContent,/已复制/);
 const fallback=renderReport(p,{mode:'live',offlineExpert:true}).document;
 const field=fallback.getElementById('manual-prompt');
 let focused=false,selected=false;
 field.focus=()=>{focused=true;};field.select=()=>{selected=true;};
 await fallback.querySelectorAll('[data-prompt]')[0].listeners.click[0]();
 assert.equal(field.value,'接着聊《门灯》');
 assert.ok(!field.hidden&&focused&&selected);
 assert.match(fallback.getElementById('prompt-status').textContent,/手动复制/);
 p.bookmarkEntries[0].title='门灯" onclick="bad()<script>bad()</script>';
 const escaped=renderReport(p,{mode:'live',offlineExpert:true}).html;
 assert.doesNotMatch(escaped,/ onclick="bad|<script>bad/);
});
test('workspace offers a fictional example only as an option and changes entry points when notes exist',()=>{
 const p=readingProfile();p.bookmarkEntries=[];
 const prompts=()=>renderReport(p,{mode:'live',offlineExpert:true}).document.querySelectorAll('[data-prompt]').map(b=>b.dataset.prompt);
 assert.match(prompts()[0],/陪我读一句/);
 assert.equal(prompts()[1],'看虚构示例');
 p.snapshot=syntheticProfile().snapshot;
 assert.match(prompts()[1],/先让我选书和笔记/);
});

function findIn(root,fn){let match;root.walk(node=>{if(!match&&fn(node))match=node;});assert.ok(match,'missing node: '+fn);return match;}
function clickText(box,text){fire(findIn(box,n=>n.tagName==='BUTTON'&&n.textContent===text),'click');}
test('studio: actual dates, missing time, resumable selection, chapter filters and year wall',()=>{
 const p=syntheticProfile(),s=p.snapshot,today=s.weekly.end,yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
 s.weekly=s.monthly=null;s.dailyHistory={[yesterday]:{seconds:0,fetchedAt:s.syncedAt}};
 s.notes[1].date=(Number(today.slice(0,4))-1)+today.slice(4);s.notes[1].thought='一年前的私人原话';
 const {document,html}=renderReport(p,{offlineExpert:true,mode:'live'}),get=id=>document.getElementById(id),tab=id=>fire(document.querySelectorAll('[data-tab]').find(b=>b.dataset.tab===id),'click');
 assert.doesNotMatch(html,/wf.qpic.cn|<img[^>]+src="http/);
 assert.match(get('home').textContent,/今日时长未记录[\s\S]*那年今日[\s\S]*一年前的私人原话/);
 clickText(get('home'),'单书档案');clickText(get('archive'),'我的想法');assert.match(get('archive').textContent,/一年前的私人原话/);
 const chapter=findIn(get('archive'),n=>n.getAttribute('aria-label')==='章节');chapter.value='第二章';fire(chapter,'change');assert.doesNotMatch(get('archive').textContent,/我的想法同在/);
 clickText(get('archive'),'选入主题');tab('topics');assert.match(get('topics').textContent,/已选择 1 条/);
 const q=findIn(get('topics'),n=>n.placeholder==='给这组材料一个问题');q.value='还有其他解释吗？';clickText(get('topics'),'预览并保存主题');assert.match(get('request-text').value,/还有其他解释吗/);assert.doesNotMatch(get('request-text').value,/一年前的私人原话/);
 tab('calendar');clickText(get('calendar'),'那年今日');assert.match(get('journal').textContent,/一年前的私人原话/);
 tab('stats');assert.match(get('stats').textContent,/逐日已记录0 分钟/);assert.match(get('stats').textContent,/没有该年度的分书时长/);
 clickText(get('stats'),'年度书墙');assert.match(get('shelf-grid').textContent,/已读完之书/);assert.doesNotMatch(get('shelf-grid').textContent,/进度之书/);
 get('global').value='一年前的私人原话';fire(get('global'),'input');assert.match(get('search-results').textContent,/1 项匹配/);
});

test('studio: question history is evidence based and distinguishes discussion from original text',()=>{
 const p=readingProfile(),first=p.bookmarkEntries[0];first.source={kind:'discussion',quote:''};first.discussion={assistant:'模型判断'};first.id='a'.repeat(64);
 p.bookmarkEntries.push({...first,key:'manual-other',id:'b'.repeat(64),title:'另一册',savedAt:'2025-01-05T04:00:00Z',judgment:'不同判断'});
 const {document}=renderReport(p,{offlineExpert:true,mode:'live'});const get=id=>document.getElementById(id);
 fire(document.querySelectorAll('[data-tab]').find(b=>b.dataset.tab==='topics'),'click');
 const text=get('topics').textContent;assert.match(text,/2025-01-05[\s\S]*2026-12-11/);assert.match(text,/主题关系画布/);assert.match(text,/不同判断/);
 clickText(get('topics'),'载入这组证据');assert.match(get('topics').textContent,/已选择 2 条/);assert.match(get('topics').textContent,/AI 建议：模型判断/);assert.doesNotMatch(get('topics').textContent,/原文：模型判断|原文：不同判断/);
});

test('studio: large local library stays paged and never embeds a remote cover',()=>{
 const p=syntheticProfile();const seed=p.snapshot.books[0];
 p.snapshot.books.push(...Array.from({length:10000},(_,i)=>({...seed,id:'large-'+i,title:'合成书-'+i})));
 const {document,html}=renderReport(p,{offlineExpert:true,mode:'live'});
 assert.equal(document.getElementById('shelf-grid').children.length,60);
 assert.doesNotMatch(html,/wf.qpic.cn|<img[^>]*src="https?:/);
 const search=document.getElementById('shelf-search');search.value='合成书-9999';fire(search,'input');
 assert.equal(document.getElementById('shelf-grid').children.length,1);
});
