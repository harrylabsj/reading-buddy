import { connectorVersion } from './versions.mjs';
import {
  reviewPeriods,
  reviewLabels,
  cardKinds,
  inRange,
  reviewStats,
  coverageText,
} from './review-period.mjs';
import { readdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import {
  dataDir,
  accountId,
  writeJson,
  readProfile,
  updateProfile,
  getKey,
  setKey,
  disconnect,
} from './storage.mjs';
import {
  settingsSchema,
  cardSchema,
  validateBackup,
  mergeBackup,
  dayKey,
  periodRange,
  cardDraft,
  duration,
} from './domain.mjs';
import {
  gatewayCall,
  syncAll,
  syncStatus,
  currentSyncStatus,
  refreshBook,
  fetchBookNotes,
} from './weread.mjs';
import { noteCatalog, noteExcerpts } from './selection.mjs';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const isSkillMode = () => ['skill', 'offline-skill'].includes(process.env.READING_AUTH_MODE);
export function getState(mode = 'live') {
  const p = readProfile(mode);
  const connected = mode === 'live' && !!getKey();
  return {
    ...p,
    connection: {
      connected,
      connectorVersion:
        typeof __READING_CONNECTOR__ !== 'undefined' && __READING_CONNECTOR__ ? connectorVersion : undefined,
      source: mode === 'demo' ? '示例数据（无需连接）' : connected ? '已配置个人凭证' : '未连接',
      managedByWorkBuddy: process.env.READING_AUTH_MODE === 'workbuddy',
      managedBySkill: isSkillMode(),
    },
    sync: currentSyncStatus(mode),
    today: dayKey(new Date(), p.settings.timeZone),
  };
}
export async function action(path, mode = 'live', input = {}) {
  if (process.env.READING_AUTH_MODE === 'workbuddy' && ['/api/connect', '/api/disconnect'].includes(path))
    throw fail('请在 WorkBuddy 的连接器设置中管理微信读书授权。', 403);
  if (isSkillMode() && ['/api/connect', '/api/disconnect'].includes(path))
    throw fail('请通过受支持的授权入口管理微信读书授权。', 403);
  if (path === '/api/settings') {
    const value = settingsSchema.parse(input);
    const p = readProfile(mode);
    if (value.primaryBookId && !p.snapshot?.books.some((b) => b.id === value.primaryBookId))
      throw fail('主读书不在当前书架中。');
    const zoneChanged = value.timeZone !== p.settings.timeZone;
    updateProfile(mode, (p) => {
      p.settings = value;
      if (zoneChanged && p.snapshot) {
        p.snapshot.weekly = null;
        p.snapshot.monthly = null;
        delete p.snapshot.dailyHistory;
        p.snapshot.warnings.push('时区已更改，请重新同步阅读统计。');
      }
    });
    return { ok: true };
  }
  if (path === '/api/connect') {
    if (syncStatus.running) throw fail('请等待当前同步完成后更换连接。', 409);
    const { key, persist } = z
      .object({ key: z.string().regex(/^wrk-[A-Za-z0-9_-]{8,}$/), persist: z.boolean().default(false) })
      .parse(input);
    await gatewayCall('/readdata/detail', { mode: 'weekly' }, key);
    setKey(key, persist);
    void syncAll();
    return { ok: true };
  }
  if (path === '/api/disconnect') {
    if (syncStatus.running) throw fail('请等待当前同步完成。', 409);
    disconnect();
    return { ok: true };
  }
  if (path === '/api/sync') {
    if (mode === 'demo') return { ok: true, demo: true };
    if (!getKey()) throw fail('请先连接微信读书。', 401);
    void syncAll();
    return { ok: true, started: true };
  }
  if (path === '/api/book') {
    if (mode === 'demo') return { ok: true, deepLink: null };
    const { id } = z.object({ id: z.string().max(120) }).parse(input);
    if (!readProfile().snapshot?.books.some((b) => b.id === id)) throw fail('书籍不存在。', 404);
    await refreshBook(id);
    const updated = readProfile().snapshot?.books.find((b) => b.id === id);
    return { ok: true, deepLink: updated?.deepLink ?? null };
  }
  if (path === '/api/notes') {
    if (mode === 'demo') return { ok: true };
    const { bookId } = z.object({ bookId: z.string().max(120) }).parse(input);
    return fetchBookNotes(bookId);
  }
  if (path === '/api/reflection') {
    const { noteId, text } = z
      .object({ noteId: z.string().max(200), text: z.string().max(10000) })
      .parse(input);
    if (!readProfile(mode).snapshot?.notes.some((n) => n.id === noteId)) throw fail('笔记不存在。', 404);
    updateProfile(mode, (p) => {
      const row = { noteId, text, updatedAt: new Date().toISOString() },
        i = p.reflections.findIndex((r) => r.noteId === noteId);
      if (i < 0) p.reflections.push(row);
      else p.reflections[i] = row;
    });
    return { ok: true };
  }
  if (path === '/api/draft' || path === '/api/prepare-workbuddy') return prepareCard(mode, input);
  if (path === '/api/review') return prepareReview(mode, input);
  if (path === '/api/cards') return saveCard(mode, input);
  if (path === '/api/import') return importBackup(mode, input);
  throw fail('没有这个操作。', 404);
}

function prepareCard(mode, input) {
  const { noteIds, reflection } = z
    .object({ noteIds: z.array(z.string()).min(1).max(20), reflection: z.string().max(10000).default('') })
    .parse(input);
  const p = readProfile(mode),
    notes = noteIds.map((id) => p.snapshot?.notes.find((n) => n.id === id));
  if (notes.some((n) => !n)) throw fail('有笔记尚未载入。');
  const excerpts = noteExcerpts(notes);
  const draft = cardDraft(excerpts, reflection, dayKey(new Date(), p.settings.timeZone));
  // Skill 模式只给面向用户的措辞，不出现连接器工具名；连接器（workbuddy）路径保留原提示。
  const prompt = isSkillMode()
    ? `已在本机根据所选笔记整理好读书卡片草稿（模式：${mode}；笔记：${noteIds.join('、')}）。请把草稿展示给用户确认：保留来源，区分摘录、我的理解与 AI 建议，不要编造个人经历或原文。${reflection.trim() ? '已附上用户的补充理解。' : '用户尚未提供个人理解，不要代写成用户的感悟。'}用户确认具体草稿或已明确要求保存该草稿时，调用本 Skill 保存；已有保存授权不重复询问。专家改写的内容应标注 AI 整理并使用 workbuddy 来源；不要沿用原始模板的未使用 AI 声明。`
    : `请使用读书搭子连接器，根据这些已选笔记写一份读书卡片草稿。不要编造个人经历或原文，区分摘录、我的理解和AI建议，保留来源。模式：${mode}，笔记ID：${noteIds.join('、')}。先调用 reading_prepare_card 获取这些笔记；我的补充理解：${reflection || '尚未提供，不代写为我的感悟'}。完成后展示草稿供我确认；我确认后再用 reading_save_card 保存。`;
  return {
    title: reflection.trim() ? '我的读书卡片' : '阅读摘录整理',
    body: draft,
    prompt,
    noteIds,
    kind: 'card',
    truncated: excerpts.some((n) => n.truncated),
  };
}

function formatNote(note) {
  return [
    `- 《${note.title}》${note.chapter ? ' · ' + note.chapter : ''}`,
    note.quote ? `原文摘录：${note.quote}` : null,
    note.thought ? `用户已有想法：${note.thought}` : null,
    note.truncated ? '（已截取摘要，完整文本仍保存在本机）' : '',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

function prepareReview(mode, input) {
  const { period, noteIds, start, end } = z
    .object({
      period: z.enum(reviewPeriods),
      start: z.string().optional(),
      end: z.string().optional(),
      noteIds: z.array(z.string()).max(20).default([]),
    })
    .parse(input);
  const p = readProfile(mode),
    today = dayKey(new Date(), p.settings.timeZone),
    range = periodRange(today, period, { start, end }),
    stats = reviewStats(p.snapshot, period, range);
  const title = reviewLabels[period] + '阅读复盘';
  const coverage = coverageText(stats);
  const { partial } = stats;
  const available = (p.snapshot?.notes || []).filter((n) => inRange(n.date, range)),
    finished = (p.snapshot?.books || []).filter((b) => inRange(b.finishDate, range));
  const selected = [...new Set(noteIds)].map((id) => available.find((n) => n.id === id));
  if (selected.some((n) => !n)) throw fail('所选笔记不存在或不在本次复盘周期内。');
  const notes = noteExcerpts(selected);
  const evidence = notes.length
    ? notes.map(formatNote).join('\n')
    : '尚未选择笔记正文。当前复盘只依据统计；可从笔记目录中选择后补充。';
  const text = `# ${title}

${range.start} — ${range.end}

## 阅读节奏

${partial ? '已记录时长' : '总时长'}：${duration(partial ? stats.recordedSeconds : stats.totalSeconds)}
${partial ? '已记录的有效阅读天数' : '有效阅读天数'}：${(partial ? stats.recordedReadDays : stats.readDays) ?? '暂不可用'}
数据更新：${stats.fetchedAt || '尚未同步'}${coverage ? '\n' + coverage : ''}

## 已核对的读完记录

${
  finished.length
    ? finished
        .slice(0, 30)
        .map((b) => '- 《' + b.title.slice(0, 200) + '》 · ' + b.finishDate)
        .join('\n')
    : '暂无已核对的本期完成日期；不等于本期没有读完。'
}

## 用户选定的笔记依据

${evidence}

## 用户理解

（仅记录用户明确表达的收获）

## 专家分析

（基于已选依据解释一个问题，标注 AI 建议）

## 下一步行动

（确定下一次阅读的一本书、一个问题或一次摘录回顾）

---
本机数据整理，笔记和完成记录可能仅为已载入部分；未使用AI改写。`;
  return {
    title,
    range,
    stats,
    body: text,
    kind: period,
    noteIds: notes.map((n) => n.id),
    noteCatalog: noteCatalog(available),
    availableNotes: available.length,
    catalogTruncated: available.length > 30,
    truncated: notes.some((n) => n.truncated),
    scope: notes.length ? 'selected-notes' : 'statistics-only',
  };
}

function saveCard(mode, input) {
  const p = readProfile(mode),
    now = new Date().toISOString();
  const { id, title, body, kind, noteIds, origin } = z
    .object({
      id: z.string().optional(),
      title: z.string(),
      body: z.string(),
      kind: z.enum(cardKinds),
      noteIds: z.array(z.string()).default([]),
      origin: z.enum(['local', 'workbuddy']).default('local'),
    })
    .parse(input);
  const prior = p.cards.find((c) => c.id === id);
  // Keep schema-1 profiles readable by older clients. More specific periods are
  // optional metadata, not new values in the legacy card kind enum.
  const historical = !['card', 'weekly', 'monthly'].includes(kind);
  const storedKind = historical ? (kind === 'last-month' ? 'monthly' : 'weekly') : kind;
  const reviewPeriod = historical ? kind : undefined;
  const card = cardSchema.parse({
    id: prior?.id || randomUUID(),
    title,
    body,
    kind: storedKind,
    ...(reviewPeriod ? { reviewPeriod } : {}),
    noteIds,
    origin,
    createdAt: prior?.createdAt || now,
    updatedAt: now,
  });
  updateProfile(mode, (p) => {
    const i = p.cards.findIndex((c) => c.id === card.id);
    if (i < 0) p.cards.unshift(card);
    else p.cards[i] = card;
  });
  return card;
}

function importBackup(mode, input) {
  const imported = validateBackup(input, mode);
  const before = readProfile(mode);
  const prefix = `before-import-${mode === 'demo' ? 'demo' : accountId()}-`;
  writeJson(join(dataDir, `${prefix}${Date.now()}.json`), before);
  try {
    const old = readdirSync(dataDir)
      .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
      .sort();
    for (const stale of old.slice(0, -10)) rmSync(join(dataDir, stale), { force: true });
  } catch {}
  updateProfile(mode, (p) => Object.assign(p, mergeBackup(p, imported)));
  return { ok: true, cards: imported.cards.length, reflections: imported.reflections.length };
}
