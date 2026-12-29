import {coreVersion} from '../server/versions.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {startApp} from './helpers.mjs';
test('HTTP journey: isolation, protection, persistence, export/import and restored cards',async()=>{
 let app=await startApp();try{
  assert.equal((await app.api('health')).data.version,coreVersion);
  const live=await app.api('state?mode=live');assert.equal(live.data.snapshot,null);assert.equal(live.data.connection.connected,false);
  assert.equal((await app.api('settings',{goal:30,timeZone:'Asia/Shanghai',primaryBookId:null},{headers:{'X-Reading-Token':'bad'}})).status,403);
  assert.equal((await app.api('state',null,{headers:{Origin:'https://untrusted.test'}})).status,403);
  const original=(await app.api('state')).data;assert.equal(original.snapshot.books[0].title,'山间来信');
  assert.equal((await app.api('settings',{...original.settings,goal:45})).status,200);
  assert.equal((await app.api('reflection',{noteId:'demo-note-0',text:'给日常留一点余地。'})).status,200);
  const draft=await app.api('draft',{noteIds:['demo-note-0'],reflection:'给日常留一点余地。'});assert.match(draft.data.body,/给日常留一点余地/);
  const saved=await app.api('cards',{title:'测试卡片',body:draft.data.body,kind:'card',noteIds:['demo-note-0']});assert.equal(saved.status,200);
  const download=await fetch(app.url+'/api/card-file?mode=demo&id='+saved.data.id);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);assert.equal(await download.text(),draft.data.body);
  const weekly=await app.api('review',{period:'weekly'});assert.match(weekly.data.body,/未使用AI改写/);
  const date=original.today;
  const single=await app.api('review',{period:'custom',start:date,end:date});
  assert.equal(single.status,200);
  assert.equal(single.data.stats.totalSeconds,original.snapshot.weekly.days[date]);
  assert.equal((await app.api('review',{period:'custom',start:date})).status,400);
  assert.equal((await app.api('review',{period:'yesterday',noteIds:['demo-note-0']})).status,400);
  const backup=(await app.api('export')).data;assert.equal(JSON.stringify(backup).includes('csrf'),false);assert.equal(JSON.stringify(backup).includes('WEREAD_API_KEY'),false);
  assert.equal((await app.api('import',{...backup,mode:'live'})).status,400);
  await app.api('import',backup);await app.api('import',backup);assert.equal((await app.api('state')).data.cards.length,1);
  assert.equal((await app.api('state?mode=live')).data.cards.length,0);
  const dir=app.dir;await app.stop();app=await startApp(dir);const restored=(await app.api('state')).data;assert.equal(restored.settings.goal,45);assert.equal(restored.reflections[0].text,'给日常留一点余地。');assert.equal(restored.cards[0].id,saved.data.id);
 }finally{await app.stop();}
});

test('HTTP saves split UTF-8 code points intact in both the response and the backup',async()=>{
  const {request}=await import('node:http');
  const app=await startApp();
  try{
    const {csrf}=(await app.api('state')).data;
    const text='我的读书记录📚';
    const bytes=Buffer.from(JSON.stringify({title:'书摘',body:text,kind:'card'}));
    const first=bytes.indexOf('读')+1,second=bytes.indexOf('📚')+2;
    const received=await new Promise((resolve,reject)=>{
      const req=request(app.url+'/api/cards?mode=demo',{
        method:'POST',headers:{'X-Reading-Token':csrf,'Content-Type':'application/json'}
      },res=>{
        let body='';
        res.setEncoding('utf8');
        res.on('data',chunk=>{body+=chunk;});
        res.on('end',()=>resolve({status:res.statusCode,body}));
      });
      req.on('error',reject);
      req.write(bytes.subarray(0,first));
      setTimeout(()=>req.write(bytes.subarray(first,second)),30);
      setTimeout(()=>req.end(bytes.subarray(second)),60);
    });
    assert.equal(received.status,200);
    assert.equal(JSON.parse(received.body).body,text);
    assert.equal((await app.api('export')).data.cards[0].body,text);
  }finally{await app.stop();}
});
