import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const viteBin = fileURLToPath(import.meta.resolve('vite/bin/vite.js'));
const child = spawn(process.execPath, [join(root, 'server/index.mjs')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PORT: '3789', READING_DEV_PORT: '3788' },
});
const vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', '3788', '--strictPort', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  if (code) process.exitCode = code;
  child.kill();
  vite.kill();
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
child.on('error', (err) => { console.error(err); stop(1); });
vite.on('error', (err) => { console.error(err); stop(1); });
child.on('exit', (code) => stop(code ?? 0));
vite.on('exit', (code) => stop(code ?? 0));
