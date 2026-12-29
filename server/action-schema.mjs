import {z} from 'zod';
import {shiftDay} from './review-period.mjs';

export const actionIdea=z.object({
  sourceId:z.string().regex(/^[a-f0-9]{64}$/),
  task:z.string().trim().min(1).max(240),
  measure:z.string().trim().min(1).max(160),
  days:z.number().int().min(1).max(90).default(7)
}).strict();
export const entry=z.object({
  date:z.iso.date(),done:z.boolean(),note:z.string().trim().max(500).default('')
}).strict();
export const outcome=z.object({
  effect:z.enum(['helpful','mixed','none','unclear']),reflection:z.string().trim().min(1).max(1000)
}).strict();
export const actionsSchema=z.array(actionIdea.extend({
  id:z.string().uuid(),revision:z.string().uuid(),start:z.iso.date(),end:z.iso.date(),
  status:z.enum(['active','paused','closed']),logs:z.array(entry).max(90),
  outcome:outcome.extend({date:z.iso.date()}).nullable()
}).strict().refine(a=>a.start<=a.end && a.end===shiftDay(a.start,a.days-1) &&
  (a.status==='closed')===!!a.outcome &&
  (!a.outcome || a.outcome.date>=a.start) &&
  new Set(a.logs.map(x=>x.date)).size===a.logs.length &&
  a.logs.every(x=>x.date>=a.start&&x.date<=a.end))).max(250)
  .refine(a=>new Set(a.map(x=>x.id)).size===a.length);
