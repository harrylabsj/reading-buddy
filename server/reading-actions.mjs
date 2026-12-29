import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {actionIdea,entry,outcome} from './action-schema.mjs';
import {dayKey,shiftDay} from './domain.mjs';
import {invalid,selectRows} from './cross-read.mjs';

const id=z.object({id:z.string().uuid()}).strict();
const mutation=id.extend({revision:z.string().uuid()});
const check=mutation.extend({log:entry});
const finish=mutation.extend({outcome});
export const effects={helpful:'有帮助',mixed:'有利有弊',none:'没有帮助',unclear:'还不确定'};

export function actionSummary(a,today){
  const done=a.logs.filter(x=>x.done).length;
  const missed=a.logs.length-done;
  const until=[today,a.end,a.outcome?.date].filter(Boolean).sort()[0];
  const elapsed=Math.max(0,Math.min(a.days,Math.round(1+(Date.parse(until)-Date.parse(a.start))/86400000)));
  const loggedUntil=a.logs.filter(x=>x.date<=until).length;
  return {id:a.id,revision:a.revision,task:a.task,status:a.status,start:a.start,end:a.end,
    done,missed,unrecorded:Math.max(0,elapsed-loggedUntil),
    reviewDue:a.status!=='closed'&&today>=a.end};
}

export function readingAction(profile,op,input,now=new Date()){
  if(!['list','add','preview','show','check','finish','pause','resume','remove'].includes(op))invalid('未知实践操作。');
  const today=dayKey(now,profile.settings.timeZone);
  const list=profile.actions??[];
  if(op==='list'){
    z.object({}).strict().parse(input);
    return {today,items:list.map(a=>actionSummary(a,today))};
  }
  if(op==='add'||op==='preview'){
    const idea=actionIdea.parse(input);
    const [row]=selectRows(profile,[idea.sourceId]);
    const plan={...idea,start:today,end:shiftDay(today,idea.days-1)};
    if(op==='preview')return {state:'preview',title:row.title,judgment:row.judgment,plan};
    const prior=list.find(a=>a.sourceId===idea.sourceId&&a.task===idea.task&&a.status!=='closed');
    if(prior){
      if(prior.measure!==idea.measure||prior.days!==idea.days)invalid('已有同名实践，请核对原计划。');
      return {created:false,...actionSummary(prior,today)};
    }
    if(list.length>=250)invalid('阅读实践最多保留 250 项，请先清理已结束的记录。');
    const item={...plan,id:randomUUID(),revision:randomUUID(),status:'active',logs:[],outcome:null};
    profile.actions=[...list,item];
    return {created:true,...actionSummary(item,today)};
  }
  const schema=op==='show'?id:op==='check'?check:op==='finish'?finish:mutation;
  const req=schema.parse(input);
  const a=list.find(x=>x.id===req.id);
  if(!a)invalid('当前空间没有这项实践。');
  if(op==='show'){
    const [row]=selectRows(profile,[a.sourceId]);
    return {...actionSummary(a,today),title:row.title,sourceId:a.sourceId,judgment:row.judgment,
      measure:a.measure,logs:a.logs,outcome:a.outcome};
  }
  if(a.revision!==req.revision)invalid('实践记录已更新，请重新核对。');
  if(op==='remove'){
    profile.actions=list.filter(x=>x.id!==a.id);
    return {removed:true};
  }
  if(a.status==='closed')invalid('这项实践已复盘结束。');
  if(op==='check'){
    if(a.status!=='active')invalid('请先恢复这项实践。');
    const {log}=req;
    if(log.date<a.start||log.date>a.end||log.date>today)invalid('只能记录周期内已发生的日期。');
    a.logs=[...a.logs.filter(x=>x.date!==log.date),log].sort((x,y)=>x.date.localeCompare(y.date));
  }else if(op==='finish'){
    const finishDate=today<a.start?a.start:today;
    a.outcome={...req.outcome,date:finishDate};
    a.status='closed';
  }else if(op==='pause'||op==='resume'){
    a.status=op==='pause'?'paused':'active';
  }else invalid('未知实践操作。');
  a.revision=randomUUID();
  return actionSummary(a,today);
}
