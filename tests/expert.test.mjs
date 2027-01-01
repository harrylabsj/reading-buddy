import {executeReport} from './report-harness.mjs';
import {createHash} from 'node:crypto';
import {expertVersion,connectorVersion,coreVersion} from '../server/versions.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {symlinkSync, readdirSync, existsSync, rmSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {join, resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {demoProfile} from '../server/domain.mjs';
import {annual,annualHtml} from '../server/reading-assets.mjs';

const root=resolve('.');
const out=join(root,'dist','expert','reading-buddy-expert');

test.before(()=>{
  const packed=spawnSync(process.execPath,['scripts/package-expert.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(packed.status,0,packed.stderr);
});

test('build produces a standalone reading buddy expert with its local Skill',()=>{
  for(const file of [
    '.codebuddy-plugin/plugin.json',
    'agents/reading-buddy-expert.md',
    'avatars/reading-buddy.png',
    'skills/reading-buddy-local/SKILL.md',
    'skills/reading-buddy-local/scripts/reading-buddy.mjs'
  ])assert.ok(existsSync(join(out,file)),'缺少 '+file);
  const manifest=JSON.parse(readFileSync(join(out,'.codebuddy-plugin','plugin.json'),'utf8'));
  assert.equal(manifest.name,'reading-buddy-expert');
  assert.equal(manifest.expertType,'agent');
  assert.equal(manifest.version,expertVersion);
  assert.equal(manifest.agentName,'reading-buddy-expert');
  assert.deepEqual(manifest.skills,['./skills/reading-buddy-local']);
  assert.equal(manifest.categoryId,'15-Education');
  assert.equal(manifest.plugin,manifest.name);
  assert.equal(manifest.quickPrompts.length,3);
  assert.deepEqual(manifest.defaultInitPrompt,manifest.quickPrompts[0]);
  assert.deepEqual(manifest.quickPrompts[0],{
    zh:'接着聊上次那本书',
    en:'Continue our last book discussion'
  });
  assert.deepEqual(manifest.quickPrompts[1],{
    zh:'打开本地读书工作台',
    en:'Open my local reading workspace'
  });
  assert.deepEqual(manifest.tags.map(tag=>tag.zh),['微信读书','读书笔记','年度阅读报告']);
  assert.deepEqual(manifest.quickPrompts[2],{
    zh:'我的2026年度报告',
    en:'My 2026 annual reading report'
  });
  assert.equal(manifest.displayDescription.zh,'连接微信读书，懂你读过的书，记得你的每一次思考。整理划线和笔记，生成年度报告，陪你一起阅读和成长。');
  const chinese=(manifest.displayDescription.zh.match(/[\u3400-\u9fff]/gu)||[]).length;
  assert.ok(chinese>=40&&chinese<=50,'中文市场简介须为 40—50 字');
  assert.ok(statSync(join(out,'avatars','reading-buddy.png')).size<=500*1024);
  const agent=readFileSync(join(out,'agents','reading-buddy-expert.md'),'utf8');
  for(const prompt of manifest.quickPrompts)assert.ok(agent.includes(prompt.zh));
  const skill=readFileSync(join(out,'skills/reading-buddy-local/SKILL.md'),'utf8');
  assert.ok(skill.includes('version: '+manifest.version));
  for(const text of [agent,skill])assert.match(text,/微信读书 API \*\*零请求\*\*/);
  for(const guide of [agent,skill]){
    assert.match(guide,/我的2026年度报告[\s\S]*?step":"start"[\s\S]*?独立审稿子任务/);
    assert.match(guide,/只交付 `path` 指向的单个本机交互版 HTML 年报/);
    assert.ok(guide.includes('读书搭子的反馈邮箱是 '+manifest.author.email));
    assert.match(guide,/仅当读者主动询问.*邮件反馈.*不代发邮件/);
    for(const token of ['-2038','reading_weread_confirm_recovery','taskId','reading_weread_status','cacheAvailable=true','reading_weread_cache','reading_weread_sync','reading_weread_notes','reading_weread_sync_year'])
      assert.ok(guide.includes(token),'专家必须保留直连、缓存和单书增量入口 '+token);
  }
  const bundle=readFileSync(join(out,'skills/reading-buddy-local/scripts/reading-buddy.mjs'),'utf8');
  for (const text of [agent,skill]) assert.match(text,/annual yearbook --input/);
  assert.match(agent,/我的2026年度报告.*annual yearbook/);
  assert.equal(/sync-incremental|READING_ALLOW_INCREMENTAL|scripts\/weread\.mjs/.test(bundle),false);
  assert.equal(bundle.includes('/api/agent/gateway'),false,'离线专家不打包微信读书网关入口');
  assert.deepEqual(manifest.dependencies,{mcpServers:'./.mcp.json'});
  assert.ok(existsSync(join(out,'.mcp.json')));
  assert.doesNotMatch(agent,/reading_buddy_task|连接器/);
  for(const file of ['agents/reading-buddy-expert.md','skills/reading-buddy-local/SKILL.md',
    'skills/reading-buddy-local/references/security.md','skills/reading-buddy-local/references/commands.md']){
    assert.doesNotMatch(readFileSync(join(out,file),'utf8'),/auth\s+(import|revoke)|WEREAD_API_KEY|credentials\.json/);
  }
  assert.doesNotMatch(agent,/reading_prepare_card|reading_save_card/);
});

test('expert candidate archive is complete and does not contain a credential fixture',()=>{
  const zip=join(root,'dist','expert',`reading-buddy-expert-${expertVersion}.zip`);
  assert.ok(existsSync(zip));
  const listed=spawnSync('unzip',['-Z1',zip],{encoding:'utf8'});
  assert.equal(listed.status,0,listed.stderr);
  for(const name of ['reading-buddy-expert/.codebuddy-plugin/plugin.json','reading-buddy-expert/agents/reading-buddy-expert.md','reading-buddy-expert/skills/reading-buddy-local/scripts/reading-buddy.mjs'])assert.match(listed.stdout,new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.match(listed.stdout,/scripts\/yearbook\/expert.py/);
  assert.doesNotMatch(listed.stdout,/generate_report\.py|workbuddy-annual-report\.zip/);
  assert.doesNotMatch(listed.stdout,/weread_client|__pycache__|profile-|annual_cognitive_report|node_modules|workbuddy\/|SUBMISSION\.md/);
  const shaFile=`reading-buddy-expert-${expertVersion}.zip.sha256`;
  assert.match(readFileSync(join(root,'dist','expert',shaFile),'utf8'),/^[a-f0-9]{64}  reading-buddy-expert-[\d.]+\.zip\n$/);
  const checked=spawnSync('shasum',['-a','256','-c',shaFile],{cwd:join(root,'dist','expert'),encoding:'utf8'});
  assert.equal(checked.status,0,checked.stderr);
});

test('packaged book review exports the approved Markdown offline and preserves existing files',()=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-review-'));
  const zip=join(root,`dist/expert/reading-buddy-expert-${expertVersion}.zip`);
  const unpack=spawnSync('unzip',['-q',zip,'-d',dir],{encoding:'utf8'});
  assert.equal(unpack.status,0,unpack.stderr);
  const bin=join(dir,'reading-buddy-expert/skills/reading-buddy-local/scripts/reading-buddy.mjs');
  const inputFile=join(dir,'selection.json'), target=join(dir,'reading','桥边.md');
  const env={...process.env,READING_DATA_DIR:join(dir,'data'),READING_CONFIG_DIR:join(dir,'config'),
    WEREAD_API_KEY:'',READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
  const selection={title:'桥边',pasted:[{chapter:'第一章',quote:'她在桥头停了下来。',thought:'我喜欢她停下来的那一刻。'}]};
  const options=[{claim:'一个停顿改变了叙事节奏',support:[
    {source:'S1',field:'thought',exact:'我喜欢她停下来的那一刻。'}
  ],counter:null,gap:'还需要一处动作描写作为对照。'}];
  function run(input,output) {
    writeFileSync(inputFile,JSON.stringify({selection,...input}));
    return spawnSync(process.execPath,[bin,'book-review','--input',inputFile,...(output?['--output',output]:[])],
      {cwd:dir,env,encoding:'utf8'});
  }
  const plan=run({options});
  assert.equal(plan.status,0,plan.stderr);
  assert.equal(run({options},target).status,2);
  assert.ok(!existsSync(target));
  const input={options,planId:JSON.parse(plan.stdout).planId,choice:1,draft:{
    title:'桥边的停顿',paragraphs:[[{text:'我在笔记里写过：'},{cite:1,verbatim:true}]]
  }};
  const preview=run(input);
  assert.equal(preview.status,0,preview.stderr);
  const output=run(input,target);
  assert.equal(output.status,0,output.stderr);
  assert.equal(JSON.parse(output.stdout).path,target);
  const markdown=readFileSync(target,'utf8');
  assert.equal(markdown,JSON.parse(preview.stdout).markdown);
  assert.match(markdown,/“我喜欢她停下来的那一刻。”\[\^1\]/);
  assert.match(markdown,/第一章 · 手工笔记 1 · 我的想法/);
  assert.equal(statSync(target).mode&0o777,0o600);
  assert.equal(run(input,target).status,0);
  writeFileSync(target,'读者的修订稿');
  assert.equal(run(input,target).status,2);
  assert.equal(readFileSync(target,'utf8'),'读者的修订稿');
});

test('marketplace expert ignores legacy authorization and supports explicit offline history recovery',()=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-expert-offline-'));
  const config=join(dir,'credentials.json');
  const secret='wrk-ExpertOfflineFixture012345';
  writeFileSync(config,JSON.stringify({key:secret}));
  const bin=join(out,'skills/reading-buddy-local/scripts/reading-buddy.mjs');
  const env={...process.env,READING_DATA_DIR:join(dir,'data'),READING_CONFIG_DIR:dir,
    WEREAD_API_KEY:secret,READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
  const run=(...args)=>spawnSync(process.execPath,[bin,...args],{env,encoding:'utf8'});
  const doctor=run('doctor');
  assert.equal(doctor.status,0,doctor.stderr);
  const diagnostic=JSON.parse(doctor.stdout);
  assert.equal(diagnostic.configured,false);
  assert.equal(diagnostic.channel,'expert');
  assert.deepEqual(diagnostic.versions,{expert:expertVersion,builtInSkill:expertVersion,core:coreVersion});
  assert.equal(diagnostic.onlineSupported,false);
  assert.equal(diagnostic.gateway,null);
  assert.equal(diagnostic.marketplaceVersion,null);
  assert.match(diagnostic.updateHint,/云电脑/);
  const sync=run('sync');
  assert.equal(sync.status,3,sync.stderr);
  assert.match(sync.stderr,/已有阅读材料/);
  const rejected=run('auth','import',config);
  assert.equal(rejected.status,2,rejected.stderr);
  assert.doesNotMatch(doctor.stdout+sync.stderr+rejected.stderr,new RegExp(secret));
  assert.equal(JSON.parse(readFileSync(config,'utf8')).key,secret);
  const previous=demoProfile();
  previous.mode='live';
  const account='0123456789abcdef0123';
  const oldFile=join(env.READING_DATA_DIR,'profile-'+account+'.json');
  mkdirSync(env.READING_DATA_DIR,{recursive:true});
  const oldProfile=JSON.stringify(previous);
  writeFileSync(oldFile,oldProfile);
  assert.equal(JSON.parse(run('books').stdout).total,0);
  assert.equal(JSON.parse(run('history').stdout).profiles[0].account,account);
  assert.equal(run('restore-history',account).status,0);
  assert.equal(JSON.parse(run('book','demo-mountain').stdout).book.title,'山间来信');
  assert.equal(readFileSync(oldFile,'utf8'),oldProfile);
});

test('packaged WorkBuddy connector uses the declared credential for scoped sync and keeps it out of results',async()=>{
  if (!process.env.READING_SUITE_CONNECTOR || join(process.env.READING_SUITE_CONNECTOR, 'data') !== process.env.READING_DATA_DIR) {
    const packed=spawnSync(process.execPath,['scripts/package-connector.mjs'],{cwd:root,encoding:'utf8'});
    assert.equal(packed.status,0,packed.stderr);
  }
  const packageDir=join(root,'dist/connector/reading-buddy-connector');
  const meta=JSON.parse(readFileSync(join(packageDir,'connector-meta.json'),'utf8'));
  const manifest=JSON.parse(readFileSync(join(packageDir,'mcp.json'),'utf8')).mcpServers[meta.source];
  const field=JSON.parse(readFileSync(join(packageDir,'token-schema.json'),'utf8')).fields[0];
  assert.equal(meta.version,connectorVersion);
  assert.equal(meta.auth_mode,'token');
  assert.equal(field.type,'password');
  assert.equal(manifest.env[field.key],'${'+field.key+'}');

  const dir=mkdtempSync(join(tmpdir(),'reading-connector-review-'));
  const disconnected=new Client({name:'disconnected',version:'1.0.0'});
  const noAuthDir=join(dir,'disconnected');
  mkdirSync(noAuthDir);
  // An unreadable offline profile must not prevent a component-only self-check.
  writeFileSync(join(noAuthDir,'profile-unconnected.json'),'not a profile');
  try {
    await disconnected.connect(new StdioClientTransport({command:process.execPath,args:manifest.args,cwd:packageDir,
      env:{...process.env,[field.key]:'',READING_DATA_DIR:noAuthDir,READING_CONFIG_DIR:dir}}));
    const call=async command=>(await disconnected.callTool({name:'reading_buddy_task',arguments:{command}})).structuredContent;
    const check=await call('doctor');
    assert.equal(check.state,'needs-auth');
    assert.equal(check.versions.connector,connectorVersion);
    assert.equal(check.configured,false);
    assert.equal(check.onlineSupported,true);
    assert.doesNotMatch(JSON.stringify(check),/bookmarkCount|historyAvailable|syncedAt|unconnected|profile-/);
    for(const cmd of ['sync','status','history','bookmarks'])assert.equal((await call(cmd)).error.code,3);
  } finally { await disconnected.close(); }
  const secret='wrk-ConnectorReviewFixture012345';
  const fixture=join(dir,'gateway.mjs');
  writeFileSync(fixture,`
    import assert from 'node:assert/strict';
    globalThis.fetch=async(url,{headers,body})=>{
      assert.equal(url,'https://i.weread.qq.com/api/agent/gateway');
      assert.equal(headers.Authorization,'Bearer '+process.env.WEREAD_API_KEY);
      const {api_name}=JSON.parse(body);
      if(api_name==='/store/search')return Response.json({upgrade_info:{}});
      const fixtures={
        '/readdata/detail':{readLongest:[],readTimes:{},totalReadTime:1200,readDays:1},
        '/shelf/sync':{books:[{bookId:'b1',title:'模拟同步书',author:'作者',finishReading:0}]},
        '/user/notebooks':{books:[],totalBookCount:1,totalNoteCount:0}
      };
      assert.ok(fixtures[api_name],'基础同步只能访问书架、统计和笔记目录');
      return {ok:true,status:200,json:async()=>fixtures[api_name]};
    };
  `);
  const client=new Client({name:'reading-review',version:'1.0.0'});
  const transport=new StdioClientTransport({
    command:process.execPath,args:manifest.args,cwd:packageDir,
    env:{...process.env,[field.key]:secret,READING_DATA_DIR:join(dir,'data'),READING_CONFIG_DIR:dir,
      NODE_OPTIONS:'--import='+pathToFileURL(fixture).href}
  });
  try {
    await client.connect(transport);
    const call=async args=>{
      const response=await client.callTool({name:'reading_buddy_task',arguments:args});
      assert.equal(JSON.stringify(response).includes(secret),false);
      return response.structuredContent;
    };
    assert.equal((await client.listTools()).tools.length,9);
    const ui=await client.callTool({name:'reading_ui_state',arguments:{mode:'demo'}});
    assert.equal(ui._meta.readingData.connection.connectorVersion,connectorVersion);
    assert.equal(ui._meta.readingData.connection.connected,false);
    const doctor=await call({command:'doctor'});
    assert.equal(doctor.configured,true);
    assert.deepEqual(doctor.versions,{core:coreVersion,connector:connectorVersion});
    assert.equal(doctor.channel,'connector');
    assert.equal(doctor.version,`${connectorVersion}-connector`);
    assert.equal((await call({command:'sync',options:{scope:'basic'}})).ok,true);
    const range={start:'2024-02-28',end:'2024-02-29'};
    const review=await call({command:'review',options:{period:'custom',...range}});
    assert.deepEqual(review.range,range);
    assert.equal(review.stats.totalSeconds,null);
    assert.equal((await call({command:'books'})).books[0].title,'模拟同步书');
    assert.equal((await call({command:'notes',positionals:['b1']})).metadataOnly,true);
    const input={title:'模拟书签',parent:null,question:'为什么？',judgment:'我的看法',
      excerpt:'原文',nextQuestion:'后面还会出现吗？'};
    assert.equal((await call({command:'bookmark-save',input})).error.code,2);
    const saved=await call({command:'bookmark-save',input,confirmed:true});
    assert.equal(saved.ok,true);
    assert.equal((await call({command:'bookmark-resume',positionals:[saved.key]})).entries[0].judgment,'我的看法');
    assert.equal((await call({command:'draft',options:{'reflection-file':fixture}})).error.code,2);
    const rejected=await call({command:'find-book',positionals:['模拟同步书']});
    assert.match(rejected.error.message,/WorkBuddy 连接器/);
    assert.doesNotMatch(rejected.error.message,/专家发布方|独立 Skill/);
    assert.equal(existsSync(join(dir,'credentials.json')),false);
  } finally {
    await client.close();
  }
});

test('archive: independent workspace, scoped weekly report and demo separation without network',()=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-p0-'));
  const zip=join(root,`dist/expert/reading-buddy-expert-${expertVersion}.zip`);
  assert.equal(spawnSync('unzip',['-q',zip,'-d',dir]).status,0);
  const bin=join(dir,'reading-buddy-expert/skills/reading-buddy-local/scripts/reading-buddy.mjs');
  const env={...process.env,READING_DATA_DIR:join(dir,'data'),READING_CONFIG_DIR:join(dir,'config'),
    WEREAD_API_KEY:'',READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
  function run(args,input,code=0){
    const argv=[bin,...args];
    if(input){writeFileSync(join(dir,'input.json'),JSON.stringify(input));argv.push('--input','input.json');}
    const r=spawnSync(process.execPath,argv,{cwd:dir,env,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr||r.stdout);
    return JSON.parse(code?r.stderr:r.stdout);
  }
  const doctor=run(['doctor']);
  assert.equal(doctor.state,'empty');
  assert.doesNotMatch(doctor.hint,/授权|同步|登录|联网/);
  assert.equal(doctor.version,`${expertVersion}-skill`);
  assert.deepEqual(run(['bookmark-continue']),{ok:true,state:'empty'});
  const empty=run(['workspace']);
  assert.deepEqual(empty.areas,['today','review']);
  assert.match(readFileSync(empty.path,'utf8'),/贴一句开始/);
  assert.equal(run(['review']).availableBookmarks,0);
  assert.equal(run(['review','--period','last-week']).title,'上周阅读复盘');
  assert.equal(run(['review','--period','last-month']).title,'上月阅读复盘');
  const custom=run(['review','--period','custom','--start','2024-02-29','--end','2024-03-01']);
  assert.deepEqual(custom.range,{start:'2024-02-29',end:'2024-03-01'});
  run(['review','--period','custom','--start','2024-02-30','--end','2024-03-01'],null,2);
  run(['review','--output','missing.html'],null,2);
  assert.ok(!existsSync(join(dir,'missing.html')));
  const first=run(['bookmark-save'],{title:'门灯',parent:null,question:'谁会看到灯？',excerpt:'他换了只新灯泡。',judgment:'他还盼着她回来。',nextQuestion:'她回来了么？'});
  const second=run(['bookmark-save'],{title:'门灯',parent:first.id,question:'谁会看到灯？',excerpt:'新房客给钱，他没收。',judgment:'我改主意了，他是怕新房客摸黑。',nextQuestion:'他还留下了什么？'});
  assert.equal(first.entryCount,1);
  assert.equal(first.recordDays,1);
  assert.equal(second.entryCount,2);
  const latest=run(['bookmark-continue']);
  assert.equal(latest.state,'resume');
  assert.equal(latest.id,second.id);
  assert.equal(latest.judgment,'我改主意了，他是怕新房客摸黑。');
  assert.equal(latest.nextQuestion,'他还留下了什么？');
  assert.equal(latest.opening,'上次读《门灯》时，你说：“我改主意了，他是怕新房客摸黑。”\n\n他还留下了什么？');
  assert.doesNotMatch(JSON.stringify(latest),/还盼着|给钱/);
  const directory=run(['bookmarks']).books[0];
  const resumed=run(['bookmark-resume',first.key]);
  for(const item of [directory,resumed]){
    assert.equal(item.entryCount,2);
    assert.equal(item.recordDays,second.recordDays);
  }
  assert.doesNotMatch(JSON.stringify(directory),/新房客|还盼着/);
  const card=run(['save-card'],{title:'从门灯读到的善意',body:'新证据不等于动机。<script>bad()</script>',origin:'workbuddy'}).card;
  run(['save-card'],{title:'另一本书',body:'PRIVATE_OTHER_BOOK'});
  run(['save-card'],{title:'旧复盘',kind:'weekly',body:'NO_RECURSIVE_REVIEW'});
  const index=run(['review']);
  assert.equal(index.availableCards,2);
  assert.equal(index.availableBookmarks,2);
  assert.equal(index.scope,'catalog');
  assert.doesNotMatch(JSON.stringify(index),/她回来|新房客|新证据|PRIVATE_|NO_RECURSIVE|动机/);
  const workspace=run(['workspace']);
  const visible=readFileSync(workspace.path,'utf8').split('<script>')[0];
  assert.match(visible,/《门灯》 2 条讨论记录/);
  assert.match(visible,/从门灯读到的善意/);
  assert.doesNotMatch(visible,/id="page-growth"|id="open-review"/);
  assert.doesNotMatch(visible,/复制续聊提问/);
  assert.doesNotMatch(visible,/复制观点变化提问/);
  assert.doesNotMatch(visible,/复制每周一问/);
  assert.match(readFileSync(join(dir,'reading-buddy-expert/skills/reading-buddy-local/references/examples.md'),'utf8'),/虚构.*山中邮局/);
  assert.doesNotMatch(visible,/复制书评提问/);
  assert.doesNotMatch(visible,/待同步|同步微信读书|连接微信读书|找对这段|已续谈/);
  const args=['review','--period','weekly','--bookmark-ids',second.id+','+first.id,'--card-ids',card.id];
  const chosen=run(args);
  assert.match(chosen.body,/起初.*盼着她回来[\s\S]*后来.*新房客摸黑[\s\S]*新房客给钱[\s\S]*他还留下了什么/);
  assert.match(chosen.body,/AI 整理[\s\S]*新证据/);
  assert.doesNotMatch(chosen.body,/PRIVATE_|NO_RECURSIVE|同步|0分钟/);
  const dest=join(dir,'week.html');
  run([...args,'--output',dest]);
  const html=readFileSync(dest,'utf8');
  assert.match(html,/他还盼着她回来/);
  assert.match(html,/&lt;script&gt;bad/);
  assert.doesNotMatch(html,/PRIVATE_|NO_RECURSIVE|另一本书|<script>|__READING_REPORT__/);
  assert.equal(statSync(dest).mode&0o777,0o600);
  run([...args,'--output',dest],null,2);
  assert.equal(readFileSync(dest,'utf8'),html);
  run(['review','--bookmark-ids','unknown'],null,2);
  run(['review','--card-ids',first.id],null,2);
  run(['review','--bookmark-ids',first.id,'--mode','demo'],null,2);
  const demo=run(['workspace','--mode','demo']);
  assert.notEqual(workspace.path,demo.path);
  assert.doesNotMatch(readFileSync(demo.path,'utf8'),/PRIVATE_OTHER_BOOK|门灯/);
  assert.equal(run(['review','--period','monthly']).availableBookmarks,2);
  const other=run(['bookmark-save'],{title:'桥边',parent:null,question:'谁在等？',excerpt:'夜半无声',judgment:'他在等船',nextQuestion:'船来了么？'});
  const choices=run(['bookmark-continue']);
  assert.equal(choices.state,'choose');
  assert.deepEqual(choices.books.map(b=>b.title),['桥边','门灯']);
  for(const book of choices.books) assert.deepEqual(Object.keys(book).sort(),['key','savedAt','title']);
  assert.deepEqual(run(['bookmark-continue',first.key]),latest);
  assert.equal(run(['bookmark-continue',other.key]).judgment,'他在等船');
  const journey=['journey',first.key];
  const catalog=run(journey);
  assert.deepEqual(catalog.items.map(b=>b.id),[first.id,second.id]);
  assert.doesNotMatch(JSON.stringify(catalog),/还盼着|新房客|等船/);
  const request=[...journey,'--bookmark-ids',second.id+','+first.id];
  const preview=run(request);
  assert.ok(preview.markdown.indexOf('还盼着')<preview.markdown.indexOf('新房客'));
  assert.doesNotMatch(preview.markdown,/等船/);
  run([...journey,'--bookmark-ids',first.id+','+other.id],null,2);
  run([...journey,'--bookmark-ids',first.id+','+first.id],null,2);
  run([...journey,'--output','catalog.md'],null,2);
  const md=run([...request,'--output','journey.md']).path;
  assert.equal(readFileSync(md,'utf8'),preview.markdown);
  assert.equal(statSync(md).mode&0o777,0o600);
  writeFileSync(md,'保留手稿');
  run([...request,'--output',md],null,2);
  assert.equal(readFileSync(md,'utf8'),'保留手稿');
  const same=run(['bookmark-save'],{title:'桥边',parent:other.id,question:'谁在等？',excerpt:'<img src="x">',judgment:'他在等船',nextQuestion:'船来了么？'});
  const unchanged=run(['journey',other.key,'--bookmark-ids',other.id+','+same.id]).markdown;
  assert.match(unchanged,/首尾判断文字相同/);
  assert.doesNotMatch(unchanged,/<img/);
  run(['revisit'],null,2);
  run(['revisit',first.key,'--bookmark-ids',other.id],null,2);
  run(['revisit',first.key,'--bookmark-ids',''],null,2);
  const prompt=run(['revisit',first.key]);
  assert.equal(prompt.question,'他还留下了什么？');
  assert.doesNotMatch(JSON.stringify(prompt),/新房客|等船/);
  const pool=['revisit','--bookmark-ids',first.id+','+other.id];
  assert.deepEqual(run(pool),run(pool));
  assert.equal(run(['revisit',first.key,'--kind','latest']).excerpt,'新房客给钱，他没收。');
  assert.equal(run(['revisit','--kind','random','--bookmark-ids',first.id]).excerpt,'他换了只新灯泡。');
  const plan=run(['weekly-plan','--weekday','7','--time','20:00','--timezone','Asia/Shanghai']);
  assert.equal(plan.state,'preview');
  assert.doesNotMatch(JSON.stringify(plan),/桥边|门灯|新房客/);
  run(['weekly-plan','--weekday','8','--time','20:00','--timezone','Asia/Shanghai'],null,2);
  run(['weekly-plan','--weekday','7','--time','25:00','--timezone','Asia/Shanghai'],null,2);
  run(['weekly-plan','--weekday','7','--time','20:00','--timezone','wrong/zone'],null,2);
  assert.match(chosen.body,/首尾表述不同/);
  run(['bookmark-continue','missing'],null,4);
  run(['bookmark-continue',other.key,'--mode','demo'],null,4);
});

function isolatedExpert(t){
  const dir=mkdtempSync(join(tmpdir(),'reader-acceptance-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const version=JSON.parse(readFileSync(join(out,'.codebuddy-plugin/plugin.json'))).version;
  const archive=join(root,'dist/expert/reading-buddy-expert-'+version+'.zip');
  assert.equal(spawnSync('unzip',['-q',archive,'-d',dir]).status,0);
  const bin=join(dir,'reading-buddy-expert/skills/reading-buddy-local/scripts/reading-buddy.mjs');
  function run(args,input,code=0,space='a'){
    const env={...process.env,READING_DATA_DIR:join(dir,space),READING_CONFIG_DIR:join(dir,'config'),
      WEREAD_API_KEY:'',READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
    const argv=[bin,...args];
    if(input){writeFileSync(join(dir,'payload.json'),JSON.stringify(input));argv.push('--input','payload.json');}
    const r=spawnSync(process.execPath,argv,{cwd:dir,env,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr||r.stdout);
    return JSON.parse(code?r.stderr:r.stdout);
  }
  const save=(title,judgment,parent=null)=>run(['bookmark-save'],{title,judgment,parent,
    excerpt:'渡船停开，钟声依旧。',question:'钟声给谁听？',nextQuestion:'船夫走了以后呢？'});
  return {run,save,dir};
}

test('portrait: preview is private, revisions guard edits and clearing survives old backups',t=>{
  const {run,save}=isolatedExpert(t);
  const a=save('钟楼','给船夫。'),b=save('钟楼','也给岸上的人。',a.id);
  save('无关书名','不要返回');
  const payload={ids:[b.id,a.id],genres:['小说'],topics:['<script>alert(1)</script>'],style:'compare'};
  const preview=run(['portrait','preview'],payload);
  assert.equal(preview.books.length,1);
  assert.deepEqual(preview.books[0].comparisons,[[a.id,b.id]]);
  assert.deepEqual(preview.recurring[0].ids,[a.id,b.id]);
  assert.doesNotMatch(JSON.stringify(preview),/无关书名|不要返回|岸上的人|渡船停开/);
  assert.equal(run(['portrait']).state,'empty');
  run(['portrait','preview'],{...payload,ids:[a.id,a.id]},2);
  run(['portrait','preview','--mode','demo'],payload,2);
  const saveProfile=['portrait','save','--revision'];
  const stored=run([...saveProfile,preview.revision],payload);
  assert.equal(run(['portrait']).revision,stored.revision);
  assert.equal(run(['bookmark-continue',a.key]).coaching,'对照不同解释');
  const html=readFileSync(run(['workspace']).path,'utf8');
  assert.doesNotMatch(html,/我的阅读画像/);
  assert.doesNotMatch(html,/<script>alert/);
  run([...saveProfile,preview.revision],payload,2);
  const fixed=run([...saveProfile,stored.revision],{...payload,genres:['散文'],style:'apply'});
  assert.deepEqual(run(['portrait']).selection.genres,['散文']);
  run(['backup','export','copy.json']);
  run(['backup','import','copy.json'],null,0,'other');
  assert.equal(run(['portrait'],null,0,'other').selection.style,'apply');
  run(['portrait','clear','--revision',stored.revision],null,2);
  run(['portrait','clear','--revision',fixed.revision]);
  run(['backup','import','copy.json']);
  assert.equal(run(['portrait']).state,'empty');
  assert.equal(run(['bookmark-continue',a.key]).coaching,undefined);
  assert.equal(run(['bookmark-resume',a.key]).total,2);
});

test('practice archive: active recall, scoped evidence, reminders and safe removal',t=>{
  const {run,save}=isolatedExpert(t);
  const a=save('钟楼','给船夫指路。');
  const other=save('别的书','未授权内容');
  const p=(op,...flags)=>['practice',op,...flags];
  const add={ids:[a.id]};
  assert.equal(run(p('next')).state,'none');
  run(p('add'),{ids:[a.id,other.id],days:[1,1,2,3,4]},2);
  run(p('add'),{ids:[a.id,'b'.repeat(64)]},2);
  run(p('add','--mode','demo'),add,2);
  assert.equal(run(p('list')).total,0);
  assert.equal(run(p('add'),add).added,1);
  assert.equal(run(p('add'),add).added,0);
  const prompt=run(p('next'));
  assert.equal(prompt.stage,1);
  assert.doesNotMatch(JSON.stringify(prompt),/船夫|渡船|别的书|未授权内容|judgment|excerpt/);
  assert.deepEqual(run(p('next')),prompt);
  const flags=['--id',a.id,'--revision',prompt.revision];
  const revealed=run(p('reveal',...flags));
  assert.equal(revealed.judgment,'给船夫指路。');
  assert.equal(revealed.opening,'《钟楼》\n原摘录：“渡船停开，钟声依旧。”\n当时的判断：“给船夫指路。”');
  assert.doesNotMatch(JSON.stringify(revealed),/未授权内容/);
  assert.equal(run(p('notice')).action,'silent');
  run(p('reminders','--setting','on','--mode','demo'),null,2);
  assert.equal(run(p('reminders','--setting','on')).hostScheduled,false);
  const notice=run(p('notice'));
  assert.equal(notice.action,'send');
  assert.doesNotMatch(JSON.stringify(notice),/船夫|钟楼|渡船|id":/);
  assert.equal(run(p('notice')).action,'silent');
  run(['backup','export','plan.json']);
  run(['backup','import','plan.json'],null,0,'copy');
  assert.equal(run(p('list'),null,0,'copy').reminders,false);
  assert.equal(run(p('list'),null,0,'copy').total,1);
  const report=run(['workspace']);
  assert.doesNotMatch(readFileSync(report.path,'utf8'),/今天有 1 条待复习/);
  const paused=run(p('pause',...flags));
  assert.equal(paused.paused,1);
  assert.equal(run(p('next')).state,'none');
  run(p('reveal',...flags),null,2);
  const current=run(p('resume','--id',a.id,'--revision',paused.item.revision));
  const rate=p('rate','--id',a.id,'--revision',current.item.revision,'--result','good');
  const rated=run(rate);
  assert.equal(rated.item.step,1);
  assert.equal(rated.receipt,'已记为想起来了。下次复习日期：'+rated.item.due+'。');
  assert.equal(rated.due,0);
  run(rate,null,2);
  assert.equal(run(p('next')).state,'none');
  run(p('remove','--id',a.id,'--revision',rated.item.revision));
  run(['backup','import','plan.json']);
  assert.equal(run(p('list')).total,0);
  assert.equal(run(['bookmark-resume',a.key]).total,1);
});

test('cross-book: use only selected evidence and reject unsupported attribution',t=>{
  const {run,save}=isolatedExpert(t);
  const a=save('钟楼','给船夫。'),b=save('渡口','给旅客。'),c=save('秘密','未授权');
  const d=save('钟楼','给居民。',a.id);
  const plan={theme:'钟声的意义',ids:[a.id,b.id]};
  const preview=run(['cross'],plan);
  assert.equal(preview.bookCount,2);
  assert.match(preview.markdown,/跨书同题 · S1、S2/);
  assert.doesNotMatch(JSON.stringify(preview),/未授权|秘密|居民/);
  for(const ids of [[a.id,d.id],[a.id,a.id]])run(['cross'],{...plan,ids},2);
  const insight={kind:'互补',text:'<script>两个视角</script>',refs:plan.ids};
  run(['cross'],{...plan,insights:[{...insight,refs:[a.id,c.id]}]},2);
  run(['cross','--mode','demo'],plan,2);
  const full={...plan,insights:[insight]};
  const dest=run(['cross','--output','pair.md'],full).path;
  assert.match(readFileSync(dest,'utf8'),/AI 解读[\s\S]*互补 · S1、S2[\s\S]*&lt;script/);
  assert.equal(statSync(dest).mode&0o777,0o600);
  run(['cross','--output','pair.md'],plan,2);
});

test('actions: preview, same-day edit, pause, outcome and backup isolation',t=>{
  const {run,save}=isolatedExpert(t);
  const source=save('窗前','换个位置读。');
  const act=(op,body,code=0)=>run(['action',op],body,code);
  const idea={sourceId:source.id,task:'读一页',measure:'读完一页'};
  const {plan}=act('preview',idea);
  assert.equal(act('list').items.length,0);
  let a=act('add',idea);
  const args=()=>({id:a.id,revision:a.revision});
  assert.equal(act('add',idea).created,false);
  assert.equal(a.unrecorded,1);
  act('check',{...args(),log:{date:plan.end,done:true}},2);
  const before=args();
  a=act('check',{...before,log:{date:plan.start,done:false}});
  assert.equal(a.missed,1);
  act('pause',before,2);
  a=act('check',{...args(),log:{date:plan.start,done:true,note:'读了两页'}});
  assert.equal(a.done,1);
  assert.equal(a.missed,0);
  a=act('pause',args());
  act('check',{...args(),log:{date:a.start,done:false}},2);
  a=act('resume',args());
  assert.doesNotMatch(readFileSync(run(['workspace']).path,'utf8'),/做过 1 天/);
  const outcome={effect:'mixed',reflection:'只能确认今天。'};
  a=act('finish',{...args(),outcome});
  assert.equal(act('show',{id:a.id}).outcome.reflection,outcome.reflection);
  act('resume',args(),2);
  run(['backup','export','action.json']);
  run(['backup','import','action.json'],null,0,'copy');
  assert.equal(run(['action','list'],null,0,'copy').items[0].done,1);
  act('remove',args());
  assert.equal(act('list').items.length,0);
  assert.equal(run(['bookmarks']).books.length,1);
});

test('annual: scope by year, link questions, select favorites and export safe offline HTML',t=>{
  const {run,save}=isolatedExpert(t);
  const a=save('钟楼<script>','原想法'),b=save('钟楼<script>','新想法',a.id);
  const c=save('渡口','只保留关联'),hidden=save('未选书','私人观点');
  const quote={ids:[b.id]};
  assert.equal(run(['quotes','add'],quote).total,1);
  assert.equal(run(['quotes','add'],quote).total,1);
  assert.equal(run(['quotes','show'],quote).quotes[0].excerpt,'渡船停开，钟声依旧。');
  const year=Number(run(['practice','list']).today.slice(0,4));
  const catalog=run(['annual','catalog'],{year});
  assert.doesNotMatch(JSON.stringify(catalog),/私人观点|原想法|渡船停开/);
  const input={year,ids:[a.id,b.id,c.id],quoteIds:[b.id]};
  const cmd=['annual','report'];
  const data=run(cmd,input);
  assert.equal(data.map[0].titles.length,2);
  assert.equal(data.changes.length,1);
  assert.equal(data.entries,undefined);
  run(cmd,{...input,year:year-1},2);
  run(cmd,{...input,quoteIds:[hidden.id]},2);
  const output=run([...cmd,'--output','year.html'],input);
  const html=readFileSync(output.path,'utf8');
  assert.match(html,/钟楼&lt;script&gt;/);
  assert.doesNotMatch(html,/未选书|私人观点|<script|https?:/);
  assert.match(html,/default-src 'none'.*img-src data:/);
  assert.match(html,/同一天，<br>写下的两笔/);
  const images=[...html.matchAll(/<img [^>]*src="(data:image\/[^"]+)"/g)].map(m=>m[1]);
  assert.equal(images.length,2);
  assert.ok(images.every(src=>html.includes(`href="${src}"`)));
  assert.ok(existsSync(join(out,'skills/reading-buddy-local/assets/resvg.wasm')));
  if(process.platform==='darwin'&&existsSync('/System/Library/Fonts/Supplemental/Songti.ttc')){
    for(const image of images){
      assert.ok(image.startsWith('data:image/png;base64,'));
      const bytes=Buffer.from(image.split(',')[1],'base64');
      assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1080,1440]);
    }
  }
  assert.equal(statSync(output.path).mode&0o777,0o600);
  run([...cmd,'--output','year.html'],input,2);
  run(['quotes','remove'],quote);
  run(['quotes','show'],quote,2);
  assert.equal(run(['bookmark-resume',b.key]).total,2);
});

test('coach: scoped personalization, plan preview, saved progress, weekly adjustment and clearing',t=>{
  const {run}=isolatedExpert(t);
  const call=(op,body,code=0)=>run(['coach',op],body,code);
  const input={goal:'让阅读变得容易<script>',books:['窗前','三行日记'],minutes:20,weekdays:[1,2,3,4,5,6,7]};
  run(['portrait','save','--revision','new'],{ids:[],topics:['每日小事'],genres:[],style:'compare'});
  assert.doesNotMatch(JSON.stringify(call('preview',input)),/每日小事/);
  assert.equal(call('today').state,'empty');
  const plan=call('create',{...input,usePortrait:true});
  assert.match(plan.guidance.join(''),/每日小事/);
  assert.equal(plan.weeks[1].book,'三行日记');
  call('create',input,2);
  const log={date:plan.today,minutes:15,note:'我先试着少做一点'};
  const first=call('check',{revision:plan.revision,log});
  assert.equal(first.state,'recorded');
  assert.equal(first.totalMinutes,15);
  call('check',{revision:plan.revision,log},2);
  const amended=call('check',{revision:first.revision,log:{...log,minutes:10}});
  assert.equal(amended.done,1);
  assert.equal(amended.totalMinutes,10);
  const adjusted=call('reflect',{revision:amended.revision,review:{week:1,takeaway:'少量开始',pace:'lighter'}});
  assert.deepEqual(adjusted.weeks.map(w=>w.minutes),[20,15,15,15]);
  const html=readFileSync(run(['workspace']).path,'utf8');
  assert.doesNotMatch(html,/让阅读变得容易&lt;script&gt;/);
  assert.doesNotMatch(html,/每次 15 分钟/);
  const paused=call('pause',{revision:adjusted.revision});
  assert.equal(paused.state,'paused');
  call('check',{revision:paused.revision,log},2);
  const active=call('resume',{revision:paused.revision});
  run(['backup','export','coach.json']);
  run(['backup','import','coach.json'],null,0,'restore');
  const copy=run(['coach','show'],null,0,'restore');
  assert.equal(copy.logs.length,1);
  assert.equal(copy.style,undefined);
  call('clear',{revision:active.revision});
  run(['backup','import','coach.json']);
  assert.equal(call('today').state,'empty');
  assert.equal(run(['portrait']).state,'saved');
});

test('annual: private story follows linked revisions in local time; detachable cards contain only visible text',()=>{
  const make=(i,key,at,question,judgment,parent=null)=>({
    key,title:'私藏书名',id:String(i).repeat(64),savedAt:at,question,judgment,parent,nextQuestion:'私人下次再谈'+i,
    source:{kind:'manual',excerpt:'秘密摘录'}
  });
  const q='家在哪里？';
  const a=make(1,'a','2025-12-31T16:00:00Z',q,'最初的秘密');
  const b=make(2,'b','2026-01-01T18:00:00Z',q,'另一本书里的秘密');
  const c=make(3,'a','2026-01-03T01:00:00Z',q,'后来的秘密',a.id);
  const d=make(4,'d','2026-01-05T11:00:00Z','<script>&问？','不可泄露');
  function report(rows){
    const data=annual({settings:{timeZone:'Asia/Shanghai'},bookmarkEntries:rows},'report',
      {year:2026,ids:rows.map(r=>r.id)});
    return annualHtml(data);
  }
  const html=report([c,b,a,d]);
  assert.match(html,/隔了 2 天/);
  assert.match(html,/带进了 2 本书/);
  assert.match(html,/最初的秘密[\s\S]*猜猜我后来写了什么[\s\S]*后来的秘密/);
  assert.doesNotMatch(html,/<script|秘密摘录|深度聚焦/);
  assert.match(html,/id="choice0"[^>]* checked/);
  const cards=[...html.matchAll(/<img [^>]*base64,([^"]+)"/g)].map(m=>Buffer.from(m[1],'base64').toString());
  assert.equal(cards.length,3);
  assert.doesNotMatch(cards.join(''),/私藏书名|秘密|不可泄露|私人下次|<script/);
  assert.doesNotMatch(cards[0],/家在哪里|隔了|&amp;问/);
  assert.match(cards[1],/家在哪里/);
  assert.match(cards[2].replace(/<[^>]+>/g,''),/&lt;script&gt;&amp;问/);
  const single=report([{...b,question:'长'.repeat(500)}]);
  assert.match(single,/那天，我这样写/);
  assert.doesNotMatch(single,/class="second"|id="choice1"|暂无|隔了 \d+ 天/);
  assert.match(single,new RegExp('长'.repeat(500)));
  const cross=report([b,a]);
  assert.match(cross,/带进了 2 本书/);
  assert.doesNotMatch(cross,/两条相连的讨论记录/);
});

test('packaged expert emits complete JSON for a large saved card',t=>{
  const {run}=isolatedExpert(t);
  const body='读'.repeat(90000);
  const result=run(['save-card'],{title:'长卡片',body});
  assert.equal(result.card.body,body);
});

test('isolated auth probe only checks a synthetic marker and cannot run reading tools',async(t)=>{
  const built=spawnSync(process.execPath,['scripts/build-auth-probe.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const dir=resolve(root,built.stdout.trim());
  t.after(()=>rmSync(resolve(dir,'..'),{recursive:true,force:true}));
  const plugin=JSON.parse(readFileSync(join(dir,'.codebuddy-plugin/plugin.json'),'utf8'));
  assert.notEqual(plugin.name,'reading-buddy-expert');
  const server=JSON.parse(readFileSync(join(dir,plugin.dependencies.mcpServers),'utf8')).mcpServers[plugin.name];
  assert.equal(server['x-workbuddy'].auth.type,'token');
  assert.deepEqual(server.env,{READING_PROBE_INPUT:'${READING_PROBE_INPUT}'});
  for(const value of ['','${READING_PROBE_INPUT}','wrong-input','RB-PROBE-ONLY']){
    const client=new Client({name:'probe-test',version:'1.0.0'});
    try {
      await client.connect(new StdioClientTransport({command:process.execPath,args:server.args,cwd:dir,
        env:{READING_PROBE_INPUT:value,WEREAD_API_KEY:'RB-PROBE-ONLY'}}));
      assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['reading_auth_probe']);
      const response=await client.callTool({name:'reading_auth_probe',arguments:{}});
      assert.deepEqual(JSON.parse(response.content[0].text),{matched:value==='RB-PROBE-ONLY'});
    } finally { await client.close(); }
  }
});

test('bundled direct entry requires consent, caches basic data, resumes one page and honors cooldown across processes',t=>{
  const dir=mkdtempSync(join(tmpdir(),'expert-direct-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const scripts=join(dir,'reading-buddy-expert/skills/reading-buddy-local/scripts');
  assert.equal(spawnSync('unzip',['-q',join(root,'dist/expert/reading-buddy-expert-'+expertVersion+'.zip'),'-d',dir]).status,0);
  const mock=join(dir,'mock.mjs'), log=join(dir,'calls');
  writeFileSync(log,'');
  writeFileSync(mock,`
    import {appendFileSync,readFileSync} from 'node:fs';
    import assert from 'node:assert/strict';
    const real=Date.now();
    Date.now=()=>real+readFileSync(process.env.CALLS,'utf8').split('\\n').length*3100;
    globalThis.fetch=async(url,init)=>{
      const p=JSON.parse(init.body);
      appendFileSync(process.env.CALLS,JSON.stringify(p)+'\\n');
      assert.equal(url,'https://i.weread.qq.com/api/agent/gateway');
      assert.equal(init.headers.Authorization,'Bearer '+process.env.READING_BUDDY_WR_TOKEN);
      assert.equal(p.skill_version,'1.0.7');
      if(process.env.BLOCK)return new Response('{}',{status:Number(process.env.BLOCK),headers:{'Retry-After':'7200'}});
      const data={
        '/readdata/detail':{totalReadTime:60,readTimes:{},upgrade_info:{latest_version:'1.0.8'}},
        '/shelf/sync':{books:[{bookId:'b1',title:'Test'}]},
        '/user/notebooks':{books:[{bookId:'b1',sort:1700000000,reviewCount:2,noteCount:1}],totalBookCount:1,totalNoteCount:3},
        '/book/bookmarklist':{updated:[{bookmarkId:1,markText:'sample'}]},
        '/review/list/mine':{reviews:[{reviewId:1,content:p.synckey?'changed':'first'},{reviewId:p.synckey?3:2,content:'example'}],hasMore:p.synckey?0:1,synckey:123}
      };
      return Response.json(data[p.api_name]);
    };`);
  const env={...process.env,READING_CONFIG_DIR:dir,READING_DATA_DIR:dir,CALLS:log,BLOCK:'',
    READING_BUDDY_WR_TOKEN:'wrk-TestDirectFixture',NODE_OPTIONS:'--import='+pathToFileURL(mock).href};
  const calls=()=>readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  function run(...args){
    const local=args[0]==='--weread-cache'||args[0]==='books';
    const r=spawnSync(process.execPath,[join(scripts,local?'reading-buddy.mjs':'weread.mjs'),...args],{env,encoding:'utf8',timeout:8000});
    assert.doesNotMatch(r.stdout+r.stderr,/wrk-/);
    assert.ok(r.stdout||r.stderr,String(r.error));
    return JSON.parse(r.stdout||r.stderr);
  }
  const initial=run('doctor');
  assert.equal(initial.authorizationVerified,false);
  assert.equal(initial.onlineSupported,true);
  assert.equal(initial.cacheAvailable,false);
  assert.equal(run('sync').ok,false);
  assert.equal(run('sync','--confirm-online','--force').ok,false);
  assert.equal(calls().length,0);
  const sync=()=>run('sync','--confirm-online','--task-id',initial.taskId);
  const notes=()=>run('notes','b1','--confirm-online','--task-id',initial.taskId);
  const first=sync();
  assert.equal(first.cached,false,JSON.stringify(first));
  const cachedAccount=run('doctor');
  assert.equal(cachedAccount.cacheAvailable,true);
  assert.equal(cachedAccount.syncedAt,first.syncedAt);
  assert.equal(cachedAccount.authorizationVerified,false);
  assert.equal(calls().length,4,'检查可用快照不得发起请求');
  assert.equal(sync().cached,true);
  assert.equal(run('books').total,0);
  assert.equal(run('--weread-cache','books').total,1);
  assert.equal(calls().length,4);
  assert.equal(notes().complete,false);
  assert.equal(sync().cached,true);
  const end=notes();
  assert.equal(end.resumed,true);
  assert.equal(end.count,4);
  assert.equal(notes().cached,true);
  const file=join(dir,readdirSync(dir).find(name=>/^profile-[0-9a-f]{20}\.json$/.test(name)));
  const profile=JSON.parse(readFileSync(file,'utf8'));
  const yearInput=join(dir,'yearbook.json');
  writeFileSync(yearInput, JSON.stringify({year:2026}));
  profile.snapshot.notes[0].date='2026-04-01';
  writeFileSync(file,JSON.stringify(profile));
  const report=run('--weread-cache','annual','yearbook','--input',yearInput);
  assert.equal(report.state,'reading',JSON.stringify(report));
  assert.equal(calls().length,7,'年鉴不刷新已选账户');
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(profile));
  const old=new Date(Date.now()-3600000).toISOString();
  profile.snapshot.books[0].notesFetchedAt=old;
  writeFileSync(file,JSON.stringify(profile));
  assert.equal(notes().notesFetchedAt,old);
  assert.equal(calls().length,7);
  assert.equal(calls().at(-1).synckey,123);
  assert.equal(calls().at(-1).count,20);
  for(const status of [429,403]){
    env.READING_BUDDY_WR_TOKEN='wrk-TestDirectFixture'+status;
    env.BLOCK=String(status);
    assert.equal(run('--weread-cache','books').total,0);
    const before=calls().length;
    const stopped=sync();
    assert.ok(Date.parse(stopped.retryAt)-Date.now()>=7200*1000-1000);
    assert.equal(sync().ok,false);
    assert.equal(calls().length,before+1);
  }
  env.READING_BUDDY_WR_TOKEN='';
  assert.equal(sync().ok,false);
  assert.equal(run('doctor').configured,false);
  assert.equal(run('doctor').cacheAvailable,false);
  assert.equal(calls().length,9);
});

function annualFixture(title) {
  const p=demoProfile();
  p.mode='live';
  const s=p.snapshot;
  s.syncedAt='2026-09-17T12:00:00Z';
  Object.assign(s.books[0],{title,lastRead:Date.parse('2025-12-31T17:00:00Z')/1000,highlightCount:312});
  s.notes=[{...s.notes[0],title,date:'2026-01-02',thought:'仅限本年证据',quote:'书中的疑问'},
    {...s.notes[1],title,date:'2025-12-30',quote:'不可输出的旧年正文'}];
  s.weekly={...s.weekly,start:'2026-01-01',end:'2026-01-07',days:{'2026-01-01':3600},fetchedAt:'2026-01-08T00:00:00Z'};
  s.monthly={...s.weekly,days:{'2026-01-01':1200},fetchedAt:'2026-01-02T00:00:00Z'};
  s.dailyHistory={'2026-01-01':{seconds:2400,fetchedAt:'2026-01-03T00:00:00Z'},
    '2026-02-01':{seconds:1800,fetchedAt:s.syncedAt}};
  return p;
}

test('yearbook: cached year without bookmarks works offline, with measured hours and one private interactive HTML',t=>{
  const {run,dir}=isolatedExpert(t);
  const cmd=['annual','yearbook'], input={year:2026};
  assert.equal(run(cmd,input).state,'empty');
  const file=join(dir,'a','profile-unconnected.json');
  const current=JSON.stringify(annualFixture('当前空间的书'));
  writeFileSync(file,current);
  const catalog=run(['annual','catalog'],input);
  assert.equal(catalog.records.length,0);
  assert.equal(catalog.cache.available,true);
  const first=run(cmd,input);
  assert.equal(first.state,'reading');
  assert.deepEqual(run(['annual','report'],input),first);
  assert.deepEqual(run(cmd,{request:'我的2026年度报告'}),first);
  assert.equal(run(['annual','locate'],input).state,'unlisted');
  const stats={...input,statisticsOnly:true};
  run(cmd,{...stats,flow:{step:'start'}},2);
  const r=run(cmd,stats);
  assert.equal(r.analysis,'statistics');
  assert.equal(r.reviewed,false);
  assert.equal(r.state,'ready');
  assert.deepEqual([r.books,r.notes,r.hours],[1,1,1.5]);
  assert.deepEqual(r.files,[r.path]);
  assert.deepEqual(readdirSync(resolve(r.path,'..')),['2026_annual_cognitive_report.html']);
  assert.match(r.coverage,/2026-09-17.*日统计 2 天/);
  assert.doesNotMatch(JSON.stringify(r),/仅限本年证据|当前空间的书/);
  if(process.platform!=='win32')assert.equal(statSync(r.path).mode&0o777,0o600);
  const html=readFileSync(r.path,'utf8');
  assert.doesNotMatch(html,/不可输出的旧年正文|\/api\/agent\/gateway/);
  assert.doesNotMatch(html,/id="next-slide"|id="archive"|仅限本年证据|当前空间的书|书中的疑问|你是什么样的人？<\/h2>/);
  assert.match(html,/年度阅读统计/);
  assert.match(html,/<details id="reading-data" open>/);
  for(const plot of ['chart-hours','chart-thoughts','chart-notes']) assert.ok(html.includes('id="'+plot+'"'));
  assert.match(html,/default-src 'none'/);
  const output=join(dir,'private');
  assert.equal(run(['annual','report','--output',output],stats).state,'ready');
  if(process.platform!=='win32')assert.equal(statSync(output).mode&0o777,0o700);
  run([...cmd,'--output',output],stats,2);
  run([...cmd,'--mode','demo'],input,2);
  run(['sync-incremental','book','--confirm-online'],null,2);
  assert.equal(run(cmd,input,0,'other').state,'empty');
  assert.equal(readFileSync(file,'utf8'),current);
});

test('yearbook: explicit backup is read-only and selected judgments do not include siblings',t=>{
  const {run,dir,save}=isolatedExpert(t);
  const chosen=save('选择的书','只输出这一条判断');
  save('另一册','绝不带入的判断');
  const file=join(dir,'a','profile-unconnected.json');
  const original=readFileSync(file,'utf8');
  const p=JSON.parse(original);
  const year=Number(new Intl.DateTimeFormat('en',{timeZone:p.settings.timeZone,year:'numeric'}).format(new Date(p.bookmarkEntries[0].savedAt)));
  const cmd=['annual','yearbook'];
  assert.equal(run(cmd,{year}).state,'empty');
  const selected={year,bookmarkIds:[chosen.id]};
  const r=run(cmd,selected);
  assert.equal(r.state,'reading');
  const sample=run(cmd,{...selected,flow:{step:'read',run:r.run,page:1}});
  assert.match(JSON.stringify(sample.records),/只输出这一条判断/);
  assert.doesNotMatch(JSON.stringify(sample.records),/绝不带入的判断/);
  run(cmd,{year:year-1,bookmarkIds:[chosen.id]},2);
  const backup=join(dir,'backup.json');
  const data=JSON.stringify(annualFixture('只属于备份的书'));
  writeFileSync(backup,data);
  const b=run(cmd,{year:2026,backup,theme:'starry',template:'steady'});
  assert.equal(b.state,'reading');
  const batch=run(cmd,{year:2026,backup,flow:{step:'read',run:b.run,page:1}});
  assert.match(JSON.stringify(batch.records),/只属于备份的书/);
  assert.doesNotMatch(JSON.stringify(batch.records),/只输出这一条判断/);
  assert.equal(readFileSync(file,'utf8'),original);
  assert.equal(readFileSync(backup,'utf8'),data);
  writeFileSync(backup,JSON.stringify(demoProfile()));
  run(cmd,{year:2026,backup},2);
});

test('yearbook: explicit JSON, scoped Markdown and daily reports, no scanning or invented hours',t=>{
  const {run,dir}=isolatedExpert(t);
  const cmd=['annual','yearbook'],year=2026,input=join(root,'annual-report/example.json');
  assert.equal(run(cmd,{year,input}).state,'reading');
  assert.equal(run(cmd,{year,input,statisticsOnly:true}).books,3);
  const obsidian=join(dir,'notes'),dailyDir=join(dir,'days');
  for(const d of [obsidian,dailyDir])mkdirSync(d);
  const note='---\ntitle: 指定笔记\nlastReadDate: 2026-02-01\nnoteCount: 99\n---\n# 读书笔记\n> 一段来自笔记的划线\n⏱ 2026-01-01\n';
  writeFileSync(join(obsidian,'book.md'),note);
  writeFileSync(join(dir,'outside.md'),note.replace('指定笔记','范围外的书'));
  if(process.platform!=='win32'){
    symlinkSync(join(dir,'outside.md'),join(obsidian,'sibling.md'));
    symlinkSync(input,join(dir,'link.json'));
    run(cmd,{year,input:join(dir,'link.json')},2);
  }
  writeFileSync(join(dailyDir,'missing.md'),'date: 2026-02-02\n累计阅读时长：45小时');
  writeFileSync(join(dailyDir,'day.md'),'date: 2026-02-01\n阅读时长：1小时30分钟');
  const r=run(cmd,{year,obsidian,dailyDir,statisticsOnly:true});
  assert.deepEqual([r.books,r.notes,r.hours],[1,1,1.5]);
  assert.match(r.coverage,/日统计 1 天/);
  assert.doesNotMatch(readFileSync(r.path,'utf8'),/范围外的书/);
  const daily=run(cmd,{year,dailyDir,statisticsOnly:true});
  assert.equal(daily.hours,1.5);
  assert.doesNotMatch(readFileSync(daily.path,'utf8'),/翻开 0 本/);
  run(cmd,{year,input,obsidian},2);
  run(cmd,{year,input:'https://invalid.test/books.json'},2);
  run(cmd,{year,input:join(dir,'outside.md')},2);
  run(cmd,{year,online:true},2);
});

test('discussion consent, scoped recall, attribution, retries and revocation survive new expert processes',t=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-memory-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const bin=join(out,'skills/reading-buddy-local/scripts/reading-buddy.mjs');
  const env={...process.env,READING_CONFIG_DIR:dir,READING_DATA_DIR:join(dir,'data'),
    READING_BUDDY_WR_TOKEN:'wrk-MemoryFixtureA',READING_OFFLINE_GUARD:'1',
    NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
  const run=(args,input,success=true)=>{
    const r=spawnSync(process.execPath,[bin,...args],{env,encoding:'utf8',input:JSON.stringify(input)});
    assert.equal(r.status===0,success,r.stderr||r.stdout);
    return JSON.parse(r.stdout||r.stderr);
  };
  const mem=(...args)=>run(['memory',...args]);
  const save=(revision,input,ok=true)=>run(['memory','remember','--revision',revision,'--input','-'],input,ok);
  const turn={title:'道德经',question:'不争就是退让吗？',reader:'我还在想。',reasoning:'退让和放弃可能不同。',assistant:'可以从竞争的目标来区分。',parent:null};
  assert.equal(mem('status').enabled,false);
  run(['memory','enable'],undefined,false);
  run(['memory','enable','--consent','--mode','demo'],undefined,false);
  save('invalid',turn,false);
  assert.equal(mem('continue').state,'empty');
  const {revision}=mem('enable','--consent');
  const first=save(revision,turn);
  assert.equal(save(revision,turn).id,first.id);
  const recalled=mem('continue');
  assert.equal(recalled.reader,turn.reader);
  assert.equal(recalled.assistant,turn.assistant);
  assert.equal(recalled.reasoning,turn.reasoning);
  assert.equal(recalled.nextQuestion,turn.question);
  assert.equal(recalled.source,undefined);
  save(revision,{...turn,reader:'过期写入'},false);
  const next=save(revision,{...turn,parent:first.id,reader:'不争可以是选择目标。'});
  assert.equal(run(['bookmark-resume',first.key]).total,2);
  const history=run(['journey',first.key,'--bookmark-ids',[first.id,next.id].join(',')]);
  assert.match(history.markdown,/我的思路/);
  assert.match(history.markdown,/AI 提出的角度/);
  assert.doesNotMatch(history.markdown,/手工摘录|划线/);
  const quote=join(dir,'quote.json');
  writeFileSync(quote,JSON.stringify({ids:[first.id]}));
  run(['quotes','add','--input',quote],undefined,false);
  const old=join(dir,'old.json');
  writeFileSync(old,JSON.stringify({title:'论语',parent:null,excerpt:'学而时习之',question:'怎样学？',judgment:'要实践。',nextQuestion:'如何实践？'}));
  run(['bookmark-save','--input',old]);
  assert.equal(mem('continue').title,'论语');
  assert.equal(mem('continue','--query','道德经').id,next.id);
  assert.equal(mem('continue','--query','道德').state,'empty');
  assert.equal(mem('pause').enabled,false);
  save(revision,{...turn,parent:next.id},false);
  const resumed=mem('enable','--consent');
  assert.notEqual(resumed.revision,revision);
  save(revision,{...turn,parent:next.id},false);
  const backup=join(dir,'export.json');
  run(['backup','export',backup]);
  assert.ok(!readFileSync(backup,'utf8').includes(resumed.revision));
  assert.equal(run(['--weread-cache','memory','status']).enabled,false);
  assert.equal(run(['--weread-cache','memory','continue']).state,'empty');
  run(['--weread-cache','backup','import',backup]);
  assert.equal(run(['--weread-cache','memory','status']).enabled,false);
  assert.equal(run(['--weread-cache','memory','continue','--key',first.key]).id,next.id);
  env.READING_BUDDY_WR_TOKEN='wrk-MemoryFixtureB';
  assert.equal(run(['--weread-cache','memory','continue']).state,'empty');
});

test('installed expert warns on -2038, stays locked across restarts, then applies recovery budgets without probing',t=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-safety-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const scripts=join(out,'skills/reading-buddy-local/scripts');
  const mock=join(dir,'transport.mjs'),log=join(dir,'calls');
  writeFileSync(log,'');
  writeFileSync(mock,`
    import {appendFileSync} from 'node:fs';
    let now=Number(process.env.FAKE_NOW);
    Date.now=()=>now;
    globalThis.setTimeout=(fn,ms)=>{now+=ms;queueMicrotask(fn);};
    globalThis.fetch=async()=>{
      appendFileSync(process.env.CALLS,now+'\\n');
      switch(process.env.REPLY){
        case 'network': throw Error('private fixture');
        case 'plain': return new Response('bad parameters',{status:499});
        case 'nested': return Response.json({data:{errcode:'-2038',errmsg:'private fixture'}});
        case 'text': return new Response('该账号已被限制使用微信读书 API',{status:499});
        case 'denied': return Response.json({errcode:-2038},{status:403,headers:{'Retry-After':'9000'}});
        case '403': return new Response(null,{status:403});
        case '401': return new Response(null,{status:401});
        case '429': return new Response(null,{status:429});
        case 'block': return Response.json({errcode:-2038,errmsg:'private fixture'},{status:499});
        default: return Response.json({errcode:0,totalReadTime:60,books:[],totalBookCount:0,totalNoteCount:0});
      }
    };`);
  const env={...process.env,READING_CONFIG_DIR:dir,READING_DATA_DIR:dir,READING_GATEWAY_PACE_MS:'0',
    CALLS:log,NODE_OPTIONS:'--import='+pathToFileURL(mock).href};
  delete env.CODEBUDDY_TURN_ID;
  let now=Date.now(),user=0;
  const day=86400000,hour=3600000;
  const fresh=()=>{env.READING_BUDDY_WR_TOKEN='wrk-SafetyFixture'+(++user);env.REPLY='success';};
  const calls=()=>readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(Number);
  function run(...args){
    env.FAKE_NOW=String(now);
    const r=spawnSync(process.execPath,[join(scripts,'weread.mjs'),...args],{env,encoding:'utf8',timeout:6000});
    assert.doesNotMatch(r.stdout+r.stderr,/private fixture|wrk-/);
    const result=JSON.parse(r.stdout||r.stderr);
    assert.equal(result.ok,r.status===0);
    return result;
  }
  const doctor=()=>run('doctor'), sync=()=>run('sync','--confirm-online','--task-id','same-task');
  const confirm=()=>run('confirm-unblocked','--confirmed');
  for(const reply of ['nested','text','denied','block']){
    fresh();env.REPLY=reply;
    const n=calls().length;
    const first=sync();
    assert.equal(first.restricted,true,JSON.stringify(first));
    assert.match(first.message,/-2038.*停止联网.*确认解封/);
    assert.equal(first.retryAt,null);
    assert.equal(run('confirm-unblocked').ok,false);
    assert.equal(doctor().requiresConfirmation,true);
    if(reply==='denied'){
      assert.equal(Date.parse(confirm().retryAt),now+9000000);
      assert.equal(sync().ok,false);
    }else{
      now+=10*day;
      assert.match(doctor().warning,/-2038/);
      assert.equal(sync().restricted,true);
    }
    assert.equal(calls().length,n+1);
  }
  const n=calls().length;
  const recovery=confirm();
  assert.equal(Date.parse(recovery.recoveryUntil),now+3*day);
  assert.equal(confirm().ok,false);
  assert.equal(calls().length,n);
  env.REPLY='success';
  assert.equal(sync().ok,true);
  assert.deepEqual(calls().slice(-4),[now,now+5000,now+10000,now+15000]);
  now+=3*day;
  assert.equal(doctor().recoveryUntil,null);
  fresh();
  assert.equal(sync().ok,true);
  assert.deepEqual(calls().slice(-4),[now,now+2000,now+4000,now+6000]);
  // Simulate the last slot in each independent rolling window. The next
  // subrequest must be rejected before it reaches the transport.
  const digest=(value,size)=>createHash('sha256').update(value).digest('hex').slice(0,size);
  const stateFile=()=>join(dir,'request-state-'+digest(env.READING_BUDDY_WR_TOKEN,20)+'.json');
  for(const recovering of [false,true]){
    for(const [index,cap] of (recovering?[6,20,60]:[12,60,180]).entries()){
      fresh();
      const span=[60000,hour,day][index];
      const starts=Array.from({length:cap-1},(_,i)=>now-span+1000+Math.floor(i*(span-1000)/(cap-1)));
      writeFileSync(stateFile(),JSON.stringify({retryAfter:0,starts,recoveryUntil:recovering?now+day:0}));
      const before=calls().length;
      const stop=sync();
      assert.equal(Date.parse(stop.retryAt),now+1000,JSON.stringify(stop));
      assert.equal(calls().length,before+1);
    }
  }
  fresh();
  const almostDone=now+6000;
  writeFileSync(stateFile(),JSON.stringify({retryAfter:0,starts:[50,40,30,20,10].map(seconds=>now-seconds*1000),recoveryUntil:almostDone}));
  assert.equal(Date.parse(sync().retryAt),almostDone);
  now=almostDone;
  assert.equal(doctor().recoveryUntil,null);
  assert.equal(sync().ok,true);
  fresh();
  const tasks=Array.from({length:11},(_,i)=>({id:digest('same-task',32),at:now-hour+i}));
  writeFileSync(stateFile(),JSON.stringify({retryAfter:0,starts:[],tasks}));
  const beforeTask=calls().length;
  assert.match(sync().message,/12 次请求上限/);
  now+=2*hour;
  assert.match(sync().message,/12 次请求上限/);
  assert.equal(calls().length,beforeTask+1);
  assert.equal(run('sync','--confirm-online','--task-id','new-task').ok,true);
  fresh();
  writeFileSync(stateFile(),JSON.stringify({retryAfter:0,starts:Array.from({length:12},(_,i)=>now-140000+i*3000)}));
  const beforeRotate=calls().length;
  assert.equal(run('sync','--confirm-online','--task-id',doctor().taskId).ok,false);
  assert.equal(calls().length,beforeRotate);
  fresh();
  env.CODEBUDDY_TURN_ID='host-turn';
  writeFileSync(stateFile(),JSON.stringify({retryAfter:0,starts:[],tasks:Array.from({length:12},()=>({id:digest('host-turn',32),at:now-hour}))}));
  assert.match(run('sync','--confirm-online','--task-id',doctor().taskId).message,/12 次请求上限/);
  assert.equal(calls().length,beforeRotate);
  delete env.CODEBUDDY_TURN_ID;
  for(const reply of ['plain','network']){
    fresh();env.REPLY=reply;
    const before=calls().length;
    for(let i=0;i<3;i++){
      now+=10000;
      const result=sync();
      assert.equal(result.restricted,false);
      if(i===2)assert.equal(Date.parse(result.retryAt),now+hour/2);
      else assert.equal(result.retryAt,null);
    }
    assert.equal(sync().ok,false);
    assert.equal(calls().length,before+3);
  }
  for(const reply of ['401','403','429']){
    fresh();env.REPLY=reply;
    const before=calls().length;
    const result=sync();
    if(reply==='401')assert.match(result.message,/授权失效/);
    else assert.equal(Date.parse(result.retryAt),now+hour);
    assert.equal(calls().length,before+1);
  }
});

test('annual sync is one opt-in call and a cache-only report cannot backfill missing years',t=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-year-cache-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const scripts=join(out,'skills/reading-buddy-local/scripts'), mock=join(dir,'wire.mjs'),log=join(dir,'calls');
  writeFileSync(log,'');
  writeFileSync(mock,`
    import {appendFileSync} from 'node:fs';
    globalThis.fetch=async(url,init)=>{
      const p=JSON.parse(init.body);
      appendFileSync(process.env.CALLS,JSON.stringify(p)+'\\n');
      if(process.env.DENY==='1')throw Error('unexpected network');
      return Response.json({baseTime:p.baseTime,totalReadTime:7200,readDays:5,readTimes:{[p.baseTime]:1800},private:'never-cache'});
    };`);
  const env={...process.env,READING_CONFIG_DIR:dir,READING_DATA_DIR:dir,READING_BUDDY_WR_TOKEN:'wrk-AnnualFixtureA',
    CALLS:log,NODE_OPTIONS:'--import='+pathToFileURL(mock).href};
  delete env.CODEBUDDY_TURN_ID;
  function run(...args){
    const local=args[0]==='--weread-cache';
    const r=spawnSync(process.execPath,[join(scripts,local?'reading-buddy.mjs':'weread.mjs'),...args],{env,encoding:'utf8',timeout:10000});
    assert.doesNotMatch(r.stdout+r.stderr,/wrk-|never-cache/);
    return JSON.parse(r.stdout||r.stderr);
  }
  const report=year=>{
    writeFileSync(join(dir,'req.json'),JSON.stringify({year,statisticsOnly:true}));
    return run('--weread-cache','annual','yearbook','--input',join(dir,'req.json'));
  };
  const task=run('doctor').taskId;
  assert.equal(report(2024).state,'empty');
  assert.equal(run('sync-year','2024','--confirm-online').ok,false);
  assert.equal(run('sync-year','2024','--task-id',task).ok,false);
  assert.equal(run('sync-year','9999','--confirm-online','--task-id',task).ok,false);
  assert.equal(readFileSync(log,'utf8'),'');
  const sync=()=>run('sync-year','2024','--confirm-online','--task-id',task);
  const first=sync();
  assert.equal(first.cached,false,JSON.stringify(first));
  assert.equal(first.monthly[0],1800);
  assert.equal(first.monthly[1],null);
  env.DENY='1';
  assert.equal(sync().cached,true);
  assert.deepEqual(run('doctor').annualYears,[2024]);
  const result=report(2024);
  assert.equal(result.state,'ready',JSON.stringify(result));
  writeFileSync(join(dir,'req.json'),JSON.stringify({year:2024}));
  const catalog=run('--weread-cache','annual','catalog','--input',join(dir,'req.json'));
  assert.equal(catalog.cache.available,true);
  assert.equal(catalog.cache.annualSyncedAt,first.syncedAt);
  assert.equal(result.hours,2);
  assert.match(result.coverage,/有效阅读 5 天/);
  const html=readFileSync(result.path,'utf8');
  const data=JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(data).sort(),['editions','source','year']);
  assert.match(html,/1 月 · 0.5 小时/);
  assert.match(html,/2 月 · 未记录/);
  assert.match(html,/<b>5<\/b>个阅读日/);
  assert.equal(report(2023).state,'empty');
  const file=join(dir,readdirSync(dir).find(n=>/^profile-[a-f0-9]{20}\.json$/.test(n)));
  assert.doesNotMatch(readFileSync(file,'utf8'),/never-cache/);
  env.READING_BUDDY_WR_TOKEN='wrk-AnnualFixtureB';
  assert.equal(report(2024).state,'empty');
  const call=JSON.parse(readFileSync(log,'utf8'));
  assert.equal(call.mode,'annually');
  assert.equal(call.api_name,'/readdata/detail');
  assert.equal(call.baseTime,Date.parse('2024-01-01T00:00:00+08:00')/1000);
});

test('expert archive declares a private token form, routes sync through bundled MCP and keeps reports offline',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-package-form-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const zip=join(root,'dist/expert/reading-buddy-expert-'+expertVersion+'.zip');
  assert.equal(spawnSync('unzip',['-q',zip,'-d',dir]).status,0);
  const base=join(dir,'plugins/marketplaces/my-experts/plugins/reading-buddy-expert');
  mkdirSync(join(base,'..'),{recursive:true});
  const {renameSync}=await import('node:fs');
  renameSync(join(dir,'reading-buddy-expert'),base);
  const plugin=JSON.parse(readFileSync(join(base,'.codebuddy-plugin/plugin.json'),'utf8'));
  const {mcpServers}=JSON.parse(readFileSync(join(base,plugin.dependencies.mcpServers),'utf8'));
  assert.deepEqual(Object.keys(mcpServers),['reading-buddy-weread']);
  const m=mcpServers['reading-buddy-weread'];
  const form=m['x-workbuddy'].auth;
  assert.equal(form.type,'token');
  const [field]=form.tokenSchema.fields;
  assert.equal(field.type,'password');
  assert.equal(field.required,false);
  assert.equal(form.tokenSchema.docUrl,'https://weread.qq.com/r/weread-skills');
  assert.match(form.tokenSchema.description,/①.*微信读书官网.*②.*登录并复制.*③.*粘贴.*连接/);
  assert.match(field.description,/请勿发到聊天里.*离线.*本轮不再提示/);
  assert.match(field.placeholder,/粘贴/);
  assert.deepEqual(m.env,{[field.key]:'${'+field.key+'}'});
  for(const name of ['README.md','agents/reading-buddy-expert.md','skills/reading-buddy-local/SKILL.md']){
    assert.doesNotMatch(readFileSync(join(base,name),'utf8'),/私下配置|API\s*Key|WEREAD_API_KEY|READING_BUDDY_WR_TOKEN|scripts\/weread\.mjs/i);
  }
  const mock=join(dir,'fake.mjs'),calls=join(dir,'calls');
  writeFileSync(calls,'');
  writeFileSync(mock,`
    import {appendFileSync} from 'node:fs';
    globalThis.fetch=async(url,init)=>{
      appendFileSync(process.env.CALLS,'x');
      const p=JSON.parse(init.body);
      if(url!=='https://i.weread.qq.com/api/agent/gateway'||init.headers.Authorization!=='Bearer wrk-IsolatedFormFixture'||!['annually','weekly'].includes(p.mode))throw Error('unexpected request');
      return Response.json({baseTime:p.baseTime,totalReadTime:10800,readDays:2});
    };`);
  const secret='wrk-IsolatedFormFixture';
  for(const value of ['','${READING_BUDDY_WR_TOKEN}',secret,'']){
    const c=new Client({name:'reading-acceptance',version:'1.0.0'});
    const tr=new StdioClientTransport({command:process.execPath,args:m.args,cwd:'/',
      env:{WORKBUDDY_CONFIG_DIR:dir,[field.key]:value,WEREAD_API_KEY:'wrk-DoNotUseLegacy',READING_CONFIG_DIR:dir,READING_DATA_DIR:dir,CALLS:calls,NODE_OPTIONS:'--import='+pathToFileURL(mock).href}});
    try{
      await c.connect(tr);
      const listed=await c.listTools();
      assert.equal(listed.tools.length,9);
      assert.ok(listed.tools.some(t=>t.name==='reading_open_workspace'));
      assert.ok(listed.tools.some(t=>t.name==='reading_workspace_action'));
      for(const tool of listed.tools)assert.doesNotMatch(JSON.stringify(tool.inputSchema),/secret|token|apiKey|password/i);
      const call=async(name,args={})=>{
        const response=await c.callTool({name:'reading_weread_'+name,arguments:args});
        assert.doesNotMatch(JSON.stringify(response),/wrk-|READING_BUDDY_WR_TOKEN|WEREAD_API_KEY/);
        return response.isError?{ok:false}:JSON.parse(response.content[0].text);
      };
      const info=await call('status');
      assert.equal(info.configured,value===secret);
      const year={year:2025,taskId:info.taskId,confirmed:true};
      assert.equal((await call('sync_year',{...year,confirmed:false})).ok,false);
      if(value!==secret){
        assert.equal((await call('sync_year',year)).ok,false);
        assert.equal((await call('cache',{command:'books'})).ok,false);
        continue;
      }
      const verify=await call('verify',{taskId:info.taskId,confirmed:true});
      assert.deepEqual(verify,{ok:true,authorizationVerified:true,version:expertVersion});
      assert.equal(readFileSync(calls,'utf8'),'x');
      assert.equal((await call('sync_year',year)).totalSeconds,10800);
      assert.equal((await call('sync_year',year)).cached,true);
      assert.equal((await call('cache',{command:'sync'})).ok,false);
      assert.equal((await call('cache',{command:'notes',args:['b1','--refresh']})).ok,false);
      const evidence=await call('cache',{command:'annual',args:['yearbook'],input:{year:2025,brief:{}}});
      assert.equal(evidence.state,'brief');
      const automatic=await call('cache',{command:'annual',args:['yearbook'],input:{request:'我的2025年度报告'}});
      assert.equal(automatic.state,'writing');
      assert.equal(automatic.entries,0);
      assert.equal(automatic.stats.hours,3);
      const story={snapshot:evidence.snapshot,title:'阅读时光',intro:'本地年度统计',question:'哪段时光最值得留下？',
        sections:[{heading:'统计覆盖',blocks:['只有时长']}]};
      const gate=await call('cache',{command:'annual',args:['yearbook'],input:{year:2025,story}});
      assert.equal(gate.state,'reviewRequired');
      const review={draftHash:gate.draftHash,decision:'approve',facts:'已复核年度统计',interpretation:'未推断动机',privacy:'无私人引文'};
      const report=await call('cache',{command:'annual',args:['yearbook'],input:{year:2025,story,review}});
      assert.equal(report.reviewed,true);
      assert.equal(report.analysis,'model');
      assert.equal(report.hours,3,JSON.stringify(report));
      assert.deepEqual(report.files,[report.path]);
      assert.match(report.path,/2025_annual_cognitive_report\.html$/);
    }finally{await c.close();}
  }
  assert.equal(readFileSync(calls,'utf8'),'xx');
});

test('workspace archive: scoped Markdown, confirmation, evidence links and cache-only yearbook', t=>{
 const {run,dir}=isolatedExpert(t),source=join(dir,'selected'),vault=join(dir,'vault');
 mkdirSync(source);mkdirSync(vault);mkdirSync(join(source,'nested'));
 const book=join(source,'study.md'),content=`---
bookId: test-study
title: 《风》]] ![[bad
progress: 67%
author: 甲
category: 小说
readingYear: 2026
annualSeconds: 3600
---
# 高亮划线
## 山上
> 摘录 </script><script>bad()</script> ^one
⏱ 2026-01-01
# 读书笔记
## 河边
> 谁在等风？
💭 只有选中的想法
⏱ 2026-01-02 [原文](https://weread.qq.com/web/reader/test)
`;
 writeFileSync(book,content);writeFileSync(join(source,'nested','secret.md'),content.replaceAll('test-study','outside').replace('山上','NEVER_READ'));
 writeFileSync(join(source,'2026-01-03.md'),'阅读时长：1小时12分钟\n## 《河》\n> 日记摘录\n### 冥想\n> NEVER_READ');
 if(process.platform!=='win32')symlinkSync(join(source,'nested','secret.md'),join(source,'linked.md'));
 const request={kind:'import',paths:[source]},preview=input=>run(['study','preview'],input);
 const apply=(input,rev,code=0,space='a')=>run(['study','apply','--revision',rev,'--consent'],input,code,space);
 const first=preview(request);assert.equal(first.details.books.added,2);assert.equal(first.details.notes.added,3);
 run(['study','apply','--revision',first.revision],request,2);
 apply(request,first.revision,2,'b');
 writeFileSync(book,content+'\n> 新增资料\n');apply(request,first.revision,2);
 assert.doesNotMatch(readFileSync(run(['workspace']).path,'utf8'),/只有选中的想法/);
 writeFileSync(book,content);apply(request,first.revision);
 assert.equal(preview(request).details.notes.added,0);
 const report=()=>readFileSync(run(['workspace']).path,'utf8');const html=report();
 assert.doesNotMatch(html,/NEVER_READ|<script>bad\(\)|src="https?:/);assert.match(html,/connect-src 'none'/);
  assert.ok(executeReport(html).document.getElementById('home').textContent.includes('今日阅读'));
 const data=()=>JSON.parse(report().match(/window\.__READING_REPORT__=(.*);<\/script>/)[1]);
 const d=data();assert.equal(d.notes.length,3);assert.equal(d.days['2026-01-03'].seconds,4320);
 const n=d.notes.find(n=>n.thought);assert.equal(n.chapter,'河边');assert.equal(n.deepLink,'https://weread.qq.com/web/reader/test');
 assert.equal(run(['books']).total,2);
 assert.equal(run(['notes','test-study','--list']).totalLoaded,2);
 const read=run(['study','read'],{refs:[n.ref]});assert.equal(read.items[0].thought,n.thought);assert.doesNotMatch(JSON.stringify(read),/日记摘录/);
 run(['study','read'],{refs:[n.ref],thoughtsOnly:true},2); // Markdown 不是微信读书个人想法
 run(['study','read'],{refs:[n.ref]},2,'b');
 const scope=run(['review','--period','custom','--start','2026-01-01','--end','2026-01-03']);
 assert.equal(scope.availableNotes,3);assert.equal(scope.stats.recordedSeconds,4320);
 const topic={kind:'topic',topic:{question:'风从哪里来？',refs:[n.ref],state:'等待更多证据'}};
 apply(topic,preview(topic).revision);assert.equal(data().topics[0].question,topic.topic.question);
 const legacyDialogue={kind:'dialogue',ref:n.ref,originalDate:n.date,stance:'还没想好',reply:'这次先试试看',letter:'写给当时的自己'};
 run(['study','preview'],legacyDialogue,2);
 run(['study','apply','--revision','bad','--consent'],legacyDialogue,2);
 const exp={kind:'export',directory:vault,refs:[n.ref],question:'../测试]] ![[bad'};
 const plan=preview(exp);assert.deepEqual(readdirSync(vault),[]);
 apply({...exp,refs:[d.notes[0].ref]},plan.revision,2);assert.deepEqual(readdirSync(vault),[]);
 apply(exp,plan.revision);const target=plan.details.target,files=readdirSync(target);
 assert.ok(files.length>=7);const body=files.map(file=>readFileSync(join(target,file),'utf8')).join('\n');
 assert.match(body,/只有选中的想法/);assert.doesNotMatch(body,/日记摘录|这次先试试看|写给当时的自己|!\[\[bad|bad\(\)|profile-|consent/);
 for(const [,k] of body.matchAll(/\[\[([^\]]+)\]\]/g))assert.ok(files.includes(k+'.md'));
 assert.equal(statSync(target).mode&0o777,0o700);assert.equal(statSync(join(target,files[0])).mode&0o777,0o600);
 apply(exp,plan.revision,2);assert.equal(readFileSync(book,'utf8'),content);
 const annual=run(['annual','yearbook'],{year:2026,statisticsOnly:true});assert.equal(annual.state,'ready');assert.equal(annual.hours,1.2);
 assert.equal(run(['annual','locate'],{year:2026,statisticsOnly:true}).path,annual.path);assert.equal(run(['annual','locate'],{year:2026,statisticsOnly:true},0,'b').state,'unlisted');
});

test('cached WorkBuddy launcher accepts signed upgrades, rejects stale signatures and modified entry points', async t=>{
 const {cpSync}=await import('node:fs');
 const dir=mkdtempSync(join(tmpdir(),'reading-signed-update-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const name='reading-buddy-expert',base=join(dir,'plugins/marketplaces/experts/plugins',name);
 cpSync(out,base,{recursive:true});
 const args=JSON.parse(readFileSync(join(base,'.mcp.json'))).mcpServers['reading-buddy-weread'].args;
 assert.ok(!args[1].includes(expertVersion),'saved launcher must not pin this release');
 const env={WORKBUDDY_CONFIG_DIR:dir,HOME:dir,PATH:process.env.PATH,READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
 const start=()=>spawnSync(process.execPath,args,{cwd:dir,env,encoding:'utf8',input:'',timeout:10000});
 const ok=()=>{const r=start();assert.equal(r.status,0,r.stderr.slice(-300));};
 const reject=()=>{const r=start();assert.notEqual(r.status,0);assert.match(r.stderr,/签名|完整性/);};
 ok();
 const entry=join(base,'reading-weread.mjs'),original=readFileSync(entry);
 writeFileSync(entry,'throw Error("must not execute");');reject();writeFileSync(entry,original);
 const seal=join(base,'expert-integrity.json'),saved=JSON.parse(readFileSync(seal));
 writeFileSync(seal,JSON.stringify({...saved,signature:'invalid'}));reject();writeFileSync(seal,JSON.stringify(saved));
 const manifest=join(base,'.codebuddy-plugin/plugin.json'),plugin=JSON.parse(readFileSync(manifest));
 writeFileSync(manifest,JSON.stringify({...plugin,version:'99.0.0'}));reject();writeFileSync(manifest,JSON.stringify(plugin));
 const cache=join(dir,'plugins/cache/experts',name,expertVersion);
 cpSync(base,cache,{recursive:true});rmSync(base,{recursive:true});ok();
 if(process.platform!=='win32'){
  const script=join(cache,'reading-weread.mjs'),outside=join(dir,'other.mjs');
  writeFileSync(outside,original);rmSync(script);symlinkSync(outside,script);reject();
 }
});

test('one saved publisher launcher follows signed releases without trusting a replacement publisher',async t=>{
 const {generateKeyPairSync,sign}=await import('node:crypto');
 const dir=mkdtempSync(join(tmpdir(),'reading-publisher-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const name='reading-buddy-expert',issuer=generateKeyPairSync('ed25519');
 const saved=readFileSync(join(root,'scripts/expert-entry.cjs'),'utf8').replace('__EXPERT_PUBLIC_KEY__',JSON.stringify(issuer.publicKey.export({format:'pem',type:'spki'})));
 const install=(version,key=issuer.privateKey)=>{
  const base=join(dir,'plugins/cache/experts',name,version),prefix='skills/reading-buddy-local/scripts/';
  mkdirSync(join(base,prefix),{recursive:true});mkdirSync(join(base,'.codebuddy-plugin'));
  writeFileSync(join(base,'.codebuddy-plugin/plugin.json'),JSON.stringify({name,version}));
  const hashes={};
  for(const path of ['reading-weread.mjs',prefix+'reading-buddy.mjs',prefix+'weread.mjs']){
   const bytes=`console.log('${version}');`;writeFileSync(join(base,path),bytes);
   hashes[path]=createHash('sha256').update(bytes).digest('hex');
  }
  const signature=sign(null,Buffer.from(JSON.stringify({name,version,hashes})),key).toString('base64');
  writeFileSync(join(base,'expert-integrity.json'),JSON.stringify({hashes,signature}));
 };
 const start=()=>spawnSync(process.execPath,['-e',saved],{cwd:dir,env:{WORKBUDDY_CONFIG_DIR:dir},encoding:'utf8'});
 install('2.6.9');assert.equal(start().stdout.trim(),'2.6.9');
 install('2.6.10');assert.equal(start().stdout.trim(),'2.6.10');
 install('2.7.0',generateKeyPairSync('ed25519').privateKey);
 const stopped=start();assert.notEqual(stopped.status,0);assert.equal(stopped.stdout,'');assert.match(stopped.stderr,/完整性/);
 const unpacked=join(dir,'sandbox-unpacked');
 const prefix='skills/reading-buddy-local/scripts/';
 mkdirSync(join(unpacked,prefix),{recursive:true});mkdirSync(join(unpacked,'.codebuddy-plugin'));
 writeFileSync(join(unpacked,'.codebuddy-plugin/plugin.json'),JSON.stringify({name,version:'3.0.1'}));
 const hashes={};
 for(const path of ['reading-weread.mjs',prefix+'reading-buddy.mjs',prefix+'weread.mjs']){
  const bytes="console.log('sandbox-3.0.1');";writeFileSync(join(unpacked,path),bytes);
  hashes[path]=createHash('sha256').update(bytes).digest('hex');
 }
 const signature=sign(null,Buffer.from(JSON.stringify({name,version:'3.0.1',hashes})),issuer.privateKey).toString('base64');
 writeFileSync(join(unpacked,'expert-integrity.json'),JSON.stringify({hashes,signature}));
 const missingConfig=join(dir,'no-workbuddy-dir');
 const fromCwd=spawnSync(process.execPath,['-e',saved],{cwd:unpacked,env:{WORKBUDDY_CONFIG_DIR:missingConfig},encoding:'utf8'});
 assert.equal(fromCwd.status,0,fromCwd.stderr);assert.equal(fromCwd.stdout.trim(),'sandbox-3.0.1');
 writeFileSync(join(unpacked,'reading-weread.mjs'),"console.log('tampered');");
 const tamperedCwd=spawnSync(process.execPath,['-e',saved],{cwd:unpacked,env:{WORKBUDDY_CONFIG_DIR:missingConfig},encoding:'utf8'});
 assert.notEqual(tamperedCwd.status,0);assert.match(tamperedCwd.stderr,/完整性/);
});

test('yearbook: host writes the feature using bounded local evidence and verified citations',t=>{
  const {run,dir}=isolatedExpert(t);
  const cmd=['annual','yearbook'],year=2026;
  const file=join(dir,'a','profile-unconnected.json');
  mkdirSync(join(dir,'a'),{recursive:true});
  const p=annualFixture('阅读样本');
  writeFileSync(file,JSON.stringify(p));
  const brief=run(cmd,{year,brief:{}});
  assert.equal(brief.state,'brief');
  assert.equal(brief.items.length,1);
  assert.equal(brief.items[0].thought,'仅限本年证据');
  assert.doesNotMatch(JSON.stringify(brief),/不可输出的旧年正文/);
  assert.equal(run(['annual','locate'],{year}).state,'unlisted');
  const ref={id:1,field:'thought',excerpt:'仅限本年证据'};
  const story={snapshot:brief.snapshot,title:'独特的年报标题',intro:'一段只属于这位读者的开场',question:'明年再看呢？',
    sections:[{heading:'换一个视角',blocks:[ref,'新的解释<script>alert()</script>']}]};
  const gate=run(cmd,{year,story});
  assert.equal(gate.state,'reviewRequired');
  assert.equal(run(['annual','locate'],{year}).state,'unlisted');
  const review={draftHash:gate.draftHash,decision:'approve',facts:'原话和时间匹配',interpretation:'没有推测动机',privacy:'未带出原话'};
  assert.equal(run(cmd,{year,story:{...story,title:'另一个标题'},review}).state,'reviewRequired');
  for(const intro of ['五月的83条想法是全年最高','样例读者的用药记录','你一定很痛苦','电话 138 1234 5678','更安静的日程和阅读同时发生']){
    assert.equal(run(cmd,{year,story:{...story,intro},review}).state,'revise');
  }
  assert.equal(run(cmd,{year,story,review:{...review,decision:'revise'}}).state,'revise');
  const r=run(cmd,{year,story,review});
  assert.equal(r.reviewed,true);
  assert.equal(r.analysis,'model');
  const html=readFileSync(r.path,'utf8');
  assert.match(html,/独特的年报标题/);
  assert.match(html,/<details id="reading-data">/);
  assert.match(html,/id="chart-hours"/);
  assert.match(html,/id="chart-thoughts"/);
  assert.match(html,/id="chart-notes"/);
  assert.doesNotMatch(html,/书中的疑问|id="archive"/);
  const shareData=html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(shareData,/仅限本年证据|一段只属于这位读者的开场|阅读样本/);
  assert.match(html,/新的解释&lt;script&gt;/);
  assert.doesNotMatch(html,/新的解释<script>/);
  ref.field='quote';
  assert.equal(run(cmd,{year,story}).state,'invalidRef');
  ref.field='thought';
  ref.excerpt='编造的内容';
  assert.equal(run(cmd,{year,story}).state,'invalidRef');
  p.snapshot.notes[0].thought='更新的想法';
  writeFileSync(file,JSON.stringify(p));
  assert.equal(run(cmd,{year,story}).state,'stale');
  assert.equal(run(['annual','locate'],{year}).path,r.path);
});

test('yearbook flow: restartable full scan, manuscript transfer and independent review through the packaged CLI',t=>{
  const {run,dir}=isolatedExpert(t),cmd=['annual','yearbook'],year=2026;
  const file=join(dir,'a','profile-unconnected.json'),profile=annualFixture('本年书目');
  mkdirSync(join(dir,'a'),{recursive:true});
  profile.snapshot.notes[0].thought='从河流的起点出发。'+'途中'.repeat(8500)+'河流的终点在海边。';
  const original=JSON.stringify(profile);
  writeFileSync(file,original);
  const call=(flow,extra={})=>run(cmd,{year,flow,...extra});
  const first=run(cmd,{request:'我的2026年度报告'});
  assert.deepEqual(first,call({step:'start'}));
  for(const request of ['我的2026年度报告。','2026年度报告','我的2026年报告']){
    assert.deepEqual(run(cmd,{request}),first);
  }
  run(cmd,{request:'我的2026年度报告',backup:file},2);
  run(cmd,{request:'我的2026年度报告，顺便同步'},2);
  assert.equal(first.state,'reading');
  assert.ok(first.pages>1);
  assert.equal(first.entries,1);
  assert.doesNotMatch(JSON.stringify(first),/河流|本年书目|旧年/);
  const f=(step,fields={})=>({step,run:first.run,...fields});
  const parts=[];
  let chunk=call(f('read',{page:first.missing[0]}));
  for(const page of first.missing){
    assert.equal(chunk.page,page);
    assert.equal(chunk.state,'page');
    assert.doesNotMatch(JSON.stringify(chunk),/不可输出的旧年正文/);
    parts.push(...chunk.records.map(row=>row[3]));
    const input=f('save',{page,receipt:chunk.receipt,groups:[{ids:'1',meaning:'河流意象'}],summary:'沿河追寻旅途的起点与终点，留下了沿岸景物的记忆',focus:[1]});
    if(page===1){
      assert.equal(call({...input, summary:'测试'}).state,'incomplete');
      assert.equal(call({...input, groups:[['1','test']]}).state,'incomplete');
      assert.equal(call({step:'start'}).missing.length, first.pages);
    }
    if(page<first.pages) input.nextPage=page+1;
    const result=call({...input,groups:[['1','河流意象']]});
    assert.equal(result.state,'saved');
    chunk=result.next;
    assert.equal(call(input).reused,true);
    if(page===1)assert.deepEqual(call({step:'start'}).missing,first.missing.slice(1));
  }
  assert.equal(parts.join(''),profile.snapshot.notes[0].thought);
  const synthesis=call({step:'start'});
  assert.equal(synthesis.state,'writing');
  const story={snapshot:synthesis.snapshot,title:'河流与海',intro:'沿途的回声',question:'你会在哪里停下？',
    sections:[{heading:'终点',blocks:[{id:1,field:'thought',excerpt:'河流的终点在海边。'}]}]};
  const draft=call(f('draft'),{story});
  assert.equal(draft.state,'reviewRequired');
  assert.equal(run(['annual','locate'],{year}).state,'unlisted');
  const {draftHash}=draft;
  const review={draftHash,decision:'approve',facts:'引文位置已核对',interpretation:'未推断人格',privacy:'无私人经历'};
  const finish=f('finish',{draftHash,reviewKey:'0'.repeat(20)});
  assert.equal(call(finish,{review}).state,'needsAudit');
  const audit=call(f('audit',{draftHash}));
  assert.deepEqual(audit.story,story);
  assert.deepEqual(audit.refs,[1]);
  const result=call({...finish,reviewKey:audit.reviewKey},{review});
  assert.equal(result.state,'ready');
  assert.equal(result.reviewed,true);
  assert.deepEqual(result.analysisCoverage,{entries:1,pages:first.pages,thoughts:1,highlights:1});
  const statsReport=run(cmd,{request:'我的2026年度报告，只看统计，不分析笔记正文。'});
  assert.equal(statsReport.analysis,'statistics');
  assert.equal(run(['annual','locate'],{year,statisticsOnly:true}).path,statsReport.path);
  assert.equal(run(['annual','locate'],{year}).path,result.path);
  assert.equal(readFileSync(file,'utf8'),original);
  const html=readFileSync(result.path,'utf8');
  assert.match(html,/河流的终点在海边/);
  assert.doesNotMatch(html,/从河流的起点出发|途中途中|不可输出的旧年正文/);
  writeFileSync(file,JSON.stringify(annualFixture('新缓存')));
  assert.equal(call(f('read',{page:1})).state,'stale');
  run(cmd,{year,flow:{step:'start'},backup:file},2);
});
