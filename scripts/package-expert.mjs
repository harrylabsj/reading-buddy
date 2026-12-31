import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
await import(new URL('./build-expert.mjs', import.meta.url));
const parent = join(root, 'dist', 'expert');
const packageDir = join(parent, 'reading-buddy-expert');
const manifest = JSON.parse(readFileSync(join(packageDir, '.codebuddy-plugin', 'plugin.json'), 'utf8'));
const version = manifest.version;
if (!/^\d+\.\d+\.\d+$/u.test(version)) throw Error(`无效专家版本号：${version}`);
const fileName = `reading-buddy-expert-${version}.zip`;
const destination = process.argv.includes('--release') ? join(parent, 'release') : parent;
mkdirSync(destination, { recursive: true });
const zip = join(destination, fileName);
const checksum = zip + '.sha256';
rmSync(zip, { force: true });
const packed = spawnSync('zip', ['-q', '-r', '-X', zip, 'reading-buddy-expert'], {
  cwd: parent,
  encoding: 'utf8',
});
if (packed.status !== 0) throw Error(packed.stderr || '无法创建专家 ZIP。');
const tested = spawnSync('unzip', ['-t', zip], { encoding: 'utf8' });
if (tested.status !== 0) throw Error(tested.stderr || '专家 ZIP 校验失败。');
const digest = createHash('sha256').update(readFileSync(zip)).digest('hex');
await import('node:fs/promises').then(({ writeFile }) => writeFile(checksum, `${digest}  ${fileName}\n`));
console.log(
  process.argv.includes('--release')
    ? `已生成正式签名包：${zip}`
    : `已生成临时签名测试包（不可提交审核）：${zip}`,
);
console.log(`SHA-256：${digest}`);
