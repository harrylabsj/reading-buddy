// WorkBuddy persists this node -e argument independently of marketplace updates.
// Pin the publisher, not a particular release. Never load a path supplied by the manifest.
const fs = require('node:fs');
const { join, relative } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash, verify } = require('node:crypto');
const root = fs.realpathSync(
  process.env.WORKBUDDY_CONFIG_DIR || join(require('node:os').homedir(), '.workbuddy'),
);
const publisher = __EXPERT_PUBLIC_KEY__;
const name = 'reading-buddy-expert';
const validVersion = (s) => typeof s === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s);
const fail = () => {
  throw Error('读书搭子安装包签名或文件完整性校验失败，请从 WorkBuddy 更新或重新安装。');
};
function read(dir, file) {
  const path = join(dir, file);
  if (!fs.lstatSync(path).isFile() || relative(root, fs.realpathSync(path)) !== relative(root, path)) fail();
  return fs.readFileSync(path);
}
const candidates = [];
for (const source of ['experts', 'my-experts']) {
  const market = join(root, 'plugins', 'marketplaces', source, 'plugins', name);
  if (fs.existsSync(market)) {
    const manifest = JSON.parse(read(market, '.codebuddy-plugin/plugin.json'));
    if (manifest.name !== name || !validVersion(manifest.version)) fail();
    candidates.push({ dir: market, version: manifest.version });
  }
  const cache = join(root, 'plugins', 'cache', source, name);
  if (fs.existsSync(cache)) {
    for (const item of fs.readdirSync(cache, { withFileTypes: true })) {
      if (item.isDirectory() && validVersion(item.name))
        candidates.push({ dir: join(cache, item.name), version: item.name });
    }
  }
}
// Do not silently downgrade to an older copy when the newest package fails verification.
const rank = (v) =>
  v
    .split('.')
    .map((n) => n.padStart(6, '0'))
    .join('');
const chosen = candidates.sort((a, b) => rank(b.version).localeCompare(rank(a.version)))[0];
if (!chosen) fail();
const { dir, version } = chosen;
const manifest = JSON.parse(read(dir, '.codebuddy-plugin/plugin.json'));
const { hashes, signature } = JSON.parse(read(dir, 'expert-integrity.json'));
if (
  manifest.name !== name ||
  manifest.version !== version ||
  !hashes ||
  typeof signature !== 'string' ||
  !verify(
    null,
    Buffer.from(JSON.stringify({ name, version, hashes })),
    publisher,
    Buffer.from(signature, 'base64'),
  )
)
  fail();
const scripts = 'skills/reading-buddy-local/scripts/';
for (const file of ['reading-weread.mjs', scripts + 'reading-buddy.mjs', scripts + 'weread.mjs']) {
  if (createHash('sha256').update(read(dir, file)).digest('hex') !== hashes[file]) fail();
}
import(pathToFileURL(join(dir, 'reading-weread.mjs')).href);
