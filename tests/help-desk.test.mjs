import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function lesson(t){
 const x=sceneActivity(t),a=x.player('星星帽','6'),{store}=x;
 const {account,context}=a,book='help-desk';
 const read=(title=book)=>store.getSchoolStory(account,title,context).story;
 const order=(action,choice)=>({action,choice,requestId:randomUUID(),ticket:read().ticket});
 const send=(b,title=book)=>store.schoolStoryAction(account,title,b,context);
 const act=(...pair)=>send(order(...pair));
 return {...x,a,read,send,order,act,book};
}
test('帮助中心 · 两张线索的先后和插图任选，提交、回信不可跳步，帽子不会写进背包',t=>{
 for(const withPicture of [true,false]){
  const {a,act,order,send,read,tick,db,now}=lesson(t);
  const start=a.profile();
  const pair=withPicture?['teacher','miss']:['miss','teacher'];
  act('meet',pair[0]);assert.throws(()=>act('meet',pair[0]),{code:'STORY_CLUE'});
  act('meet',pair[1]);assert.throws(()=>act('find','doudou'),{code:'STORY_STEP'});
  a.visit('square');act('find','doudou');a.visit('townHall');
  assert.throws(()=>act('type','game'),{code:'STORY_CLUE'});
  act('type','lost');act('subject','hat');
  assert.throws(()=>act('submit','plain'),{code:'STORY_STEP'});act('detail','square');
  const request=order('submit',withPicture?'attach':'plain');
  for(const extra of [{message:'练习'},{image:'hat.svg'},{subject:'红帽'},{account:a.account},{recipient:a.account}]){
   assert.throws(()=>send({...request,...extra}),{code:'STORY_FORM'});
  }
  db.exec("CREATE TRIGGER no_question BEFORE INSERT ON school_story_steps BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
  assert.throws(()=>send(request),/test rollback/);db.exec('DROP TRIGGER no_question');
  assert.equal(read().revision,6);assert.equal(read().readyAt,null);
  const posted=send(request),deadline=now()+5200;
  assert.equal(posted.story.readyAt,deadline);
  tick(5199);assert.deepEqual(send(request).receipt,posted.receipt);
  assert.equal(read().readyAt,deadline);assert.throws(()=>act('reply','open'),{code:'STORY_WAIT'});
  tick(1);act('reply','open');
  assert.throws(()=>send({...request,choice:withPicture?'plain':'attach'}),{code:'STORY_CONFLICT'});
  const replay=send(request);assert.equal(replay.story.revision,8);assert.equal(replay.receipt.revision,7);
  a.visit('square');assert.throws(()=>act('return','moon'),{code:'STORY_CLUE'});
  act('return','match');a.visit('1');act('check','question');a.visit('4');
  const last=withPicture?['number','picture']:['picture','number'];
  act('advice',last[0]);assert.throws(()=>act('advice',last[0]),{code:'STORY_CLUE'});
  act('advice',last[1]);
  assert.equal(read().revision,12);assert.ok(read().done);
  assert.equal(read('homework').revision,0);assert.equal(read('teachers-day').revision,0);
  assert.deepEqual(a.profile().inventory,start.inventory);assert.equal(a.profile().coins,start.coins);
  assert.equal(db.prepare("SELECT count(*) n FROM school_story_steps WHERE book='help-desk'").get().n,12);
 }
});

test('在线提问练习 · 两次同时确认仅记一次。议事厅、其他角色、其他故事不共用进度',async t=>{
 const x=lesson(t),{book,a,order,read,store,send}=x,call=await activityApi(t,x);
 const b=order('meet','teacher'),post=()=>call(a,book+'/action',b);
 assert.equal((await call(null,book)).status,401);
 assert.equal((await call(a,book+'/action')).status,405);
 assert.equal((await call(a,book+'?topic=hat')).status,400);
 assert.deepEqual((await call(a,book)).story,read());
 const results=await Promise.all([post(),post()]);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(results[0].receipt,results[1].receipt);
 assert.deepEqual(read().journal.map(r=>r.choice),['teacher']);
 const other=x.player('草叶','6');
 assert.throws(()=>store.schoolStoryAction(other.account,book,b,other.context),{code:'STORY_STALE'});
 assert.throws(()=>send(b,'teachers-day'),{code:'STORY_STALE'});
 assert.throws(()=>send(b,'homework'),{code:'STORY_STALE'});
 a.visit('townHall');assert.throws(()=>send(b),{code:'STORY_CONFLICT'});
 assert.throws(()=>send(order('type','lost')),{code:'STORY_STEP'});
 a.visit('6');assert.deepEqual((await post()).receipt,results[0].receipt);
});
