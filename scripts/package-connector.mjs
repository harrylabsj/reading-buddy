import { connectorVersion } from '../server/versions.mjs';
import {cpSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join, resolve} from 'node:path';

await import('./build-mcp.mjs');
const parent = resolve('dist/connector');
const directory = 'reading-buddy-connector';
const out = join(parent, directory);
rmSync(out, {recursive:true, force:true});
mkdirSync(join(out, 'assets'), {recursive:true});
for (const file of ['mcp.json', 'icon.svg']) copyFileSync(join('workbuddy', file), join(out, file));
for (const file of ['reading-buddy-connector.mjs', 'dashboard.html']) copyFileSync(join('dist/mcp', file), join(out, file));
for (const file of ['reading-light.jpg', 'demo-book.jpg']) copyFileSync(join('public/assets', file), join(out, 'assets', file));
cpSync('workbuddy/skills/reading-buddy', join(out, 'skills/reading-buddy-connector'), {recursive:true});

const meta = JSON.parse(readFileSync('workbuddy/connector-meta.json', 'utf8'));
meta.version = connectorVersion;
const token = JSON.parse(readFileSync('workbuddy/token-schema.json', 'utf8'));
token.docUrl = 'https://weread.qq.com/r/weread-skills';
token.docLabel = '微信读书官方授权说明';
for (const [file, value] of [['connector-meta.json', meta], ['token-schema.json', token]]) {
  writeFileSync(join(out, file), JSON.stringify(value, null, 2) + '\n');
}

const filename = `${directory}-${meta.version}.zip`;
const zip = join(parent, filename);
rmSync(zip, {force:true});
const packed = spawnSync('zip', ['-q', '-r', zip, directory], {cwd:parent, encoding:'utf8'});
if (packed.status !== 0) throw packed.error || Error(packed.stderr);
const tested = spawnSync('unzip', ['-t', zip], {encoding:'utf8'});
if (tested.status !== 0) throw tested.error || Error(tested.stderr);
const digest = createHash('sha256').update(readFileSync(zip)).digest('hex');
writeFileSync(zip + '.sha256', `${digest}  ${statSync(zip).size}  ${filename}\n`);
console.log(zip);
