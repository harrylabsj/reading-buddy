// Loaded only by the offline expert. The Python worker gets scoped material over
// stdin, never the parent's credentials or a path to an account directory.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { dayKey, validateBackup } from './domain.mjs';
import { studySources } from './study.mjs';
import { uniqueIds, invalid, selectRows } from './cross-read.mjs';

const localPath = z
  .string()
  .trim()
  .min(1)
  .refine((s) => !/^(?:\w+:\/\/|[\\/]{2})/.test(s));
const options = z
  .object({
    year: z.number().int().min(1000).max(9998),
    backup: localPath.optional(),
    input: localPath.optional(),
    obsidian: localPath.optional(),
    dailyDir: localPath.optional(),
    progressSnapshot: localPath.optional(),
    insights: localPath.optional(),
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

export function yearbook(input, current, dataDir, output) {
  const req = options.parse(input);
  prepare(req, current);
  const root = fileURLToPath(new URL('./yearbook/', import.meta.url));
  const parent = output ? dirname(output) : join(dataDir, 'annual-reports');
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (output) {
    try {
      mkdirSync(output, { mode: 0o700 });
    } catch {
      invalid('年鉴需要一个可新建的目录，不覆盖既有文件或目录。');
    }
  }
  const out = output || mkdtempSync(join(parent, `${req.year}-`));
  let done = false;
  try {
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
    const python = process.platform === 'win32' ? 'python' : 'python3';
    const code =
      'import runpy,sys;sys.path.insert(0,sys.argv[1]);runpy.run_module("expert",run_name="__main__")';
    const proc = spawnSync(python, ['-I', '-B', '-S', '-X', 'utf8', '-c', code, root], {
      cwd: root,
      env,
      encoding: 'utf8',
      input: JSON.stringify({ ...req, out }),
      timeout: 120000,
    });
    if (proc.error?.code === 'ENOENT') invalid('离线年鉴需要 Python 3.9+ 及完整专家包，未联网。');
    if (proc.status !== 0) invalid('本地年鉴未生成。请检查 Python 3.9+、所选年份和输入文件格式；未联网。');
    const summary = JSON.parse(proc.stdout);
    if (summary.state === 'empty') return summary;
    const y = req.year;
    const files = [
      `${y}_annual_cognitive_report.html`,
      `${y}_annual_cognitive_report.md`,
      `assets/${y}_second_brain.md`,
      `assets/${y}_cognitive_twin_prompt.md`,
      `assets/${y + 1}_q1_reading_plan.md`,
    ].map((name) => join(out, name));
    if (!files.every((file) => existsSync(file) && lstatSync(file).size)) invalid('年鉴文件不完整。');
    done = true;
    return { ...summary, path: files[0], files };
  } finally {
    if (!done) rmSync(out, { recursive: true, force: true });
  }
}
