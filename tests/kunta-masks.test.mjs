import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

function game(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('沙洲隐卫','midao'),a=p.account;
 const read=()=>store.getKunta(a).kunta;
 const send=(b,context=p.context)=>store.kuntaAction(a,b,context);
 const cmd=(action,data={})=>({action,requestId:randomUUID(),
  ...(['expeditionTurn','leaveExpedition'].includes(action)?{}:{expectedRevision:read()?.revision??0}),...data});
 const act=(...args)=>send(cmd(...args)),begin=(areaId=2301)=>cmd('startExpedition',{areaId,depth:0,gate:0});
 const move=(move='attack')=>{const {turn,id}=read().expedition;return cmd('expeditionTurn',{move,turn,expeditionId:id});};
 function win(areaId=2301){
  const start=begin(areaId);send(start);
  let last,result;
  for(let n=0;n<12&&read().expedition.status==='active';n++){
   x.tick(401);last=move();result=send(last);
  }
  assert.equal(result.kunta.expedition.status,'won');
  return {start,last,receipt:result.kunta.expedition.receipt};
 }
 store.yinweiMissionAction(a,{action:'guard',missionId:1});act('enroll');p.visit('6');
 return {x,db,store,p,a,send,act,cmd,read,win,begin,move};
}

test('勇斗黄巾怪 · 核对公开场景和在线角色，开打前校验，离场和放弃不抽奖',t=>{
 const {x,db,store,p,a,send,act,read,begin,move}=game(t),before=read(),other=x.player('旁观者','6');
 assert.throws(()=>send(begin(),other.context),{code:'EXPEDITION_PRESENCE'});
 assert.throws(()=>send(begin(2303)),{code:'EXPEDITION_SCENE'});
 for(const bad of [{mask:'mask:zhangfei'},{result:'won'},{vip:true},{dropFactor:9},{maskPool:[]}])
  assert.throws(()=>send({...begin(),...bad}),{code:'KUNTA_FIELDS'});
 assert.deepEqual(read(),before);
 const open=begin(),b=send(open).kunta.expedition;
 assert.equal(b.target.name,'张梁');assert.equal(read().dojo.energy,95);
 assert.ok(send(open).replayed);assert.equal(read().dojo.energy,95);
 const first=move();assert.throws(()=>send(first,other.context),{code:'EXPEDITION_PRESENCE'});
 assert.equal(read().expedition.turn,0);send(first);
 assert.throws(()=>act('unequip',{slot:'weapon'}),{code:'KUNTA_BUSY'});
 act('leaveExpedition',{expeditionId:b.id});assert.deepEqual(read().explored,{});
 send(begin());p.visit('termitarium');assert.equal(read().expedition.status,'scope-left');
 send(begin(2303));x.tick(1200001);assert.equal(read().expedition.status,'expired');
 assert.deepEqual(read().explored,{});assert.equal(read().totalXp,0);
 assert.equal(store.getPublicKunta(a).loadout.mask,null);
 assert.equal(db.prepare("select count(*) n from kunta_items where item_id like 'mask:%'").get().n,0);
});

test('勇斗黄巾怪 · 获胜独立掉落，连胜最迟第三次取得未有面具，满套后不再发；不写入盒帽或钱包',t=>{
 const {p,read,win,send,db,a,store}=game(t),start=p.profile();
 const bag=()=>read().bag.filter(i=>i.type==='mask');
 for(const [scene,id,name] of [['6',2301,'张梁'],['pyramid',2302,'张角'],['termitarium',2303,'张宝']]){
  p.visit(scene);
  const before=bag().length;
  for(let i=0;bag().length===before&&i<3;i++){
   const {receipt,last}=win(id);
   assert.equal(read().expedition.target.name,name);
   assert.equal(receipt.first,i===0);assert.equal(receipt.xpAdded,i===0?10:0);
   const replay=send(last);assert.ok(replay.replayed);assert.deepEqual(replay.kunta.expedition.receipt,receipt);
   if(receipt.mask)assert.equal(receipt.mask.itemId,bag().at(-1).itemId);
   else assert.equal(receipt.maskResult,'miss');
  }
  assert.equal(bag().length,before+1);
 }
 assert.deepEqual(bag().map(i=>i.name).sort(),['程志远面具','管亥面具','张燕面具'].sort());
 assert.equal(win(2303).receipt.maskResult,'complete');
 assert.equal(read().totalXp,30);
 const end=p.profile();assert.deepEqual(end.inventory,start.inventory);assert.equal(end.coins,start.coins);
 assert.equal(db.prepare("select count(distinct acquired_receipt_id) n from kunta_items where item_id like 'mask:%'").get().n,3);
 assert.equal(read().practiceProgress.qualifiedWins,0);assert.equal(read().tower,null);
 const publicData=store.getPublicKunta(a);
 assert.equal(publicData.loadout.mask,null);assert.ok(!('explored' in publicData));
 assert.ok(!('bag'in publicData));assert.ok(!('expedition'in publicData));
 assert.equal(expeditionCatalog().areas.filter(x=>x.maskPool).length,3);
});

test('勇斗黄巾怪 · 面具独立槽切换、属性只算一次、旧形象保留、战斗快照不公开物品实例',t=>{
 const {a,x,read,send,win,act,store}=game(t),other=x.player('访客隐卫','midao');
 const initial=read();store.yinweiMissionAction(other.account,{action:'guard',missionId:1});
 store.kuntaAction(other.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},other.context);
 const masks=()=>read().bag.filter(it=>it.type==='mask');
 for(let n=0;n<6&&masks().length<2;n++)win();
 const [one,two]=masks(),wear=(item,slot='mask')=>act('equip',{instanceId:item.instanceId,slot});
 assert.ok(one&&two);
 assert.throws(()=>store.kuntaAction(other.account,{action:'equip',slot:'mask',instanceId:one.instanceId,expectedRevision:1,requestId:randomUUID()},other.context),{code:'KUNTA_ITEM_NOT_OWNED'});
 assert.throws(()=>wear(one,'talisman'),{code:'KUNTA_ITEM_TYPE'});
 assert.throws(()=>wear(two,0),{code:'KUNTA_ITEM_TYPE'});
 assert.throws(()=>wear(initial.loadout.weapon),{code:'KUNTA_ITEM_TYPE'});
 for(const v of [one,one,two]){
  const equipped=wear(v).kunta,pub=store.getPublicKunta(a);
  assert.equal(equipped.loadout.mask.instanceId,v.instanceId);
  assert.equal(equipped.bag.filter(i=>i.equippedSlot==='mask').length,1);
  assert.deepEqual(equipped.avatar,initial.avatar);
  assert.deepEqual(equipped.loadout.talisman,initial.loadout.talisman);
  for(const stat of ['stamina','strength','agility'])assert.equal(equipped[stat],initial[stat]+v.bonuses[stat]);
  assert.equal(pub.loadout.mask.name,v.name);assert.equal(pub.loadout.mask.instanceId,undefined);
  assert.equal(JSON.stringify(pub).includes(v.instanceId),false);
 }
 win();const b=read().expedition;
 assert.equal(b.combat.equipment.mask.name,two.name);assert.equal(b.combat.equipment.mask.instanceId,undefined);
 assert.equal(b.ownedLoadout.mask.instanceId,two.instanceId);
 assert.deepEqual(b.combat.stats,read().stats);
 const off=act('unequip',{slot:'mask'}).kunta;
 assert.deepEqual(off.stats,initial.stats);assert.equal(off.loadout.mask,null);
 assert.equal(off.expedition.ownedLoadout.mask.instanceId,two.instanceId);
});

test('勇斗黄巾怪 · 发放失败回滚整个末回合，重试同一动作不重发',t=>{
 const {db,read,send,begin,move,win,x}=game(t);
 win();
 // Force the guaranteed drop so the database failure is deterministic.
 db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.explored."sentry:2301".misses',2)`).run();
 send(begin());
 while(read().expedition.enemyHp>read().combat.attackDamage){x.tick(500);send(move());}
 x.tick(500);const last=move(),before=read();
 db.exec("CREATE TRIGGER no_mask BEFORE INSERT ON kunta_items WHEN NEW.item_id LIKE 'mask:%' BEGIN SELECT raise(ABORT,'mask unavailable'); END");
 assert.throws(()=>send(last),/mask unavailable/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER no_mask');
 const after=send(last).kunta;
 assert.equal(after.bag.length,before.bag.length+1);
 assert.equal(send(last).kunta.bag.length,after.bag.length);
});

function activateEnvoy({store,a,p},scene='6'){
 p.visit('4');
 const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
 const {trial}=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
 p.visit(scene);return trial.expiresAt;
}
function prepareBoth({db,a},id){
 const p='$.explored."sentry:'+id+'"';
 db.prepare("UPDATE kunta_state SET data=json_set(data,?,json(?)) WHERE account=?")
  .run(p,JSON.stringify({itemId:null,at:1,receiptId:'earlier',misses:2,envoy:{misses:2}}),a);
}
test('黄巾三将均可发张飞面具，密使另抽，普通三款与背包所属互不影响',t=>{
 for(const [scene,id] of [['6',2301],['pyramid',2302],['termitarium',2303]]){
  const g=game(t),{p,win,read,store,a,db,send}=g,before=p.profile();
  const expires=activateEnvoy(g,scene);
  prepareBoth(g,id);
  const {last,receipt}=win(id),k=read();
  assert.equal(k.expedition.envoyUntil,expires);assert.equal(k.dojo.envoyUntil,expires);
  assert.equal(k.expedition.target.envoyMask,'mask:zhangfei');
  assert.equal(receipt.maskResult,'won');assert.notEqual(receipt.mask.itemId,'mask:zhangfei');
  assert.deepEqual(receipt.envoyPrize,{maskResult:'won',mask:{itemId:'mask:zhangfei',name:'张飞面具'}});
  assert.equal(k.explored['sentry:'+id].envoy.misses,0);
  assert.equal(k.bag.filter(i=>i.memberOnly).length,1);
  assert.equal(k.bag.find(i=>i.memberOnly).name,'张飞面具');
  assert.equal(db.prepare('SELECT count(*) n FROM kunta_items WHERE account=? AND acquired_receipt_id=?').get(a,receipt.id).n,2);
  assert.ok(send(last).replayed);assert.deepEqual(read(),k);
  assert.equal(win(id).receipt.envoyPrize.maskResult,'complete');
  assert.equal(read().bag.filter(m=>m.itemId==='mask:zhangfei').length,1);
  assert.deepEqual(p.profile().inventory,before.inventory);
  assert.equal(p.profile().coins,before.coins);assert.equal(p.profile().outfit.hat,before.outfit.hat);
  const visible=store.getPublicKunta(a);
  for(const key of ['expedition','explored','envoyUntil','bag','dojo'])assert.equal(visible[key],undefined);
 }
});
test('张飞面具只认开战时的本人资格。未激活、体验失效、普通玩家和过期前未开战都不补抽',t=>{
 const g=game(t),{x,read,win,begin,send,p,store}=g;
 prepareBoth(g,2301);
 for(const bad of [{envoyUntil:x.now()+1000},{memberOnly:true},{envoyMask:'mask:zhangfei'},{envoyPrize:{}}])
  assert.throws(()=>send({...begin(),...bad}),{code:'KUNTA_FIELDS'});
 const first=win();assert.equal(first.receipt.envoyPrize,undefined);
 assert.equal(read().explored['sentry:2301'].envoy.misses,2);
 const second=x.player('另一名密使','4');
 activateEnvoy({store,a:second.account,p:second});
 assert.equal(win().receipt.envoyPrize,undefined);
 const until=activateEnvoy(g);assert.equal(send(first.last).kunta.expedition.receipt.envoyPrize,undefined);
 x.tick(until-x.now());assert.equal(read().dojo.envoyUntil,undefined);
 assert.equal(win().receipt.envoyPrize,undefined);assert.equal(read().expedition.envoyUntil,undefined);
 assert.equal(read().bag.some(i=>i.itemId==='mask:zhangfei'),false);
 assert.equal(read().explored['sentry:2301'].envoy.misses,2);
 assert.equal(p.profile().coins,3000);
});
test('有效期开战、中途到期、换装保留，逾期再战无额外机会。装备公开时隐藏实例号',t=>{
 const g=game(t),{x,read,begin,send,move,act,store,a,win}=g;
 const expires=activateEnvoy(g);prepareBoth(g,2301);
 x.tick(expires-x.now()-1);
 assert.equal(send(begin()).kunta.expedition.envoyUntil,expires);
 while(read().expedition.status==='active'){x.tick(420);send(move());}
 const k=read(),m=k.bag.find(i=>i.itemId==='mask:zhangfei');
 assert.equal(k.dojo.envoyUntil,undefined);assert.equal(k.expedition.receipt.envoyPrize.mask.name,m.name);
 const equipped=act('equip',{slot:'mask',instanceId:m.instanceId}).kunta;
 for(const key of ['strength','stamina','agility'])assert.equal(equipped[key],k[key]+m.bonuses[key]);
 const pub=store.getPublicKunta(a);assert.equal(pub.loadout.mask.name,m.name);assert.equal(pub.loadout.mask.instanceId,undefined);
 assert.equal(win().receipt.envoyPrize,undefined);assert.equal(read().expedition.combat.equipment.mask.name,m.name);
 assert.equal(act('unequip',{slot:'mask'}).kunta.loadout.mask,null);
});
test('密使额外面具未发成功，整个末回合及普通掉落均回滚。放弃、离场、超时不消耗机会',t=>{
 const g=game(t),{x,db,read,begin,send,move,p,act}=g;
 activateEnvoy(g);prepareBoth(g,2301);
 const log=read().explored;
 const first=send(begin()).kunta.expedition;
 act('leaveExpedition',{expeditionId:first.id});
 send(begin());p.visit('pyramid');assert.equal(read().expedition.status,'scope-left');
 p.visit('6');send(begin());x.tick(1200001);assert.equal(read().expedition.status,'expired');
 assert.deepEqual(read().explored,log);assert.equal(read().bag.length,2);
 send(begin());
 while(read().expedition.enemyHp>read().combat.attackDamage){x.tick(500);send(move());}
 x.tick(500);const last=move(),before=read();
 db.exec("CREATE TRIGGER stop_envoy BEFORE INSERT ON kunta_items WHEN NEW.item_id='mask:zhangfei' BEGIN SELECT raise(ABORT,'envoy rollback'); END");
 assert.throws(()=>send(last),/envoy rollback/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER stop_envoy');
 const result=send(last).kunta;
 assert.equal(result.expedition.receipt.envoyPrize.maskResult,'won');assert.equal(result.bag.length,4);
 assert.equal(send(last).replayed,true);assert.deepEqual(read(),result);
});
test('普通面具已经集齐仍可单独收集张飞，起始无保底的同一守卫最多需三次有效胜利',t=>{
 const g=game(t),{read,win}=g;
 for(let n=0;n<9&&read().bag.length<5;n++)win();
 assert.equal(read().bag.length,5);assert.equal(read().explored['sentry:2301'].envoy,undefined);
 activateEnvoy(g);
 for(let n=1;n<=3;n++){
  const {receipt:r}=win();
  assert.equal(r.maskResult,'complete');assert.equal(r.mask,undefined);
  if(r.envoyPrize.maskResult==='won')break;
  assert.equal(r.envoyPrize.maskResult,'miss');assert.equal(read().explored['sentry:2301'].envoy.misses,n);
 }
 assert.equal(read().bag.length,6);assert.equal(win().receipt.envoyPrize.maskResult,'complete');
});
