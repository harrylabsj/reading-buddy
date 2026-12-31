import vm from 'node:vm';
import assert from 'node:assert/strict';

/* ---------- 极简 DOM（仅实现本报告脚本用到的 API） ---------- */
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.dataset = {};
    this._text = '';
  }
  set className(v) {
    this.attributes.class = v;
  }
  get className() {
    return this.attributes.class || '';
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
    if (k.startsWith('data-')) {
      const key = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      this.dataset[key] = String(v);
    }
  }
  getAttribute(k) {
    return this.attributes[k];
  }
  appendChild(n) {
    n.parent = this;
    this.children.push(n);
    return n;
  }
  get parentElement() {
    return this.parent;
  }
  get nextElementSibling() {
    return this.parent?.children[this.parent.children.indexOf(this) + 1];
  }
  after(n) {
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1);
    n.parent = this.parent;
    this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, n);
  }
  replaceWith(n) {
    if (!this.parent) return;
    const i = this.parent.children.indexOf(this);
    if (i >= 0) {
      this.parent.children[i] = n;
      n.parent = this.parent;
    }
  }
  addEventListener(t, fn) {
    (this.listeners[t] ??= []).push(fn);
  }
  get classList() {
    const el = this;
    return {
      toggle(c, force) {
        const set = new Set((el.className || '').split(/\s+/).filter(Boolean));
        const on = force === undefined ? !set.has(c) : !!force;
        on ? set.add(c) : set.delete(c);
        el.className = [...set].join(' ');
        return on;
      },
      add(c) {
        this.toggle(c, true);
      },
      remove(c) {
        this.toggle(c, false);
      },
      contains(c) {
        return (el.className || '').split(/\s+/).includes(c);
      },
    };
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v ?? '');
  }
  get value() {
    return this.attributes.value ?? this._value ?? '';
  }
  set value(v) {
    this._value = String(v);
  }
  get hidden() {
    return !!this._hidden;
  }
  set hidden(v) {
    this._hidden = !!v;
  }
  get disabled() {
    return !!this._disabled;
  }
  set disabled(v) {
    this._disabled = !!v;
  }
  get id() {
    return this.attributes.id || '';
  }
  walk(fn) {
    fn(this);
    for (const c of this.children) c.walk && c.walk(fn);
  }
}
class TextNode {
  constructor(t) {
    this._text = String(t);
    this.children = [];
    this.parent = null;
  }
  get textContent() {
    return this._text;
  }
}

function parseHtml(html) {
  const root = new El('root');
  const stack = [root];
  const voidTags = new Set(['IMG', 'INPUT', 'META', 'BR', 'LINK', 'HR', 'SOURCE']);
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const [, closing, tag, attrText, selfClose, text] = m;
    if (text !== undefined) {
      if (text.trim()) stack[stack.length - 1].appendChild(new TextNode(text));
      continue;
    }
    if (closing) {
      for (let i = stack.length - 1; i > 0; i--)
        if (stack[i].tagName === tag.toUpperCase()) {
          stack.length = i;
          break;
        }
      continue;
    }
    const el = new El(tag);
    const attrRe = /([\w-]+)(?:="([^"]*)")?/g;
    let a;
    while ((a = attrRe.exec(attrText || ''))) el.setAttribute(a[1], a[2] ?? '');
    stack[stack.length - 1].appendChild(el);
    if (!selfClose && !voidTags.has(el.tagName)) stack.push(el);
  }
  return root;
}
function matches(el, sel) {
  if (!(el instanceof El)) return false;
  const m =
    sel.match(/^(?:([a-z][\w-]*))?((?:\.[\w-]+)*)\[([\w-]+)\]$/) ||
    sel.match(/^(?:([a-z][\w-]*))?((?:\.[\w-]+)+)$/);
  if (!m) return false;
  const tag = m[1],
    classes = (m[2] || '').split('.').filter(Boolean),
    attr = m[3];
  if (tag && el.tagName !== tag.toUpperCase()) return false;
  const have = (el.className || '').split(/\s+/);
  if (classes.some((c) => !have.includes(c))) return false;
  if (attr && !(attr in el.attributes)) return false;
  return true;
}
function makeDocument(root) {
  const all = [];
  root.walk((el) => {
    if (el instanceof El) all.push(el);
  });
  return {
    _root: root,
    getElementById: (id) => all.find((el) => el.attributes.id === id) || null,
    querySelector: (sel) => all.find((el) => matches(el, sel)) || null,
    querySelectorAll: (sel) => all.filter((el) => matches(el, sel)),
    createElement: (tag) => new El(tag),
    createTextNode: (t) => new TextNode(t),
  };
}
export function executeReport(html, clipboard) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 2, '报告应包含数据与交互两段脚本');
  const root = parseHtml(html);
  const document = makeDocument(root);
  const opened = [];
  const sandbox = {
    document,
    open: (url) => {
      opened.push(url);
    },
    URL,
  }; // URL 在浏览器中原生存在；vm 裸上下文需显式提供
  if (clipboard) sandbox.navigator = { clipboard };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  for (const code of scripts) vm.runInContext(code, context);
  return { document, opened, html };
}
