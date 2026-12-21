import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function fixture(t,opts={}){
 const g=sceneActivity(t,opts),{store,db,actors,tick,now}=g,a=g.player('东城赛车手','garage');
 const garage=body=>store.garageAction(a.account,body,a.context);
 const car=garage({action:'claimStarter'}).garage.cars[0].instanceId;
 garage({action:'buySupply',kind:'energy',quantity:8});
 const enter=scene=>{
  a.visit(scene);
  if(scene==='garage')actors.get(a.account).owner=a.account;
 };
 const track=()=>store.getGarage(a.account).garage;
 const start=(challenge=true)=>garage({instanceId:car,previousRaceId:track().race?.raceId??null,
   ...(challenge?{action:'startChallenge',opponent:'fanbupa'}:{action:'startRally'})}).race;
 const finish=r=>{tick(Math.max(0,r.readyAt-now()));return garage({action:'finishRace',raceId:r.raceId}).race;};
 const run=(n=1)=>{
  enter('garage');let last;
  for(let i=0;i<n;i++)last=finish(start());
  enter('4');return last;
 };
 const get=(p=a)=>store.getDreamMap(p.account,p.context);
 const read=()=>get().dreamMap;
 const form=(action,fields={})=>({action,...fields,ticket:read().ticket,requestId:randomUUID()});
 const act=body=>store.dreamMapAction(a.account,body,a.context);
 const sew=()=>act(form('sew',{replace:read().map?.id??null}));
 const seek=()=>act(form('seek',{mapId:read().map.id}));
 const open=(method='free')=>act(form('open',{method,mapId:read().map.id}));
 const quest=(step,choice)=>act(form('bean',{step,choice}));
 const rows=()=>['users','garage_state','dream_maps','dream_map_drops','dream_map_actions'].map(n=>db.prepare('SELECT * FROM '+n+' ORDER BY rowid').all());
 enter('4');
 return {...g,a,car,enter,track,garage,start,finish,run,get,read,form,act,sew,seek,open,quest,rows};
}

test('城东寻宝 · 只有实际完赛的挑战赛会掉碎片，未命中也有唯一结果，旧车库奖励照常结算',t=>{
 const {a,store,track,read,enter,start,finish,garage,db}=fixture(t);
 assert.equal(store.dropMapPiece,undefined);assert.equal(read().pieces,0);
 enter('garage');
 assert.equal(finish(start(false)).mapDrop,undefined);
 const first=start(),before=a.profile();
 assert.equal(first.mapDrop,undefined);
 assert.throws(()=>garage({action:'finishRace',raceId:first.raceId}),{code:'GARAGE_RACE_NOT_READY'});
 assert.equal(db.prepare('SELECT count(*) n FROM dream_map_drops').get().n,0);
 for(let n=1;n<=6;n++){
  const r=finish(n===1?first:start());
  assert.equal(r.mapDrop.attempt,n);assert.equal(r.mapDrop.amount,n===4?0:1);
  assert.equal(r.mapDrop.sourceId,r.raceId);assert.equal(r.mapDrop.source,'race');
  assert.equal(r.mapDrop.pieces,n-Math.floor(n/4));
  assert.deepEqual(track().race.mapDrop,r.mapDrop);
  assert.throws(()=>finish(r),{code:'GARAGE_RACE_FINISHED'});
 }
 assert.ok(a.profile().coins>before.coins);
 enter('4');assert.equal(read().pieces,5);assert.equal(read().attempts,6);
 const visitor=store.createUser({name:'赛车伙伴',passwordHash:'scrypt$fixture'});
 store.respondFriend(a.account,store.requestFriend(visitor.account,a.account).request.id,'accept');
 assert.equal(store.getGarage(visitor.account,a.account).garage.race.mapDrop,undefined);
 assert.equal(db.prepare('SELECT count(*) n FROM dream_map_drops').get().n,6);
});

test('城东寻宝 · 合图、找宝箱和确认三种宝箱，完成迷糊豆后只给一把金钥匙',t=>{
 const {a,store,run,read,form,act,sew,seek,open,quest}=fixture(t);
 const wallet=store.getBoxCrystals(a.account).boxCrystals;
 assert.throws(()=>sew(),{code:'DREAM_MAP_PIECES'});
 assert.throws(()=>quest(2,'bridge'),{code:'DREAM_MAP_STEP'});
 const wrong=quest(0,'carrot');assert.equal(wrong.receipt.correct,false);assert.equal(read().beanStep,0);
 for(const [index,choice] of ['paw','moon','bridge'].entries()){
  const cmd=form('bean',{choice,step:index}),result=act(cmd);
  assert.equal(result.receipt.key,index===2?1:0);
  assert.equal(read().beanStep,index+1);assert.equal(act(cmd).replayed,true);
  assert.equal(read().keys,index===2?1:0);
 }
 assert.throws(()=>quest(2,'bridge'),{code:'DREAM_MAP_STEP'});
 let old;
 for(const [tier,num,coins,method] of [['bronze',6,30,'free'],['silver',7,60,'free'],['gold',6,120,'key']]){
  run(num);assert.equal(read().pieces,5);
  const before=a.profile().coins,r=sew();
  assert.equal(r.dreamMap.map.tier,tier);assert.equal(read().pieces,0);
  assert.throws(()=>open(method),{code:'DREAM_MAP_HIDDEN'});
  seek();assert.equal(read().map.found,true);assert.throws(()=>seek(),{code:'DREAM_MAP_FOUND'});
  assert.throws(()=>open(method==='free'?'key':'free'),{code:'DREAM_MAP_METHOD'});
  const cmd=form('open',{mapId:read().map.id,method});
  if(old)assert.throws(()=>act({...cmd,mapId:old.mapId}),{code:'DREAM_MAP_MAP'});
  const result=act(cmd);old=cmd;
  assert.equal(result.profile.coins,before+coins);assert.equal(result.receipt.coins,coins);
  assert.equal(read().map,null);assert.equal(read().keys,tier==='gold'?0:1);
  assert.deepEqual(act(cmd).receipt,result.receipt);assert.equal(a.profile().coins,before+coins);
  assert.equal(read().lastOpen.mapId,cmd.mapId);
 }
 assert.deepEqual(store.getBoxCrystals(a.account).boxCrystals,wallet);
});

test('城东寻宝 · 无钥匙不消耗金箱，换图必须指明原图，交五张后旧 GO 和开箱请求失效',t=>{
 const {run,sew,seek,read,form,act,open,a}=fixture(t);
 run(19);sew();sew();sew();seek();
 const gold=read().map;assert.equal(gold.tier,'gold');assert.equal(read().keys,0);
 assert.throws(()=>open('key'),{code:'DREAM_MAP_KEY'});
 assert.throws(()=>sew(),{code:'DREAM_MAP_PIECES'});
 run(7);
 const before=a.profile().coins,cmd=form('open',{mapId:gold.id,method:'key'});
 assert.throws(()=>act(form('sew',{replace:null})),{code:'DREAM_MAP_REPLACE'});
 const result=sew();assert.equal(read().map.tier,'bronze');assert.equal(result.receipt.replace,gold.id);
 assert.throws(()=>act(cmd),{code:'DREAM_MAP_STALE'});
 assert.throws(()=>act(form('seek',{mapId:gold.id})),{code:'DREAM_MAP_MAP'});
 assert.equal(a.profile().coins,before);assert.equal(read().pieces,0);
});

test('城东寻宝 · 查询、开箱只接受同一盒号和实时场景。重复请求重开后仍查原单',async t=>{
 const g=fixture(t),{a,actors,run,read,get,form,act,rows,filename,now,store}=g;
 const request=await activityApi(t,g),send=body=>request(a,'dream-map/action',body);
 run(6);const cmd=form('sew',{replace:null}),ok=rows();
 const live=actors.get(a.account);
 for(const patch of [{server:2},{scene:'1'},{owner:'123'},{sessionId:'other'},{teamId:3}]){
  actors.set(a.account,{...live,...patch});assert.throws(()=>get(),{code:'DREAM_MAP_ROOM'});
  assert.equal((await send(cmd)).code,'DREAM_MAP_ROOM');
 }
 actors.set(a.account,live);
 assert.equal((await request(null,'dream-map')).status,401);
 assert.equal((await request(a,'dream-map?owner=1')).status,400);
 assert.equal((await request(a,'dream-map/action',cmd,'https://invalid.local')).status,403);
 for(const patch of [{action:'drop'},{pieces:8},{coins:100},{tier:'gold'},{account:a.account},{replace:1}]){
  assert.equal((await send({...cmd,...patch})).status,400);
 }
 assert.deepEqual(rows(),ok);
 const b=g.player('另一位车手','4');
 assert.equal((await request(b,'dream-map/action',cmd)).code,'DREAM_MAP_STALE');
 for(const next of [cmd,()=>form('seek',{mapId:read().map.id}),()=>form('open',{mapId:read().map.id,method:'free'})]){
  const body=typeof next==='function'?next():next;
  const all=await Promise.all([send(body),send(body),send(body)]);
  assert.ok(all.every(r=>r.status===200));assert.equal(all.filter(r=>r.replayed).length,2);
  assert.throws(()=>act({...body,ticket:'a'.repeat(32)}),{code:'DREAM_MAP_CONFLICT'});
  assert.throws(()=>act({...body,requestId:randomUUID()}),{code:'DREAM_MAP_STALE'});
 }
 const latest=read(),coins=a.profile().coins;store.close();
 const again=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const r=again.dreamMapAction(a.account,cmd,a.context);assert.equal(r.replayed,true);
  assert.equal(r.receipt.mapId,latest.lastOpen.mapId);assert.deepEqual(r.dreamMap,latest);
  assert.equal(r.profile.coins,coins);
 }finally{again.close();}
});

test('城东寻宝 · 掉落、开箱或写收据失败不能留下半场成绩、少掉碎片或多给盒币',t=>{
 const {db,a,rows,enter,start,finish,run,read,act,form,sew,seek,track}=fixture(t);
 function fails(table,fn){
  const before=rows();
  db.exec("CREATE TRIGGER fail_save BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.throws(fn,/rollback/);db.exec('DROP TRIGGER fail_save');
  assert.deepEqual(rows(),before);
 }
 enter('garage');const race=start();
 for(const table of ['dream_map_drops','dream_maps'])fails(table,()=>finish(race));
 assert.equal(track().race.status,'active');finish(race);run(5);
 fails('dream_map_actions',sew);assert.equal(read().pieces,5);sew();seek();
 const cmd=form('open',{method:'free',mapId:read().map.id}),before=a.profile().coins;
 for(const table of ['dream_map_actions','dream_maps'])fails(table,()=>act(cmd));
 assert.equal(act(cmd).profile.coins,before+30);
});

import counter from './helpers/scene-counter.cjs';
test('羊皮卷 · 谜题答错可重选，取消不合成，断网重查同一收据，实际开箱后才更新盒币',async t=>{
 const {a,run,get,act,read}=fixture(t);run(6);
 const ui=counter('dream-map','4','',{},a.profile());
 const press=name=>{const b=ui.btn(name);assert.ok(b,name);b.click();};
 const cmd=()=>structuredClone(ui.requests.at(-1).body);
 const respond=async()=>ui.reply(act(cmd()));
 assert.equal(ui.requests[0].url,'/api/dream-map');await ui.reply(get());
 press('迷糊豆任务');press('星星糖');await respond();
 assert.match(ui.byId('hint').textContent,/再看看/);
 for(const label of ['三趾爪印','月牙','石拱桥']){press(label);await respond();}
 assert.equal(read().keys,1);
 press('合成藏宝图');press('再想想');assert.equal(read().pieces,5);
 press('合成藏宝图');press('确定');const pending=cmd();
 act(pending);ui.pending.shift().reject(Error('网络断开'));
 await new Promise(done=>setImmediate(done));
 press('核对收据');assert.deepEqual(cmd(),pending);await respond();assert.equal(read().pieces,0);
 press('GO');await respond();
 press('免费开箱');press('再想想');assert.equal(ui.adopted.length,0);
 press('免费开箱');press('确定');const body=cmd(),result=act(body);
 await ui.reply({...result,receipt:{...result.receipt,coins:600}});
 assert.match(ui.byId('hint').textContent,/收据没有核对上/);assert.equal(ui.adopted.length,0);
 press('核对收据');assert.deepEqual(cmd(),body);await respond();
 assert.equal(ui.adopted.length,0);assert.match(ui.byId('hint').textContent,/原收据.*30/);
 press('去小车挑战赛');assert.equal(ui.messages[0].rule,'dreamMap');
 assert.equal(ui.messages[0].destination,'race');assert.equal(ui.messages[0].target.account,a.account);
});

test('羊皮卷 · 正常开箱只接纳本人实际加币后的资料，跨场景的回包不能改动背包',async t=>{
 const {a,run,get,act,sew,seek}=fixture(t);run(6);sew();seek();
 const ui=counter('dream-map','4','',{},a.profile()),late=counter('dream-map','4','',{},a.profile());
 const initial=get();
 for(const panel of [ui,late]){
  await panel.reply(initial);panel.btn('免费开箱').click();panel.btn('确定').click();panel.btn('确定')?.click();
  assert.equal(panel.requests.length,2);
 }
 const r=act(structuredClone(ui.requests[1].body));await ui.reply(r);
 assert.equal(ui.adopted.length,1);assert.equal(ui.owner.coins,r.receipt.after);
 late.owner.scene='1';late.events['box:scenechanged']();
 await late.reply({...r,receipt:{...r.receipt,requestId:late.requests[1].body.requestId}});
 assert.equal(late.adopted.length,0);
});

test('城东寻宝 · 车库退出、过期场次、钱包上限和维护暂停都能留住未消耗的东西',t=>{
 let paused=false;
 const {db,read,rows,open,a,tick,run,enter,start,finish,sew,seek,store}=fixture(t,{isDeploymentDraining:()=>paused});
 enter('garage');
 const r=start();tick(r.expiresAt-r.startedAt);
 assert.throws(()=>finish(r));
 assert.equal(db.prepare('SELECT count(*) n FROM dream_map_drops').get().n,0);
 store.getGarage(a.account);run(6);sew();seek();
 const before=rows();paused=true;assert.throws(()=>open(),{code:'DREAM_MAP_PAUSE'});
 assert.deepEqual(rows(),before);paused=false;
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',1000000000) WHERE account=?").run(a.account);
 assert.throws(()=>open(),{code:'DREAM_MAP_FULL'});assert.ok(read().map.found);
});

test('羊皮卷 · 去道场只带路，不能发起对战或提交掉落',async t=>{
 const {a,get}=fixture(t),ui=counter('dream-map','4','',{},a.profile());
 await ui.reply(get());ui.btn('去道场挑战').click();
 assert.equal(ui.requests.length,1);assert.equal(ui.messages[0].rule,'dreamMap');
 assert.equal(ui.messages[0].destination,'endurance');assert.equal(ui.messages[0].target.account,a.account);
});

function gold(t){
 const g=fixture(t),{a,db,run,get,store,form,quest,open,seek,sew}=g;
 const balance=()=>store.getBoxCrystals(a.account).boxCrystals;
 const exchange=quantity=>store.exchangeBoxCrystals(a.account,{requestId:randomUUID(),coinsPerCrystal:1000,quantity});
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',100500) WHERE account=?").run(a.account);
 const quote=()=>{
  const {dreamMap:{map,goldPrice}}=get(),w=balance();
  return form('unlock',{mapId:map.id,currency:'crystals',price:goldPrice,expectedBalance:w.balance,walletRevision:w.revision,confirmed:true});
 };
 const first=()=>{run(19);sew();sew();sew();seek();};
 const key=()=>{quest(0,'paw');quest(1,'moon');quest(2,'bridge');};
 const second=()=>{key();first();open('key');run(20);sew();sew();sew();seek();};
 const snapshot=()=>[g.rows(),balance(),...['box_crystal_wallets','box_crystal_shop_receipts','mall_point_awards']
   .map(n=>db.prepare('SELECT * FROM '+n+' ORDER BY rowid').all())];
 return {...g,balance,exchange,quote,first,key,second,snapshot};
}

test('金箱 · 先用任务钥匙，普通箱、未寻宝和钥匙未用完都不收取盒晶',t=>{
 const {act,first,key,get,open,snapshot,quote,exchange,run,sew,seek,balance}=gold(t);
 exchange(80);first();
 assert.equal(get().boxCrystals,undefined);
 const locked=snapshot();
 assert.throws(()=>act(quote()),{code:'DREAM_MAP_LOCK'});assert.deepEqual(snapshot(),locked);
 key();assert.equal(get().dreamMap.keys,1);
 assert.throws(()=>act(quote()),{code:'DREAM_MAP_LOCK'});
 open('key');run(7);sew();
 assert.throws(()=>act(quote()),{code:'DREAM_MAP_HIDDEN'});
 seek();assert.throws(()=>act(quote()),{code:'DREAM_MAP_LOCK'});open();
 assert.equal(balance().balance,80);
});

test('金箱 · 校验报价和余额版本，余额不足可换图，旧金箱的确认无法沿用',t=>{
 const {a,act,balance,second,read,exchange,quote,open,snapshot,sew,run}=gold(t);
 second();
 const cmd=quote(),before=snapshot();
 assert.throws(()=>open('key'),{code:'DREAM_MAP_KEY'});
 assert.throws(()=>act(cmd),{code:'BOX_CRYSTAL_INSUFFICIENT'});
 for(const change of [{price:78},{price:'79'},{currency:'coins'},{confirmed:false},{confirmed:1},
  {requestId:'wrongrequestname'},{walletRevision:-1},{expectedBalance:1.2},{coins:900},{account:a.account}]){
  assert.throws(()=>act({...cmd,...change}),e=>e.status===400);
 }
 assert.deepEqual(snapshot(),before);
 exchange(78);
 assert.throws(()=>act(cmd),{code:'DREAM_MAP_WALLET'});
 assert.throws(()=>act(quote()),{code:'BOX_CRYSTAL_INSUFFICIENT'});
 assert.throws(()=>act({...quote(),expectedBalance:79}),{code:'DREAM_MAP_WALLET'});
 const old=quote();run(7);sew();
 assert.throws(()=>act(old),{code:'DREAM_MAP_STALE'});
 assert.equal(read().map.tier,'bronze');assert.equal(balance().balance,78);
});

test('金箱 · 79 盒晶与 120 盒币一并入账，并发和重开不重复扣费，旧单不覆盖最新余额',async t=>{
 const g=gold(t),{db,a,get,store,act,exchange,second,snapshot,balance,quote,filename,now,actors}=g;
 second();const exchangeId=exchange(80).receipt.requestId;
 assert.deepEqual(get().boxCrystals,balance());
 const coins=a.profile().coins,cmd=quote(),pending=snapshot();
 assert.throws(()=>act({...cmd,requestId:exchangeId}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 for(const table of ['box_crystal_shop_receipts','dream_maps','dream_map_actions']){
  db.exec("CREATE TRIGGER stop_payment BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'no space'); END");
  assert.throws(()=>act(cmd),/no space/);db.exec('DROP TRIGGER stop_payment');
  assert.deepEqual(snapshot(),pending);
 }
 const request=await activityApi(t,g),send=()=>request(a,'dream-map/action',cmd);
 const all=await Promise.all([send(),send(),send()]);
 assert.ok(all.every(r=>r.status===200));assert.equal(all.filter(r=>r.replayed).length,2);
 const {receipt:r}=all[0];
 assert.ok(all.every(data=>data.receipt.payment.id===r.payment.id));
 assert.equal(r.method,'crystals');assert.equal(r.keySpent,0);assert.equal(r.coins,120);
 assert.equal(r.payment.requestId,cmd.requestId);assert.equal(r.payment.itemId,'dream-map:'+cmd.mapId);
 assert.equal(r.payment.crystalsSpent,79);assert.equal(r.payment.balanceBefore,80);assert.equal(r.payment.balanceAfter,1);
 assert.equal(get().dreamMap.map,null);assert.equal(a.profile().coins,coins+120);
 assert.equal(balance().balance,1);assert.equal(balance().mallPoints,0);
 assert.throws(()=>act({...cmd,requestId:randomUUID()}),{code:'DREAM_MAP_STALE'});
 assert.throws(()=>act({...cmd,walletRevision:2}),{code:'DREAM_MAP_CONFLICT'});
 exchange(1);const latest=balance();store.close();
 const again=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const replay=again.dreamMapAction(a.account,cmd,a.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,r);assert.deepEqual(replay.boxCrystals,latest);
  assert.equal(replay.boxCrystals.balance,2);assert.equal(replay.profile.coins,coins+120-1000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM box_crystal_shop_receipts').get().n,1);
 }finally{again.close();}
});

test('金箱 · 余额不足灰显，默认选中再想想，错误收据不动背包和钱包，重试只认原单',async t=>{
 const {a,get,second,exchange,act,balance}=gold(t);
 second();
 const guest=counter('dream-map','4','',{},a.profile());
 await guest.reply(get());assert.equal(guest.btn('79 盒晶开箱').disabled,true);
 guest.btn('79 盒晶开箱').click();assert.equal(guest.requests.length,1);
 exchange(80);
 const accepted=[],scope={account:a.account},BoxCrystals={capture:()=>scope,accept:(data,key)=>{accepted.push({data,key});return true;}};
 const ui=counter('dream-map','4','',{BoxCrystals},a.profile());
 await ui.reply(get());
 const click=label=>ui.btn(label).click();
 click('79 盒晶开箱');assert.ok(ui.btn('再想想').focused);
 assert.match(ui.byId('hint').textContent,/79,000 盒币/);
 const cancel=ui.btn('再想想'),old=ui.btn('确认扣 79 盒晶');
 cancel.click();old.click();assert.equal(ui.requests.length,1);
 click('79 盒晶开箱');const yes=ui.btn('确认扣 79 盒晶');yes.click();yes.click();
 assert.equal(ui.requests.length,2);const cmd=structuredClone(ui.requests.at(-1).body);
 assert.equal(cmd.confirmed,true);assert.equal(cmd.expectedBalance,80);
 const result=act(cmd),r=result.receipt;
 for(const change of [{payment:null},{keySpent:1},{coins:1000},{payment:{...r.payment,crystalsSpent:78}},
  {payment:{...r.payment,balanceAfter:0}},{payment:{...r.payment,requestId:randomUUID()}},
  {payment:{...r.payment,itemId:'dream-map:'+randomUUID()}}]){
  await ui.reply({...result,receipt:{...r,...change}});
  assert.equal(accepted.length,0);assert.equal(ui.adopted.length,0);
  assert.match(ui.byId('hint').textContent,/收据没有核对上/);
  click('核对收据');assert.deepEqual(structuredClone(ui.requests.at(-1).body),cmd);
 }
 exchange(1);
 await ui.reply(act(cmd));assert.match(ui.byId('hint').textContent,/原收据.*盒晶 −79.*盒币 \+120/);
 assert.equal(accepted.length,1);assert.equal(accepted[0].key,scope);assert.deepEqual(accepted[0].data.boxCrystals,balance());
 assert.equal(accepted[0].data.boxCrystals.balance,2);
});

test('金箱 · 兼容无 randomUUID 的浏览器，关页后不再把结果推给别的场景',async t=>{
 const {a,get,second,exchange,act,balance}=gold(t);
 second();exchange(79);
 const accepted=[],extra={crypto:{getRandomValues:values=>values.fill(105)},BoxCrystals:{capture:()=>({}),accept:()=>accepted.push(1)}};
 const ui=counter('dream-map','4','',extra,a.profile());
 await ui.reply(get());ui.btn('79 盒晶开箱').click();ui.btn('确认扣 79 盒晶').click();
 const cmd=structuredClone(ui.requests.at(-1).body);assert.equal(cmd.requestId.length,32);
 const result=act(cmd);assert.equal(result.receipt.payment.requestId.replaceAll('-',''),cmd.requestId);
 ui.owner.scene='1';ui.events['box:scenechanged']();await ui.reply(result);
 assert.equal(accepted.length,0);assert.equal(ui.adopted.length,0);assert.equal(balance().balance,0);
});
