import { z } from 'zod';
export const states = [
  '正在探索',
  '已有初步判断',
  '存在不同解释',
  '等待更多证据',
  '准备实践',
  '需要重新审视',
];
const text = z.string().trim().min(1).max(1000),
  ref = z.string().regex(/^[a-f0-9]{64}$/);
export const references = z
  .array(ref)
  .min(1)
  .max(100)
  .refine((a) => new Set(a).size === a.length);
export const topicSchema = z
  .object({
    question: text,
    state: z.enum(states),
    refs: references,
    support: text.optional(),
    conflict: text.optional(),
    before: text.optional(),
    now: text.optional(),
    gap: text.optional(),
    next: text.optional(),
  })
  .strict();
const dialogueChoices = {
  thought: ['我依然认同', '我的看法变了', '还没想好'],
  quote: ['今天我认同', '今天我有不同看法', '还没想好'],
};
const dialogue = z
  .object({
    ref,
    originalDate: z.iso.date(),
    stance: z.enum([...new Set(Object.values(dialogueChoices).flat())]),
    reply: text,
    letter: text.optional(),
  })
  .strict();
export const annotations = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('topic'), topic: topicSchema }).strict(),
  z.object({ kind: z.enum(['star', 'exclude']), ref, on: z.boolean() }).strict(),
  z
    .object({
      kind: z.literal('ten'),
      year: z.number().int().min(1000).max(9999),
      books: z
        .array(ref)
        .max(10)
        .refine((a) => new Set(a).size === a.length),
    })
    .strict(),
]);
const importedBook = z.object({
  id: text,
  title: text,
  author: z.string().max(1000),
  category: text.optional(),
  publisher: text.optional(),
  progress: z.number().min(0).max(100).nullable(),
  lastDate: z.iso.date().optional(),
  finishDate: z.iso.date().optional(),
  annual: z
    .object({ year: z.number().int().min(1000).max(9999), seconds: z.number().nonnegative() })
    .optional(),
});
const importedNote = z.object({
  id: ref,
  bookId: text,
  chapter: z.string().max(1000),
  date: z.union([z.iso.date(), z.literal('')]),
  quote: z.string().max(50000),
  thought: z.string().max(50000),
  source: text,
  deepLink: z.string().max(3000).nullable(),
  review: z.boolean(),
});
export const aiInsightKinds = ['跨书张力', '反复追问', '观点演变', '深层前提'];
export const aiInsightSchema = z
  .object({
    question: z.string().trim().min(1).max(200),
    why: z.string().trim().max(400).default(''),
    kind: z.enum(aiInsightKinds).default('跨书张力'),
    refs: z
      .array(ref)
      .min(1)
      .max(6)
      .refine((a) => new Set(a).size === a.length),
    date: z.iso.date(),
    source: z.literal('ai-draft').default('ai-draft'),
  })
  .strict();
export const studySchema = z.object({
  books: z.array(importedBook).max(20000).default([]),
  notes: z.array(importedNote).max(100000).default([]),
  days: z
    .array(z.object({ date: z.iso.date(), seconds: z.number().min(0).max(86400) }))
    .max(10000)
    .default([]),
  topics: z
    .array(topicSchema.extend({ date: z.iso.date() }))
    .max(1000)
    .default([]),
  aiInsights: z.array(aiInsightSchema).max(12).default([]),
  dialogues: z
    .array(dialogue.extend({ date: z.iso.date(), title: z.string().max(1000) }))
    .max(10000)
    .default([]),
  // Version ref -> stable WeRead note key. Not an authorization to read a newer version.
  noteKeys: z.record(ref, ref).optional(),
  star: z.array(ref).max(10000).default([]),
  exclude: z.array(ref).max(20000).default([]),
  ten: z.record(z.string().regex(/^\d{4}$/), z.array(ref).max(10)).default({}),
});
