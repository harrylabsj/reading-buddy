// Local-only cover thumbnail cache. Only user-initiated caching touches the static
// image CDN; rendering a workspace never performs network requests and never
// embeds remote image URLs. The skill gateway is never called here.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { dataDir, readProfile } from './storage.mjs';
import { safeCover } from './domain.mjs';

export const coverDir = join(dataDir, 'covers');
const memo = new Map();

export function isAllowedCoverUrl(value) {
  if (!safeCover(value)) return false;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    return h === 'weread.qq.com' || h.endsWith('.weread.qq.com') || h.endsWith('.qpic.cn') || h.endsWith('.qlogo.cn');
  } catch {
    return false;
  }
}

function isAllowedRedirect(u) {
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return (
    h === 'weread.qq.com' ||
    h.endsWith('.weread.qq.com') ||
    h.endsWith('.qpic.cn') ||
    h.endsWith('.qlogo.cn') ||
    h.endsWith('.tencent-cloud.com') ||
    h.endsWith('.myqcloud.com')
  );
}

function coverPath(url) {
  return join(coverDir, createHash('sha256').update(url).digest('hex').slice(0, 32) + '.jpg');
}

function sniffMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  return null;
}

export function readCachedCover(url) {
  if (!isAllowedCoverUrl(url)) return null;
  if (memo.has(url)) return memo.get(url);
  let uri = null;
  try {
    const file = coverPath(url);
    const st = lstatSync(file);
    if (st.isFile() && st.size >= 100 && st.size <= 300000) {
      const buf = readFileSync(file);
      const mime = sniffMime(buf);
      if (mime) uri = `data:${mime};base64,${buf.toString('base64')}`;
    }
  } catch {
    uri = null;
  }
  if (uri) {
    if (memo.size >= 1000) memo.delete(memo.keys().next().value);
    memo.set(url, uri);
  }
  return uri;
}

async function fetchOne(url, fetchImpl, dir) {
  const finalFile = coverPath(url);
  if (existsSync(finalFile)) return 'cached';
  const tag = randomBytes(6).toString('hex');
  const rawFile = join(dir, `.raw-${tag}`),
    jpgFile = join(dir, `.jpg-${tag}`);
  const cleanup = () => {
    rmSync(rawFile, { force: true });
    rmSync(jpgFile, { force: true });
  };
  try {
    let current = url,
      res = null;
    for (let hop = 0; hop <= 3; hop++) {
      res = await fetchImpl(current, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers?.get?.('location');
        if (!loc || hop === 3) throw new Error('封面重定向次数超限');
        const next = new URL(loc, current);
        if (!isAllowedRedirect(next)) throw new Error('封面重定向到非白名单主机');
        current = next.href;
        continue;
      }
      break;
    }
    if (!res || !res.ok) throw new Error('HTTP ' + (res?.status ?? 0));
    const len = Number(res.headers?.get?.('content-length') || 0);
    if (len > 5 * 1024 * 1024) throw new Error('封面过大');
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = sniffMime(buf);
    if (!mime || buf.length > 5 * 1024 * 1024) throw new Error('不是有效的 JPEG/PNG 封面');
    writeFileSync(rawFile, buf, { mode: 0o600 });
    const sips = spawnSync('/usr/bin/sips', ['-Z', '140', '-s', 'format', 'jpeg', '-s', 'formatOptions', '62', rawFile, '--out', jpgFile], {
      shell: false,
      encoding: 'utf8',
      timeout: 10000,
    });
    let out = null;
    if (sips.status === 0 && existsSync(jpgFile)) {
      const thumb = readFileSync(jpgFile);
      if (sniffMime(thumb) === 'image/jpeg' && thumb.length >= 100) out = thumb;
    }
    if (!out && mime === 'image/jpeg' && buf.length <= 160000) out = buf;
    if (!out) {
      // Re-encode PNG or oversized image at smaller size before giving up.
      const retry = spawnSync('/usr/bin/sips', ['-Z', '110', '-s', 'format', 'jpeg', '-s', 'formatOptions', '50', rawFile, '--out', jpgFile], {
        shell: false,
        encoding: 'utf8',
        timeout: 10000,
      });
      if (retry.status === 0 && existsSync(jpgFile)) {
        const thumb = readFileSync(jpgFile);
        if (sniffMime(thumb) === 'image/jpeg' && thumb.length >= 100) out = thumb;
      }
    }
    if (!out) throw new Error('无法压缩为缩略图');
    writeFileSync(jpgFile, out, { mode: 0o600 });
    renameSync(jpgFile, finalFile);
    chmodSync(finalFile, 0o600);
    cleanup();
    return 'downloaded';
  } catch {
    cleanup();
    return 'failed';
  }
}

export async function cacheBookCovers({ limit = 200, fetchImpl = globalThis.fetch, profile } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('当前运行环境不支持下载封面。');
  const cap = Math.min(Math.max(Number.isFinite(limit) ? Math.floor(limit) : 200, 1), 300);
  const p = profile || readProfile();
  const books = [...(p.snapshot?.books || [])].sort((a, b) => (b.lastRead || 0) - (a.lastRead || 0));
  const pending = books.filter((b) => isAllowedCoverUrl(b.cover) && !existsSync(coverPath(b.cover)));
  const batch = pending.slice(0, cap);
  const result = { cached: 0, downloaded: 0, failed: 0, attempted: batch.length, remaining: Math.max(0, pending.length - batch.length) };
  if (!batch.length) {
    result.cached = books.filter((b) => isAllowedCoverUrl(b.cover) && existsSync(coverPath(b.cover))).length;
    return { ok: true, ...result, scope: '只缓存书架真实原封面缩略图（静态图片 CDN），不请求微信读书 skill 网关接口，不自动重试。' };
  }
  mkdirSync(coverDir, { recursive: true, mode: 0o700 });
  let cursor = 0;
  async function worker() {
    while (cursor < batch.length) {
      const b = batch[cursor++];
      const outcome = await fetchOne(b.cover, fetchImpl, coverDir);
      if (outcome === 'downloaded') result.downloaded++;
      else if (outcome === 'cached') result.cached++;
      else result.failed++;
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  result.cached = books.filter((b) => isAllowedCoverUrl(b.cover) && existsSync(coverPath(b.cover))).length;
  return { ok: true, ...result, scope: '只缓存书架真实原封面缩略图（静态图片 CDN），不请求微信读书 skill 网关接口，不自动重试。' };
}
