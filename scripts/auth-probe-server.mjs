import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const server = new McpServer({ name: 'reading-auth-probe', version: '0.0.1' });
const matched = process.env.READING_PROBE_INPUT === 'RB-PROBE-ONLY';
delete process.env.READING_PROBE_INPUT;
server.registerTool(
  'reading_auth_probe',
  {
    description: '只检查公开的虚构测试串是否匹配。不代表微信读书授权成功。',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => ({ content: [{ type: 'text', text: JSON.stringify({ matched }) }] }),
);
await server.connect(new StdioServerTransport());
