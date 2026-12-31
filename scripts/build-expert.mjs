import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const source = join(root, 'experts', 'reading-buddy-expert');
const out = join(root, 'dist', 'expert', 'reading-buddy-expert');

if (!existsSync(source)) throw Error('找不到读书搭子专家源码。');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Only ship known resources: local WorkBuddy experts may be uploaded for cloud tasks.
// Internal submission checklists (SUBMISSION.md) stay in source only.
for (const file of [
  '.codebuddy-plugin/plugin.json',
  '.mcp.json',
  'avatars/reading-buddy.png',
  'agents/reading-buddy-expert.md',
  'README.md',
])
  cpSync(join(source, file), join(out, file));
const skill = spawnSync(process.execPath, [join(root, 'scripts/build-skill.mjs'), '--workbuddy-expert'], {
  cwd: root,
  stdio: 'inherit',
});
if (skill.status !== 0) throw skill.error || Error('无法构建专家的本地 Skill。');

const mcpBridge = await build({
  entryPoints: [join(root, 'src/study-mcp-bridge.mjs')],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  write: false,
  charset: 'utf8',
});
await build({
  entryPoints: [join(root, 'server/expert-weread-mcp.mjs')],
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'esm',
  target: 'es2022',
  outfile: join(out, 'reading-weread.mjs'),
  define: {
    __READING_MCP_BRIDGE__: JSON.stringify(mcpBridge.outputFiles[0].text),
  },
  banner: {
    js: "import {createRequire as createNodeRequire} from 'node:module';const require=createNodeRequire(import.meta.url);",
  },
});
const required = [
  '.mcp.json',
  'reading-weread.mjs',
  '.codebuddy-plugin/plugin.json',
  'agents/reading-buddy-expert.md',
  'avatars/reading-buddy.png',
  'skills/reading-buddy-local/SKILL.md',
  'skills/reading-buddy-local/scripts/yearbook/expert.py',
  'skills/reading-buddy-local/scripts/weread.mjs',
  'skills/reading-buddy-local/scripts/reading-buddy.mjs',
];
for (const file of required) {
  const path = join(out, file);
  if (!existsSync(path)) throw Error(`专家包缺少 ${file}`);
  if (lstatSync(path).isSymbolicLink()) throw Error(`专家包不允许符号链接：${file}`);
}

const manifest = JSON.parse(readFileSync(join(out, '.codebuddy-plugin/plugin.json'), 'utf8'));
const servers = JSON.parse(readFileSync(join(out, '.mcp.json'), 'utf8')).mcpServers;
const bridge = servers['reading-buddy-weread'];
const auth = bridge?.['x-workbuddy']?.auth;
if (
  manifest.dependencies?.mcpServers !== './.mcp.json' ||
  manifest.dependencies.connectors ||
  Object.keys(servers).length !== 1 ||
  bridge?.command !== 'node' ||
  bridge.type !== 'stdio' ||
  bridge.args?.[0] !== './reading-weread.mjs' ||
  bridge.args.length !== 1 ||
  auth?.type !== 'token' ||
  auth.tokenSchema?.fields?.length !== 1 ||
  auth.tokenSchema.fields[0].key !== 'READING_BUDDY_WR_TOKEN' ||
  auth.tokenSchema.fields[0].type !== 'password' ||
  bridge.env?.READING_BUDDY_WR_TOKEN !== '${READING_BUDDY_WR_TOKEN}'
)
  throw Error('缺少同包微信读书 MCP 或官方 Token 表单声明。');
// The shell is never involved. WorkBuddy passes the inline Node entry as one argument.
const hashes = Object.fromEntries(
  required
    .filter((n) => n.endsWith('.mjs'))
    .map((name) => [
      name,
      createHash('sha256')
        .update(readFileSync(join(out, name)))
        .digest('hex'),
    ]),
);
// Only an explicit release build gets access to the local signing key. Tests and
// development ZIPs are independently runnable but cannot replace a signed release.
const release = process.argv.includes('--release');
const keyPath = join(homedir(), '.config', 'reading-buddy-release', 'expert-ed25519.pem');
function releaseKey() {
  const info = lstatSync(keyPath, { throwIfNoEntry: false });
  if (!info?.isFile() || (process.platform !== 'win32' && info.mode & 0o077))
    throw Error('正式构建需要本机专用签名密钥，文件权限应为 0600。');
  const key = createPrivateKey(readFileSync(keyPath));
  const fingerprint = createHash('sha256')
    .update(createPublicKey(key).export({ type: 'spki', format: 'der' }))
    .digest('hex');
  if (fingerprint !== '78ba6677e88a79407ec4f629eb9bf2eefc7e9786ec89b53eccbe118ce592b4ac')
    throw Error('签名公钥不匹配，停止发布构建。');
  return key;
}
const key = release ? releaseKey() : generateKeyPairSync('ed25519').privateKey;
const publicKey = createPublicKey(key).export({ type: 'spki', format: 'pem' });
const payload = JSON.stringify({ name: manifest.name, version: manifest.version, hashes });
const signature = sign(null, Buffer.from(payload), key).toString('base64');
writeFileSync(join(out, 'expert-integrity.json'), JSON.stringify({ hashes, signature }) + '\n');
const launch = readFileSync(join(root, 'scripts/expert-entry.cjs'), 'utf8').replace(
  '__EXPERT_PUBLIC_KEY__',
  JSON.stringify(publicKey),
);
bridge.args = ['-e', launch];
writeFileSync(join(out, '.mcp.json'), JSON.stringify({ mcpServers: servers }, null, 2) + '\n');
const avatar = statSync(join(out, 'avatars', 'reading-buddy.png'));
if (avatar.size > 500 * 1024) throw Error('专家头像超过 500KB。');
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw Error(`专家包不允许符号链接：${relative(out, path)}`);
    if (stat.isDirectory()) walk(path);
    else files.push(path);
  }
}
walk(out);
for (const file of files) {
  if (/\.(mjs|md|json|py|js|css)$/u.test(file)) {
    const text = readFileSync(file, 'utf8');
    if (/wrk-[A-Za-z0-9_-]{8,}|BEGIN [A-Z ]*PRIVATE KEY/.test(text))
      throw Error(`专家包疑似包含凭证：${relative(out, file)}`);
    if (text.includes(root)) throw Error(`专家包包含本机绝对路径：${relative(out, file)}`);
    if (
      file.endsWith('.md') &&
      /auth\s+(import|revoke)|API\s*Key|WEREAD_API_KEY|READING_BUDDY_WR_TOKEN|私下配置|credentials\.json/u.test(
        text,
      )
    )
      throw Error(`专家文档使用了旧的凭证入口：${relative(out, file)}`);
  }
}
console.log(`已生成读书搭子专家包：${relative(root, out)}/`);
