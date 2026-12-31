// The host owns the form. No credential is accepted through MCP tool arguments.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { expertVersion } from './versions.mjs';

const token = process.env.READING_BUDDY_WR_TOKEN || '';
delete process.env.READING_BUDDY_WR_TOKEN;
delete process.env.WEREAD_API_KEY;
const configured = /^wrk-[A-Za-z0-9_-]{8,}$/.test(token);
const directory = new URL('./skills/reading-buddy-local/scripts/', import.meta.url);
const server = new McpServer({ name: 'reading-buddy-weread', version: expertVersion });
const reply = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], isError: !value.ok });
const fail = (message) => reply({ ok: false, message });

// Fixed entry points only. Never expose raw child errors, environment or file paths as diagnostics.
function runChild(args, local = false, input, { allowUnconfiguredLocal = false } = {}) {
  if (!configured && !allowUnconfiguredLocal && (local || args[0] !== 'doctor'))
    return { ok: false, message: '微信读书尚未连接。可继续离线阅读。' };
  const env = { ...process.env };
  delete env.READING_BUDDY_CACHE_ID;
  if (local && configured && !allowUnconfiguredLocal)
    env.READING_BUDDY_CACHE_ID = createHash('sha256').update(token).digest('hex').slice(0, 20);
  else if (!local && configured) env.READING_BUDDY_WR_TOKEN = token;
  const file = fileURLToPath(new URL(local ? 'reading-buddy.mjs' : 'weread.mjs', directory));
  const child = spawnSync(process.execPath, [file, ...args], {
    shell: false,
    env,
    encoding: 'utf8',
    timeout: 125000,
    input: input === undefined ? '' : JSON.stringify(input),
    maxBuffer: 2 * 1024 * 1024,
  });
  if (child.error) return { ok: false, message: '本机操作未完成，请保留已有记录，不要自动重试。' };
  try {
    const output = child.status === 0 ? child.stdout : child.stderr;
    if (configured && output.includes(token)) return { ok: false, message: '输出包含敏感信息，已拦截。' };
    return JSON.parse(output);
  } catch {
    return { ok: false, message: '本机操作没有返回有效结果。请勿重复请求。' };
  }
}
function invoke(args, local = false, input) {
  return reply(runChild(args, local, input));
}
function tool(name, description, shape, run) {
  server.registerTool(name, { description, inputSchema: z.object(shape).strict() }, run);
}
tool('reading_weread_status', '本机连接与缓存自检。零联网，不验证凭证有效性。', {}, () => invoke(['doctor']));
const permission = { confirmed: z.literal(true), taskId: z.string().uuid() };
const confirmed = ({ taskId }) => ['--confirm-online', '--task-id', taskId];
tool(
  'reading_weread_verify',
  '仅在用户明确要求联网验证授权时调用一次，不返回阅读内容。不用于召唤、日常自检、同步或年报。',
  permission,
  (p) => invoke(['verify', ...confirmed(p)]),
);
tool(
  'reading_weread_sync',
  '用户主动要求打开本地阅读工作台、或明确要求同步书架/周月阅读统计及笔记目录时调用（target 默认 basic）；仅当用户明确要求缓存/下载书架真实封面时才传 target="covers"（只拉静态图片 CDN，不消耗 skill 接口配额，不在每次打开工作台时自动执行）。年报、提醒、复盘禁止调用。basic 在 15 分钟内缓存新鲜时自动复用（零联网请求），否则只发周月统计、书架、笔记目录 4 个基础请求；遇限流、受限或 -2038 即停止，不自动重试。',
  { ...permission, target: z.enum(['basic', 'covers']).default('basic') },
  (p) => invoke(p.target === 'covers' ? ['covers', ...confirmed(p)] : ['sync', ...confirmed(p)]),
);
tool(
  'reading_weread_notes',
  '明确要求刷新指定书时合并一批笔记，禁止遍历。',
  { ...permission, bookId: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/) },
  (p) => invoke(['notes', p.bookId, ...confirmed(p)]),
);
tool(
  'reading_weread_sync_year',
  '仅应单独明确要求同步一年统计，禁止因生成年报调用。',
  { ...permission, year: z.number().int().min(2015).max(9998) },
  (p) => invoke(['sync-year', String(p.year), ...confirmed(p)]),
);
tool(
  'reading_weread_confirm_recovery',
  '仅限用户本人明确确认微信读书已解除限制。不会联网。',
  { confirmed: z.literal(true) },
  () => invoke(['confirm-unblocked', '--confirmed']),
);
const commands = [
  'books',
  'book',
  'notes',
  'review',
  'annual',
  'study',
  'memory',
  'bookmarks',
  'bookmark-continue',
  'bookmark-resume',
  'bookmark-save',
  'journey',
  'workspace',
  'revisit',
  'portrait',
  'practice',
  'cross',
  'quotes',
  'action',
  'coach',
  'weekly-plan',
  'reading-compare',
  'book-review',
  'draft',
  'save-card',
];
tool(
  'reading_weread_cache',
  '对当前授权账户运行离线阅读命令。command="workspace", args=["--open"] 用系统浏览器展示本机已有快照，本工具本身不联网；用户主动打开工作台时先按流程调用一次 reading_weread_sync 再用本工具打开，不要跳过同步直接展示旧缓存。仅生成文件时省略 --open。禁止联网。',
  {
    command: z.enum(commands),
    args: z.array(z.string().max(1000)).max(30).default([]),
    input: z.record(z.string(), z.unknown()).optional(),
  },
  ({ command, args, input }) => {
    if (command === 'study' && ['import', 'export'].includes(input?.kind))
      return fail('文件导入与写回仅限本地专家命令，不接受缓存工具路径。');
    if (command === 'workspace' && args.length === 1 && args[0] === '--open')
      return invoke(['--weread-cache', command, '--open'], true);
    if (
      args.some((a) =>
        /^--(?:input|output|open|mode|refresh|sync|force|restart|reflection-file|body-file|weread-cache)(?:=|$)/.test(
          a,
        ),
      )
    )
      return fail('不支持该缓存参数。');
    if (command === 'workspace' && args.length) return fail('只支持默认私有工作台。');
    if (
      input &&
      ['backup', 'input', 'dailyDir', 'obsidian', 'progressSnapshot', 'insights'].some((k) =>
        Object.hasOwn(input, k),
      )
    )
      return fail('此入口只用于当前账户。');
    return invoke(
      ['--weread-cache', command, ...args, ...(input === undefined ? [] : ['--input', '-'])],
      true,
      input,
    );
  },
);
let lastWorkspaceMode = 'live';
function generateWorkspace(mode = 'live') {
  const args =
    mode === 'demo'
      ? ['workspace', '--mode', 'demo']
      : configured
        ? ['--weread-cache', 'workspace']
        : ['workspace'];
  return runChild(args, true, undefined, { allowUnconfiguredLocal: mode === 'demo' || !configured });
}
function extractWorkspaceData(mode = 'live') {
  const result = generateWorkspace(mode);
  if (!result?.ok || typeof result.path !== 'string') return null;
  const html = readFileSync(result.path, 'utf8');
  const match = html.match(/<script>window\.__READING_REPORT__=(\{[\s\S]*?\});<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}
function runLocalStudy(args, input) {
  const prefix = configured ? ['--weread-cache'] : [];
  return runChild([...prefix, ...args], true, input, {
    allowUnconfiguredLocal: !configured,
  });
}
const bridgeCode = typeof __READING_MCP_BRIDGE__ === 'string' ? __READING_MCP_BRIDGE__ : '';
server.registerResource(
  'reading-workspace',
  'ui://reading-buddy/workspace.html',
  { mimeType: 'text/html;profile=mcp-app', description: '读书搭子内嵌交互阅读工作台' },
  async () => {
    const result = generateWorkspace(lastWorkspaceMode);
    let html =
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body><p>本地工作台暂未生成，请先在对话中打开或同步。</p></body></html>';
    if (result?.ok && typeof result.path === 'string') {
      html = readFileSync(result.path, 'utf8');
      if (bridgeCode) {
        const safeBridge = bridgeCode.replace(/<\/script/gi, '<\\/script');
        html = html.replace(/<\/body>/i, () => `<script>${safeBridge}</script></body>`);
      }
    }
    return {
      contents: [
        {
          uri: 'ui://reading-buddy/workspace.html',
          mimeType: 'text/html;profile=mcp-app',
          text: html,
          _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } },
        },
      ],
    };
  },
);
server.registerTool(
  'reading_open_workspace',
  {
    title: '在 WorkBuddy 内嵌打开阅读工作台',
    description:
      '在 WorkBuddy 内嵌交互面板中打开本地阅读工作台（支持点击按钮直接发送到当前对话）。仅使用本机缓存，零联网。若宿主未渲染内嵌面板，再改用系统浏览器打开。',
    inputSchema: z.object({ mode: z.enum(['live', 'demo']).default('live') }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { resourceUri: 'ui://reading-buddy/workspace.html' } },
  },
  ({ mode }) => {
    lastWorkspaceMode = mode;
    const result = generateWorkspace(mode);
    if (!result?.ok) return fail(result?.message || '无法生成本地工作台。');
    return reply({
      ok: true,
      embedded: true,
      mode,
      path: result.path,
      snapshotAvailable: result.snapshotAvailable,
      syncedAt: result.syncedAt,
      areas: result.areas,
      hint: '已通过 MCP Apps 返回内嵌工作台；若宿主未展示内嵌面板，可改用系统浏览器打开。',
    });
  },
);
const uiActionInput = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('refresh'), mode: z.enum(['live', 'demo']).default('live') }).strict(),
  z.object({ operation: z.literal('sync-basic') }).strict(),
  z.object({ operation: z.literal('cache-covers') }).strict(),
  z
    .object({
      operation: z.literal('sync-notes'),
      bookId: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),
    })
    .strict(),
  z
    .object({
      operation: z.literal('toggle-star'),
      ref: z.string().regex(/^[a-f0-9]{64}$/),
      on: z.boolean(),
      mode: z.enum(['live', 'demo']).default('live'),
    })
    .strict(),
]);
server.registerTool(
  'reading_workspace_action',
  {
    description: '仅供内嵌阅读工作台界面执行实时本地/受保护同步操作，不返回私人正文给模型。',
    inputSchema: uiActionInput,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    _meta: { ui: { visibility: ['app'] } },
  },
  (input) => {
    const mode = 'mode' in input ? input.mode : lastWorkspaceMode;
    const uiError = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });
    let summary = '工作台已刷新';
    if (input.operation === 'refresh') {
      lastWorkspaceMode = mode;
      summary = '已刷新本地工作台';
    } else if (input.operation === 'toggle-star') {
      if (mode === 'demo') return uiError('示例模式为只读演示，不保存收藏');
      const req = { kind: 'star', ref: input.ref, on: input.on };
      const preview = runLocalStudy(['study', 'preview', '--input', '-'], req);
      if (!preview?.ok || !preview.revision)
        return uiError(preview?.error?.message || preview?.message || '无法预览收藏变更');
      const applied = runLocalStudy(
        ['study', 'apply', '--consent', '--revision', preview.revision, '--input', '-'],
        req,
      );
      if (!applied?.ok) return uiError(applied?.error?.message || applied?.message || '保存收藏失败');
      summary = input.on ? '已收藏到金句' : '已取消金句收藏';
    } else {
      if (mode === 'demo') return uiError('示例模式不联网');
      if (!configured) return uiError('尚未连接微信读书，请先在 WorkBuddy 连接设置中配置授权');
      const taskId = randomUUID();
      const onlineArgs =
        input.operation === 'sync-basic'
          ? ['sync', '--confirm-online', '--task-id', taskId]
          : input.operation === 'cache-covers'
            ? ['covers', '--confirm-online', '--task-id', taskId]
            : ['notes', input.bookId, '--confirm-online', '--task-id', taskId];
      const res = runChild(onlineArgs, false);
      if (!res?.ok) return uiError(res?.message || '同步未完成，已保留本地快照');
      summary =
        input.operation === 'sync-basic'
          ? res.cached
            ? '本机缓存仍在有效期内（无需重复联网）'
            : '已同步最新书架与阅读统计'
          : input.operation === 'cache-covers'
            ? `封面缓存完成（本次新缓存 ${res.downloaded ?? 0} 张）`
            : `已同步笔记（当前已载入 ${res.count ?? 0} 条）`;
    }
    const readingData = extractWorkspaceData(mode);
    if (!readingData) return uiError('操作已完成，但刷新界面数据失败');
    return {
      content: [{ type: 'text', text: summary }],
      _meta: { readingData },
    };
  },
);
await server.connect(new StdioServerTransport());
