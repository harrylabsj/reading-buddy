import { App } from '@modelcontextprotocol/ext-apps';
import { expertVersion } from '../server/versions.mjs';

(async () => {
  try {
    const app = new App({ name: '读书搭子', version: expertVersion }, {});
    await app.connect();
    window.__READING_SEND_MESSAGE__ = async (text) => {
      const result = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
      if (result?.isError) throw Error('WorkBuddy 未接收消息');
      return result;
    };
    window.__READING_OPEN_LINK__ = async (url) => {
      const result = await app.openLink({ url });
      if (result?.isError) throw Error('WorkBuddy 未允许打开链接');
      return result;
    };
    const desk = document.querySelector('.desk > span');
    if (desk && !desk.textContent.includes('WorkBuddy 内嵌')) {
      desk.textContent += ' · WorkBuddy 内嵌';
    }
  } catch {
    // Outside an MCP App host (or host lacks ext-apps): fall back silently to clipboard copy.
  }
})();
