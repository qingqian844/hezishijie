import counter from './helpers/scene-counter.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {LIFE_RULES,lifeCatalog} from '../server/life-catalog.mjs';
import {PATTERN_ROOMS} from '../server/home-model-catalog.mjs';
import {SPRINT_FIVE_CUP as cup} from '../server/sprint-cups.mjs';

const honey='22000042',brush='31000006',dayMs=86400000;
const cabinets=PATTERN_ROOMS.flatMap(r=>r.pieces.filter(p=>p.group==='柜架').map(p=>({pieceId:p.id,modelId:r.id})));
function setup(t,extra={}){
 const g=sceneActivity(t,extra),{store,actors,player,db,tick,now}=g;
 tick(Date.parse('2013-04-25T09:00:00+08:00')-now());
 const a=player('木棉花','1'),b=player('小麻雀','1'),id=a.account,ctx=a.context;
 const visit=(scene,owner=id)=>{
  a.visit(scene);actors.get(id).owner=owner;
  store.savePosition(id,{scene,server:1,visitOwner:owner});
 };
 const read=(p=a)=>store.getSprintFive(p.account,p.context).five;
 const cmd=(action=read().can)=>({action,confirmed:true,requestId:randomUUID(),ticket:read().ticket});
 const send=(body,p=a)=>store.sprintFiveAction(p.account,body,p.context);
 const farm=body=>store.farmAction(id,body,ctx),dream=body=>store.dreamAction(id,body,ctx);
 const home=body=>store.homeAction(id,body,ctx);
 const see=()=>store.getDream(id,id,ctx).dream;
 const plant=()=>dream({action:'plant',text:'在院子里看蝴蝶',confirmed:true});
 const pop=()=>{
  const d=see(),bubbleId=d.bubble?.id??d.harvest.slots[0].id;
  return {action:'pop',bubbleId};
 };
 function grow(n){
  for(let i=0;i<n;i++){
   if(i&&i<30&&i%5===0)tick(dayMs);
   tick(300001);dream(pop());
  }
 }
 function nursery(){
  visit('farm');farm({action:'buy',cropId:'22000002'});
  db.prepare("UPDATE farms SET data=json_set(data,'$.xp',160) WHERE account=?").run(id);
 }
 const sow=(cropId=honey)=>farm({action:'sow',cropId,plot:0}).planting;
 const harvest=planting=>farm({action:'harvest',...planting});
 const gather=i=>({action:'collectModel',...cabinets[i],room:'mushroom1',day:store.getHome(id).home.workshop.day});
 return {...g,a,b,id,ctx,visit,read,cmd,send,home,dream,plant,see,pop,grow,nursery,farm,sow,harvest,gather};
}

test('急速前进⑤ · 同一角色依次扎破 51 个泡泡、收获 51 次甜蜜蜂巢、获得 51 把小木刷，车站领奖后进屋摆放',t=>{
 const x=setup(t),{store,a,id,read,send,cmd,visit,nursery,plant,pop,grow,dream,farm,sow,harvest,gather,home,tick}=x;
 const entered=cmd();send(entered);
 assert.equal(read().stage,'bubble');
 nursery();farm({action:'buy',cropId:honey,quantity:52});
 const early=sow();tick(900001);harvest(early);assert.equal(read().step,0);
 visit('mushroom1');assert.equal(home(gather(0)).materialId,brush);assert.equal(read().step,0);
 visit('home');plant();grow(50);assert.equal(read().step,50);
 tick(300001);const end=pop();
 const last=dream(end);assert.equal(dream(end).replayed,true);assert.ok(last.fruit);
 assert.equal(read().stage,'honeycomb');assert.equal(read().step,51);
 tick(300001);dream(pop());assert.equal(read().step,51);
 visit('farm');const berry=sow('22000002');tick(540001);harvest(berry);assert.equal(read().step,51);
 tick(dayMs);
 for(let i=0;i<51;i++){
  if(i&&i%10===0)tick(dayMs);
  const q=sow();tick(900001);const h=harvest(q);
  assert.equal(h.harvest.quantity,5);
  assert.equal(read().step,52+i);
  if(i===0){
   assert.equal(harvest(q).replayed,true);
   assert.equal(read().step,52);
  }
 }
 assert.equal(store.getFarm(id).farm.produce[honey],260);
 assert.equal(read().stage,'brush');
 visit('mushroom1');
 const collectBefore=store.getHome(id).home.workshop.quantities[brush];
 let found=0;
 for(let i=0;i<cabinets.length*4&&found<51;i++){
  if(i&&i%cabinets.length===0)tick(dayMs);
  const c=gather(i%cabinets.length),r=home(c);
  if(r.materialId===brush)found++;
  if(!i)assert.equal(home(c).replayed,true);
  assert.equal(read().step,102+found);
 }
 assert.equal(found,51);assert.equal(read().stage,'ready');assert.equal(read().can,null);
 assert.equal(store.getHome(id).home.workshop.quantities[brush],collectBefore+51);
 a.visit('1');
 const prize=cmd(),before=a.profile(),money=store.getBoxCrystals(id).boxCrystals;
 assert.equal(prize.action,'claim');const won=send(prize);
 assert.equal(won.five.stage,'awarded');assert.equal(won.receipt.entryId,won.five.entry.id);
 assert.deepEqual(a.profile().inventory.furniture,[...before.inventory.furniture,[cup.id,cup.name,0,'Infinity']]);
 assert.equal(a.profile().coins,before.coins);assert.deepEqual(store.getBoxCrystals(id).boxCrystals,money);
 assert.equal(send(prize).replayed,true);assert.equal(send(entered).replayed,true);
 assert.equal(lifeCatalog().prizes.length,3);assert.deepEqual(lifeCatalog().sprintFivePrize,cup);
 visit('mushroom1');
 assert.throws(()=>home({action:'buy',itemId:cup.id}));
 const set=home({action:'place',itemId:cup.id,x:521,y:377,rotation:0,room:'mushroom1'});
 assert.equal(set.home.placements.at(-1).itemId,cup.id);
 assert.throws(()=>home({action:'place',itemId:cup.id,x:731,y:377,rotation:0,room:'mushroom1'}));
 const again=createStore({filename:x.filename,now:x.now,getLiveActor:(id,c)=>x.actors.get(id)?.sessionId===c?.sessionId?x.actors.get(id):null});
 try{
  assert.equal(again.getHome(id).home.placements.at(-1).itemId,cup.id);
  assert.equal(again.getSprintFive(id,a.context).five.step,153);
  a.visit('1');assert.equal(again.sprintFiveAction(id,prize,a.context).replayed,true);
  assert.equal(again.getProfile(id).inventory.furniture.filter(row=>row[0]===cup.id).length,1);
 }finally{again.close();}
});
test('急速前进⑤ · 只接受当前人物在车站确认的报名卡，换区、提前领奖或夹带进度无效，重连核对原报名',async t=>{
 const x=setup(t),{a,b,read,cmd,send,store,visit,actors,db}=x,req=await activityApi(t,x);
 const path='sprint-five',act=path+'/action',enter=cmd();
 assert.equal((await req(null,path)).status,401);
 assert.equal((await req(a,path)).five.stage,'new');
 assert.equal((await req(b,act,enter)).status,409);
 assert.equal((await req(a,act,enter,'https://other.invalid')).status,403);
 for(const edit of [{quantity:51},{step:153},{account:b.account},{confirmed:1},{action:'pop'},{requestId:'tiny'}])
  assert.equal((await req(a,act,{...enter,...edit})).status,400);
 assert.equal((await req(a,act,{...enter,action:'claim'})).status,409);
 a.visit('4');assert.equal(read().can,null);assert.equal(read().ticket,null);
 assert.equal((await req(a,act,enter)).status,409);
 a.visit('1',20);assert.throws(()=>send(enter),{code:'SPRINT_FIVE_STALE'});
 a.visit('1');const ok=await req(a,act,enter);
 assert.equal(ok.status,200);assert.equal(ok.replayed,false);
 assert.equal((await req(a,act,enter)).receipt.id,ok.receipt.id);
 assert.throws(()=>send({...enter,requestId:randomUUID()}),{code:'SPRINT_FIVE_STALE'});
 assert.throws(()=>send({...enter,action:'claim'}),{code:'SPRINT_FIVE_CONFLICT'});
 a.visit('1',20);assert.throws(()=>send(enter),{code:'SPRINT_FIVE_CONFLICT'});
 assert.equal(read().stage,'bubble');assert.equal(read(b).stage,'new');
 visit('home',b.account);assert.equal(read().step,0);
 actors.get(a.account).owner=a.account;assert.throws(()=>read(),{code:'SPRINT_FIVE_ROOM'});
 assert.throws(()=>store.getSprintFive(a.account,b.context),{code:'SPRINT_FIVE_ROOM'});
 assert.equal(db.prepare('SELECT COUNT(*) n FROM sprint_five_cards').get().n,1);
});
test('急速前进⑤ · 报名前的泡泡不补算，原玩法的写入失败时随同撤回进度，暂停期间仍能查旧收据',t=>{
 let pause=false;
 const {db,a,cmd,send,read,plant,visit,pop,dream,tick}=setup(t,{isDeploymentDraining:()=>pause});
 visit('home');plant();tick(300001);dream(pop());a.visit('1');
 const enter=cmd();pause=true;assert.throws(()=>send(enter),{code:'SPRINT_FIVE_PAUSE'});
 pause=false;send(enter);pause=true;assert.ok(send(enter).replayed);pause=false;
 visit('home');tick(300001);const bubble=pop();
 db.exec("CREATE TRIGGER stop_fifth BEFORE INSERT ON sprint_five_steps BEGIN SELECT RAISE(ABORT,'five-write');END;");
 assert.throws(()=>dream(bubble),/five-write/);assert.equal(read().step,0);
 db.exec('DROP TRIGGER stop_fifth');
 assert.deepEqual(pop(),bubble);assert.match(dream(bubble).message,/急速⑤ 1 \/ 51/);assert.equal(read().step,1);
});
function finish(x){
 const {db,id,cmd,send,now}=x;
 send(cmd());
 const put=db.prepare('INSERT INTO sprint_five_steps VALUES(?,?,?,?,?)');
 for(let i=0;i<153;i++)put.run(id,i+1,['bubble','honeycomb','brush'][Math.floor(i/51)],String(i),now());
}
test('急速前进⑤ · 满仓与存档失败保留领奖机会，重试只写一张奖状和一件家具',t=>{
 const x=setup(t),{a,cmd,send,id,read,db}=x;finish(x);
 const body=cmd(),p=a.profile(),set=db.prepare('UPDATE users SET profile=? WHERE account=?');
 const full=structuredClone(p);full.inventory.furniture=Array.from({length:LIFE_RULES.maxFurniture},()=>['14317','椅子',0,'Infinity']);
 set.run(JSON.stringify(full),id);
 assert.throws(()=>send(body),{code:'SPRINT_FIVE_FULL'});assert.equal(read().stage,'ready');
 set.run(JSON.stringify(p),id);
 db.exec("CREATE TRIGGER stop_cup BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'cup-write');END;");
 assert.throws(()=>send(body),/cup-write/);assert.equal(read().award,null);
 db.exec('DROP TRIGGER stop_cup');
 const out=send(body);assert.equal(out.five.held,true);
 assert.throws(()=>send({...body,requestId:randomUUID()}),{code:'SPRINT_FIVE_STALE'});
 assert.equal(send(body).receipt.id,out.receipt.id);
 assert.equal(a.profile().inventory.furniture.filter(f=>f[0]===cup.id).length,1);
});
test('急速前进⑤ · 任务卡验证阶段、收据和实物，重试沿用原单，只有确认领奖才接收新背包',async t=>{
 const x=setup(t),{store,a,send}=x;
 const get=()=>store.getSprintFive(a.account,a.context);
 const ui=counter('sprint-five','1','',{},a.profile());
 const invalid=get();invalid.five.stage='ready';await ui.reply(invalid);assert.ok(ui.btn('刷新'));
 ui.btn('刷新').click();await ui.reply(get());
 ui.btn('报名参赛').click();ui.btn('再想想').click();assert.equal(ui.requests.length,2);
 ui.btn('报名参赛').click();ui.btn('确定').click();
 const enter=ui.requests.at(-1).body;
 await ui.reply(send(enter));assert.equal(ui.adopted.length,0);
 ui.btn('去扎泡泡').click();assert.equal(ui.messages[0].destination,'bubbles');
 assert.equal(ui.messages[0].target.account,a.account);
 const y=setup(t);finish(y);
 const card=counter('sprint-five','1','',{},y.a.profile());
 await card.reply(y.store.getSprintFive(y.id,y.ctx));card.btn('领取奖杯').click();card.btn('确定').click();
 const claim=card.requests.at(-1).body,r=y.send(claim),missing=structuredClone(r);
 missing.profile.inventory.furniture=[];await card.reply(missing);
 assert.equal(card.adopted.length,0);card.btn('核对收据').click();
 assert.equal(card.requests.at(-1).body.requestId,claim.requestId);
 const mixed=structuredClone(r);mixed.receipt.entryId=randomUUID();await card.reply(mixed);
 assert.equal(card.adopted.length,0);card.btn('核对收据').click();
 await card.reply(y.send(claim));assert.equal(card.adopted.length,1);
 card.btn('去摆奖杯').click();assert.equal(card.messages[0].destination,'cup');
});
