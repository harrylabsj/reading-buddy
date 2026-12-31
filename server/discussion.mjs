import { z } from 'zod';
import { appendBookmark, bookmarkShifts, listBookmarks } from './bookmarks.mjs';
import { readProfile, updateProfile, withDiscussionConsent } from './storage.mjs';

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const text = (max) => z.string().trim().min(1).max(max);
const turn = z
  .object({
    title: text(1000).optional(),
    bookId: text(120).optional(),
    question: text(500),
    reader: text(1500),
    reasoning: text(1500).optional(),
    assistant: text(800).optional(),
    nextQuestion: text(500).optional(),
    shift: z.enum(bookmarkShifts).optional(),
    topic: text(200).optional(),
    parent: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .strict();

function resume(query, key) {
  const books = listBookmarks(readProfile().bookmarkEntries);
  const matches = key
    ? books.filter((b) => b.key === key)
    : query
      ? books.filter((b) => b.title.normalize('NFC') === query.trim().normalize('NFC'))
      : books.slice(0, 1);
  if (!matches.length) return { state: 'empty' };
  if (matches.length > 1)
    return { state: 'choose', books: matches.map(({ title, key, savedAt }) => ({ title, key, savedAt })) };
  const { id, key: bookKey, title, question, judgment, nextQuestion, savedAt, discussion, shift, topic } = matches[0];
  return {
    state: 'resume',
    id,
    key: bookKey,
    title,
    savedAt,
    question,
    reader: judgment,
    reasoning: discussion?.reasoning,
    assistant: discussion?.assistant,
    nextQuestion,
    ...(shift ? { shift } : {}),
    ...(topic ? { topic } : {}),
  };
}

export function discussion(action, args, input) {
  const allowed = {
    status: [],
    enable: ['consent'],
    pause: [],
    remember: ['input', 'revision'],
    continue: ['query', 'key'],
  };
  if (
    !Object.hasOwn(allowed, action) ||
    Object.keys(args).some((k) => k !== '_' && !allowed[action].includes(k))
  )
    fail('请使用 memory status、enable、pause、remember 或 continue，并核对参数。');
  if (action === 'continue') {
    if (args.query !== undefined && args.key !== undefined) fail('请按书名或指定记录续聊。');
    if ([args.query, args.key].some((v) => v !== undefined && !String(v).trim()))
      fail('请提供有效的书名或记录。');
    return resume(args.query, args.key);
  }
  return withDiscussionConsent((state, set) => {
    if (action === 'status') return state;
    if (action === 'pause') return set(false);
    if (action === 'enable') {
      if (args.consent !== true && args.consent !== 'true') fail('需要读者明确同意在本机持续记住读书讨论。');
      return set(true);
    }
    if (!state.enabled || args.revision !== state.revision)
      fail('未开启记忆或授权已变化，本次没有记录。', 409);
    const item = turn.parse(input());
    const { reader, reasoning, assistant, ...fields } = item;
    let saved;
    updateProfile('live', (profile) => {
      saved = appendBookmark(
        profile,
        { ...fields, judgment: reader, nextQuestion: item.nextQuestion || item.question },
        { reasoning, assistant },
      );
    });
    return { id: saved.id, key: saved.key, savedAt: saved.savedAt };
  });
}
