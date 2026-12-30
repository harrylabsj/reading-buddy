// WorkBuddy 5.14 launches local stdio servers from / without expanding plugin paths.
// Only load the exact scripts from this build, never from cwd, PATH or a remote URL.
const fs = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const root = process.env.WORKBUDDY_CONFIG_DIR || join(require('node:os').homedir(), '.workbuddy');
const expected = __EXPERT_HASHES__;
const name = 'reading-buddy-expert';
const candidates = ['my-experts', 'experts'].flatMap((source) => [
  join(root, 'plugins', 'marketplaces', source, 'plugins', name),
  join(root, 'plugins', 'cache', source, name, '__EXPERT_VERSION__'),
]);
const dir = candidates.find((base) =>
  Object.entries(expected).every(([filename, digest]) => {
    try {
      const path = join(base, filename);
      return (
        fs.lstatSync(path).isFile() &&
        createHash('sha256').update(fs.readFileSync(path)).digest('hex') === digest
      );
    } catch {
      return false;
    }
  }),
);
if (!dir) throw Error('读书搭子本机安装文件缺失或版本不符，请核对专家版本。');
import(pathToFileURL(join(dir, 'reading-weread.mjs')).href);
