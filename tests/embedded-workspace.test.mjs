import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReport } from '../server/report.mjs';
import { demoProfile } from '../server/domain.mjs';
import { executeReport } from './report-harness.mjs';

function callMcp(scriptPath, dataDir, requests) {
  const env = { ...process.env, READING_DATA_DIR: dataDir };
  delete env.READING_BUDDY_WR_TOKEN;
  delete env.WEREAD_API_KEY;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '',
      stderr = '';
    const responses = new Map();
    const expectedIds = requests.filter((r) => r.id !== undefined).map((r) => r.id);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      for (const line of stdout.split('\n')) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id !== undefined) responses.set(msg.id, msg);
        } catch {}
      }
      if (expectedIds.every((id) => responses.has(id))) {
        clearTimeout(timer);
        child.kill();
        resolve({ responses, stderr });
      }
    });
    child.stderr.on('data', (c) => (stderr += c.toString('utf8')));
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (!expectedIds.every((id) => responses.has(id)))
        reject(new Error(`MCP exited (${code}): ${stderr || stdout}`));
    });
    for (const req of requests) child.stdin.write(JSON.stringify(req) + '\n');
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP timeout: ${stderr}`));
    }, 15000);
    timer.unref?.();
  });
}

test('expert MCP exposes reading_open_workspace and ui://reading-buddy/workspace.html with bridge', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'embedded-mcp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(process.cwd(), 'dist/expert/reading-buddy-expert/reading-weread.mjs');
  const { responses } = await callMcp(script, dir, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'reading_open_workspace', arguments: { mode: 'demo' } },
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'resources/read',
      params: { uri: 'ui://reading-buddy/workspace.html' },
    },
  ]);

  const tools = responses.get(2).result.tools;
  for (const t of tools) {
    assert.equal(t.inputSchema?.type, 'object', `${t.name} inputSchema must have type "object"`);
    assert.ok(t.inputSchema?.properties && typeof t.inputSchema.properties === 'object', `${t.name} must expose properties`);
  }

  const openTool = tools.find((t) => t.name === 'reading_open_workspace');
  assert.ok(openTool, 'reading_open_workspace should be registered');
  assert.equal(openTool._meta?.ui?.resourceUri, 'ui://reading-buddy/workspace.html');

  const actionTool = tools.find((t) => t.name === 'reading_workspace_action');
  assert.ok(actionTool, 'reading_workspace_action should be registered');
  assert.deepEqual(actionTool._meta?.ui?.visibility, ['app']);
  assert.deepEqual(Object.keys(actionTool.inputSchema.properties).sort(), [
    'bookId',
    'mode',
    'on',
    'operation',
    'ref',
  ]);

  const callResult = JSON.parse(responses.get(3).result.content[0].text);
  assert.equal(callResult.ok, true);
  assert.equal(callResult.embedded, true);
  assert.equal(callResult.mode, 'demo');

  const resource = responses.get(4).result.contents[0];
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
  assert.deepEqual(resource._meta?.ui?.csp, { connectDomains: [], resourceDomains: [] });
  assert.match(resource.text, /__READING_SEND_MESSAGE__/);
  assert.match(resource.text, /WorkBuddy 内嵌/);
  assert.equal([...resource.text.matchAll(/<script>/g)].length, 3);
});

test('embedded bridge sends messages directly to host without popping up handoff modal', async () => {
  const p = demoProfile();
  const html = buildReport(p, { mode: 'demo', offlineExpert: true });
  const sent = [];
  const injected = html.replace(
    '</body>',
    '<script>window.__READING_SEND_MESSAGE__ = async (t) => { window.__SENT__ = t; };</script></body>',
  );
  const { document } = executeReport(injected);
  const findBtn = (root, text) => {
    if (root.tagName === 'BUTTON' && root.textContent === text) return root;
    for (const c of root.children || []) {
      const hit = findBtn(c, text);
      if (hit) return hit;
    }
    return null;
  };
  const fire = (el, type) => {
    for (const fn of el.listeners[type] || []) fn({ target: el, currentTarget: el, preventDefault() {} });
  };
  const btn = findBtn(document.getElementById('home'), '聊聊《山间来信》');
  assert.ok(btn, 'home should render book starter button');
  fire(btn, 'click');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(document.getElementById('handoff').hidden, true);
  assert.equal(btn.textContent, '已发送 ✓');
  assert.equal(document.getElementById('copy-toast').hidden, false);
  assert.match(document.getElementById('copy-toast').textContent, /已发送到读书搭子对话/);
  sent.push(document.getElementById('request-text').value);
  assert.match(sent[0], /我想聊聊《山间来信》/);
});

test('embedded liveAction invokes host callServerTool and hot-reloads workspace state', async () => {
  const p = demoProfile();
  p.mode = 'live';
  const html = buildReport(p, { mode: 'live', offlineExpert: true });
  const injected = html.replace(
    '</body>',
    `<script>
      window.__CALLED__ = [];
      window.__READING_CALL_ACTION__ = async (args) => {
        window.__CALLED__.push(args);
        const next = JSON.parse(JSON.stringify(window.__READING_REPORT__));
        if (args.operation === 'toggle-star') {
          const hit = next.notes.find((n) => n.ref === args.ref);
          if (hit) hit.star = args.on;
        }
        return { text: args.on ? '已收藏到金句' : '已取消金句收藏', data: next };
      };
      window.__READING_RELOAD__(window.__READING_REPORT__);
    </script></body>`,
  );
  const { document } = executeReport(injected);
  const fire = (el, type) => {
    for (const fn of el.listeners[type] || []) fn({ target: el, currentTarget: el, preventDefault() {} });
  };
  const find = (root, pred) => {
    if (pred(root)) return root;
    for (const c of root.children || []) {
      const hit = find(c, pred);
      if (hit) return hit;
    }
    return null;
  };
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'shelf'),
    'click',
  );
  const cacheBtn = find(document.getElementById('shelf-options'), (n) => n.tagName === 'BUTTON' && n.textContent === '缓存原封面');
  assert.ok(cacheBtn);
  fire(cacheBtn, 'click');
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(document.getElementById('handoff').hidden, true, 'liveAction should not open handoff modal');
  assert.equal(document.getElementById('copy-toast').hidden, false);

  // Open notes -> source evidence -> toggle star live
  fire(
    document.querySelectorAll('[data-tab]').find((b) => b.dataset.tab === 'notes'),
    'click',
  );
  fire(find(document.getElementById('recent-tabs'), (n) => n.textContent === '划线'), 'click');
  const firstNote = find(document.getElementById('recent-notes'), (n) => n.tagName === 'BUTTON');
  fire(firstNote, 'click');
  const starBtn = find(document.getElementById('archive'), (n) => n.tagName === 'BUTTON' && n.textContent === '☆ 收藏金句');
  assert.ok(starBtn, 'embedded live mode should render star toggle button on quote entry');
  fire(starBtn, 'click');
  await new Promise((r) => setTimeout(r, 15));
  assert.match(document.getElementById('copy-toast').textContent, /已收藏到金句/);
});
