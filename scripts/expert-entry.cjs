// WorkBuddy persists this node -e argument independently of marketplace updates.
// Pin the publisher, not a particular release. Never load a path supplied by the manifest.
const fs = require('node:fs');
const { join, relative } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash, verify } = require('node:crypto');
const publisher = __EXPERT_PUBLIC_KEY__;
const name = 'reading-buddy-expert';
const validVersion = (s) => typeof s === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s);
const fail = () => {
  throw Error('读书搭子安装包签名或文件完整性校验失败，请从 WorkBuddy 更新或重新安装。');
};
function read(dir, file, anchor) {
  const path = join(dir, file);
  const base = anchor || fs.realpathSync(dir);
  if (!fs.lstatSync(path).isFile() || relative(base, fs.realpathSync(path)) !== relative(base, path)) fail();
  return fs.readFileSync(path);
}
const candidates = [];
const seen = new Set();
const configRootRaw = process.env.WORKBUDDY_CONFIG_DIR || join(require('node:os').homedir(), '.workbuddy');
if (fs.existsSync(configRootRaw)) {
  const root = fs.realpathSync(configRootRaw);
  for (const source of ['experts', 'my-experts']) {
    const market = join(root, 'plugins', 'marketplaces', source, 'plugins', name);
    if (fs.existsSync(market)) {
      const real = fs.realpathSync(market);
      if (!seen.has(real)) {
        seen.add(real);
        const manifest = JSON.parse(read(market, '.codebuddy-plugin/plugin.json', root));
        if (manifest.name !== name || !validVersion(manifest.version)) fail();
        candidates.push({ dir: market, version: manifest.version, root });
      }
    }
    const cache = join(root, 'plugins', 'cache', source, name);
    if (fs.existsSync(cache)) {
      for (const item of fs.readdirSync(cache, { withFileTypes: true })) {
        if (item.isDirectory() && validVersion(item.name)) {
          const dir = join(cache, item.name);
          const real = fs.realpathSync(dir);
          if (!seen.has(real)) {
            seen.add(real);
            candidates.push({ dir, version: item.name, root });
          }
        }
      }
    }
  }
}
for (const hint of [
  process.env.WORKBUDDY_PLUGIN_ROOT,
  process.env.CODEBUDDY_PLUGIN_ROOT,
  process.env.CLAUDE_PLUGIN_ROOT,
  process.cwd(),
]) {
  if (!hint || !fs.existsSync(hint)) continue;
  const real = fs.realpathSync(hint);
  if (seen.has(real)) continue;
  const manifestPath = join(real, '.codebuddy-plugin', 'plugin.json');
  if (!fs.existsSync(manifestPath)) continue;
  seen.add(real);
  const manifest = JSON.parse(read(real, '.codebuddy-plugin/plugin.json', real));
  if (manifest.name === name && validVersion(manifest.version))
    candidates.push({ dir: real, version: manifest.version, root: real });
}
// Do not silently downgrade to an older copy when the newest package fails verification.
const rank = (v) =>
  v
    .split('.')
    .map((n) => n.padStart(6, '0'))
    .join('');
const chosen = candidates.sort((a, b) => rank(b.version).localeCompare(rank(a.version)))[0];
if (!chosen) fail();
const { dir, version, root } = chosen;
const manifest = JSON.parse(read(dir, '.codebuddy-plugin/plugin.json', root));
const { hashes, signature } = JSON.parse(read(dir, 'expert-integrity.json', root));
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
  if (createHash('sha256').update(read(dir, file, root)).digest('hex') !== hashes[file]) fail();
}
import(pathToFileURL(join(dir, 'reading-weread.mjs')).href);
