import {z} from 'zod';

const id=z.string().regex(/^[a-f0-9]{64}$/);
const days=z.array(z.number().int().min(1).max(365)).length(5)
  .refine(a=>a[0]===1 && a.slice(1).every((day,i)=>day>a[i]));
export const enrollment=z.object({
  ids:z.array(id).min(1).max(20).refine(a=>new Set(a).size===a.length),
  days:days.default([1,3,7,14,30])
}).strict();
const entry=z.object({
  id,days,step:z.number().int().min(0).max(5),
  due:z.iso.date().nullable(),paused:z.boolean(),
  revision:z.string().uuid(),retries:z.number().int().min(0)
}).strict().refine(x=>(x.step===5)===(x.due===null));
export const practiceSchema=z.object({
  items:z.array(entry).max(500).refine(a=>new Set(a.map(x=>x.id)).size===a.length),
  reminders:z.boolean().default(false),
  lastNotice:z.iso.date().nullable().default(null)
}).strict();
