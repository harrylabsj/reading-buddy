import test from 'node:test';
import assert from 'node:assert/strict';
import {newProfile,dayKey,shiftDay} from '../server/domain.mjs';
import {practice} from '../server/practice.mjs';

function fixture(){
  const profile=newProfile();
  const id='a'.repeat(64);
  profile.bookmarkEntries.push({id,title:'钟楼',question:'谁在听？',judgment:'我',source:{kind:'manual',excerpt:'钟响'}});
  const go=(op,stamp,args={})=>practice(profile,op,args,new Date(stamp));
  const current=()=>({id,revision:profile.practice.items[0].revision});
  const rate=(at,result,delay)=>go('rate',at,{...current(),result,delay});
  return {profile,id,go,current,rate};
}

test('day 1 / 3 / 7 / 14 / 30 stages cross a year, no duplicate progress',()=>{
  const {go,id,rate,current}=fixture();
  const start='2026-12-27';
  go('add',start,{input:{ids:[id]}});
  for(const [i,day] of [1,3,7,14,30].entries()){
    const at=shiftDay(start,day-1);
    assert.equal(go('next',shiftDay(at,-1)).state,'none');
    const item=go('next',at);
    assert.equal(item.day,day);
    assert.equal(item.stage,i+1);
    const before=current();
    rate(at,'good');
    assert.throws(()=>go('rate',at,{...before,result:'good'}));
  }
  assert.equal(go('list','2027-03-01').finished,1);
  assert.equal(go('next','2027-03-01').state,'none');
});

test('later, again and late completion retain intervals, use calendar days across DST',()=>{
  const {profile,go,id,rate}=fixture();
  profile.settings.timeZone='America/New_York';
  const now='2027-03-14T04:55:00Z';
  go('add',now,{input:{ids:[id],days:[1,4,8,14,21]}});
  assert.equal(dayKey(new Date(now),profile.settings.timeZone),'2027-03-13');
  const repeat=rate(now,'again');
  assert.equal(repeat.item.due,'2027-03-14');
  assert.equal(repeat.item.retries,1);
  const later=rate('2027-03-14T05:01:00Z','later',4);
  assert.equal(later.item.due,'2027-03-18');
  assert.equal(later.item.step,0);
  const late=rate('2027-03-31T13:00:00Z','good');
  assert.equal(late.item.due,'2027-04-03');
  assert.equal(late.item.step,1);
});

test('no daily notice when paused, switched off, already claimed or not due',()=>{
  const {go,id,current,rate}=fixture();
  go('add','2026-12-28',{input:{ids:[id]}});
  go('reminders','2026-12-28',{setting:'on'});
  go('pause','2026-12-28',current());
  assert.equal(go('notice','2026-12-28').action,'silent');
  go('resume','2026-12-28',current());
  assert.equal(go('notice','2026-12-28').action,'send');
  assert.equal(go('notice','2026-12-28').action,'silent');
  rate('2026-12-28','good');
  assert.equal(go('notice','2026-12-29').action,'silent');
  assert.equal(go('notice','2026-12-30').action,'send');
  go('reminders','2026-12-30',{setting:'off'});
  assert.equal(go('notice','2027-01-01').action,'silent');
});

test('orphaned practice items do not deadlock next and can still be removed',()=>{
  const {profile,id,go,current}=fixture();
  const id2='b'.repeat(64);
  profile.bookmarkEntries.push({id:id2,title:'第二本',question:'问',judgment:'答',source:{kind:'manual',excerpt:'摘'}});
  go('add','2026-12-28',{input:{ids:[id,id2]}});
  const rev1=current().revision;
  profile.bookmarkEntries=profile.bookmarkEntries.filter(b=>b.id!==id);
  const nextItem=go('next','2026-12-28');
  assert.equal(nextItem.id,id2);
  const after=go('remove','2026-12-28',{id,revision:rev1});
  assert.equal(after.total,1);
});
