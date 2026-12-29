import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), 'reading-buddy-suite-'));
const env = {
  ...process.env,
  WEREAD_API_KEY: '',
  READING_CONFIG_DIR: join(sandbox, 'config'),
  READING_DATA_DIR: join(sandbox, 'data'),
};

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed (${result.signal ?? result.status})`);
}

try {
  // Packaging also builds MCP. Share this fresh build only with this run's children.
  run(process.execPath, ['scripts/package-connector.mjs']);
  env.READING_SUITE_CONNECTOR = sandbox;

  const suites = readdirSync(join(root, 'tests'))
    .filter((file) => file.endsWith('.test.mjs'))
    .sort()
    .map((file) => join('tests', file));
  if (!suites.length) throw Error('未找到 Node.js 测试。');
  run(process.execPath, ['--test', '--test-concurrency=1', ...suites]);
  const annual = join(root, 'annual-report');
  run(process.execPath, ['--check', 'src/report.js'], annual);
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  run(python, ['-B', '-m', 'unittest', 'discover', '-s', 'tests'], annual);
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
