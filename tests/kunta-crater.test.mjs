import counter from './helpers/scene-counter.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

function island(t,options){
 const x=sceneActivity(t,options),{store}=x;
 x.tick(Date.parse('2012-11-03T04:00:00Z')-x.now());
 const p=x.player('地瓜小队','midao'),a=p.account;
 const send=(body,context=p.context)=>store.kuntaAction(a,body,context);
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 send({action:'enroll',requestId:randomUUID(),expectedRevision:0});
 p.visit('gravelDesert');
 const k=()=>store.getKunta(a).kunta;
 const start=(id=2401)=>({action:'startExpedition',requestId:randomUUID(),areaId:id,gate:0,depth:0,expectedRevision:k().revision});
 const turn=(b,move='attack')=>({action:'expeditionTurn',requestId:randomUUID(),expeditionId:b.id,turn:b.turn,move});
 const leave=b=>send({action:'leaveExpedition',requestId:randomUUID(),expeditionId:b.id});
 function win(id){
  let b=send(start(id)).kunta.expedition,body;
  while(b.status==='active'){
   x.tick(401);body=turn(b);b=send(body).kunta.expedition;
  }
  assert.equal(b.status,'won');return {r:b.receipt,body};
 }
 return {...x,p,a,k,send,start,turn,leave,win};
}

test('救岛 · 两地两次首胜，五战收集 25 颗，重发战斗不重记，个人卡不带材料',t=>{
 const {p,a,k,win,send,store}=island(t);
 assert.deepEqual(expeditionCatalog().areas.flatMap(r=>r.stages).filter(s=>s.stones).map(s=>[s.scene,s.stones]),
  [['gravelDesert',5],['illusionSwamp',5]]);
 assert.equal(k().craterStones,0);
 const profile=store.getProfile(a),bag=k().bag;
 for(let i=0;i<5;i++){
  if(i===3)p.visit('illusionSwamp',20);
  const {r,body}=win(i<3?2401:2402),snapshot=k();
  assert.equal(r.first,i===0||i===3);
  assert.equal(r.xpAdded,r.first?10:0);
  assert.deepEqual(r.stones,{quantity:5,before:i*5,after:(i+1)*5});
  assert.equal(r.itemId,null);assert.equal(r.bossPrize,undefined);
  assert.equal(send(body).replayed,true);assert.deepEqual(k(),snapshot);
  assert.equal(k().craterStones,r.stones.after);
 }
 assert.equal(k().totalXp,20);assert.equal(k().dojo.energy,75);
 assert.equal(k().secretOrders,0);assert.deepEqual(k().bag,bag);
 assert.equal(store.getProfile(a).coins,profile.coins);
 assert.equal('craterStones' in store.getPublicKunta(a),false);
 assert.deepEqual(Object.keys(k().explored),['sentry:2401','sentry:2402']);
});

test('救岛 · 普通小怪不掉石，拒绝客户端指定掉落、错场景、离线、跨站或访客场景',t=>{
 const {actors,p,a,k,send,start,turn,leave,win}=island(t);
 const before=k(),live=actors.get(a);
 assert.throws(()=>send({...start(),stones:25}));
 assert.throws(()=>send(start(2402)),{code:'EXPEDITION_SCENE'});
 assert.throws(()=>send(start(),{}),{code:'EXPEDITION_PRESENCE'});
 for(const bad of [{server:2},{scene:'illusionSwamp'},{owner:a},{teamId:'team'}]){
  actors.set(a,{...live,...bad});
  assert.throws(()=>send(start()),{code:'EXPEDITION_PRESENCE'});
 }
 actors.set(a,live);assert.deepEqual(k(),before);
 const b=send(start()).kunta.expedition;
 actors.delete(a);
 assert.throws(()=>send(turn(b)),{code:'EXPEDITION_PRESENCE'});
 assert.equal(k().expedition.turn,0);
 actors.set(a,live);leave(b);
 assert.equal(k().expedition.status,'abandoned');
 assert.equal(k().craterStones,0);assert.equal(k().totalXp,0);
 assert.equal(win(1176).r.stones,undefined);assert.equal(k().craterStones,0);
});

test('救岛 · 已开战后到期、换站或走离场景都不会掉石',t=>{
 for(const why of ['time','server','leave']){
  const {p,k,start,send,tick,turn}=island(t);
  const b=send(start()).kunta.expedition;
  send(turn(b));
  if(why==='time')tick(1200000);
  else if(why==='server')p.visit('gravelDesert',2);
  else p.visit('illusionSwamp');
  assert.equal(k().expedition.status,why==='time'?'expired':'scope-left');
  assert.equal(k().craterStones,0);assert.equal(k().totalXp,0);
  assert.equal(k().expedition.receipt.stones,undefined);
 }
});

test('救岛 · 最后一击写战报失败时，战况、石头和经验同时回滚，同一请求可重试',t=>{
 const {send,start,turn,k,tick,db}=island(t);
 let b=send(start()).kunta.expedition;
 while(b.enemyHp>b.combat.attackDamage){tick(401);b=send(turn(b)).kunta.expedition;}
 tick(401);const last=turn(b),before=k();
 db.exec("CREATE TRIGGER deny_stones BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'save interrupted'); END");
 assert.throws(()=>send(last),/save interrupted/);assert.deepEqual(k(),before);
 db.exec('DROP TRIGGER deny_stones');
 assert.deepEqual(send(last).kunta.expedition.receipt.stones,{before:0,quantity:5,after:5});
 assert.equal(send(last).replayed,true);
 assert.equal(k().craterStones,5);assert.equal(k().totalXp,10);
});

function relief(t,options){
 const x=island(t,options),{store,p,a}=x;
 const read=()=>store.getCraterRescue(a,p.context);
 const body=action=>({action,ticket:read().rescue.ticket,requestId:randomUUID()});
 const act=b=>store.craterRescueAction(a,b,p.context);
 const collect=(n=5)=>{for(let i=0;i<n;i++)x.win(2401);};
 return {...x,read,act,body,collect};
}

test('地瓜救岛 · 已打的沙漠和沼泽战报在交石后仍保留，收满两份分开抽取，赠品能在道场使用',t=>{
 const {p,act,body,collect,k,read,win,send}=relief(t);
 collect(4);
 assert.throws(()=>act(body('donate')),{code:'CRATER_STONES'});
 assert.throws(()=>act(body('draw')),{code:'CRATER_CHANCE'});
 collect(2);assert.equal(k().craterStones,30);
 const first=body('donate'),old=k().expedition.receipt;
 assert.deepEqual(act(first).receipt.after,{stones:5,donated:25,chances:1,draws:0});
 assert.deepEqual(k().expedition.receipt,old);assert.equal(k().craterDonated,25);
 assert.equal(act(first).replayed,true);
 p.visit('illusionSwamp');assert.deepEqual(win(2402).r.stones,{before:5,after:10,quantity:5,donated:25});
 p.visit('gravelDesert');collect(3);act(body('donate'));
 assert.equal(read().rescue.chances,2);
 const {profile:base}=read(),r=body('draw'),one=act(r);
 assert.equal(one.rescue.chances,1);assert.equal(one.rescue.draws,1);
 const {itemId,name,energy}=one.receipt.gift;
 assert.ok(one.rescue.gifts.some(g=>g.itemId===itemId&&g.name===name&&g.energy===energy));
 assert.deepEqual(one.profile.inventory.items,[...base.inventory.items,[name,itemId,3]]);
 assert.equal(act(first).replayed,true);
 assert.equal(act(r).replayed,true);assert.equal(act(r).rescue.chances,1);
 const two=act(body('draw'));
 assert.equal(two.rescue.chances,0);assert.equal(two.rescue.draws,2);
 assert.equal(two.rescue.last.itemId,two.receipt.gift.itemId);
 assert.equal(two.profile.coins,base.coins);assert.equal(two.profile.inventory.items.length,base.inventory.items.length+2);
 assert.throws(()=>act(body('draw')),{code:'CRATER_CHANCE'});
 assert.deepEqual(act(r).rescue,two.rescue);
 p.visit('meditationRoom');
 const before=k().dojo.energy;
 send({action:'useTonic',requestId:randomUUID(),itemId,expectedRevision:k().revision});
 assert.equal(k().dojo.energy,before+energy);assert.equal(read().profile.inventory.items.length,base.inventory.items.length+1);
 assert.equal(read().rescue.last.number,2);
});

test('地瓜救岛 · HTTP 并行交石和抽奖只入账一次，不接受指定奖品、外站、旧页、异人或失联操作',async t=>{
 const x=relief(t),{p,actors,a,body,read,collect,player}=x,call=await activityApi(t,x);
 const post=(b,who=p)=>call(who,'crater-rescue/action',b);
 collect();const before=await call(p,'crater-rescue');assert.equal(before.status,200);
 const original=body('donate'),another=player('海边来客','gravelDesert');
 assert.equal((await post({...original,stones:25})).status,400);
 assert.equal((await post(original,another)).code,'CRATER_ENROLL');
 p.visit('beach',2);assert.equal((await post(original)).code,'CRATER_STALE');
 const donate=body('donate'),results=await Promise.all([post(donate),post(donate)]);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
 assert.equal((await post({...donate,action:'draw'})).code,'CRATER_CONFLICT');
 assert.equal((await post({...donate,requestId:randomUUID()})).code,'CRATER_STALE');
 const draw=body('draw');
 assert.equal((await post({...draw,itemId:'60040005'})).status,400);
 const awards=await Promise.all([post(draw),post(draw)]);
 assert.deepEqual(awards.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(awards[0].receipt,awards[1].receipt);
 assert.equal(awards[0].kuntaUpdated,undefined);
 assert.equal(read().profile.inventory.items.length,before.profile.inventory.items.length+1);
 const live=actors.get(a);
 for(const patch of [{server:1},{scene:'1'},{owner:'visitor'},{teamId:'another'}]){
  actors.set(a,{...live,...patch});assert.equal((await post(draw)).code,'CRATER_ROOM');
 }
 actors.delete(a);assert.equal((await call(p,'crater-rescue')).code,'CRATER_ROOM');
});

test('地瓜救岛 · 背包满、忙碌和维护时保留机会，写入失败连同奖品一起回滚',t=>{
 let paused=false;
 const {a,act,body,read,collect,send,start,leave,k,db}=relief(t,{isDeploymentDraining:()=>paused});
 collect();const b=send(start()).kunta.expedition;
 assert.throws(()=>act(body('donate')),{code:'KUNTA_BUSY'});leave(b);
 const donate=body('donate');paused=true;
 assert.throws(()=>act(donate),{code:'CRATER_PAUSE'});paused=false;
 assert.equal(k().craterStones,25);act(donate);
 const draw=body('draw'),before=read();
 function put(rows){db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?").run(JSON.stringify(rows),a);}
 put(Array.from({length:10000},()=>['露水酸奶','60040004',3]));
 assert.throws(()=>act(draw),{code:'CRATER_FULL'});assert.equal(read().rescue.chances,1);
 put(before.profile.inventory.items);
 db.exec("CREATE TRIGGER stop_draw BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'crater stopped'); END");
 assert.throws(()=>act(draw),/crater stopped/);
 assert.deepEqual(read(),before);db.exec('DROP TRIGGER stop_draw');
 assert.equal(act(draw).rescue.chances,0);assert.equal(act(draw).replayed,true);
});

test('救岛界面 · 先确认再交石，丢失回执用同一请求取回，抽奖进背包，旧按钮和旧站台不再提交',async t=>{
 const x=relief(t),{p,collect,read}=x,call=await activityApi(t,x);
 collect();
 const ui=counter('crater-rescue','gravelDesert','',{},p.profile());
 await ui.reply(await call(p,'crater-rescue'));
 assert.equal(ui.btn('抽奖 1 次').disabled,true);
 const old=ui.btn('贡献 25 颗');old.click();ui.btn('再想想').click();old.click();
 assert.equal(ui.requests.length,1);ui.btn('贡献 25 颗').click();
 const pay=ui.btn('确定');pay.click();pay.click();
 assert.equal(ui.requests.length,2);
 const req=ui.requests.at(-1).body;
 assert.equal((await call(p,'crater-rescue/action',req)).status,200);
 ui.pending.shift().reject(Error('网络中断'));await new Promise(resolve=>setImmediate(resolve));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
 await ui.reply(await call(p,'crater-rescue/action',req));
 assert.equal(ui.adopted.length,0);assert.equal(ui.btn('贡献 25 颗').disabled,true);
 assert.equal(read().rescue.chances,1);assert.match(ui.byId('hint').textContent,/原交石收据/);
 ui.btn('抽奖 1 次').click();ui.btn('确定').click();
 const gift=ui.requests.at(-1).body;
 assert.deepEqual(Object.keys(gift).sort(),['action','requestId','ticket']);
 const result=await call(p,'crater-rescue/action',gift);
 await ui.reply(result);
 assert.match(ui.byId('hint').textContent,/抽到了/);assert.equal(ui.adopted.length,1);
 assert.equal(ui.btn('抽奖 1 次').disabled,true);
 const stale=ui.btn('刷新');ui.btn('道场行囊').click();stale.click();
 assert.equal(ui.messages[0].destination,'pack');assert.equal(ui.messages[0].target.scene,'gravelDesert');
 assert.equal(ui.requests.length,4);
});

test('救岛界面 · 未核对的数量、入包、前后收据与最近奖品不展示成功',async t=>{
 const {collect,p,read,body,act}=relief(t);collect();act(body('donate'));
 const before=read(),draw=body('draw'),result=act(draw);
 for(const tweak of [
  v=>v.rescue.last.number++,v=>v.receipt.gift.held++,v=>v.receipt.after.stones++,
  v=>v.receipt.before.donated=0,v=>v.rescue.chances++,v=>v.rescue.gifts.reverse(),
  v=>v.profile.inventory.items=[],v=>v.profile.inventory.items.at(-1)[2]=1,v=>v.receipt.gift.energy++,v=>v.receipt.server++
 ]){
  const ui=counter('crater-rescue','gravelDesert','',{},structuredClone(before.profile));
  await ui.reply(structuredClone(before));ui.btn('抽奖 1 次').click();ui.btn('确定').click();
  const bad=structuredClone(result);bad.receipt.requestId=ui.requests.at(-1).body.requestId;
  tweak(bad);await ui.reply(bad);
  assert.equal(ui.adopted.length,0);assert.match(ui.byId('hint').textContent,/收据没有核对/);
 }
});
