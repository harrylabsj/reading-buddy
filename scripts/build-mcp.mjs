import { build } from 'esbuild';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const target = 'es2022';
const [ui, connector] = await Promise.all([
  build({ entryPoints: [join(root, 'src/mcp-entry.jsx')], bundle: true, minify: true, format: 'iife', write: false, target }),
  build({
    entryPoints: [join(root, 'server/mcp-launcher.mjs')],
    bundle: true,
    minify: true,
    platform: 'node',
    format: 'esm',
    write: false,
    target,
    external: ['node:*'],
    define: { __READING_CONNECTOR__: 'true', __READING_OFFLINE_EXPERT__: 'false' },
  }),
]);
const assets = Object.fromEntries(['reading-light.jpg', 'demo-book.jpg'].map(name => {
  const type = 'image/jpeg';
  return [`/assets/${name}`, `data:${type};base64,${readFileSync(join(root, 'public/assets', name)).toString('base64')}`];
}));
const css = readFileSync(join(root, 'src/styles.css'), 'utf8');
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>读书搭子</title><style>${css.replace(/<\/style/gi, '<\\/style')}</style></head><body><div id="root"></div><script>window.__READING_EMBEDDED__=true;window.__READING_MODE__='live';window.__READING_ASSETS__=${JSON.stringify(assets)};</script><script>${ui.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
mkdirSync(join(root, 'dist/mcp'), { recursive: true });
writeFileSync(join(root, 'dist/mcp/dashboard.html'), html);
writeFileSync(join(root, 'dist/mcp/reading-buddy-connector.mjs'), connector.outputFiles[0].text);
console.log('本地 WorkBuddy 连接器和完整内嵌阅读看板已构建。');
