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
    window.__READING_CALL_ACTION__ = async (args) => {
      const result = await app.callServerTool({ name: 'reading_workspace_action', arguments: args });
      const text = result?.content?.find((c) => c.type === 'text')?.text || '';
      if (result?.isError) throw Error(text || '本地操作未完成');
      return { text, data: result?._meta?.readingData || null };
    };
    const desk = document.querySelector('.desk');
    const label = desk?.querySelector('span');
    if (label && !label.textContent.includes('WorkBuddy 内嵌')) {
      label.textContent += ' · WorkBuddy 内嵌';
    }
    if (desk && window.__READING_REPORT__?.mode !== 'demo' && !desk.querySelector('.live-refresh-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill live-refresh-btn';
      btn.textContent = '刷新数据';
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const prev = btn.textContent;
        btn.textContent = '刷新中…';
        try {
          const { text, data } = await window.__READING_CALL_ACTION__({ operation: 'sync-basic' });
          if (data) window.__READING_RELOAD__?.(data);
          const toast = document.getElementById('copy-toast');
          if (toast) {
            toast.textContent = text || '已刷新工作台';
            toast.hidden = false;
            setTimeout(() => (toast.hidden = true), 3000);
          }
        } catch (err) {
          const toast = document.getElementById('copy-toast');
          if (toast) {
            toast.textContent = err?.message || '刷新未完成，已保留本地快照';
            toast.hidden = false;
            setTimeout(() => (toast.hidden = true), 3500);
          }
        } finally {
          btn.disabled = false;
          btn.textContent = prev;
        }
      });
      desk.appendChild(btn);
    }
    window.__READING_RELOAD__?.(window.__READING_REPORT__);
  } catch {
    // Outside an MCP App host (or host lacks ext-apps): fall back silently to clipboard copy.
  }
})();
