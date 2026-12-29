import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {dayKey,shiftDay} from './domain.mjs';
import {planSchema,session,reflection} from './coach-schema.mjs';
import {practiceSummary} from './practice.mjs';
import {styles} from './portrait.mjs';

const invalid=message=>{throw Object.assign(new Error(message),{status:400});};
const revision=z.object({revision:z.string().uuid()}).strict();
const stages=['提出问题','找出依据','对照解释','尝试行动','回看变化'];
const phases=[
  '写下最想从这次阅读中弄明白的问题。',
  '挑一段原文，用自己的话解释它怎样回答了问题。',
  '找一处不符合最初判断的证据，看看解释是否需要修正。',
  '把一条想法变成能观察结果的小行动。',
  '回到最初的问题，写下现在的回答和仍缺少的证据。'
];
const delta={lighter:-5,same:0,more:5};

function schedule(plan){
  let minutes=plan.minutes;
  const logs=new Map(plan.logs.map(item=>[item.date,item]));
  return Array.from({length:plan.weeks},(_,i)=>{
    const start=shiftDay(plan.start,7*i);
    const dates=Array.from({length:7},(_,j)=>shiftDay(start,j))
      .filter(date=>plan.weekdays.includes(new Date(date).getUTCDay()||7));
    const stage=Math.floor(i*4/(plan.weeks-1));
    const book=plan.books[i%plan.books.length];
    const review=plan.reviews.find(r=>r.week===i+1);
    const week={week:i+1,from:start,to:shiftDay(start,6),dates,book,minutes,
      focus:stages[stage],prompt:phases[stage],
      done:dates.filter(d=>logs.get(d)?.minutes>0).length,review};
    if(review)minutes=Math.max(5,Math.min(120,minutes+delta[review.pace]));
    return week;
  });
}

export function coachView(profile,today){
  const plan=profile.coach?.plan;
  const rev=profile.coach?.revision??'new';
  if(!plan)return {state:'empty',revision:rev,today};
  const weeks=schedule(plan);
  const current=weeks.find(w=>w.from<=today&&today<=w.to);
  const todayLog=plan.logs.find(l=>l.date===today);
  const active=!!current&&!plan.paused;
  const state=today>weeks.at(-1).to?'ended':plan.paused?'paused':today<plan.start?'upcoming':todayLog?'recorded':
    current?.dates.includes(today)?'ready':'rest';
  const next=weeks.flatMap(w=>w.dates).find(d=>d>today)??null;
  const pref=plan.usePortrait?profile.portrait?.selection:null;
  const due=plan.usePractice?practiceSummary(profile,today).due:0;
  const actions=plan.useActions?(profile.actions??[]).filter(a=>a.status!=='closed'&&a.end<=today).length:0;
  const done=plan.logs.filter(l=>l.minutes>0).length;
  const elapsed=weeks.flatMap(w=>w.dates).filter(d=>d<=today).length;
  const loggedUntilToday=plan.logs.filter(l=>l.date<=today).length;
  const guidance=[];
  if(state==='ready'){
    guidance.push('围绕“'+plan.goal+'”，读《'+current.book+'》 '+current.minutes+' 分钟。');
    if(due)guidance.push('其中先用几分钟做一道到期回忆题，再开始新内容。');
    guidance.push(current.prompt);
    if(pref?.style==='apply')guidance.push('找一个今天能试的生活场景。');
    if(pref?.style==='compare')guidance.push('试着并列两种解释，各找一句依据。');
    if(pref?.style==='question')guidance.push('只追问一个你最在意的问题。');
    if(pref?.topics.length)guidance.push('可从你选过的话题“'+pref.topics[0]+'”切入。');
  }
  if(state==='upcoming')guidance.push('计划将于 '+plan.start+' 开始，届时按日历提醒。');
  if(state==='rest')guidance.push('今天没有安排阅读，不用补做。');
  if(state==='paused')guidance.push('计划已暂停，恢复后沿用原来的日历。');
  if(state==='recorded')guidance.push(todayLog.minutes?'今天已记录阅读，不重复安排。':'今天已记为跳过。');
  if(state==='ended')guidance.push('本期已结束，回看最初目标和每周留下的想法。');
  if(active&&actions)guidance.push('另有 '+actions+' 项阅读实践到了复盘时间。');
  return {state,revision:rev,today,goal:plan.goal,style:pref?styles[pref.style]:undefined,
    week:current?.week,next:plan.paused?null:next,done,skipped:plan.logs.length-done,
    unrecorded:Math.max(0,elapsed-loggedUntilToday),totalMinutes:plan.logs.reduce((n,l)=>n+l.minutes,0),
    guidance,weeks};
}

export function coach(profile,op,input,now=new Date()){
  if(!['today','show','preview','create','clear','pause','resume','check','reflect'].includes(op))invalid('未知教练操作。');
  const today=dayKey(now,profile.settings.timeZone);
  const current=profile.coach?.plan;
  const view=()=>coachView(profile,today);
  if(['today','show'].includes(op)){
    z.object({}).strict().parse(input);
    const result=view();
    if(op==='show')return {...result,logs:current?.logs??[]};
    const {weeks,...summary}=result;
    return summary;
  }
  if(op==='preview'||op==='create'){
    const config=planSchema.parse(input);
    if(config.books.length>config.weeks)invalid('书目多于周数，请调整范围，确保每本都有安排。');
    const plan={...config,start:today,paused:false,logs:[],reviews:[]};
    if(op==='preview')return {...coachView({...profile,coach:{plan}},today),preview:true};
    if(current)invalid('已有计划，请先查看。需要替换时请先备份并明确清除旧计划。');
    profile.coach={plan,revision:randomUUID()};
    return view();
  }
  const schema=op==='check'?revision.extend({log:session}):op==='reflect'?revision.extend({review:reflection}):revision;
  const req=schema.parse(input);
  if(!current||req.revision!==profile.coach.revision)invalid('计划不存在或进度已经变化，请重新查看。');
  if(op==='clear')profile.coach.plan=null;
  else if(op==='pause'||op==='resume')current.paused=op==='pause';
  else if(current.paused)invalid('请先恢复阅读计划。');
  else if(op==='check'){
    if(req.log.date>today||!schedule(current).some(w=>w.dates.includes(req.log.date)))invalid('只能记录已到的计划日。');
    current.logs=current.logs.filter(l=>l.date!==req.log.date).concat(req.log).sort((a,b)=>a.date.localeCompare(b.date));
  }else if(op==='reflect'){
    const week=schedule(current)[req.review.week-1];
    if(!week||week.from>today)invalid('只能复盘已经开始的周。');
    const old=current.reviews.find(r=>r.week===week.week);
    if(week.to<today&&req.review.pace!==(old?.pace??'same')&&req.review.pace!=='same')invalid('过去的周只能补记心得，不能回改历史节奏。');
    const saved=week.to<today&&old?{...req.review,pace:old.pace}:{...req.review};
    current.reviews=current.reviews.filter(r=>r.week!==week.week).concat(saved);
  }else invalid('未知教练操作。');
  profile.coach.revision=randomUUID();
  return view();
}
