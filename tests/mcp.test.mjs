import {coreVersion,connectorVersion} from '../server/versions.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {Client} from '@modelcontextprotocol/sdk/client/index.js';import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
test('published-shaped local connector launches without HTTP and keeps UI data out of model text',async(t)=>{const dataDir=mkdtempSync(join(tmpdir(),'reading-connector-'));t.after(()=>rmSync(dataDir,{recursive:true,force:true}));const client=new Client({name:'reading-verifier',version:'1.0.0'});const transport=new StdioClientTransport({command:process.execPath,args:['reading-buddy-connector.mjs'],cwd:resolve('workbuddy'),env:{...process.env,WEREAD_API_KEY:'',READING_DATA_DIR:dataDir,READING_AUTH_MODE:'workbuddy'}});try{await client.connect(transport);const tools=await client.listTools();assert.equal(tools.tools.length,8);const dashboard=tools.tools.find(t=>t.name==='reading_open_dashboard');assert.equal(dashboard._meta.ui.resourceUri,'ui://reading-buddy/dashboard.html');const d=await client.callTool({name:'reading_open_dashboard',arguments:{mode:'demo'}});assert.equal(d.isError,undefined);assert.equal(d.structuredContent.primaryBook.title,'山间来信');assert.equal(JSON.stringify(d).includes('csrf'),false);const resource=await client.readResource({uri:'ui://reading-buddy/dashboard.html'});assert.match(resource.contents[0].mimeType,/mcp-app/);assert.match(resource.contents[0].text,/__READING_EMBEDDED__/);assert.match(resource.contents[0].text,/data:image\/png;base64/);assert.match(resource.contents[0].text,/\.sidebar\s*\{/);const state=await client.callTool({name:'reading_ui_state',arguments:{mode:'demo'}});assert.equal(state.content[0].text,'本地界面操作完成。');assert.equal(JSON.stringify(state.content).includes('山间来信'),false);assert.equal(state._meta.readingData.snapshot.books[0].title,'山间来信');const uiSave=await client.callTool({name:'reading_ui_action',arguments:{mode:'demo',operation:'cards',payload:{title:'界面确认卡片',body:'# 示例',kind:'card',noteIds:['demo-note-0'],origin:'local'}}});assert.equal(uiSave.content[0].text,'本地界面操作完成。');assert.equal(uiSave._meta.readingData.title,'界面确认卡片');const notes=await client.callTool({name:'reading_get_notes',arguments:{mode:'demo',bookId:'demo-mountain'}});assert.equal(notes.structuredContent.totalLoaded,3);const prepared=await client.callTool({name:'reading_prepare_card',arguments:{mode:'demo',noteIds:['demo-note-0']}});assert.match(prepared.structuredContent.body,/阅读摘录整理/);const rejected=await client.callTool({name:'reading_save_card',arguments:{mode:'demo',confirmed:false,title:'不应保存',body:'invalid'}});assert.equal(rejected.isError,true);const saved=await client.callTool({name:'reading_save_card',arguments:{mode:'demo',confirmed:true,title:'已确认示例',body:prepared.structuredContent.body,noteIds:['demo-note-0']}});assert.ok(saved.structuredContent.id);const after=await client.callTool({name:'reading_ui_state',arguments:{mode:'demo'}});assert.equal(after._meta.readingData.cards.length,2);assert.equal(after._meta.readingData.cards.some(card=>card.origin==='workbuddy'),true);}finally{await client.close();}});

test('newly packaged connector archive serves embedded JPEG dashboard without external font imports and verifies sha256',async(t)=>{
  if (!process.env.READING_SUITE_CONNECTOR || join(process.env.READING_SUITE_CONNECTOR, 'data') !== process.env.READING_DATA_DIR) {
   const packed=spawnSync(process.execPath,['scripts/package-connector.mjs'],{cwd:resolve('.'),encoding:'utf8'});
   assert.equal(packed.status,0,packed.stderr);
  }
 const zipDir=resolve('dist/connector');
 const shaFile=`reading-buddy-connector-${connectorVersion}.zip.sha256`;
 assert.match(readFileSync(join(zipDir,shaFile),'utf8'),/^[a-f0-9]{64}  reading-buddy-connector-[\d.]+\.zip\n$/);
 const verified=spawnSync('shasum',['-a','256','-c',shaFile],{cwd:zipDir,encoding:'utf8'});
 assert.equal(verified.status,0,verified.stderr);
 const unpackDir=mkdtempSync(join(tmpdir(),'reading-connector-zip-'));
 t.after(()=>rmSync(unpackDir,{recursive:true,force:true}));
 const unzipped=spawnSync('unzip',['-q',join(zipDir,`reading-buddy-connector-${connectorVersion}.zip`),'-d',unpackDir],{encoding:'utf8'});
 assert.equal(unzipped.status,0,unzipped.stderr);
 const client=new Client({name:'new-connector-verifier',version:'1.0.0'});
 const transport=new StdioClientTransport({command:process.execPath,args:['reading-buddy-connector.mjs'],cwd:join(unpackDir,'reading-buddy-connector'),env:{...process.env,WEREAD_API_KEY:'',READING_DATA_DIR:join(unpackDir,'data'),READING_AUTH_MODE:'workbuddy'}});
 try{
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length,9);
  const dash=await client.callTool({name:'reading_open_dashboard',arguments:{mode:'demo'}});
  assert.equal(dash.isError,undefined);
  const resource=await client.readResource({uri:'ui://reading-buddy/dashboard.html'});
  assert.match(resource.contents[0].text,/__READING_EMBEDDED__/);
  assert.match(resource.contents[0].text,/data:image\/jpeg;base64/);
  assert.doesNotMatch(resource.contents[0].text,/fonts\.googleapis\.com/);
 }finally{await client.close();}
});

test('source MCP review returns no note bodies until the user selects note IDs',async(t)=>{
 const dataDir=mkdtempSync(join(tmpdir(),'reading-mcp-selection-'));
 t.after(()=>rmSync(dataDir,{recursive:true,force:true}));
 const client=new Client({name:'selection-verifier',version:'1.0.0'});
 const transport=new StdioClientTransport({command:process.execPath,args:['server/mcp.mjs'],cwd:resolve('.'),env:{...process.env,WEREAD_API_KEY:'',READING_DATA_DIR:dataDir,READING_AUTH_MODE:'workbuddy'}});
 try{
  await client.connect(transport);
  assert.equal(client.getServerVersion().version,coreVersion);
  assert.equal((await client.listTools()).tools.length,8);
  const state=await client.callTool({name:'reading_ui_state',arguments:{mode:'demo'}});
  const note=state._meta.readingData.snapshot.notes[0];
  const summary=await client.callTool({name:'reading_prepare_review',arguments:{mode:'demo'}});
  assert.equal(summary.isError,undefined);assert.equal(summary.structuredContent.scope,'statistics-only');assert.ok(!JSON.stringify(summary.content).includes(note.quote));
  const previous=await client.callTool({name:'reading_prepare_review',arguments:{mode:'demo',period:'last-week'}});
  assert.match(previous.structuredContent.body,/上周阅读复盘/);
  const day=await client.callTool({name:'reading_prepare_review',arguments:{mode:'demo',period:'custom',start:note.date,end:note.date}});
  assert.deepEqual(day.structuredContent.range,{start:note.date,end:note.date});
  assert.equal(day.structuredContent.availableNotes,1);
  assert.ok(!JSON.stringify(day.content).includes(note.quote));
  const chosen=await client.callTool({name:'reading_prepare_review',arguments:{mode:'demo',noteIds:[note.id]}});
  assert.equal(chosen.isError,undefined);assert.ok(chosen.structuredContent.body.includes(note.quote));assert.deepEqual(chosen.structuredContent.noteIds,[note.id]);
 }finally{await client.close();}
});
