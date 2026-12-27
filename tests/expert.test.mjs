import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {join, resolve} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {demoProfile} from '../server/domain.mjs';

const root=resolve('.');
const out=join(root,'dist','expert','reading-buddy-expert');

test('build produces a standalone reading buddy expert with its local Skill',()=>{
  const built=spawnSync(process.execPath,['scripts/build-expert.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  for(const file of [
    '.codebuddy-plugin/plugin.json',
    'agents/reading-buddy-expert.md',
    'avatars/reading-buddy.png',
    'skills/reading-buddy/SKILL.md',
    'skills/reading-buddy/scripts/reading-buddy.mjs'
  ])assert.ok(existsSync(join(out,file)),'缺少 '+file);
  const manifest=JSON.parse(readFileSync(join(out,'.codebuddy-plugin','plugin.json'),'utf8'));
  assert.equal(manifest.name,'reading-buddy-expert');
  assert.equal(manifest.expertType,'agent');
  assert.equal(manifest.version,'1.0.0');
  assert.equal(manifest.agentName,'reading-buddy-expert');
  assert.deepEqual(manifest.skills,['./skills/reading-buddy']);
  assert.equal(manifest.categoryId,'15-Education');
  assert.equal(manifest.plugin,manifest.name);
  assert.equal(manifest.quickPrompts.length,3);
  assert.deepEqual(manifest.defaultInitPrompt,manifest.quickPrompts[0]);
  assert.deepEqual(manifest.quickPrompts[0],{
    zh:'帮我整理一本书的笔记，生成一张读书卡片',
    en:"Organize one book's notes into a reading card"
  });
  assert.deepEqual(manifest.quickPrompts[1],{
    zh:'接着聊上次那本书',
    en:'Continue our last book discussion'
  });
  assert.deepEqual(manifest.tags.map(tag=>tag.zh),['共读书签','书评写作','观点变化']);
  assert.equal(manifest.quickPrompts[2].zh,'复盘我这周的阅读，并生成本地报告');
  assert.match(manifest.displayDescription.zh,/^读过的书会忘，想过的问题可以接着聊。.*本机书签.*读书笔记.*有出处的书评/);
  const chinese=(manifest.displayDescription.zh.match(/[\u3400-\u9fff]/gu)||[]).length;
  assert.ok(chinese>=40&&chinese<=50,'中文市场简介须为 40—50 字');
  assert.ok(statSync(join(out,'avatars','reading-buddy.png')).size<=500*1024);
  const agent=readFileSync(join(out,'agents','reading-buddy-expert.md'),'utf8');
  for(const prompt of manifest.quickPrompts)assert.ok(agent.includes(prompt.zh));
  const skill=readFileSync(join(out,'skills/reading-buddy/SKILL.md'),'utf8');
  assert.ok(skill.includes('version: '+manifest.version));
  assert.equal(manifest.dependencies,undefined);
  assert.doesNotMatch(agent,/reading_buddy_task|连接器/);
  for(const file of ['agents/reading-buddy-expert.md','skills/reading-buddy/SKILL.md',
    'skills/reading-buddy/references/security.md','skills/reading-buddy/references/commands.md']){
    assert.doesNotMatch(readFileSync(join(out,file),'utf8'),/auth\s+(import|revoke)|WEREAD_API_KEY|credentials\.json/);
  }
  assert.doesNotMatch(agent,/reading_prepare_card|reading_save_card/);
});

test('expert candidate archive is complete and does not contain a credential fixture',()=>{
  const packed=spawnSync(process.execPath,['scripts/package-expert.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(packed.status,0,packed.stderr);
  const zip=join(root,'dist','expert','reading-buddy-expert-1.0.0.zip');
  assert.ok(existsSync(zip));
  const listed=spawnSync('unzip',['-Z1',zip],{encoding:'utf8'});
  assert.equal(listed.status,0,listed.stderr);
  for(const name of ['reading-buddy-expert/.codebuddy-plugin/plugin.json','reading-buddy-expert/agents/reading-buddy-expert.md','reading-buddy-expert/skills/reading-buddy/scripts/reading-buddy.mjs'])assert.match(listed.stdout,new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.doesNotMatch(listed.stdout,/node_modules|workbuddy\//);
});

test('packaged book review exports the approved Markdown offline and preserves existing files',()=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-review-'));
  const zip=join(root,'dist/expert/reading-buddy-expert-1.0.0.zip');
  const unpack=spawnSync('unzip',['-q',zip,'-d',dir],{encoding:'utf8'});
  assert.equal(unpack.status,0,unpack.stderr);
  const bin=join(dir,'reading-buddy-expert/skills/reading-buddy/scripts/reading-buddy.mjs');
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
  const bin=join(out,'skills/reading-buddy/scripts/reading-buddy.mjs');
  const env={...process.env,READING_DATA_DIR:join(dir,'data'),READING_CONFIG_DIR:dir,
    WEREAD_API_KEY:secret,READING_OFFLINE_GUARD:'1',NODE_OPTIONS:'--import='+pathToFileURL(join(root,'tests/offline-guard.mjs')).href};
  const run=(...args)=>spawnSync(process.execPath,[bin,...args],{env,encoding:'utf8'});
  const doctor=run('doctor');
  assert.equal(doctor.status,0,doctor.stderr);
  assert.equal(JSON.parse(doctor.stdout).configured,false);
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
  const packed=spawnSync(process.execPath,['scripts/package-connector.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(packed.status,0,packed.stderr);
  const packageDir=join(root,'dist/connector/reading-buddy-connector');
  const meta=JSON.parse(readFileSync(join(packageDir,'connector-meta.json'),'utf8'));
  const manifest=JSON.parse(readFileSync(join(packageDir,'mcp.json'),'utf8')).mcpServers[meta.source];
  const field=JSON.parse(readFileSync(join(packageDir,'token-schema.json'),'utf8')).fields[0];
  assert.equal(meta.auth_mode,'token');
  assert.equal(field.type,'password');
  assert.equal(manifest.env[field.key],'${'+field.key+'}');

  const dir=mkdtempSync(join(tmpdir(),'reading-connector-review-'));
  const secret='wrk-ConnectorReviewFixture012345';
  const fixture=join(dir,'gateway.mjs');
  writeFileSync(fixture,`
    import assert from 'node:assert/strict';
    globalThis.fetch=async(url,{headers,body})=>{
      assert.equal(url,'https://i.weread.qq.com/api/agent/gateway');
      assert.equal(headers.Authorization,'Bearer '+process.env.WEREAD_API_KEY);
      const {api_name}=JSON.parse(body);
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
    assert.equal((await call({command:'doctor'})).configured,true);
    assert.equal((await call({command:'sync',options:{scope:'basic'}})).ok,true);
    assert.equal((await call({command:'books'})).books[0].title,'模拟同步书');
    assert.equal((await call({command:'notes',positionals:['b1']})).metadataOnly,true);
    const input={title:'模拟书签',parent:null,question:'为什么？',judgment:'我的看法',
      excerpt:'原文',nextQuestion:'后面还会出现吗？'};
    assert.equal((await call({command:'bookmark-save',input})).error.code,2);
    const saved=await call({command:'bookmark-save',input,confirmed:true});
    assert.equal(saved.ok,true);
    assert.equal((await call({command:'bookmark-resume',positionals:[saved.key]})).entries[0].judgment,'我的看法');
    assert.equal((await call({command:'draft',options:{'reflection-file':fixture}})).error.code,2);
    assert.equal(existsSync(join(dir,'credentials.json')),false);
  } finally {
    await client.close();
  }
});

test('archive: independent workspace, scoped weekly report and demo separation without network',()=>{
  const dir=mkdtempSync(join(tmpdir(),'reading-p0-'));
  const zip=join(root,'dist/expert/reading-buddy-expert-1.0.0.zip');
  assert.equal(spawnSync('unzip',['-q',zip,'-d',dir]).status,0);
  const bin=join(dir,'reading-buddy-expert/skills/reading-buddy/scripts/reading-buddy.mjs');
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
  assert.equal(doctor.version,'1.0.0-skill');
  assert.deepEqual(run(['bookmark-continue']),{ok:true,state:'empty'});
  const empty=run(['workspace']);
  assert.deepEqual(empty.areas,['today','review']);
  assert.match(readFileSync(empty.path,'utf8'),/贴一句开始/);
  assert.equal(run(['review']).availableBookmarks,0);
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
  assert.match(visible,/《门灯》 2 条书签/);
  assert.match(visible,/从门灯读到的善意/);
  assert.match(visible,/已记录 2 条想法/);
  assert.match(visible,/复制续聊提问/);
  assert.match(visible,/复制观点变化提问/);
  assert.match(visible,/复制每周一问/);
  assert.match(readFileSync(join(dir,'reading-buddy-expert/skills/reading-buddy/references/examples.md'),'utf8'),/虚构.*山中邮局/);
  assert.match(visible,/复制书评提问/);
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
