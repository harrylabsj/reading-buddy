import { embedded, readMode, storeMode, readState, perform } from './transport.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  House,
  Books,
  Notebook,
  ChartBar,
  GearSix,
  ArrowsClockwise,
  ArrowRight,
  Leaf,
  WarningCircle,
  CircleNotch,
  CheckCircle,
} from '@phosphor-icons/react';
import { stamp } from './components.jsx';
import { DraftDialog, HandoffDialog } from './dialogs.jsx';
import { Today, Shelf, Notes, Review } from './views.jsx';
import { Settings } from './settings.jsx';
const nav = [
  ['today', '今日阅读', House],
  ['shelf', '我的书架', Books],
  ['notes', '笔记回顾', Notebook],
  ['review', '阅读复盘', ChartBar],
];
export function App() {
  const [page, setPage] = useState(
    nav.some((n) => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'today',
  );
  const [mode, setMode] = useState(readMode);
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [busy, setBusy] = useState(''),
    [settings, setSettings] = useState(false),
    [draft, setDraft] = useState(null),
    [prompt, setPrompt] = useState(null),
    [query, setQuery] = useState(''),
    [noteBook, setNoteBook] = useState('all'),
    [focusNoteId, setFocusNoteId] = useState(null);
  const currentMode = useRef(mode);
  const loadSeqRef = useRef(0);
  const busyRef = useRef(false);
  currentMode.current = mode;
  const load = useCallback(async () => {
    const m = mode;
    const seq = ++loadSeqRef.current;
    try {
      const d = await readState(m);
      if (m !== currentMode.current || seq !== loadSeqRef.current) return;
      setData(d);
    } catch (e) {
      if (m !== currentMode.current || seq !== loadSeqRef.current) return;
      setError(e.message || '页面数据加载失败，请重试。');
    }
  }, [mode]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  useEffect(() => {
    if (!data?.sync.running || mode === 'demo') return;
    let cancelled = false;
    let timer;
    const tick = async () => {
      await load();
      if (!cancelled) timer = setTimeout(tick, 1500);
    };
    timer = setTimeout(tick, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [data?.sync.running, mode, load]);
  useEffect(() => {
    const fn = () =>
      setPage(nav.some((n) => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'today');
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  const request = (path, body = {}) => perform(path, mode, body);
  const act = async (name, fn) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(name);
    setError('');
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      setError(e.message || '操作未完成，请重试。');
      return false;
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };
  const go = (p) => {
    setPage(p);
    setQuery('');
    location.hash = p;
    window.scrollTo(0, 0);
  };
  const changeMode = (m) => {
    if (m === currentMode.current) return;
    storeMode(m);
    currentMode.current = m;
    setMode(m);
    setNoteBook('all');
    setFocusNoteId(null);
    setQuery('');
    setError('');
    setSettings(false);
    setDraft(null);
    setPrompt(null);
  };
  useEffect(() => {
    if (!embedded) return;
    const f = (e) => changeMode(e.detail);
    window.addEventListener('reading-host-mode', f);
    return () => window.removeEventListener('reading-host-mode', f);
  }, []);
  const a = {
    embedded,
    data,
    mode,
    busy,
    error,
    toast,
    query,
    setQuery,
    noteBook,
    setNoteBook,
    focusNoteId,
    setFocusNoteId,
    go,
    act,
    request,
    notify: setToast,
    setDraft,
    setPrompt,
    openSettings: () => setSettings(true),
    changeMode,
  };
  const localToday = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const today = data?.today || localToday;
  const stateLabel =
    mode === 'demo'
      ? '示例书架 · 可自由体验'
      : data?.sync.running
        ? data.sync.stage
        : data?.sync.error
          ? '同步待重试'
          : data?.snapshot
            ? '微信读书 · ' + stamp(data.snapshot.syncedAt) + ' 更新'
            : '连接后，开始你的阅读';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          href="#today"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            go('today');
          }}
        >
          <BookOpen size={38} weight="duotone" />
          <span>
            <strong>读书搭子</strong>
            <small>微信读书伴侣</small>
          </span>
        </a>
        <nav aria-label="主导航">
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id ? 'nav-active' : ''}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon size={23} weight={page === id ? 'fill' : 'regular'} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="settings-link" onClick={() => setSettings(true)}>
            <GearSix size={22} />
            <span>设置与连接</span>
          </button>
          <p>
            让阅读
            <br />
            成为生活的一部分。
          </p>
          <div className="little-line" />
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <span className="top-date">
            {new Date(today + 'T12:00:00').toLocaleDateString('zh-CN', {
              month: 'long',
              day: 'numeric',
              weekday: 'long',
            })}
          </span>
          <div className="top-rule" />
          <button className="sync-state" onClick={() => setSettings(true)}>
            <span className={'status-dot ' + (data?.sync.error ? 'warning' : '')} />
            <span>{stateLabel}</span>
          </button>
          <button
            className={'icon-button ' + (data?.sync.running ? 'rotating' : '')}
            disabled={!!busy || data?.sync.running || !data?.connection.connected || mode === 'demo'}
            aria-label="同步微信读书"
            onClick={() => act('sync', () => request('sync'))}
          >
            <ArrowsClockwise size={19} />
          </button>
        </header>
        {mode === 'demo' && (
          <div className="demo-ribbon">
            <span>
              <Leaf size={17} />
              示例体验 · 虚构书籍与数据
            </span>
            <button onClick={() => changeMode('live')}>
              回到我的阅读 <ArrowRight size={16} />
            </button>
          </div>
        )}
        {(error || data?.sync.error) && (
          <div className="notice" role="alert">
            <WarningCircle size={20} />
            <span>{error || data.sync.error}</span>
            {error ? (
              <>
                <button
                  onClick={() => {
                    setError('');
                    load();
                  }}
                  disabled={!!busy}
                >
                  刷新状态
                </button>
                <button onClick={() => setError('')}>关闭</button>
              </>
            ) : (
              <button
                onClick={() => act('retry', () => request('sync'))}
                disabled={!!busy || data?.sync.running}
              >
                重试同步
              </button>
            )}
          </div>
        )}
        {!data ? (
          <div className="loading">
            <CircleNotch className="spin" size={32} />
            <p>正在打开你的书房…</p>
            <button className="text-button" onClick={load}>
              重新加载
            </button>
          </div>
        ) : (
          <>
            {page === 'today' ? (
              <Today a={a} />
            ) : page === 'shelf' ? (
              <Shelf a={a} />
            ) : page === 'notes' ? (
              <Notes a={a} />
            ) : (
              <Review a={a} />
            )}{' '}
            {!!data.snapshot?.warnings.length && (
              <details className="data-notes">
                <summary>
                  <WarningCircle size={16} />
                  数据说明 · {data.snapshot.warnings.length} 项
                </summary>
                {data.snapshot.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </details>
            )}
            <footer className="page-footer">
              <span>
                读书搭子 <span className="footer-dot">/</span> 让读过的留下来
              </span>
              <span>{mode === 'demo' ? '示例数据独立保存' : '个人数据保存在本机'}</span>
            </footer>
          </>
        )}
      </main>
      <nav className="mobile-nav" aria-label="移动导航">
        {nav.map(([id, label, Icon]) => (
          <button
            key={id}
            className={page === id ? 'active' : ''}
            aria-current={page === id ? 'page' : undefined}
            onClick={() => go(id)}
          >
            <Icon size={23} weight={page === id ? 'fill' : 'regular'} />
            <span>{label}</span>
          </button>
        ))}
        <button onClick={() => setSettings(true)} aria-label="设置">
          <GearSix size={22} />
          <span>设置</span>
        </button>
      </nav>
      {toast && !settings && !draft && !prompt && (
        <div className="toast" role="status">
          <CheckCircle size={21} weight="fill" />
          {toast}
        </div>
      )}
      {settings && data && <Settings a={a} onClose={() => setSettings(false)} />}
      {draft && <DraftDialog a={a} draft={draft} />}
      {prompt && <HandoffDialog a={a} prompt={prompt} />}
    </div>
  );
}
