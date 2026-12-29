import {z} from 'zod';

const unique=a=>new Set(a).size===a.length;
export const minutes=z.number().int().min(5).max(120);
export const planSchema=z.object({
  goal:z.string().trim().min(1).max(160),
  books:z.array(z.string().trim().min(1).max(120)).min(1).max(12).refine(unique),
  weeks:z.number().int().min(2).max(52).default(4),
  weekdays:z.array(z.number().int().min(1).max(7)).min(1).max(7).refine(unique),
  minutes,usePortrait:z.boolean().default(false),usePractice:z.boolean().default(false),
  useActions:z.boolean().default(false)
}).strict();
export const session=z.object({date:z.iso.date(),minutes:z.number().int().min(0).max(1440),
  note:z.string().trim().max(500).default('')}).strict();
export const reflection=z.object({week:z.number().int().min(1).max(52),
  pace:z.enum(['lighter','same','more']),takeaway:z.string().trim().min(1).max(500)}).strict();
const plan=planSchema.extend({
  start:z.iso.date(),paused:z.boolean(),logs:z.array(session).max(364),
  reviews:z.array(reflection).max(52)
}).refine(p=>p.books.length<=p.weeks&&unique(p.logs.map(l=>l.date))&&unique(p.reviews.map(r=>r.week))&&
  p.reviews.every(r=>r.week<=p.weeks)&&p.logs.every(l=>{
    const diff=(Date.parse(l.date)-Date.parse(p.start))/86400000;
    return diff>=0&&diff<7*p.weeks&&p.weekdays.includes(new Date(l.date).getUTCDay()||7);
  }));
export const coachSchema=z.object({revision:z.string().uuid(),plan:plan.nullable()}).strict();
