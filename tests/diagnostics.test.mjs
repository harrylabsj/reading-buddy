import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coreVersion, skillVersion } from '../server/versions.mjs';

const dir = mkdtempSync(join(tmpdir(), 'reading-doctor-'));
Object.assign(process.env, {
  READING_DATA_DIR: dir,
  READING_CONFIG_DIR: dir,
  WEREAD_API_KEY: '',
  READING_GATEWAY_PACE_MS: '0',
});
const { runCli } = await import('../server/cli.mjs');
const {
  gatewayCall,
  activeSkillVersion,
  WEREAD_SKILL_VERSION: baseline,
} = await import('../server/weread.mjs');
const { accountId, learnedSkillVersion, persistLearnedSkillVersion } = await import('../server/storage.mjs');
const fetch = globalThis.fetch;
after(() => {
  globalThis.fetch = fetch;
  rmSync(dir, { recursive: true, force: true });
});
async function cli(...args) {
  let data;
  const capture = (text) => {
    data = JSON.parse(text);
  };
  await runCli(args, { stdout: capture, stderr: capture });
  return data;
}
function restart() {
  const child = spawnSync(process.execPath, ['server/cli.mjs', 'doctor'], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.ok(
    !child.stdout.includes(dir) &&
      !child.stdout.includes(accountId()) &&
      !child.stdout.includes(process.env.WEREAD_API_KEY),
  );
  return JSON.parse(child.stdout);
}
function success(_, options) {
  const req = JSON.parse(options.body);
  return Response.json(
    {
      '/readdata/detail': { totalReadTime: 0, readDays: 0, readTimes: {} },
      '/shelf/sync': { books: [] },
      '/user/notebooks': { books: [], totalBookCount: 0, totalNoteCount: 0 },
    }[req.api_name],
  );
}

test('accepted protocol follows the requesting account, not the process or demo', async () => {
  process.env.WEREAD_API_KEY = 'wrk-FixtureAccountOne';
  globalThis.fetch = async (_, options) =>
    JSON.parse(options.body).skill_version === '1.0.12'
      ? Response.json({})
      : Response.json({ upgrade_info: { latest_version: '1.0.12' } });
  await gatewayCall('/test');
  assert.equal(activeSkillVersion(), '1.0.12');
  process.env.WEREAD_API_KEY = 'wrk-FixtureAccountTwo';
  assert.equal(activeSkillVersion(), baseline);
  const sent = [];
  globalThis.fetch = async (_, options) => {
    sent.push(JSON.parse(options.body).skill_version);
    return Response.json({});
  };
  await gatewayCall('/test');
  assert.deepEqual(sent, [baseline]);
  process.env.WEREAD_API_KEY = 'wrk-FixtureAccountOne';
  persistLearnedSkillVersion('1.0.9');
  assert.equal(learnedSkillVersion(), '1.0.12');
  const demo = await cli('doctor', '--mode', 'demo');
  assert.equal(demo.gateway, null);
  assert.doesNotMatch(JSON.stringify(demo), /1\.0\.12|FixtureAccount/);
});

test('doctor distinguishes a retained snapshot from failed upgrades, including after restart and recovery', async () => {
  process.env.WEREAD_API_KEY = 'wrk-FixtureRetained';
  globalThis.fetch = success;
  const first = await cli('sync');
  assert.equal(first.ok, true);
  globalThis.fetch = async () =>
    Response.json({ upgrade_info: { latest_version: '1.0.7', upgrade_url: 'https://not-trusted.invalid' } });
  const { error } = await cli('sync');
  assert.match(error.message, /网关协议/);
  assert.match(error.message, /独立 Skill/);
  assert.doesNotMatch(error.message, /专家发布方|更新连接器|https:/);
  assert.equal(error.syncedAt, first.syncedAt);
  assert.equal((await cli('status', '--mode', 'demo')).sync.error, null);
  process.env.WEREAD_API_KEY = 'wrk-FixtureOther';
  assert.equal((await cli('status')).sync.error, null);
  assert.equal((await cli('doctor')).recentGatewayFailures.total, 0);
  process.env.WEREAD_API_KEY = 'wrk-FixtureRetained';
  const doctor = restart();
  assert.deepEqual(doctor.versions, { core: coreVersion, standaloneSkill: skillVersion });
  assert.equal(doctor.channel, 'skill');
  assert.equal(doctor.onlineSupported, true);
  assert.equal(doctor.marketplaceVersion, null);
  assert.equal(doctor.syncedAt, first.syncedAt);
  assert.equal(doctor.gateway.active, baseline);
  assert.equal(doctor.gateway.lastFailure.appliedVersion, '1.0.7');
  assert.equal(doctor.gateway.lastFailure.latestVersion, '1.0.7');
  assert.match(doctor.hint, /网关协议/);
  assert.doesNotMatch(JSON.stringify(doctor), /not-trusted/);
  globalThis.fetch = success;
  await cli('sync');
  const recovered = restart();
  assert.equal(recovered.gateway.lastFailure, null);
  assert.ok(recovered.recentGatewayFailures.categories.upgrade.count > 0);
  assert.doesNotMatch(recovered.hint, /升级/);
});

test('missing, malformed, same and older upgrade hints cannot force retries or version rollback', async () => {
  process.env.WEREAD_API_KEY = 'wrk-FixtureInvalid';
  for (const value of [undefined, 'injected text', '9'.repeat(200) + '.1.0', baseline, '1.0.4']) {
    let count = 0;
    globalThis.fetch = async () => {
      count++;
      return Response.json({ upgrade_info: { latest_version: value } });
    };
    await assert.rejects(gatewayCall('/test'), (e) => {
      assert.equal(e.status, 409);
      assert.doesNotMatch(e.message, /已尝试自动适配|injected text|999999999/);
      return true;
    });
    assert.equal(count, 1);
    assert.equal(activeSkillVersion(), baseline);
  }
  const path = join(dir, `gateway-log-${accountId()}.json`);
  const rows = JSON.parse(readFileSync(path, 'utf8'));
  rows.push(
    null,
    { category: '__proto__', ts: 'invalid' },
    { category: 'upgrade', ts: new Date().toISOString(), latestVersion: 'private', request: 'canary' },
  );
  writeFileSync(path, JSON.stringify(rows));
  assert.doesNotMatch(JSON.stringify(restart()), /private|canary|__proto__|injected text/);
});

test('doctor distinguishes credential rejection and persisted cooldown without retrying', async () => {
  process.env.WEREAD_API_KEY = 'wrk-FixtureCooldown';
  globalThis.fetch = async () => new Response(null, { status: 401 });
  await assert.rejects(gatewayCall('/test'));
  assert.match((await cli('doctor')).hint, /授权/);
  globalThis.fetch = async () => new Response(null, { status: 429, headers: { 'Retry-After': '120' } });
  await assert.rejects(gatewayCall('/test'));
  const doctor = restart();
  assert.ok(Date.parse(doctor.retryAt) > Date.now());
  assert.equal(doctor.recentGatewayFailures.categories.rate_limited.count, 1);
  assert.match(doctor.hint, /限流/);
});
