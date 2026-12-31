import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoProfile } from '../server/domain.mjs';
import { studyData } from '../server/study.mjs';
import { studyPlan } from '../server/study-io.mjs';

function sandbox(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'write-failure-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function failWrite(n, fn) {
  const write = fs.writeFileSync;
  let failed;
  try {
    fs.writeFileSync = (fd, ...args) => {
      if (typeof fd === 'number' && --n === 0) {
        failed = fd;
        throw Object.assign(Error('disk full'), { code: 'ENOSPC' });
      }
      return write(fd, ...args);
    };
    syncBuiltinESMExports();
    assert.throws(fn, { code: 'ENOSPC' });
  } finally {
    fs.writeFileSync = write;
    syncBuiltinESMExports();
  }
  assert.throws(() => fs.fstatSync(failed), { code: 'EBADF' });
}

test('failed lock initialization closes the descriptor and permits immediate retry', async (t) => {
  const dir = sandbox(t);
  process.env.READING_DATA_DIR = dir;
  const { readProfile, acquireSyncLease, acquireGatewayLease } = await import('../server/storage.mjs');
  for (const op of [
    () => readProfile('demo'),
    () => acquireSyncLease('fake'),
    () => acquireGatewayLease('fake'),
  ]) {
    failWrite(1, op);
    assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.lock')));
    const release = op();
    if (typeof release === 'function') release();
  }
});

test('a partial Markdown export rolls back and the same confirmed selection can be retried', (t) => {
  const directory = sandbox(t),
    p = demoProfile();
  const input = { kind: 'export', directory, refs: [studyData(p).notes[0].ref] };
  const make = () => studyPlan(p, input, 'test');
  const plan = make();
  failWrite(2, () => plan.apply(plan.revision));
  assert.deepEqual(fs.readdirSync(directory), []);
  make().apply(plan.revision);
  assert.equal(fs.readdirSync(plan.details.target).length, plan.details.count);
  assert.throws(() => plan.apply(plan.revision), { code: 'EEXIST' });
  assert.equal(fs.readdirSync(plan.details.target).length, plan.details.count);
});
