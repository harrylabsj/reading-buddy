// Loaded only by the offline expert. The Python worker gets scoped material over
// stdin, never the parent's credentials or a path to an account directory.
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { dayKey, validateBackup } from './domain.mjs';
import { studySources } from './study.mjs';
import { locked } from './storage.mjs';
import { uniqueIds, invalid, selectRows } from './cross-read.mjs';

const localPath = z
  .string()
  .trim()
  .min(1)
  .refine((s) => !/^(?:\w+:\/\/|[\\/]{2})/.test(s));
const prose = (max) => z.string().trim().min(1).max(max);
const ref = z
  .object({
    id: z.number().int().positive(),
    field: z.enum(['thought', 'quote']),
    excerpt: prose(320),
  })
  .strict();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const job = z.string().regex(/^[a-f0-9]{20}$/);
const page = z.number().int().positive();
const group = z.union([
  z.object({ ids: prose(1000), meaning: prose(300) }).strict(),
  z.tuple([prose(1000), prose(300)]).transform(([ids, meaning]) => ({ ids, meaning })),
]);
const flow = z.discriminatedUnion('step', [
  z.object({ step: z.literal('start') }).strict(),
  z.object({ step: z.literal('read'), run: job, page, refresh: z.boolean().optional() }).strict(),
  z
    .object({
      step: z.literal('save'),
      run: job,
      page,
      nextPage: page.optional(),
      receipt: z.string().regex(/^[a-f0-9]{16}$/),
      groups: z.array(group).min(1).max(100),
      summary: prose(320),
      focus: z.array(page).min(1).max(12),
    })
    .strict(),
  z
    .object({ step: z.literal('synthesis'), run: job, offset: z.number().int().nonnegative().optional() })
    .strict(),
  z.object({ step: z.literal('draft'), run: job }).strict(),
  z.object({ step: z.literal('audit'), run: job, draftHash: fingerprint }).strict(),
  z.object({ step: z.literal('finish'), run: job, draftHash: fingerprint, reviewKey: job }).strict(),
]);
const options = z
  .object({
    year: z.number().int().min(1000).max(9998),
    flow: flow.optional(),
    statisticsOnly: z.boolean().default(false),
    backup: localPath.optional(),
    input: localPath.optional(),
    obsidian: localPath.optional(),
    dailyDir: localPath.optional(),
    progressSnapshot: localPath.optional(),
    insights: localPath.optional(),
    brief: z
      .object({
        snapshot: fingerprint.optional(),
        offset: z.number().int().nonnegative().optional(),
        month: z.number().int().min(1).max(12).optional(),
        term: prose(60).optional(),
        ids: z.array(z.number().int().positive()).min(1).max(8).optional(),
        start: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    review: z
      .object({
        draftHash: fingerprint,
        decision: z.enum(['approve', 'revise']),
        facts: prose(300),
        interpretation: prose(300),
        privacy: prose(300),
      })
      .strict()
      .optional(),
    story: z
      .object({
        snapshot: fingerprint,
        title: prose(24),
        intro: prose(104),
        question: prose(44),
        sections: z
          .array(
            z
              .object({
                heading: prose(46),
                blocks: z
                  .array(z.union([prose(800), ref]))
                  .min(1)
                  .max(12),
              })
              .strict(),
          )
          .min(1)
          .max(8),
        portrait: z
          .object({
            headline: prose(22),
            line: prose(94),
            reflection: prose(260),
            ask: prose(38),
            ids: z.array(z.number().int().positive()).min(2).max(4),
          })
          .strict()
          .optional(),
        share: ref.optional(),
      })
      .strict()
      .optional(),
    bookmarkIds: uniqueIds(500, 0).default([]),
    template: z.enum(['auto', 'deep', 'steady', 'story', 'light']).default('auto'),
    theme: z.enum(['watercolor', 'magazine', 'starry']).default('watercolor'),
  })
  .strict();

function checkedPath(path, directory) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!(directory ? stat?.isDirectory() : stat?.isFile()))
    invalid('请指定有效的本地文件或目录，不接受符号链接。');
  return resolve(path);
}

function prepare(req, current) {
  if ([req.backup, req.input, req.obsidian].filter(Boolean).length > 1)
    invalid('备份、阅读 JSON、笔记目录请选择一种，不跨来源自动合并。');
  if (req.progressSnapshot && !req.obsidian) invalid('进度快照只用于指定笔记目录。');
  for (const key of ['input', 'obsidian', 'dailyDir', 'insights', 'backup', 'progressSnapshot']) {
    if (req[key]) req[key] = checkedPath(req[key], key === 'dailyDir' || key === 'obsidian');
  }
  if (req.input || req.obsidian) {
    if (req.bookmarkIds.length) invalid('不向外部书单自动合并当前空间讨论记录。');
    return;
  }
  let p;
  if (req.backup) {
    try {
      p = validateBackup(JSON.parse(readFileSync(req.backup, 'utf8')), 'live');
    } catch {
      invalid('请选择有效的个人读书搭子备份；不会写入当前空间。');
    }
  } else p = current();
  if (p.mode !== 'live') invalid('私人年鉴不混入示例。');
  const snap = p.snapshot;
  const sources = studySources(p);
  const year = `${req.year}-`;
  req.bookmarks = (req.bookmarkIds.length ? selectRows(p, req.bookmarkIds) : []).map(
    ({ key, title, question, judgment, savedAt }) => ({
      key,
      title,
      question,
      judgment,
      date: dayKey(new Date(savedAt), p.settings.timeZone),
    }),
  );
  if (req.bookmarks.some((b) => !b.date.startsWith(year))) invalid('请仅选择当前来源及当年的读书讨论。');
  req.source = req.backup ? '本地备份' : '当前空间本地缓存';
  delete req.backup;
  req.syncedAt = snap?.syncedAt ?? null;
  // Never read a network module or mix the current account into an explicit import.
  if (!req.dailyDir) req.annualStat = p.annualStats?.find((row) => row.year === req.year);
  req.days = Object.fromEntries(
    Object.entries(sources.days)
      .filter(([d]) => d.startsWith(year))
      .map(([d, row]) => [d, row.seconds]),
  );
  req.profile = {
    settings: { timeZone: p.settings.timeZone },
    snapshot: {
      books: [...sources.books.values()].map(
        ({ id, title, author, progress, lastRead, highlightCount, reviewCount, weeklySeconds }) => ({
          id,
          title,
          author,
          progress,
          lastRead,
          highlightCount,
          reviewCount,
          weeklySeconds,
        }),
      ),
      // Older notes supply only dates for the cross-year trend, never their text.
      notes: sources.notes
        .filter((n) => Number(n.date.slice(0, 4)) >= req.year - 4 && Number(n.date.slice(0, 4)) <= req.year)
        .map(({ bookId, title, date, chapter, quote, thought }) =>
          date.startsWith(year) ? { bookId, title, date, chapter, quote, thought } : { bookId, title, date },
        ),
    },
  };
}

export function yearbook(input, current, dataDir, output, space = 'unconnected') {
  // Accept the literal user intent without treating unrelated text as a report request.
  if (typeof input?.request === 'string' && Object.keys(input).length === 1) {
    const text = input.request.trim().replace(/。$/u, '');
    const stats = /^我的(\d{4})年度报告，只看统计(?:，不分析笔记正文)?$/u.exec(text);
    const match =
      stats ??
      /^我的(\d{4})年度报告$/u.exec(text) ??
      /^我的(\d{4})年报告$/u.exec(text) ??
      /^(?:我的)?(\d{4})\s*年度(?:阅读|读书)?报告$/u.exec(text);
    if (!match) invalid('请指定年报年份，例如「我的2026年度报告」。');
    input = { year: Number(match[1]), statisticsOnly: Boolean(stats) };
  }
  const parsed = options.safeParse(input);
  if (!parsed.success) {
    if (!input?.flow) throw parsed.error;
    // Return field locations, never a note or an untrusted field value.
    const issues = parsed.error.issues.slice(0, 6).map((issue) => {
      const field = issue.path.join('.');
      return issue.code === 'too_big' ? field + ' 超过上限 ' + issue.maximum : field + ' 格式不正确';
    });
    invalid('请修正自动年报输入：' + issues.join('，'));
  }
  const req = parsed.data;
  if (
    req.backup &&
    dirname(resolve(req.backup)) === resolve(dataDir) &&
    /^profile-[^/]+\.json$/.test(basename(req.backup))
  )
    invalid('请使用导出的备份，不直接指定账户数据文件。');
  if (req.insights) invalid('旧版语义标注仅用于独立开发脚本。');
  if (req.statisticsOnly && (req.flow || req.story || req.review || req.brief))
    invalid('纯统计不接受精读稿、选材或审稿参数。');
  if (req.brief && (req.story || output)) invalid('取材不生成文件，请分步提交。');
  // A bare year starts the same workflow as the quick prompt, including explicit local sources.
  if (!req.statisticsOnly && !req.flow && !req.brief && !req.story && !req.review)
    req.flow = { step: 'start' };
  if (req.flow) {
    const stage = req.flow.step;
    if (
      req.brief ||
      (output && stage !== 'finish') ||
      Boolean(req.story) !== (stage === 'draft') ||
      Boolean(req.review) !== (stage === 'finish')
    )
      invalid('请核对年报步骤，只有最终出稿时才可指定输出目录。');
    req.space =
      req.input || req.obsidian || req.backup || req.dailyDir || req.bookmarkIds.length
        ? JSON.stringify([
            space,
            req.input,
            req.obsidian,
            req.backup,
            req.dailyDir,
            req.progressSnapshot,
            req.bookmarkIds,
          ])
        : space;
    req.checkpoint = join(dataDir, 'annual-progress');
  }
  if (!req.flow && req.review && !req.story) invalid('审稿必须附带本次稿件。');
  prepare(req, current);
  if (req.statisticsOnly && req.profile) {
    // Keep counts and dates, never hand the statistics renderer note bodies or reader judgments.
    for (const note of req.profile.snapshot.notes) {
      note.thought = note.thought?.trim() ? '1' : '';
      note.quote = note.quote?.trim() ? '1' : '';
      delete note.chapter;
    }
    for (const mark of req.bookmarks) {
      mark.question = '';
      mark.judgment = '1';
    }
  }
  const root = fileURLToPath(new URL('./yearbook/', import.meta.url));
  const parent = output ? dirname(output) : join(dataDir, 'annual-reports');
  const preview = req.brief || (req.flow && req.flow.step !== 'finish');
  if (!preview) mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (output) {
    try {
      mkdirSync(output, { mode: 0o700 });
    } catch {
      invalid('年鉴需要一个可新建的目录，不覆盖既有文件或目录。');
    }
  }
  const out = preview ? undefined : output || mkdtempSync(join(parent, `${req.year}-`));
  let done = false;
  try {
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
    const python = process.platform === 'win32' ? 'python' : 'python3';
    const code =
      'import runpy,sys;sys.path.insert(0,sys.argv[1]);runpy.run_module("expert",run_name="__main__")';
    const worker = () =>
      spawnSync(python, ['-I', '-B', '-S', '-X', 'utf8', '-c', code, root], {
        cwd: root,
        env,
        encoding: 'utf8',
        input: JSON.stringify({ ...req, out }),
        timeout: 120000,
      });
    // Serialise competing writes to the same page only, keeping independent workers parallel.
    const proc =
      req.flow?.step === 'save'
        ? locked(join(dataDir, 'annual-' + req.flow.run + '-' + req.flow.page), worker)
        : worker();
    if (proc.error?.code === 'ENOENT') invalid('离线年鉴需要 Python 3.9+ 及完整专家包，未联网。');
    if (proc.status !== 0) invalid('本地年鉴未生成。请检查 Python 3.9+、所选年份和输入文件格式；未联网。');
    const summary = JSON.parse(proc.stdout);
    if (summary.state !== 'ready') return summary;
    const path = join(out, `${req.year}_annual_cognitive_report.html`);
    const report = lstatSync(path, { throwIfNoEntry: false });
    if (!report?.isFile() || !report.size) invalid('年鉴文件不完整。');
    done = true;
    return { ...summary, path, files: [path] };
  } finally {
    if (out && !done) rmSync(out, { recursive: true, force: true });
  }
}
