// Isolated WorkBuddy host compatibility experiment, never part of a shipping build.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const name = 'reading-auth-probe';
mkdirSync('dist/probes', { recursive: true });
const out = join(mkdtempSync('dist/probes/test-'), name);
for (const folder of ['.codebuddy-plugin', 'agents', 'avatars'])
  mkdirSync(join(out, folder), { recursive: true });
const write = (file, data) => writeFileSync(join(out, file), JSON.stringify(data, null, 2) + '\n');
const source = 'experts/reading-buddy-expert';
const { author, avatar, categoryId } = JSON.parse(
  readFileSync(`${source}/.codebuddy-plugin/plugin.json`, 'utf8'),
);
copyFileSync(join(source, avatar), join(out, avatar));
const displayName = { zh: '同包授权测试（仅限虚构值）', en: 'Synthetic auth probe' };
const profession = { zh: '授权测试', en: 'Auth test' };
const description = '仅验证本地测试进程是否收到固定虚构值，不接受真实凭证，不访问网络或阅读资料。';
write('.codebuddy-plugin/plugin.json', {
  name,
  plugin: name,
  version: '0.0.1',
  expertType: 'agent',
  agentName: name,
  agents: [`./agents/${name}.md`],
  author,
  avatar,
  categoryId,
  displayName,
  profession,
  description,
  dependencies: { mcpServers: './.mcp.json' },
});
writeFileSync(
  join(out, `agents/${name}.md`),
  `---
name: ${name}
description: ${description}
displayName: ${JSON.stringify(displayName)}
profession: ${JSON.stringify(profession)}
---
只在要求验证时调用 reading_auth_probe，不传参数。仅报告匹配、未匹配或工具不可用。禁止索取凭证、读文件或执行命令。未连接时可直接讨论用户贴出的虚构摘录。
`,
);
// This combination of expert tokenSchema and connector-style stdio env is a hypothesis, not a capability claim.
write('.mcp.json', {
  mcpServers: {
    [name]: {
      type: 'stdio',
      command: 'node',
      args: ['probe.mjs'],
      cwd: '.',
      runtime: { type: 'node', version: '20' },
      env: { READING_PROBE_INPUT: '${READING_PROBE_INPUT}' },
      'x-workbuddy': {
        displayName,
        auth: {
          type: 'token',
          tokenSchema: {
            title: displayName,
            fields: [
              {
                key: 'READING_PROBE_INPUT',
                type: 'password',
                required: true,
                label: {
                  zh: '只填公开测试串 RB-PROBE-ONLY，禁止真实密钥',
                  en: 'RB-PROBE-ONLY only. Never enter a real credential.',
                },
              },
            ],
          },
        },
      },
    },
  },
});
await build({
  entryPoints: ['scripts/auth-probe-server.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'es2022',
  outfile: join(out, 'probe.mjs'),
});
console.log(out);
