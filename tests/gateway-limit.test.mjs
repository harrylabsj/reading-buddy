import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'reading-guard-'));
Object.assign(process.env, {
  READING_AUTH_MODE: 'skill', READING_DATA_DIR: dir, READING_CONFIG_DIR: dir,
  WEREAD_API_KEY: '', READING_GATEWAY_PACE_MS: '0',
});
const { gatewayCall, syncAll } = await import('../server/weread.mjs');
const { accountId, readProfile, requestState, retryDeadline } = await import('../server/storage.mjs');
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  rmSync(dir, { recursive: true, force: true });
});
const hour = 3600_000;
const limited = { status: 429 };
function childRequest() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // real production interval even with legacy PACE_MS=0
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const {gatewayCall}=await import('./server/weread.mjs');
    const calls=[];
    globalThis.fetch=async()=>{calls.push(Date.now());return Response.json({})};
    try {await gatewayCall('/search');console.log(JSON.stringify({calls}))}
    catch(e){console.log(JSON.stringify({calls,status:e.status}))}
  `], { env, encoding: 'utf8', timeout: 10000 });
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

test('overlap is rejected without queuing and fresh processes honor the previous start', async () => {
  process.env.WEREAD_API_KEY = 'wrk-ConcurrentTest';
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    assert.deepEqual(childRequest(), { calls: [], status: 409 });
    return Response.json({});
  };
  const results = await Promise.allSettled(Array.from({ length: 30 }, () => gatewayCall('/test')));
  assert.equal(calls, 1);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.reason?.status === 409).length, 29);
  const [start] = requestState().starts;
  const next = childRequest();
  assert.equal(next.calls.length, 1);
  assert.ok(next.calls[0] - start >= 3000);
});

test('rolling minute, hour and day caps count actual attempts; no wait queue or cross-account bleed', async t => {
  process.env.WEREAD_API_KEY = 'wrk-BudgetTest';
  const start = Date.now();
  let now = start, calls = 0;
  t.mock.method(Date, 'now', () => now);
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  for (let h = 0; h < 3; h++) {
    for (let m = 0; m < 4; m++) {
      now = start + h * hour + m * 60000;
      for (let i = 0; i < 10; i++) await gatewayCall('/test');
      const deadline = m < 3 ? now + 60000 : start + (h < 2 ? h + 1 : 24) * hour;
      assert.equal(retryDeadline(), deadline);
      await assert.rejects(gatewayCall('/other'), { status: 429, retryAt: new Date(deadline).toISOString() });
    }
  }
  assert.equal(calls, 120);
  await gatewayCall('/other', {}, 'wrk-OtherAccount');
  now = start + 24 * hour;
  await gatewayCall('/test');
  assert.equal(calls, 122);
  assert.equal(requestState().starts.length, 111);
});

test('both HTTP and business restrictions stop the batch, retain longer Retry-After and never echo messages', async () => {
  const until = new Date(Date.now() + 48 * hour).toUTCString();
  for (const [i, [response, floor]] of [
    [new Response(null, { status: 429, headers: { 'Retry-After': '7200' } }), 2 * hour],
    [new Response(null, { status: 403, headers: { 'Retry-After': until } }), 47 * hour],
    [new Response(null, { status: 503, headers: { 'Retry-After': '7200' } }), 2 * hour],
    [Response.json({ errcode: '429' }), hour],
    [Response.json({ errcode: -1, errmsg: '请求过于频繁，CANARY' }), hour],
    [Response.json({ errcode: -2, message: '账号封禁 CANARY', upgrade_info: { latest_version: '1.0.8' } }), 24 * hour],
  ].entries()) {
    process.env.WEREAD_API_KEY = 'wrk-LimitSignal' + i;
    let calls = 0;
    globalThis.fetch = async () => ++calls === 1 ? Response.json({totalReadTime: 1}) : response;
    const start = Date.now();
    const result = await syncAll({scope:'full'});
    assert.equal(result.errorStatus, 429);
    assert.ok(Date.parse(result.retryAt) >= start + floor);
    assert.equal(readProfile().snapshot, null);
    await assert.rejects(gatewayCall('/other'), limited);
    assert.equal(calls, 2);
    assert.doesNotMatch(JSON.stringify([result, requestState()]), /CANARY|wrk-|readdata/);
  }
});

test('unreadable limits fail closed, legacy cooldown is preserved, network and protocol attempts count', async () => {
  process.env.WEREAD_API_KEY = 'wrk-StateFixture';
  const path = join(dir, `request-state-${accountId()}.json`);
  let calls = 0;
  globalThis.fetch = async () => {
    if (++calls === 1) return Response.json({ upgrade_info: { latest_version: '1.0.8' } });
    throw Error('timeout');
  };
  writeFileSync(path, '{');
  await assert.rejects(gatewayCall('/test'), { status: 503 });
  writeFileSync(path, JSON.stringify({retryAfter:Date.now() + hour}));
  await assert.rejects(gatewayCall('/test'), limited);
  assert.equal(calls, 0);
  writeFileSync(path, JSON.stringify({retryAfter:0}));
  await assert.rejects(gatewayCall('/test'), { status: 502 });
  assert.equal(calls, 2);
  assert.equal(requestState().starts.length, 2);
});

test('full sync stays bounded for large shelves and preserves the first unfinished cursor', async () => {
  process.env.WEREAD_API_KEY = 'wrk-LargeShelf';
  const books = Array.from({length:500}, (_, i) => ({bookId:`b${i}`, title:`Book ${i}`}));
  const calls = [];
  globalThis.fetch = async (_, {body}) => {
    const req = JSON.parse(body);
    calls.push(req.api_name);
    return Response.json({
      '/readdata/detail': {totalReadTime:0}, '/shelf/sync': {books},
      '/user/notebooks': {books:books.slice(0,100), totalBookCount:500, totalNoteCount:2000},
      '/book/info': {}, '/book/getprogress': {book:{progress:30}},
      '/book/bookmarklist': {updated:[]},
      '/review/list/mine': {reviews:[], hasMore:true, synckey:(req.synckey ?? 0)+1},
    }[req.api_name]);
  };
  const result = await syncAll({scope:'full'});
  assert.equal(result.error, null);
  assert.match(result.stage, /部分/);
  assert.equal(calls.length, 9);
  assert.equal(readProfile().snapshot.books[0].notesSync.cursor, 2);
  assert.equal(readProfile().snapshot.syncScope, 'basic');
});

test('incremental: opt-in and per-call consent, only one page after a quiet day, no deletions', async t => {
  const { syncIncremental } = await import('../server/weread.mjs');
  const { demoProfile } = await import('../server/domain.mjs');
  process.env.WEREAD_API_KEY='wrk-SinglePageTest';
  delete process.env.READING_ALLOW_INCREMENTAL;
  t.after(()=>{delete process.env.READING_ALLOW_INCREMENTAL;});
  const p=demoProfile(); p.mode='live';
  const id=p.snapshot.books[0].id;
  writeFileSync(join(dir,`profile-${accountId()}.json`), JSON.stringify(p));
  const calls=[];
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  globalThis.fetch=async (_,init)=>{
    calls.push(JSON.parse(init.body));
    return Response.json({reviews:[{reviewId:123,content:'private',createTime:1767657600}],hasMore:calls.length===1,synckey:'next'});
  };
  await assert.rejects(syncIncremental(id,true),/默认关闭/);
  process.env.READING_ALLOW_INCREMENTAL='1';
  await assert.rejects(syncIncremental(id,false),/明确确认/);
  await assert.rejects(syncIncremental('missing',true),{status:404});
  assert.equal(calls.length,0);
  const first=await syncIncremental(id,true);
  assert.equal(first.received,1);
  assert.equal(first.hasMore,true);
  assert.doesNotMatch(JSON.stringify(first),/private/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].api_name,'/review/list/mine');
  assert.equal(calls[0].bookid,id);
  assert.equal(calls[0].count,20);
  now+=24*hour-1;
  await assert.rejects(syncIncremental(id,true),limited);
  assert.equal(calls.length,1);
  now++;
  assert.equal((await syncIncremental(id,true)).resumed,true);
  assert.equal(calls[1].synckey,'next');
  assert.equal(calls.length,2);
  assert.equal(readProfile().snapshot.notes.length,p.snapshot.notes.length+1);
  assert.equal(readProfile().snapshot.books[0].notesSync.complete,false);
});

test('incremental: no retry or cache replacement on restriction, upgrade or invalid page', async t=>{
  const { syncIncremental }=await import('../server/weread.mjs');
  const { demoProfile }=await import('../server/domain.mjs');
  process.env.READING_ALLOW_INCREMENTAL='1';
  t.after(()=>{delete process.env.READING_ALLOW_INCREMENTAL;});
  for(const [i,response] of [new Response(null,{status:429}),new Response(null,{status:403}),
    Response.json({upgrade_info:{latest_version:'1.9.0'}}), Response.json({reviews:Array(21).fill({})}),
    Response.json({reviews:[],hasMore:true,synckey:''})].entries()){
    process.env.WEREAD_API_KEY='wrk-IncrementFail'+i;
    const p=demoProfile();p.mode='live';
    const file=join(dir,`profile-${accountId()}.json`);
    writeFileSync(file,JSON.stringify(p));
    let count=0;
    globalThis.fetch=async()=>{count++;return response;};
    const request=()=>syncIncremental(p.snapshot.books[0].id,true);
    await assert.rejects(request());
    await assert.rejects(request(),limited);
    assert.equal(count,1);
    assert.deepEqual(readProfile().snapshot.notes,p.snapshot.notes);
  }
});
