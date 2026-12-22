import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {yellowMaskPool,huntMaskPool} from '../server/kunta-masks.mjs';
import {aim,archer,threat} from '../public/legacy/canvas/yinwei/hunt-field.mjs';

function fixture(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('飞羽少年','midao'),a=p.account;
 const read=()=>store.getKunta(a).kunta,send=(body,context=p.context)=>store.kuntaAction(a,body,context);
 const cmd=(action,data={})=>({action,requestId:randomUUID(),expectedRevision:read()?.revision??0,...data});
 const open=()=>cmd('startHunt'),bow=()=>read().hunt;
 const turn=(props={})=>{
  const b=bow(),target=aim(b),position=b.lane<2?b.lane+1:b.lane-1;
  return cmd('huntArrow',{huntId:b.id,turn:b.turn,lane:position,...target,...props});
 };
 const leave=()=>cmd('leaveHunt',{huntId:bow().id});
 const answer=(body)=>{x.tick(650);return send(body);};
 function win(){
  send(open());let last;
  while(bow().status==='active'){
   const b=bow(),safe=[b.lane-1,b.lane+1,b.lane].find(i=>i>=0&&i<5&&!threat(b).includes(i));
   assert.notEqual(safe,undefined);last=turn({lane:safe});answer(last);
  }
  assert.equal(bow().status,'won');assert.equal(bow().hearts,3);assert.equal(bow().hp,0);
  return last;
 }
 store.yinweiMissionAction(a,{action:'guard',missionId:1});send(cmd('enroll'));p.visit('9');
 return {x,p,a,db,store,send,cmd,read,open,turn,leave,bow,answer,win};
}
test('招募勇士 · 每一站都能向左或右避开箭雨，靶位合法，触摸坐标只接受场内整数',()=>{
 for(let lane=0;lane<5;lane++)for(let target=0;target<5;target++)for(let turn=0;turn<10;turn++){
  const b={lane,target,turn},q=aim(b);
  assert.ok(archer(lane)>0);assert.ok(q.x>0&&q.y>0);
  assert.ok(threat(b).includes(lane));
  assert.ok([lane-1,lane+1].some(i=>i>=0&&i<5&&!threat(b).includes(i)));
 }
});
test('大战华雄 · 所在山洞、本人会话、装备锁、箭矢顺序、逃跑和场景切换',t=>{
 const {x,p,a,store,send,cmd,read,open,turn,leave,bow,answer}=fixture(t);
 const other=x.player('招募者','9');
 assert.throws(()=>send(open(),other.context),{code:'HUNT_ROOM'});
 p.visit('6');assert.throws(()=>send(open()),{code:'HUNT_ROOM'});p.visit('9');
 for(const f of [{hp:0},{result:'won'},{mask:'mask:zhangxiu'},{isMember:true}]){
  assert.throws(()=>send({...open(),...f}),{code:'KUNTA_FIELDS'});
 }
 const start=open();send(start);assert.equal(read().dojo.energy,95);assert.equal(bow().lane,2);
 assert.equal(send(start).replayed,true);assert.equal(read().dojo.energy,95);assert.equal(read().busy,true);
 assert.throws(()=>send(open()),{code:'KUNTA_BUSY'});
 assert.throws(()=>send(cmd('unequip',{slot:'weapon'})),{code:'KUNTA_BUSY'});
 const before=read();
 for(const bad of [{lane:0},{lane:5},{lane:-1},{x:0.4},{y:-1},{x:99999},{y:900},{lane:'3'},{turn:1},{huntId:randomUUID()}])assert.throws(()=>send(turn(bad)));
 assert.deepEqual(read(),before);assert.throws(()=>send(turn(),other.context),{code:'HUNT_ROOM'});
 const shot=turn();send(shot);assert.throws(()=>send(turn()),{code:'HUNT_FAST'});
 assert.equal(send(shot).replayed,true);assert.equal(bow().turn,1);assert.equal(bow().hp,5);
 assert.throws(()=>send({...shot,x:0}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.equal(Object.hasOwn(store.getPublicKunta(a),'hunt'),false);
 send(leave());assert.equal(bow().status,'abandoned');assert.equal(read().busy,false);
 send(open());const late=turn();p.visit('9',2);assert.equal(bow().status,'scope-left');
 assert.throws(()=>answer(late));send(open());x.tick(1200001);
 assert.equal(bow().status,'expired');assert.equal(read().busy,false);
 assert.equal(read().bag.length,2);assert.equal(read().totalXp,0);
});
test('大战华雄 · 留在危险位置会掉心，未命中和耗尽箭支都不能伪造胜利',t=>{
 const {send,read,open,turn,bow,answer}=fixture(t);
 send(open());for(let n=0;n<3;n++)answer(turn({lane:2,x:1,y:2}));
 assert.equal(bow().hearts,0);assert.equal(bow().hp,6);assert.equal(bow().status,'lost');
 send(open());while(bow().status==='active'){
  const b=bow();answer(turn({lane:[b.lane-1,b.lane+1].find(i=>i>=0&&i<5&&!threat(b).includes(i)),x:1,y:2}));
 }
 assert.equal(bow().status,'lost');assert.equal(bow().turn,10);assert.equal(bow().hearts,3);
 assert.equal(read().bag.length,2);assert.equal(read().totalXp,0);
});
test('大战华雄 · 张绣、徐庶独立收集，发放失败回滚，能戴卸，不占用黄巾面具池',t=>{
 const {p,db,send,read,open,turn,bow,answer,win,cmd}=fixture(t),initial=p.profile();
 assert.deepEqual(yellowMaskPool,['mask:guanhai','mask:chengzhiyuan','mask:zhangyan']);
 assert.deepEqual(huntMaskPool,['mask:zhangxiu','mask:xushu']);
 for(let n=0;n<6&&read().bag.length<4;n++){
  const last=win(),before=read();assert.ok(send(last).replayed);assert.deepEqual(read(),before);
 }
 assert.equal(read().bag.length,4);win();assert.equal(bow().receipt.maskResult,'complete');
 for(const mask of read().bag.filter(i=>i.type==='mask')){
  assert.ok(huntMaskPool.includes(mask.itemId));send(cmd('equip',{slot:'mask',instanceId:mask.instanceId}));
  assert.equal(read().loadout.mask.name,mask.name);send(cmd('unequip',{slot:'mask'}));
 }
 assert.equal(p.profile().coins,initial.coins);assert.deepEqual(p.profile().inventory,initial.inventory);
 assert.equal(read().totalXp,0);assert.deepEqual(read().explored,{});
 assert.equal(db.prepare("SELECT count(*) AS n FROM kunta_items WHERE item_id LIKE 'mask:%'").get().n,2);
 send(open());for(let i=0;i<5;i++)answer(turn({lane:[bow().lane-1,bow().lane+1].find(i=>i>=0&&i<5&&!threat(bow()).includes(i))}));
 const before=read(),shot=turn();
 db.exec("CREATE TRIGGER freeze_hunt BEFORE INSERT ON kunta_events WHEN NEW.source_kind='hunt' BEGIN SELECT raise(ABORT,'event blocked'); END");
 assert.throws(()=>answer(shot),/event blocked/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER freeze_hunt');answer(shot);assert.equal(bow().status,'won');
});

function claim({store,a,p}){
 p.visit('4');
 const {day,slot,ticket}=store.getDreamTrial(a,p.context).trial;
 const {trial}=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
 p.visit('9');return trial.expiresAt;
}
test('大战华雄 · 普通三颗心，密使四颗心，站在箭雨里仍会失败，退场不再补心',t=>{
 const g=fixture(t),{send,open,answer,turn,read,bow,leave}=g;
 const same=()=>answer(turn({lane:2}));
 for(const bad of [{hearts:4},{envoyUntil:1},{envoyHeart:1},{memberOnly:true}])
  assert.throws(()=>send({...open(),...bad}),{code:'KUNTA_FIELDS'});
 const initial=read().dojo.energy;
 send(open());assert.equal(bow().hearts,3);assert.equal(bow().envoyUntil,undefined);
 for(let i=0;i<3;i++)same();
 assert.equal(bow().status,'lost');assert.equal(bow().receipt.envoyHeart,undefined);
 const expires=claim(g),start=open();
 send(start);assert.equal(bow().envoyUntil,expires);assert.equal(bow().hearts,4);
 assert.equal(send(start).replayed,true);assert.equal(read().dojo.energy,initial-10);
 for(let n=0;n<3;n++)same();
 assert.equal(bow().status,'active');assert.equal(bow().hearts,1);
 const last=turn({lane:2});answer(last);assert.equal(bow().hearts,0);assert.equal(bow().status,'lost');
 const prior=read();assert.equal(bow().receipt.envoyHeart,1);
 assert.equal(send(last).replayed,true);assert.deepEqual(read(),prior);
 assert.equal(bow().receipt.maskResult,undefined);assert.equal(read().bag.length,2);
 send(open());send(leave());assert.equal(bow().status,'abandoned');assert.equal(read().dojo.energy,initial-15);
});
test('大战华雄 · 开战后体验到期，重读保留余心，躲三箭以六发获胜，下一局恢复普通规则',t=>{
 const g=fixture(t),{x,db,send,open,answer,turn,read,bow,p,a,store}=g;
 const expires=claim(g);x.tick(expires-x.now()-1);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.huntProgress',json(?)) WHERE account=?").run('{"misses":2}',a);
 send(open());assert.equal(bow().hearts,4);
 for(let n=0;n<3;n++)answer(turn({lane:2}));
 assert.equal(bow().status,'active');assert.equal(bow().hearts,1);assert.equal(read().dojo.envoyUntil,undefined);
 assert.equal(bow().envoyUntil,expires);
 for(let i=0;i<3;i++)answer(turn());
 const done=bow();
 assert.equal(done.status,'won');assert.equal(done.hearts,1);assert.equal(done.receipt.shots,6);
 assert.equal(done.receipt.envoyHeart,1);assert.equal(done.receipt.maskResult,'won');
 assert.equal(read().bag.length,3);assert.equal(read().totalXp,0);assert.equal(p.profile().coins,3000);
 const pub=store.getPublicKunta(a);
 assert.equal(pub.hunt,undefined);assert.equal(pub.envoyUntil,undefined);
 send(open());assert.equal(bow().hearts,3);assert.equal(bow().envoyUntil,undefined);
 assert.equal(read().dojo.energy,190);
});
test('额外一颗心不增加箭数，不延长挑战时限，另一位玩家体验不生效',t=>{
 const g=fixture(t),{x,store,send,open,answer,turn,bow,leave,read}=g;
 const other=x.player('别处的密使','4');claim({store,p:other,a:other.account});
 send(open());assert.equal(bow().hearts,3);send(leave());
 claim(g);send(open());assert.equal(bow().hearts,4);
 for(let i=0;i<10;i++)answer(turn({x:1,y:1}));
 assert.equal(bow().turn,10);assert.equal(bow().status,'lost');assert.equal(bow().hearts,4);
 send(open());x.tick(600000);assert.equal(bow().status,'expired');
 assert.equal(bow().receipt.envoyHeart,1);assert.equal(read().bag.length,2);
});
