import { connectorVersion } from '../server/versions.mjs';
import {cpSync, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
await import(new URL('./build-mcp.mjs', import.meta.url));
const parent = join(root, 'dist/connector');
const directory = 'reading-buddy-connector';
const out = join(parent, directory);
rmSync(out, {recursive:true, force:true});
mkdirSync(join(out, 'assets'), {recursive:true});
for (const file of ['mcp.json', 'icon.svg']) copyFileSync(join(root, 'workbuddy', file), join(out, file));
for (const file of ['reading-buddy-connector.mjs', 'dashboard.html']) copyFileSync(join(root, 'dist/mcp', file), join(out, file));
for (const file of ['reading-light.jpg', 'demo-book.jpg']) copyFileSync(join(root, 'public/assets', file), join(out, 'assets', file));
cpSync(join(root, 'workbuddy/skills/reading-buddy'), join(out, 'skills/reading-buddy-connector'), {
  recursive: true,
  filter: (src) => !src.endsWith('/.DS_Store'),
});

const meta = JSON.parse(readFileSync(join(root, 'workbuddy/connector-meta.json'), 'utf8'));
meta.version = connectorVersion;
if (!/^\d+\.\d+\.\d+$/u.test(meta.version)) throw Error(`无效连接器版本号：${meta.version}`);
const mcp = JSON.parse(readFileSync(join(out, 'mcp.json'), 'utf8'));
if (!mcp.mcpServers?.[meta.source]) throw Error(`mcp.json 缺少与 connector-meta.json 一致的 server：${meta.source}`);
const token = JSON.parse(readFileSync(join(root, 'workbuddy/token-schema.json'), 'utf8'));
token.docUrl = 'https://weread.qq.com/r/weread-skills';
token.docLabel = '微信读书官方授权说明';
for (const [file, value] of [['connector-meta.json', meta], ['token-schema.json', token]]) {
  writeFileSync(join(out, file), JSON.stringify(value, null, 2) + '\n');
}

// 交付边界安全自检：禁止符号链接、凭证、绝对路径、开发端口及 node_modules
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === '.DS_Store') { rmSync(join(dir, name), {force:true}); continue; }
    const p = join(dir, name);
    const stat = lstatSync(p);
    if (stat.isSymbolicLink()) throw Error(`连接器包不允许符号链接：${relative(out, p)}`);
    if (stat.isDirectory()) walk(p);
    else files.push(p);
  }
})(out);
const rootPattern = new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
for (const file of files.filter((p) => /\.(mjs|md|json|html|svg|txt)$/u.test(p))) {
  const text = readFileSync(file, 'utf8');
  if (/wrk-[A-Za-z0-9_-]{8,}/.test(text)) throw Error(`连接器包疑似包含凭证：${relative(out, file)}`);
  for (const pattern of [/node_modules/, /localhost:3788/, rootPattern]) {
    if (pattern.test(text)) throw Error(`连接器包包含不允许的内容（${pattern}）：${relative(out, file)}`);
  }
}

const filename = `${directory}-${meta.version}.zip`;
const zip = join(parent, filename);
rmSync(zip, {force:true});
const packed = spawnSync('zip', ['-q', '-r', '-X', zip, directory], {cwd:parent, encoding:'utf8'});
if (packed.status !== 0) throw packed.error || Error(packed.stderr);
const tested = spawnSync('unzip', ['-t', zip], {encoding:'utf8'});
if (tested.status !== 0) throw tested.error || Error(tested.stderr);
const digest = createHash('sha256').update(readFileSync(zip)).digest('hex');
writeFileSync(zip + '.sha256', `${digest}  ${filename}\n`);
console.log(zip);
