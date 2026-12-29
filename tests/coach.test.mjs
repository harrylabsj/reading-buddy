import test from 'node:test';
import assert from 'node:assert/strict';
import {coach} from '../server/coach.mjs';
import {newProfile} from '../server/domain.mjs';
const plan={goal:'学习',books:['第一本','第二本'],weeks:3,weekdays:[1,3,5],minutes:5};
test('coach honors local dates, rest days, time budget and program end',()=>{
  const p=newProfile();
  const start=coach(p,'create',plan,new Date('2026-12-27T16:01Z'));
  assert.equal(start.today,'2026-12-28');
  assert.deepEqual(start.weeks[0].dates,['2026-12-28','2026-12-30','2027-01-01']);
  assert.equal(coach(p,'today',{},new Date('2026-12-29')).state,'rest');
  const revision=start.revision;
  for(const date of ['2026-12-29','2026-12-30','2026-12-27']){
    assert.throws(()=>coach(p,'check',{revision,log:{date,minutes:10}},new Date('2026-12-29')));
  }
  const adjusted=coach(p,'reflect',{revision,review:{week:1,takeaway:'轻一点',pace:'lighter'}},new Date('2026-12-30'));
  assert.equal(adjusted.weeks[1].minutes,5);
  const updatedTakeaway=coach(p,'reflect',{revision:adjusted.revision,review:{week:1,takeaway:'补记更清楚的心得',pace:'lighter'}},new Date('2027-01-11'));
  assert.equal(updatedTakeaway.weeks[0].review.takeaway,'补记更清楚的心得');
  assert.equal(updatedTakeaway.weeks[0].review.pace,'lighter');
  assert.throws(()=>coach(p,'reflect',{revision:updatedTakeaway.revision,review:{week:1,takeaway:'重改',pace:'more'}},new Date('2027-01-11')));
  assert.equal(coach(p,'today',{},new Date('2027-01-18')).state,'ended');
});
test('coach uses only opted-in context, no duplicate days or omitted titles',()=>{
  const p=newProfile();
  p.practice={items:[{due:'2026-01-01',paused:false}]};
  p.actions=[{task:'隐私内容',end:'2026-01-01',status:'active'}];
  const now=new Date('2026-12-28');
  const run=options=>coach(p,'preview',{...plan,...options},now);
  assert.throws(()=>run({weekdays:[1,1]}));
  assert.throws(()=>run({books:['a','b','c','d']}));
  assert.doesNotMatch(run({}).guidance.join(''),/到期|复盘时间/);
  const active=run({usePractice:true,useActions:true});
  assert.match(active.guidance.join(''),/到期回忆题.*复盘时间/);
  assert.doesNotMatch(JSON.stringify(active),/隐私内容/);
  assert.equal(run({weeks:52}).weeks.length,52);
});
