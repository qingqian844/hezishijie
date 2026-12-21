import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {DREAM_RULES as R} from '../server/dream-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const hour=3600000,day=hour*24;
function setup(t){
 const g=sceneActivity(t),{store,db,actors,player,tick,now}=g;
 const a=player('追风小梦','1'),b=player('泡泡队友','1'),c=player('浇水伙伴','1');
 const board=(p=a)=>store.getSports(p.account,p.context).sports;
 const join=p=>store.sportsAction(p.account,{action:'join',ticket:board(p).ticket,answers:[3,2,1],requestId:randomUUID()},p.context);
 const connect=(v,h)=>store.respondFriend(h.account,store.requestFriend(v.account,h.account).request.id,'accept');
 connect(a,b);connect(a,c);connect(b,c);
 join(a);join(b);
 const monday=board().diamonds.now.week+4*day;
 const at=ms=>tick(monday+ms-now());at(0);
 function enter(p=a,owner=p,scene='home',server=1){
  p.visit(scene,server);actors.get(p.account).owner=owner.account;
  store.savePosition(p.account,{scene,server,visitOwner:owner.account});
 }
 const view=(p=a,h=p)=>store.getDream(p.account,h.account,p.context).dream;
 const act=(body,p=a)=>store.dreamAction(p.account,body,p.context);
 for(const p of [a,b,c]){
  enter(p);act({action:'plant',text:'去小家种下梦想',confirmed:true},p);
 }
 const wait=()=>tick(R.bubbleIntervalMs);
 const cmd=(p=a,h=p)=>({action:'pop',bubbleId:view(p,h).bubble.id,owner:h.account});
 const pop=(p=a,h=p)=>act(cmd(p,h),p);
 const score=(p=a)=>board(p).diamonds.now.matches.find(m=>m.id==='bubbles').me;
 const rows=()=>['users','dream_gardens','dream_receipts','dream_event_bubbles','dream_event_results','sports_diamonds']
   .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 return {...g,a,b,c,join,enter,view,act,board,monday,at,wait,cmd,pop,score,rows};
}

test('梦想爆爆 · 同一棵藤连续 102 个实际泡泡，30、60、100 边界分档，普通成长五次、每日独立重置',t=>{
 const {a,c,view,board,pop,wait,score,at,enter}=setup(t);
 const before=board();
 assert.equal(before.diamonds.current,'bubbles');
 assert.equal(view().viewer.bubbles.count,0);
 let points=0,wings=0;
 for(let i=1;i<=102;i++){
   wait();
   const {bubble,viewer}=view();
   assert.ok(bubble&&viewer.canPop);
   const amount=i<=30?1:i<=60?2:i<=100?3:5;points+=amount;
   const earned=i<=100?[4,5,3][(i-1)%3]:0;wings+=earned;
   const r=pop(),s=r.sports;
   assert.equal(s.itemId,'60014');assert.equal(s.source,r.receiptId);assert.equal(s.bubbleId,bubble.id);
   assert.equal(s.kind,'bubbles');assert.equal(s.amount,amount);assert.equal(s.ordinal,i);
   assert.equal(s.extra,i>5);assert.equal(s.total,points);assert.equal(s.plays,i);
   assert.equal(s.earned,earned);assert.equal(r.dreamValueEarned,earned);
   assert.equal(r.dream.viewer.dreamValue,wings);
   assert.equal(r.dream.viewer.bubbles.wings,i<100);assert.equal(r.dream.viewer.bubbles.count,i);
   assert.equal(r.dream.height,Math.min(i,5));assert.equal(r.dream.totalPopped,Math.min(i,5));
   assert.equal(r.dream.bubble,null);
 }
 assert.deepEqual(score(),{points:220,rank:1,plays:102});
 assert.equal(wings,400);
 for(const key of ['season','unity','happy'])assert.deepEqual(board()[key].now,before[key].now);
 assert.deepEqual(board().prizes,before.prizes);
 enter(c,a);wait();assert.equal(view(c,a).bubble,null);assert.equal(view(c,a).viewer.bubbles,undefined);
 at(hour*8);assert.equal(view().popsRemaining,5);assert.equal(pop().sports.amount,5);
 assert.equal(view().height,6);assert.equal(view().viewer.dreamValue,wings);
 at(day);assert.equal(view().viewer.bubbles.count,0);
 const first=pop();assert.equal(first.sports.ordinal,1);assert.equal(first.sports.amount,1);
 assert.equal(first.sports.total,226);assert.equal(first.dreamValueEarned,4);
});

test('梦想爆爆 · 好友和本人共用个人阶梯，同一泡泡只记实际扎破的人，原单重读与跨期查询',async t=>{
 const g=setup(t),{a,b,c,enter,view,act,wait,pop,cmd,score,store,at}=g;
 for(let i=1;i<=30;i++){wait();pop();}
 enter(a,b);
 const req=await activityApi(t,g);
 const get=()=>req(a,'dream?owner='+b.account),post=body=>req(a,'dream/action',body);
 const initial=await get();
 assert.equal(initial.dream.viewer.bubbles.count,30);
 const task=cmd(a,b),money=view(b).viewer.dreamValue;
 for(const key of ['count','day','sports','points','earned','requestId','source'])
  assert.equal((await post({...task,[key]:888})).status,400);
 const out=await Promise.all([post(task),post(task),post(task)]);
 assert.equal(out.filter(r=>r.status===200&&!r.replayed).length,1);
 const {sports}=out[0];assert.equal(sports.ordinal,31);assert.equal(sports.amount,2);
 assert.ok(out.every(x=>x.status===200&&x.sports.source===sports.source&&x.dreamValueEarned===4));
 assert.equal(view(b).viewer.dreamValue,money);assert.equal(view(b).viewer.bubbles.count,0);
 assert.equal(score(b).points,0);assert.equal(score().points,32);
 assert.throws(()=>act(task,b),{code:'DREAM_BUBBLE_GONE'});
 const reopened=createStore({filename:g.filename,now:g.now,getLiveActor:k=>g.actors.get(k)});
 try{
  const result=reopened.dreamAction(a.account,task,a.context);
  assert.equal(result.replayed,true);assert.deepEqual(result.sports,sports);
  assert.equal(result.dream.viewer.bubbles.last.source,sports.source);
 }finally{reopened.close();}
 wait();pop(a,b);assert.equal(score().points,34);
 enter(c,b);assert.equal(view(c,b).viewer.bubbles,undefined);
 at(3*day);assert.equal(view(a,b).viewer.bubbles,undefined);
 assert.deepEqual(act(task).sports,sports);assert.equal(score().points,0);
 store.blockFriend(b.account,a.account);
 assert.throws(()=>act(task),{code:'VISIT_FORBIDDEN'});
});

test('梦想爆爆 · 未报名或过期不给赛时泡泡，好友互斥，赛段结束还原既有日限',t=>{
 const {a,b,c,view,wait,pop,cmd,enter,act,at,tick,score}=setup(t);
 for(let n=0;n<5;n++){wait();pop(c);}
 assert.equal(view(c).popsRemaining,0);assert.equal(view(c).viewer.bubbles,undefined);
 enter(a,c);enter(b,c);
 assert.equal(view(a,c).bubble,null);wait();
 const first=cmd(a,c);assert.deepEqual(cmd(b,c),first);assert.equal(view(c).bubble,null);
 assert.throws(()=>act(first,c),{code:'DREAM_BUBBLE_GONE'});
 tick(R.bubbleLifetimeMs);assert.throws(()=>act(first),{code:'DREAM_BUBBLE_GONE'});
 const fresh=cmd(b,c);assert.notEqual(fresh.bubbleId,first.bubbleId);
 assert.equal(act(fresh,b).sports.amount,1);assert.equal(view(c).totalPopped,5);
 assert.throws(()=>act(fresh),{code:'DREAM_BUBBLE_GONE'});
 assert.equal(score(a).points,0);assert.equal(score(b).points,1);
 wait();const stale=cmd(a,c);
 at(3*day);assert.equal(view(a,c).viewer.bubbles,undefined);
 assert.throws(()=>act(stale),{code:'DREAM_BUBBLE_GONE'});
});

test('梦想爆爆 · 院子、站台、会话、好友权限必须仍有效，账本异常保留原泡泡和双方存档',t=>{
 const {a,b,view,enter,actors,cmd,act,pop,rows,wait,score,db,store}=setup(t);
 enter(a,b);wait();const task=cmd(a,b);
 const live=actors.get(a.account);
 for(const patch of [{scene:'farm'},{server:2},{owner:a.account},{sessionId:'old'},{teamId:4}]){
  actors.set(a.account,{...live,...patch});
  assert.equal(view(a,b).viewer.bubbles,undefined);
  assert.throws(()=>act(task),{code:'DREAM_EVENT_ROOM'});
 }
 actors.set(a.account,live);
 assert.throws(()=>store.dreamAction(a.account,task),{code:'DREAM_EVENT_ROOM'});
 for(const n of [1,6]){
  const command=cmd(a,b),before=rows();
  for(const table of ['dream_receipts','sports_diamonds','dream_event_results','dream_gardens']){
   db.exec("CREATE TRIGGER no_points BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'rollback'); END;");
   assert.throws(()=>act(command),/rollback/);db.exec('DROP TRIGGER no_points');
   assert.deepEqual(rows(),before);
  }
  assert.equal(act(command).sports.ordinal,n);
  if(n===1){
   for(let i=2;i<=5;i++){wait();pop(a,b);}
   wait();
  }
 }
 assert.equal(score().points,6);assert.equal(view(b).height,5);
});

test('梦想爆爆 · 已长满的藤只开放赛时泡泡，保持浇水和高度上限',t=>{
 const {a,b,db,wait,view,act,enter,pop,at}=setup(t);
 db.prepare("UPDATE dream_gardens SET data=json_set(data,'$.height',?) WHERE account=?").run(R.maxHeight,a.account);
 assert.equal(view().viewer.bubbles.extra,true);wait();
 const r=pop();assert.ok(r.sports.extra);assert.equal(r.dream.totalPopped,0);assert.equal(r.dream.height,R.maxHeight);
 enter(b,a);assert.throws(()=>act({action:'water',owner:a.account},b),{code:'DREAM_FULLY_GROWN'});
 at(3*day);assert.equal(view().viewer.bubbles,undefined);assert.equal(view().bubble,null);
 const replay=act({action:'pop',bubbleId:r.sports.bubbleId});
 assert.equal(replay.replayed,true);assert.deepEqual(replay.sports,r.sports);
 assert.equal(replay.dream.viewer.dreamValue,r.dream.viewer.dreamValue);
 assert.throws(()=>act({action:'pop',bubbleId:'old'}),{code:'DREAM_FULLY_GROWN'});
});

test('梦想爆爆 · 院子奖杯进入当天分榜，未参赛时段不代替第一季，旧赛段没有操作入口',async t=>{
 const {store,a,at}=setup(t);
 for(const [when,label,to] of [[0,'去扎梦想泡泡','bubbles'],[3*day,'去打造家具','craft']]){
   at(when);
   const ui=counter('sports','home','#garden',{},a.profile());
   await ui.reply(store.getSports(a.account,a.context));
   ui.btn(label).click();assert.equal(ui.messages.at(-1).destination,to);assert.equal(ui.requests.length,1);
 }
 const archive=counter('sports','home','#diamonds',{},a.profile());
 await archive.reply(store.getSports(a.account,a.context));
 archive.btn('看上周').click();archive.btn('梦想爆爆').click();
 assert.equal(archive.btn('去扎梦想泡泡'),undefined);
});
