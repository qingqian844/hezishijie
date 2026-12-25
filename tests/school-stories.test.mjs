import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function play(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),a=x.player('秋天同学','5'),{store}=x;
 const {account,context}=a;
 const book='homework';
 const read=()=>store.getSchoolStory(account,book,context).story;
 const order=(action,choice)=>({action,choice,ticket:read().ticket,requestId:randomUUID()});
 const write=(b,ctx=context)=>store.schoolStoryAction(account,book,b,ctx);
 const act=(...args)=>write(order(...args));
 const sort=id=>act('sort',id+'-copy');
 const visit=scene=>a.visit(scene);
 return {...x,a,act,sort,read,order,write,visit,pause:v=>paused=v};
}

test('从小庄到农舍往返，单张作业可以续读，摆餐点顺序自由，不改变背包和公民任务',t=>{
 const x=play(t),{a,act,visit,read,sort,tick,db,write,order}=x;
 a.mission('1014',2);
 const p=a.profile(),current=()=>db.prepare('SELECT data FROM mission_progress WHERE account=?').get(a.account).data;
 const mission=JSON.parse(current());assert.equal(read().revision,0);
 assert.throws(()=>act('invite','mino'),{code:'STORY_CLUE'});
 act('invite','milk');assert.throws(()=>sort('word'),{code:'STORY_STEP'});
 visit('nongshe');sort('word');sort('art');
 assert.throws(()=>sort('word'),{code:'STORY_CLUE'});
 const reopen=createStore({filename:x.filename,now:x.now,getLiveActor:account=>x.actors.get(account)});
 try{assert.deepEqual(reopen.getSchoolStory(a.account,'homework',a.context).story,read());}
 finally{reopen.close();}
 assert.equal(read().revision,3);sort('math');
 visit('5');assert.throws(()=>act('track','melon'),{code:'STORY_CLUE'});
 act('track','hay');act('wand','panda');
 const w=act('decoy','book');assert.equal(w.story.readyAt,x.now()+3500);
 visit('nongshe');tick(3499);const first=order('supper','melon');
 assert.throws(()=>write(first),{code:'STORY_WAIT'});tick(1);
 write(first);act('supper','buns');assert.throws(()=>act('supper','buns'),{code:'STORY_CLUE'});
 const last=act('supper','soup');assert.equal(last.story.done,true);
 assert.deepEqual(last.story.journal.map(r=>r.choice),['milk','word-copy','art-copy','math-copy','hay','panda','book','melon','buns','soup']);
 visit('5');assert.equal(read().revision,10);assert.deepEqual(a.profile().inventory,p.inventory);
 assert.equal(a.profile().coins,p.coins);// The trip itself records the standard tutorial movement flag.
 assert.deepEqual(JSON.parse(current()),{...mission,tutorial:{...mission.tutorial,changedScene:true}});
 assert.throws(()=>act('invite','milk'),{code:'STORY_STEP'});
 visit('nongshe');assert.equal(write(first).story.revision,10);
 assert.equal(db.prepare('SELECT count(*) n FROM school_story_steps').get().n,10);
});
test('手册绑定本次会话和到达位置，访客、团队、跨站旧订单和漏写字段均不能跳幕',t=>{
 const x=play(t),{a,read,order,write,actors,store,pause}=x;
 const b=order('invite','milk'),other=x.player('隔壁同学','5');
 for(const change of [{extra:1},{requestId:''},{ticket:3},{choice:1},{action:'tool!'},{key:1000},{reward:{}}])
  assert.throws(()=>write({...b,...change}),{code:'STORY_FORM'});
 assert.throws(()=>write(b,other.context),{code:'STORY_ROOM'});
 assert.throws(()=>store.schoolStoryAction(other.account,'homework',b,other.context),{code:'STORY_STALE'});
 a.visit('5',20);assert.throws(()=>write(b),{code:'STORY_STALE'});
 a.visit('5');const live=actors.get(a.account);live.owner=other.account;
 assert.throws(()=>write(b),{code:'STORY_ROOM'});delete live.owner;live.teamId='pair';
 assert.throws(()=>write(b),{code:'STORY_ROOM'});delete live.teamId;
 pause(true);assert.throws(()=>write(b),{code:'STORY_PAUSE'});pause(false);
 assert.throws(()=>write({...b,action:'supper'}),{code:'STORY_STEP'});
 assert.equal(read().revision,0);write(b);assert.equal(read().revision,1);
 assert.throws(()=>write({...b,choice:'panda'}),{code:'STORY_CONFLICT'});
});
test('双击、网络中断、重开和收据故障只会记一次，未到场不能写',async t=>{
 const x=play(t),{a,visit,order,read,db,write}=x;
 const call=await activityApi(t,x),send=b=>call(a,'homework/action',b);
 assert.equal((await call(null,'homework')).status,401);
 assert.equal((await call(a,'homework?choice=milk')).status,400);
 assert.equal((await call(a,'homework/action')).status,405);
 assert.deepEqual((await call(a,'homework')).story,read());
 const first=order('invite','milk'),both=await Promise.all([send(first),send(first)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(both[0].receipt,both[1].receipt);
 visit('nongshe');assert.throws(()=>write(first),{code:'STORY_CONFLICT'});
 const paper=order('sort','math-copy'),alt=order('sort','art-copy'),before=read();
 db.exec("CREATE TRIGGER fail_homework BEFORE INSERT ON school_story_steps BEGIN SELECT RAISE(ABORT,'story-interrupt'); END");
 assert.throws(()=>write(paper),/story-interrupt/);db.exec('DROP TRIGGER fail_homework');
 assert.deepEqual(read(),before);const ok=write(paper);assert.equal(ok.story.revision,2);
 assert.throws(()=>write(alt),{code:'STORY_STALE'});
 assert.deepEqual((await send(paper)).receipt,ok.receipt);
});
