import { connectorVersion } from '../server/versions.mjs';
import { writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { BookOpen } from '@phosphor-icons/react';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const out = join(root, 'workbuddy');
if (!process.argv.includes('--force')) {
  console.log('提示：workbuddy/ 保留历史 0.2.0 兼容性快照；构建最新连接器请使用 npm run package:connector。如确需覆写 workbuddy/，请传入 --force。');
  process.exit(0);
}
mkdirSync(out, { recursive: true });
const built = join(root, 'dist/mcp/reading-buddy-connector.mjs');
if (!existsSync(built)) throw new Error('请先运行 npm run build。');
copyFileSync(built, join(out, 'reading-buddy-connector.mjs'));
copyFileSync(join(root, 'dist/mcp/dashboard.html'), join(out, 'dashboard.html'));
mkdirSync(join(out, 'skills/reading-buddy'), { recursive: true });
const config = {
  mcpServers: {
    'reading-buddy': {
      type: 'stdio',
      command: 'node',
      args: ['reading-buddy-connector.mjs'],
      cwd: '.',
      runtime: { type: 'node', version: '20' },
      env: { WEREAD_API_KEY: '${WEREAD_API_KEY}' },
      timeout: 60000,
    },
  },
};
writeFileSync(join(out, 'mcp.json'), JSON.stringify(config, null, 2) + '\n');
writeFileSync(
  join(out, 'token-schema.json'),
  JSON.stringify(
    {
      title: '连接微信读书',
      title_en: 'Connect WeRead',
      description: '输入你的微信读书个人 API Key。凭证仅由 WorkBuddy 保存在本机，并在启动本地读书搭子组件时注入；不会显示在阅读看板、对话或备份文件中。',
      description_en: 'Enter your personal WeRead API key. WorkBuddy stores it locally and injects it only when starting the local Reading Buddy component. It is not shown in the dashboard, chat, or backups.',
      docUrl: 'https://weread.qq.com/r/weread-skills',
      docLabel: '微信读书官方授权说明',
      fields: [
        {
          key: 'WEREAD_API_KEY',
          label: '微信读书 API Key',
          label_en: 'WeRead API Key',
          type: 'password',
          required: true,
          placeholder: 'wrk-…',
          description: '用于同步你自己的书架、阅读统计与笔记。',
        },
      ],
    },
    null,
    2,
  ) + '\n',
);
writeFileSync(
  join(out, 'connector-meta.json'),
  JSON.stringify(
    {
      name: '读书搭子',
      name_zh: '读书搭子',
      name_en: 'Reading Companion',
      description: 'Read personal WeRead activity locally and turn selected notes into private reading cards.',
      description_zh: '在用户电脑本地读取微信读书书架和节奏，回顾选中的笔记并保存私人读书卡片。',
      description_en: 'Read a user’s WeRead shelf and rhythm locally, revisit selected notes, and save private reading cards.',
      source: 'reading-buddy',
      type: 'mcp',
      auth_mode: 'token',
      version: connectorVersion,
      minWorkbuddyVersion: '5.0.0',
      examples_zh: ['打开我的阅读看板', '回顾这本书的划线', '用选中的笔记生成一张读书卡片'],
      examples_en: ['Open my reading dashboard', 'Revisit highlights from this book', 'Create a card from my selected notes'],
    },
    null,
    2,
  ) + '\n',
);
writeFileSync(join(out, 'icon.svg'), renderToStaticMarkup(React.createElement(BookOpen, { size: 64, weight: 'duotone', color: '#9d5523' })));
console.log('已生成不含个人数据和凭证的本地 WorkBuddy 连接器包；未安装、注册或发布。');
