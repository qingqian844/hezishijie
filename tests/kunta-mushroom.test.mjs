import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {trialProgress} from '../server/kunta-medals.mjs';

const scene='illusionSwamp',medal='trial-area-2';
const denied=(fn,code)=>assert.throws(fn,{code});
function game(t){
 let draining=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>draining}),{store,tick}=x;
 const a=x.player('蓝萤','midao'),{account,context,visit}=a;
 const send=(body,ctx=context)=>store.kuntaAction(account,body,ctx);
 const act=b=>send({requestId:randomUUID(),...b}).kunta;
 const read=()=>store.getKunta(account,context).kunta;
 store.yinweiMissionAction(account,{action:'guard',missionId:1},context);
 act({action:'enroll',expectedRevision:0});
 visit(scene);
 const wall=()=>store.getMedals(account,context).wall;
 const row=()=>wall().rows.find(r=>r.id===medal);
 const claim=()=>store.medalsAction(account,{id:medal,action:'claim',ticket:wall().ticket,requestId:randomUUID()},context);
 const command=(action,extra={},mode='brave')=>{
  const k=read();
  return {action,scene,mode,requestId:randomUUID(),server:a.profile().server,confirmed:true,
   expectedRevision:k.revision,room:k.mushroom?.[mode].room??0,...extra};
 };
 const move=(to,mode)=>send(command('walkMushroom',{to},mode));
 const light=mode=>send(command('lightMushroom',{},mode));
 const chest=mode=>send(command('openMushroom',{},mode));
 const start=(guard,mode)=>send(command('startMushroom',{guard},mode)).kunta.expedition;
 function end(b){
  let last;
  while(b.status==='active'){
   tick(401);
   last={action:'expeditionTurn',requestId:randomUUID(),expeditionId:b.id,turn:b.turn,move:'attack'};
   b=send(last).kunta.expedition;
  }
  assert.equal(b.status,'won');
  assert.equal(b.enemyHp,0);
  return {last,b};
 }
 function clear(mode){
  for(const g of [4,1,3,2]){
   const {b}=end(start(g,mode));
   assert.equal(b.receipt.mushroom.guard,g);
   assert.equal(b.receipt.first,false);
   assert.equal(b.receipt.xpAdded,0);
   assert.equal(b.receipt.fortune,undefined);
   assert.equal(b.receipt.cardUsed,undefined);
  }
 }
 function wander(mode='brave'){
  for(const n of [2,4])move(n,mode);
  light(mode);
  for(const n of [2,0,1,3])move(n,mode);
  light(mode);move(1,mode);move(5,mode);
  if(mode==='hero'){
   move(7,mode);light(mode);move(5,mode);move(6,mode);move(8,mode);
  }
 }
 function six(){
  for(let depth=1;depth<=6;depth++){
   let b=act({action:'startExpedition',areaId:2,depth,gate:1,expectedRevision:read().revision}).expedition;
   while(b.status==='active'){
    tick(401);
    b=act({action:'expeditionTurn',expeditionId:b.id,move:b.turn===4?'focus':'attack',turn:b.turn}).expedition;
   }
   assert.equal(b.status,'won');
  }
 }
 return {...x,...a,send,act,read,wall,row,claim,command,move,light,chest,start,end,clear,wander,six,drain:()=>draining=true};
}

test('蘑菇迷宫 · 四位守卫可任选，真实战报各算一次，勇者开箱后英雄另走一张图',t=>{
 const x=game(t),{read,move,start,clear,wander,chest,row,claim}=x,k=read();
 denied(()=>start(1,'hero'),'MUSHROOM_LOCKED');
 denied(()=>move(1),'MUSHROOM_HALL');
 clear('brave');
 assert.equal(row().eligible,false);
 denied(()=>start(3),'MUSHROOM_GUARD');
 denied(()=>start(1,'hero'),'MUSHROOM_LOCKED');
 wander();assert.equal(row().eligible,false);
 const first=chest().mushroom;
 assert.equal(first.room,5);assert.deepEqual(first.lit,[3,4]);
 assert.equal(new Set(first.wins).size,4);
 assert.equal(row().eligible,true);assert.equal(row().mushroom,true);assert.equal(row().count,0);
 const group=x.store.getAchievements(x.account,x.context).achievements.groups.find(g=>g.id==='swamp');
 assert.deepEqual(group.needs.map(n=>[n.id,n.eligible,n.count]),[[medal,true,0],['trial-area-11',false,0],['trial-area-3',false,0]]);
 assert.equal(group.needs[0].mushroom,true);assert.equal(group.ready,false);
 claim();assert.equal(row().owned,true);
 const old=read().mushroom.brave;
 clear('hero');wander('hero');assert.deepEqual(chest('hero').mushroom.lit,[3,4,7]);
 assert.deepEqual(read().mushroom.brave,old);
 assert.deepEqual(read().explored,k.explored);assert.deepEqual(read().forks,{});
 assert.equal(read().dojo.energy,k.dojo.energy);assert.deepEqual(read().bag,k.bag);
 assert.equal(read().totalXp,k.totalXp);
 denied(claim,'MEDAL_CLAIM');denied(()=>chest('hero'),'MUSHROOM_OPENED');
 denied(()=>x.act({action:'startRaid',areaId:3,depth:1,scene,server:1,gate:1,orders:50,energy:50,
  confirmed:true,expectedRevision:read().revision}),'EXPEDITION_RAID_LOCKED');
});

test('蘑菇迷宫 · 首厅未清、隔房、跳步、同灯再点、少一盏和冒领英雄均被拦下',t=>{
 const {read,command,send,start,end,move,light,chest}=game(t);
 const first=start(2);denied(()=>move(1),'KUNTA_BUSY');
 end(first);denied(()=>light(),'MUSHROOM_HALL');
 for(const g of [3,4,1])end(start(g));
 denied(()=>move(5),'MUSHROOM_PATH');denied(light,'MUSHROOM_LAMP');
 move(1);move(5);denied(chest,'MUSHROOM_CHEST');
 move(1);move(3);light();denied(light,'MUSHROOM_LAMP');denied(chest,'MUSHROOM_CHEST');
 move(1);move(5);denied(chest,'MUSHROOM_CHEST');
 denied(()=>send(command('walkMushroom',{room:3,to:1})),'MUSHROOM_ROOM');
 denied(()=>send(command('openMushroom',{room:8},'hero')),'MUSHROOM_LOCKED');
 assert.deepEqual(read().mushroom.brave.lit,[3]);
 assert.deepEqual(read().mushroom.brave.seen,[0,1,5,3]);
});

test('蘑菇迷宫 · 只认本人站台与现场，禁改难度、怪号、战果、消耗和地图',t=>{
 const {command,send,actors,account,context,visit,drain,start}=game(t);
 const body=command('startMushroom',{guard:1});
 for(const patch of [{confirmed:false},{server:'1'},{guard:0},{guard:5},{guard:1.5},{guard:'2'},
  {mode:'easy'},{mode:['hero']},{room:1.5},{scene:'7'}])
   denied(()=>send({...body,...patch}),'MUSHROOM_FIELDS');
 for(const patch of [{wins:[1,2,3,4]},{attack:200},{energy:0},{rooms:[]},{gate:1}])
  denied(()=>send({...body,...patch}),'KUNTA_FIELDS');
 denied(()=>send({...body,server:4}),'MUSHROOM_ROOM');
 denied(()=>send(body,{...context,sessionId:'missing'}),'MUSHROOM_ROOM');
 const live=actors.get(account);
 for(const patch of [{account:'other'},{owner:account},{teamId:2},{scene:'7'},{server:2}]){
  actors.set(account,{...live,...patch});denied(()=>send(body),'MUSHROOM_ROOM');
 }
 visit('7');denied(()=>send(body),'MUSHROOM_ROOM');
 visit(scene);drain();denied(()=>start(1),'DEPLOYMENT_DRAIN');
});

test('蘑菇迷宫 · 中途掉线不出手，重读续战，撤退、离场及超时均可重试',t=>{
 const {start,read,account,actors,act,visit,tick,end}=game(t);
 const turns=b=>({action:'expeditionTurn',expeditionId:b.id,turn:b.turn,move:'attack'});
 const b=start(2);
 actors.delete(account);
 denied(()=>act(turns(b)),'MUSHROOM_ROOM');
 visit(scene);
 const one=act(turns(b)).expedition;assert.equal(one.turn,1);
 assert.equal(act({action:'leaveExpedition',expeditionId:b.id}).expedition.status,'abandoned');
 start(2);visit(scene,3);assert.equal(read().expedition.status,'scope-left');
 start(2);visit('7');assert.equal(read().expedition.status,'scope-left');
 visit(scene);start(2);tick(1200000);assert.equal(read().expedition.status,'expired');
 assert.deepEqual(read().mushroom.brave.wins,[null,null,null,null]);
 const win=end(start(2));assert.equal(read().mushroom.brave.wins[1],win.b.id);
});

test('蘑菇迷宫 · 原站丢单后跨站核对，旧版本和同号异单都不能推进第二次',t=>{
 const {command,send,read,visit,move,light,start,end,drain}=game(t);
 const first=command('startMushroom',{guard:4});
 const a=send(first);assert.equal(send(first).mushroom.battle,a.mushroom.battle);
 denied(()=>send({...first,guard:1}),'KUNTA_REQUEST_CONFLICT');
 const {last}=end(a.kunta.expedition);
 assert.equal(send(last).replayed,true);
 for(const g of [3,1,2])end(start(g));
 const left=command('walkMushroom',{to:1}),right=command('walkMushroom',{to:2});
 send(left);denied(()=>send(right),'KUNTA_REVISION');
 move(3);const lamp=command('lightMushroom');send(lamp);move(1);
 const r=send(lamp);assert.equal(r.replayed,true);assert.equal(r.kunta.mushroom.brave.room,1);
 move(0);move(2);move(4);light();move(2);move(5);
 const open=command('openMushroom'),receipt=send(open).mushroom;
 visit(scene,20);drain();
 const old=send(open);
 assert.equal(old.replayed,true);assert.deepEqual(old.mushroom,receipt);
 assert.equal(old.mushroom.server,1);
 assert.deepEqual(read().mushroom.brave.chest,receipt);
 assert.equal(send(left).kunta.mushroom.brave.room,5);
});

test('蘑菇迷宫 · 已有六关的旧章和毒蝎前置保留，不会多领一枚或覆盖原首胜',t=>{
 const x=game(t);
 x.six();assert.equal(x.row().count,6);assert.equal(x.row().eligible,true);x.claim();
 const old=x.read().explored;
 x.clear('brave');x.wander();x.chest();
 assert.equal(x.row().owned,true);assert.equal(x.row().count,6);denied(x.claim,'MEDAL_CLAIM');
 assert.deepEqual(x.read().explored,old);
 assert.equal(x.profile().inventory.medals.filter(r=>String(Array.isArray(r)?r[0]:r)===medal).length,1);
 denied(()=>x.act({action:'startRaid',areaId:3,depth:1,scene,server:1,gate:1,orders:50,energy:50,
  confirmed:true,expectedRevision:x.read().revision}),'EXPEDITION_RAID_ORDERS');
});

test('蘑菇迷宫 · 缺少本人实战凭据或事务回退，均不产生勋章与英雄资格',t=>{
 const {account,db,read,command,send,clear,wander,row,player}=game(t);
 clear('brave');wander();const open=command('openMushroom');
 db.exec("CREATE TRIGGER hold_maze BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'stop maze'); END");
 assert.throws(()=>send(open),/stop maze/);db.exec('DROP TRIGGER hold_maze');
 assert.equal(row().eligible,false);assert.equal(read().mushroom.brave.chest,null);
 const rec=send(open).mushroom;assert.equal(row().eligible,true);
 const other=player('云朵朵','7');
 db.prepare("INSERT INTO kunta_events VALUES(?,'mushroomChest','brave',1,?,1)").run(other.account,JSON.stringify(rec));
 assert.equal(trialProgress(db,other.account).earned.has(medal),false);
 db.prepare("DELETE FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?").run(account,rec.wins[2]);
 assert.equal(row().eligible,false);
 denied(()=>send(command('startMushroom',{guard:1},'hero')),'MUSHROOM_LOCKED');
});

test('蘑菇迷宫 · 英雄败北不给过关，双倍卡保留，另一只胜利也不能代替它',t=>{
 const {account,db,start,act,read,tick,end,clear,wander,chest,move}=game(t);
 const state=JSON.parse(db.prepare('SELECT data FROM kunta_state WHERE account=?').get(account).data);
 state.cardStock={'60000001':1};state.activeCard='60000001';
 db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify(state),account);
 const before=read().supplies;assert.equal(before.active.left,1);
 clear('brave');wander();chest();
 let b=start(4,'hero');
 assert.equal(b.card,undefined);
 while(b.status==='active'){
  tick(410);
  b=act({action:'expeditionTurn',turn:b.turn,expeditionId:b.id,move:b.turn===0?'focus':'attack'}).expedition;
 }
 assert.equal(b.status,'lost');assert.equal(b.playerHp,0);
 assert.equal(read().mushroom.hero.wins[3],null);
 for(const guard of [1,2,3])end(start(guard,'hero'));
 denied(()=>move(2,'hero'),'MUSHROOM_HALL');
 end(start(4,'hero'));move(1,'hero');
 assert.deepEqual(read().supplies,before);
 assert.equal(read().dojo.energy,100);
 assert.deepEqual(read().explored,{});
});

test('蘑菇迷宫 · 两种布局都连通，图上每一扇门都能原路返回，实地选错通道不可跨墙',t=>{
 const x=game(t);
 for(const mode of ['brave','hero']){
  x.clear(mode);
  const run=()=>x.read().mushroom[mode];
  const seen=new Set();
  function trace(here){
   const {room,rooms}=run();
   assert.equal(room,here);seen.add(here);
   const other=rooms.findIndex((_,i)=>i!==room&&!rooms[room].exits.includes(i));
   denied(()=>x.move(other,mode),'MUSHROOM_PATH');
   for(const dest of rooms[room].exits){
    assert.ok(rooms[dest].exits.includes(room));
    x.move(dest,mode);
    if(!seen.has(dest))trace(dest);
    x.move(room,mode);
   }
  }
  trace(0);assert.equal(seen.size,run().rooms.length);
  x.wander(mode);x.chest(mode);
 }
});
