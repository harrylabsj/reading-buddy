import React, { useRef } from 'react';
import { ArrowSquareOut, Copy, DownloadSimple, FloppyDisk, Sparkle } from '@phosphor-icons/react';
import { Modal } from './components.jsx';
import { downloadText, openReadingLink, sendToWorkBuddy } from './transport.js';

export function DraftDialog({ a, draft }) {
  const { act, busy, error, toast, notify, request, setDraft, setPrompt } = a;
  const safeName = (draft.title || '').trim().replace(/[/\\:*?"<>|\x00-\x1f]/g, '-') || 'reading-card';
  return (
    <Modal
      title={draft.id ? '编辑已保存内容' : '让这次阅读，留在纸上'}
      onClose={() => setDraft(null)}
      notice={toast}
      wide
    >
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className="draft-meta">
        <span>{draft.origin === 'workbuddy' ? 'WorkBuddy 草稿' : '本机整理 · 可自由编辑'}</span>
        <span>确认后保存</span>
      </div>
      <label className="field">
        标题
        <input
          value={draft.title}
          disabled={busy === 'save'}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          maxLength={200}
        />
      </label>
      <label className="field">
        卡片内容
        <textarea
          className="draft-textarea"
          value={draft.body}
          disabled={busy === 'save'}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          maxLength={100000}
        />
      </label>
      <div className="modal-actions">
        <button
          className="primary"
          disabled={!!busy || !draft.title.trim() || !draft.body.trim()}
          onClick={() =>
            act('save', async () => {
              const saved = await request('cards', {
                id: draft.id,
                title: draft.title,
                body: draft.body,
                kind: draft.reviewPeriod || draft.kind,
                noteIds: draft.noteIds || [],
                origin: draft.origin || 'local',
              });
              setDraft({ ...saved, reflection: draft.reflection });
              notify('已保存到本机，随时回来继续编辑。');
            })
          }
        >
          <FloppyDisk size={18} />
          保存卡片
        </button>
        <button
          className="outline"
          disabled={!!busy || !draft.body.trim()}
          onClick={() => act('export', () => downloadText(safeName + '.md', draft.body))}
        >
          <DownloadSimple size={18} />
          导出 Markdown
        </button>
        {draft.kind === 'card' && (
          <button
            className="text-button"
            disabled={!!busy || !draft.noteIds?.length}
            onClick={() =>
              act('workbuddy', async () => {
                const prepared = await request('prepare-workbuddy', {
                  noteIds: draft.noteIds,
                  reflection: draft.reflection || '',
                });
                setPrompt({ title: '在 WorkBuddy 中继续', text: prepared.prompt });
              })
            }
          >
            <Sparkle size={18} />
            交给 WorkBuddy
          </button>
        )}
      </div>
    </Modal>
  );
}

export function HandoffDialog({ a, prompt }) {
  const { act, busy, error, toast, embedded, notify, setPrompt } = a;
  const fieldRef = useRef();
  const copyPrompt = async () => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(prompt.text);
        notify('已复制。');
        return;
      } catch {}
    }
    const el = fieldRef.current;
    if (el) {
      el.focus();
      el.select();
      if (document.execCommand?.('copy')) {
        notify('已复制。');
        return;
      }
    }
    throw Error('当前环境禁止自动复制，请直接复制上方选中的文字。');
  };
  return (
    <Modal title={prompt.title} onClose={() => setPrompt(null)} notice={toast}>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <p className="muted">
        {prompt.book
          ? '当前接口没有返回阅读链接，复制书名后前往微信读书。'
          : embedded
            ? '确认发送后，WorkBuddy 会读取这些选定笔记用于模型处理；不会读取整个笔记库。'
            : '复制任务到已连接读书搭子的 WorkBuddy。只有所选笔记会用于生成，不会发送整个书架。'}
      </p>
      <textarea
        ref={fieldRef}
        className="handoff-prompt"
        aria-label="接续任务"
        readOnly
        value={prompt.text}
      />
      <div className="modal-actions">
        {embedded && !prompt.book && (
          <button
            className="primary"
            disabled={!!busy}
            onClick={() =>
              act('send', async () => {
                await sendToWorkBuddy(prompt.text);
                setPrompt(null);
                notify('任务已交给 WorkBuddy。');
              })
            }
          >
            <Sparkle size={18} />
            确认发送给 WorkBuddy
          </button>
        )}
        <button
          className={embedded && !prompt.book ? 'outline' : 'primary'}
          disabled={!!busy}
          onClick={() => act('copy', copyPrompt)}
        >
          <Copy size={18} />
          复制{prompt.book ? '书名' : '任务'}
        </button>
        {prompt.book && (
          <button
            className="outline"
            disabled={!!busy}
            onClick={() => act('link', () => openReadingLink('https://weread.qq.com/'))}
          >
            打开微信读书 <ArrowSquareOut size={18} />
          </button>
        )}
      </div>
    </Modal>
  );
}
