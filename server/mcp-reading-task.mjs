import {z} from 'zod';
import {runCli} from './cli.mjs';
import {getKey, historicalProfile} from './storage.mjs';
import {action} from './service.mjs';

const commands = [
  'doctor', 'status', 'sync', 'book', 'books', 'notes', 'find-book', 'highlights',
  'readers', 'readers-list', 'reading-compare', 'readers-curate', 'reflect', 'draft',
  'review', 'save-card', 'bookmarks', 'bookmark-resume', 'bookmark-save', 'book-review',
  'workspace', 'history', 'restore-history'
];
const confirmedWrites = new Set(['readers-curate', 'reflect', 'save-card', 'bookmark-save', 'restore-history']);
const allowedOptions = new Set([
  'scope', 'if-stale', 'refresh', 'query', 'status', 'offset', 'limit', 'restart', 'list',
  'note-ids', 'question', 'chapter-uid', 'range', 'session', 'view', 'notes',
  'reflection', 'period', 'start', 'end', 'sync', 'force', 'open', 'output'
]);

export function registerReadingTask(server) {
  server.registerTool('reading_buddy_task', {
    title: '读书搭子任务',
    description: '使用 WorkBuddy 已连接的微信读书账户，在本机同步并整理指定阅读材料。版本、授权或升级问题先用 doctor 离线自检（未连接也可查运行版本）；网关协议不是市场版本，更新后在原任务复查。按用户选择使用阅读命令；结构化内容传 input。notes 默认只返回目录，正文只读取明确选定的 note-ids。写入讨论记录、卡片、回顾、推荐理由、导出书评或恢复历史须 confirmed=true。仅在用户要求联网时同步、刷新或获取公开想法。',
    inputSchema: {
      command: z.enum(commands),
      mode: z.enum(['live', 'demo']).default('live'),
      positionals: z.array(z.string().min(1).max(1000).refine(value => !value.startsWith('--') && value !== '-h')).max(1).default([]),
      options: z.record(z.string(), z.union([z.string().max(12000), z.boolean(), z.number().finite()])).default({}),
      input: z.record(z.string(), z.unknown()).optional(),
      confirmed: z.boolean().default(false)
    },
    annotations: {readOnlyHint:false, destructiveHint:false, openWorldHint:true}
  }, async ({command, mode, positionals, options, input, confirmed}) => {
    const result = data => ({structuredContent:data, content:[{type:'text', text:JSON.stringify(data)}], ...(data.ok ? {} : {isError:true})});
    const fail = (code, message) => result({ok:false, error:{code, message}});
    if (mode === 'live' && command !== 'doctor' && !getKey()) return fail(3, '请在 WorkBuddy 的「读书搭子」连接器中完成连接。');
    if (Object.keys(options).some(option => !allowedOptions.has(option))) return fail(2, '存在不支持的选项。');
    if (confirmedWrites.has(command) || (command === 'book-review' && options.output) || options.open === true || options.open === 'true') {
      if (!confirmed) return fail(2, '请先由读者确认本次写入、打开或恢复操作。');
    }
    if (command === 'restore-history') {
      if (mode !== 'live' || positionals.length !== 1 || Object.keys(options).length || input !== undefined)
        return fail(2, '请选择一个已确认属于本人的历史空间。');
      try {
        return result({ok:true, ...await action('/api/import', mode, historicalProfile(positionals[0]))});
      } catch {
        return fail(2, '无法恢复所选历史空间，请检查历史目录。');
      }
    }
    if (command === 'workspace' && positionals.length) return fail(2, '已连接账户的工作台保存到默认的本机报告目录。');
    const flags = {...options, mode};
    if (command === 'notes' && !flags['note-ids']) flags.list = true;
    const args = command === 'history' ? ['auth', 'history', ...positionals] : [command, ...positionals];
    for (const [flag, value] of Object.entries(flags)) args.push(`--${flag}=${value}`);
    let output;
    const capture = value => {
      try { output = JSON.parse(value); }
      catch { output = {ok:false, error:{code:1, message:'本地命令返回了非预期格式。'}}; }
    };
    await runCli(args, {input, stdout:capture, stderr:capture});
    return result(output ?? {ok:false, error:{code:1, message:'本地命令未返回结果。'}});
  });
}
