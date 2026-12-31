import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openLocalReport } from '../server/open-report.mjs';

test('open asks the default browser to display only the local encoded HTML file', async () => {
  const file = resolve('虚构工作台 #100% & $(test).html');
  const calls = [];
  const run = async (command, args, options) => {
    assert.equal(options.shell, false);
    calls.push([command, args]);
    return { stdout: 'org.example.Browser\n' };
  };
  assert.ok(await openLocalReport(file, { platform: 'darwin', run }));
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], '/usr/bin/osascript');
  assert.ok(!calls[0][1].join('').includes(file));
  assert.deepEqual(calls[1], ['/usr/bin/open', ['-b', 'org.example.Browser', pathToFileURL(file).href]]);
  for (const platform of ['linux', 'win32']) assert.ok(await openLocalReport(file, { platform, run }));
  assert.deepEqual(calls.slice(2), [
    ['xdg-open', [file]],
    ['explorer.exe', [file]],
  ]);
});

test('open fails closed for missing browser, unsupported files and launch errors', async () => {
  let count = 0;
  const run = async () => {
    count++;
    return { stdout: '-x; bad' };
  };
  for (const invalid of ['https://example.invalid/a.html', 'relative.html', resolve('script.command')])
    assert.equal(await openLocalReport(invalid, { platform: 'darwin', run }), false);
  assert.equal(count, 0);
  assert.equal(await openLocalReport(resolve('x.html'), { platform: 'darwin', run }), false);
  assert.equal(count, 1);
  assert.equal(
    await openLocalReport(resolve('x.html'), {
      platform: 'linux',
      run: async () => {
        throw Error('no display');
      },
    }),
    false,
  );
});
