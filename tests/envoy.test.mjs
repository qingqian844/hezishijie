import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

function gifts(t,options={}){
  const g=sceneActivity(t,options),{store,player,db}=g;
  const a=player('木棉','4'),b=player('荷叶','4');
  const read=(p=a)=>store.getEnvoy(p.account,p.context);
  const claim=(p=a)=>{
    p.visit('4');
    const {trial:{day,slot,ticket}}=store.getDreamTrial(p.account,p.context);
    return store.dreamTrialAction(p.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  };
  const order=(p=a)=>{
    const {envoy:{week,ticket}}=read(p);
    return {action:'wage',week,ticket,requestId:randomUUID(),confirmed:true};
  };
  const take=(body=order(),p=a)=>store.envoyAction(p.account,body,p.context);
  const count=()=>db.prepare('SELECT count(*) n FROM envoy_wages').get().n;
  return {...g,a,b,read,claim,order,take,count};
}

test('密使周薪 · 不领取体验不会生效，跨周前后各领一次，旧单只返回原凭据',t=>{
  const g=gifts(t),{a,b,now,tick,read,claim,order,take,count}=g;
  const ordinary=order(),monday=Date.parse('2026-12-13T16:00:00Z');
  assert.equal(read().envoy.resetAt,monday);assert.equal(read().envoy.amount,5000);
  assert.throws(()=>take(ordinary),{code:'ENVOY_EXPIRED'});
  tick(monday-now()-1);claim();
  assert.throws(()=>take(ordinary),{code:'ENVOY_CHANGED'});
  const cmd=order(),stale=order(),initial=a.profile(),first=take(cmd);
  assert.equal(first.replayed,false);assert.equal(first.receipt.before,initial.coins);
  assert.equal(first.receipt.after,initial.coins+5000);assert.equal(first.profile.revision,initial.revision+1);
  assert.equal(first.profile.bankCoins,initial.bankCoins);assert.equal(b.profile().coins,initial.coins);
  assert.equal(first.envoy.available,false);assert.deepEqual(read().envoy.wage,first.receipt);
  assert.throws(()=>take(stale),{code:'ENVOY_TAKEN'});
  tick(1);assert.equal(read().envoy.week,monday);assert.equal(read().envoy.available,true);
  assert.throws(()=>take(stale),{code:'ENVOY_WEEK'});
  assert.throws(()=>take({...order(),requestId:cmd.requestId}),{code:'ENVOY_CONFLICT'});
  const second=take();assert.equal(second.profile.coins,initial.coins+10000);
  const rep=take(cmd);assert.equal(rep.replayed,true);assert.deepEqual(rep.receipt,first.receipt);
  assert.deepEqual(rep.envoy.wage,second.receipt);assert.deepEqual(rep.profile,second.profile);
  claim();assert.throws(()=>take(),{code:'ENVOY_TAKEN'});
  tick(read().envoy.expiresAt-now());assert.equal(read().envoy.expiresAt,null);
  assert.equal(take(cmd).replayed,true);assert.equal(count(),2);
  tick(7*86400000);assert.equal(read().envoy.wage,null);
  assert.throws(()=>take(),{code:'ENVOY_EXPIRED'});
});

test('密使周薪 · 真实请求并发、跨角色、旧房间、来访与断线，收款人始终是本人',async t=>{
  const g=gifts(t),{a,b,claim,order,read,count,actors,store}=g;
  const api=await activityApi(t,g),post=(cmd,p=a)=>api(p,'envoy/action',cmd);
  assert.equal((await api(null,'envoy')).status,401);
  assert.equal((await api(a,'envoy?owner=1')).status,400);
  claim();claim(b);
  const orig=order();
  assert.equal((await post(orig,b)).code,'ENVOY_CHANGED');
  assert.equal((await api(a,'envoy/action',orig,'https://invalid.example')).status,403);
  const live=actors.get(a.account);
  for(const patch of [{scene:'1'},{server:2},{owner:b.account},{teamId:1},{sessionId:'old'}]){
    actors.set(a.account,{...live,...patch});
    assert.equal((await post(orig)).code,'ENVOY_ROOM');
  }
  a.visit('home');actors.get(a.account).owner=b.account;
  store.savePosition(a.account,{scene:'home',server:1,visitOwner:b.account});
  assert.equal((await post(orig)).code,'ENVOY_CHANGED');
  assert.equal((await api(a,'envoy')).envoy.available,true);
  const req=order();
  for(const patch of [{account:b.account},{amount:90000},{coins:1},{ticket:''},{requestId:'bad'},{confirmed:false},{action:'claim'}])
    assert.equal((await post({...req,...patch})).status,400);
  const results=await Promise.all([post(req),post(req),post(req)]);
  assert.equal(results.filter(v=>v.replayed===false).length,1);
  assert.ok(results.every(v=>v.status===200&&v.receipt.id===results[0].receipt.id));
  assert.equal(a.profile().coins,8000);assert.equal(b.profile().coins,3000);assert.equal(count(),1);
  assert.equal((await post(order())).code,'ENVOY_TAKEN');assert.equal(read(b).envoy.available,true);
});

test('密使周薪 · 余额上限、维护暂停与写盘失败均保留机会，重开后不会重复加币',t=>{
  let pause=false;
  const g=gifts(t,{isDeploymentDraining:()=>pause}),{a,db,claim,order,take,count,now,read}=g;
  claim();const req=order();
  pause=true;assert.throws(()=>take(req),{code:'ENVOY_PAUSE'});pause=false;
  const set=coins=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a.account);
  set(999995001);assert.throws(()=>take(req),{code:'ENVOY_LIMIT'});
  set(999995000);
  db.exec("CREATE TRIGGER deny_coins BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'no coins'); END;");
  assert.throws(()=>take(req),/no coins/);db.exec('DROP TRIGGER deny_coins');
  assert.equal(read().envoy.available,true);assert.equal(count(),0);assert.equal(a.profile().coins,999995000);
  const first=take(req);assert.equal(first.profile.coins,1e9);
  const boot=createStore({filename:g.filename,now,getLiveActor:id=>g.actors.get(id)});
  try{
    const again=boot.envoyAction(a.account,req,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,first.receipt);
    assert.deepEqual(again.profile,first.profile);assert.equal(count(),1);
  }finally{boot.close();}
});

test('密使最新礼包 · 未体验只能看海报，取消不提交，错单不显示成功，断线查收原单',async t=>{
  const {a,claim,read,take}=gifts(t);
  const panel=()=>counter('envoy','4','',{},a.profile());
  const first=panel();await first.reply(read());assert.equal(first.btn('领取周薪').disabled,true);
  assert.equal(first.btn('隐卫经验卡'),undefined);
  const enrolled=panel(),preview=read();
  preview.envoy.enrolled=true;await enrolled.reply(preview);enrolled.btn('隐卫经验卡').click();
  assert.equal(enrolled.messages[0].destination,'envoyCard');assert.equal(enrolled.messages[0].rule,'envoy');
  first.btn('去城东看海报').click();assert.equal(first.messages[0].rule,'envoy');
  claim();
  const ui=panel();await ui.reply(read());
  ui.btn('领取周薪').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('领取周薪').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);
  const body=ui.requests.at(-1).body,paid=take(body);
  await ui.reply({...paid,receipt:{...paid.receipt,after:9000}});
  assert.equal(ui.adopted.length,0);assert.doesNotMatch(ui.byId('hint').textContent,/到账/);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(take(body));assert.equal(ui.adopted.length,1);assert.equal(ui.owner.coins,8000);
  assert.match(ui.byId('hint').textContent,/原收据.*3000 → 8000/);
  assert.equal(ui.btn('领取周薪'),undefined);
  ui.btn('查看体验日历').click();assert.equal(ui.messages[0].destination,'calendar');
});

function warriorGifts(t){
  const g=gifts(t),{a,read,db,store}=g;
  const hat=(p=a)=>{
    const {week,cap}=read(p).envoy;
    return {action:'warrior',week,ticket:cap.ticket,requestId:randomUUID(),confirmed:true};
  };
  const wallet=(p=a)=>store.getBoxCrystals(p.account).boxCrystals;
  const deposit=p=>{
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',300000) WHERE account=?").run(p.account);
    store.exchangeBoxCrystals(p.account,{requestId:randomUUID(),quantity:299,coinsPerCrystal:1000});
  };
  const shop=p=>store.purchase(p.account,'10254',{requestId:randomUUID(),currency:'crystals',price:299});
  return {...g,hat,wallet,deposit,shop};
}

test('密使八月赠帽 · 周薪与帽子分开领取，取消不占名额，凭据绑定本人、原站台和体验时段',async t=>{
  const g=warriorGifts(t),{a,b,claim,read,hat,take,order,wallet,actors,count,store,tick}=g;
  const call=await activityApi(t,g),post=(body,p=a)=>call(p,'envoy/action',body);
  const old=hat();assert.equal(read().envoy.cap.available,false);
  assert.throws(()=>take(old),{code:'ENVOY_EXPIRED'});
  claim();claim(b);assert.throws(()=>take(old),{code:'ENVOY_CHANGED'});
  const before=a.profile(),balance=wallet(),req=hat(),wage=order();
  assert.equal((await post({...req,itemId:'10254'})).status,400);
  assert.equal((await post(req,b)).code,'ENVOY_CHANGED');
  assert.equal((await post({...req,ticket:wage.ticket})).code,'ENVOY_CHANGED');
  const live=actors.get(a.account);actors.delete(a.account);
  assert.equal((await post(req)).code,'ENVOY_ROOM');actors.set(a.account,live);
  a.visit('4',2);assert.throws(()=>take(req),{code:'ENVOY_CHANGED'});a.visit('4');
  const results=await Promise.all([post(req),post(req)]);
  assert.equal(results.filter(r=>r.replayed===false).length,1);
  assert.equal(results.filter(r=>r.replayed===true).length,1);
  assert.equal((await post(hat())).code,'ENVOY_TAKEN');
  assert.equal(read().envoy.cap.available,false);assert.equal(read().envoy.cap.owned,true);
  assert.equal(read().envoy.available,true);assert.equal(count(),0);
  assert.deepEqual(a.profile().outfit,before.outfit);assert.deepEqual(wallet(),balance);
  assert.deepEqual(a.profile().inventory.caps,[...before.inventory.caps,['10254','超人勇士帽',0,'Infinity','envoy-warrior-v1']]);
  assert.equal(b.profile().inventory.caps.some(r=>r[0]==='10254'),false);
  assert.throws(()=>take({...wage,requestId:req.requestId}),{code:'ENVOY_CONFLICT'});
  assert.equal(take(wage).profile.coins,before.coins+5000);
  store.updateProfile(a.account,{outfit:{hat:'10254'}});
  tick(86400001);assert.equal(read().envoy.expiresAt,null);assert.equal(a.profile().outfit.hat,'10254');
  const fresh=createStore({filename:g.filename,now:g.now,getLiveActor:k=>actors.get(k)});
  try{
    const retry=fresh.envoyAction(a.account,req,a.context);
    assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,results[0].receipt);
    assert.equal(retry.profile.outfit.hat,'10254');assert.equal(retry.envoy.cap.available,false);
    assert.equal(retry.profile.coins,before.coins+5000);
  }finally{fresh.close();}
});

test('密使八月赠帽 · 商城购买与活动同款互斥，赠帽没有消费也不送积分',t=>{
  const {a,b,read,claim,hat,take,order,deposit,shop,wallet}=warriorGifts(t);
  for(const p of [a,b]){claim(p);deposit(p);}
  const old=hat(b),paid=shop(b);
  assert.equal(paid.boxCrystals.balance,0);assert.equal(paid.boxCrystals.mallPoints,38);
  assert.equal(read(b).envoy.cap.owned,true);assert.equal(read(b).envoy.cap.claim,null);
  assert.throws(()=>take(old,b),{code:'ENVOY_TAKEN'});
  const balance=wallet(),wage=order(),first=hat();
  take(wage);assert.throws(()=>take({...first,requestId:wage.requestId}),{code:'ENVOY_CONFLICT'});
  take(first);assert.deepEqual(wallet(),balance);
  assert.throws(()=>shop(a),{code:'ALREADY_OWNED'});assert.deepEqual(wallet(),balance);
  assert.equal(a.profile().inventory.caps.filter(v=>v[0]==='10254').length,1);
});

test('密使八月赠帽 · 收据或角色写入异常整单回滚，确认过期不能发放',t=>{
  const {a,claim,read,take,hat,db,tick}=warriorGifts(t);
  claim();const before=a.profile(),req=hat();
  for(const which of ['INSERT ON envoy_warrior_hats','UPDATE ON users']){
    db.exec(`CREATE TRIGGER stopWarrior BEFORE ${which} BEGIN SELECT RAISE(ABORT,'warrior rollback'); END`);
    assert.throws(()=>take(req),/warrior rollback/);db.exec('DROP TRIGGER stopWarrior');
    assert.deepEqual(a.profile(),before);assert.equal(read().envoy.cap.claim,null);
  }
  tick(86400000);assert.throws(()=>take(req),{code:'ENVOY_EXPIRED'});
});

test('密使八月赠帽 · 客户端必须同时核对收据与真实盒帽，重查后定位背包',async t=>{
  const {a,read,claim,take}=warriorGifts(t);
  const ui=counter('envoy','4','',{},a.profile());
  await ui.reply(read());assert.ok(ui.btn('免费领帽').disabled);
  claim();ui.btn('刷新礼包').click();await ui.reply(read());
  ui.btn('免费领帽').click();ui.btn('再想想').click();assert.equal(ui.requests.length,2);
  ui.btn('免费领帽').click();ui.btn('确定').click();
  const req=ui.requests.at(-1).body,result=take(req);
  assert.equal(req.action,'warrior');assert.equal(result.serverTime,result.receipt.claimedAt);
  result.profile.inventory.caps=[];await ui.reply(result);assert.equal(ui.adopted.length,0);
  ui.btn('核对收据').click();await ui.reply(take(req));
  assert.equal(ui.owner.inventory.caps.at(-1)[0],'10254');assert.equal(ui.btn('免费领帽'),undefined);
  ui.btn('去背包试戴').click();assert.equal(ui.messages[0].destination,'10254');assert.equal(ui.messages[0].rule,'envoy');
});

test('密使八月赠帽 · 写入跨过到期边界，当前响应仍与确认时刻相同',async t=>{
  const {createEnvoy}=await import('../server/envoy.mjs');
  const {a,db,now,tick}=gifts(t);
  const profile=structuredClone(a.profile()),time=now();
  const api=createEnvoy({db,now,transaction:fn=>fn(),requireProfile:()=>profile,
    getLiveActor:()=>({scene:profile.scene,server:profile.server}),activeTrial:(_,at)=>at===time?{expiresAt:time+1}:null,
    persist:()=>tick(1),hasKunta:()=>false});
  const read=()=>api.getEnvoy(a.account,a.context).envoy;
  const {week,cap}=read(),req={action:'warrior',requestId:randomUUID(),ticket:cap.ticket,week,confirmed:true};
  const result=api.envoyAction(a.account,req,a.context);
  assert.equal(now(),time+1);assert.equal(result.serverTime,time);assert.equal(result.receipt.claimedAt,time);
  assert.equal(result.envoy.expiresAt,time+1);assert.equal(result.envoy.cap.owned,true);
  assert.equal(read().expiresAt,null);assert.equal(read().cap.owned,true);
});

function novemberGift(t,options){
 const g=gifts(t,options),{a,store,read,db}=g;
 const witch=(p=a)=>{
  const v=read(p).envoy;
  return {action:'witch',week:v.week,ticket:v.witch.ticket,requestId:randomUUID(),confirmed:true};
 };
 function activate(p=a){g.claim(p);p.visit('1');}
 function stock(p=a){
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',410000) WHERE account=?").run(p.account);
  store.exchangeBoxCrystals(p.account,{requestId:randomUUID(),quantity:399,coinsPerCrystal:1000});
 }
 const purchase=(p=a)=>store.purchase(p.account,'10271',{requestId:randomUUID(),currency:'crystals',price:399});
 const wallet=(p=a)=>store.getBoxCrystals(p.account).boxCrystals;
 return {...g,witch,activate,stock,purchase,wallet};
}

test('十一月密使礼包 · 只在中央车站领取，核对站台和体验时段，周薪、勇士帽和女巫套装可分别领取',async t=>{
 const x=novemberGift(t),{a,b,read,claim,activate,actors,witch,take,order,tick}=x;
 const call=await activityApi(t,x),post=(body,p=a)=>call(p,'envoy/action',body);
 const expired=witch();assert.throws(()=>take(expired),{code:'ENVOY_EXPIRED'});
 claim();assert.equal(read().envoy.witch.available,false);
 const east=witch();assert.throws(()=>take(east),{code:'ENVOY_STATION'});
 activate(b);a.visit('1');
 assert.equal(read().envoy.witch.available,true);assert.throws(()=>take(east),{code:'ENVOY_CHANGED'});
 const command=witch(),wage=order(),august={...command,action:'warrior',ticket:read().envoy.cap.ticket,requestId:randomUUID()};
 assert.equal((await post({...command,itemId:'10271'})).status,400);
 assert.equal((await post({...command,confirmed:false})).status,400);
 assert.equal((await post(command,b)).code,'ENVOY_CHANGED');
 assert.equal((await post({...command,ticket:august.ticket})).code,'ENVOY_CHANGED');
 const actor=actors.get(a.account);actors.delete(a.account);
 assert.equal((await post(command)).code,'ENVOY_ROOM');actors.set(a.account,actor);
 a.visit('1',20);assert.equal((await post(command)).code,'ENVOY_CHANGED');a.visit('1');
 const before=a.profile();
 const both=await Promise.all([post(command),post(command)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(both[0].receipt,both[1].receipt);
 assert.equal((await post(witch())).code,'ENVOY_TAKEN');
 assert.equal((await post({...wage,requestId:command.requestId})).code,'ENVOY_CONFLICT');
 assert.equal((await post({...august,requestId:command.requestId})).code,'ENVOY_CONFLICT');
 assert.deepEqual(a.profile().inventory.caps,[...before.inventory.caps,['10271','女巫套装',0,'Infinity','envoy-witch-v1']]);
 assert.equal(fleaItemDescriptor('caps',a.profile().inventory.caps.at(-1)),null);
 assert.deepEqual(a.profile().outfit,before.outfit);assert.equal(a.profile().coins,before.coins);
 take(august);take(wage);
 assert.equal(a.profile().coins,before.coins+5000);
 assert.equal(read().envoy.cap.claim.itemId,'10254');assert.equal(read().envoy.witch.claim.itemId,'10271');
 assert.throws(()=>take({...command,requestId:wage.requestId}),{code:'ENVOY_CONFLICT'});
 assert.throws(()=>take({...command,requestId:august.requestId}),{code:'ENVOY_CONFLICT'});
 a.visit('1',20);assert.throws(()=>take(command),{code:'ENVOY_STATION'});a.visit('1');
 const last=witch(b);tick(7*86400000);assert.equal(read().envoy.expiresAt,null);
 assert.equal(take(command).replayed,true);assert.equal(read().envoy.witch.owned,true);
 assert.throws(()=>take(last,b),{code:'ENVOY_WEEK'});
});

test('十一月密使礼包 · 商城同款和市场寄售互斥，领取不花盒晶，不增商城积分',t=>{
 const {a,b,store,read,activate,witch,take,stock,purchase,wallet}=novemberGift(t);
 for(const p of [a,b]){activate(p);stock(p);}
 const before=wallet(),req=witch();take(req);
 assert.deepEqual(wallet(),before);assert.throws(()=>purchase(),{code:'ALREADY_OWNED'});
 assert.deepEqual(wallet(),before);
 const old=witch(b);purchase(b);
 assert.equal(wallet(b).mallPoints,50);assert.equal(read(b).envoy.witch.owned,true);
 assert.throws(()=>take(old,b),{code:'ENVOY_TAKEN'});
 const account=b.account;
 store.savePosition(account,{scene:'shichang01',server:1,visitOwner:account});
 const market=fields=>store.fleaAction(account,{zone:1,requestId:randomUUID(),
  expectedVersion:store.getFlea(account,1).flea.version,...fields});
 const {stall}=market({action:'rent',slot:1});
 market({action:'list',stallId:stall.stallId,category:'caps',itemId:'10271',quantity:1,unitPrice:20});
 b.visit('1');const v=read(b).envoy.witch;
 assert.equal(v.owned,false);assert.equal(v.listed,true);assert.equal(v.available,false);
 assert.throws(()=>take(witch(b),b),{code:'ENVOY_TRADE'});
 assert.equal(read(b).envoy.witch.claim,null);
});

test('十一月密使礼包 · 回执、背包任一步写入失败都可原单重试，过期不发放',t=>{
 let paused=false;
 const {a,activate,read,witch,take,db,tick,now}=novemberGift(t,{isDeploymentDraining:()=>paused});
 activate();const before=a.profile(),req=witch();
 for(const which of ['INSERT ON envoy_witch_gifts','UPDATE ON users']){
  db.exec(`CREATE TRIGGER fail_witch BEFORE ${which} BEGIN SELECT RAISE(ABORT,'gift rollback'); END`);
  assert.throws(()=>take(req),/gift rollback/);db.exec('DROP TRIGGER fail_witch');
  assert.deepEqual(a.profile(),before);assert.equal(read().envoy.witch.claim,null);
 }
 paused=true;assert.throws(()=>take(req),{code:'ENVOY_PAUSE'});paused=false;
 tick(read().envoy.expiresAt-now());assert.throws(()=>take(req),{code:'ENVOY_EXPIRED'});
 assert.deepEqual(a.profile().inventory,before.inventory);
});

test('十一月密使礼包 · 城东指路、月份切换和定位背包须核对站台、票据与套装',async t=>{
 const {a,claim,read,take}=novemberGift(t);
 claim();
 const east=counter('envoy','4','',{},a.profile());
 await east.reply(read());east.btn('十一月礼包').click();east.btn('去中央车站').click();
 assert.equal(east.messages[0].destination,'witch');assert.equal(east.requests.length,1);
 a.visit('1');const before=read();
 const ui=counter('envoy','1','#witch',{},a.profile());
 await ui.reply(before);
 const old=ui.btn('领取女巫套装');
 ui.btn('八月赠帽').click();old.click();assert.equal(ui.requests.length,1);assert.equal(ui.btn('免费领帽').disabled,false);
 ui.btn('十一月礼包').click();ui.btn('领取女巫套装').click();ui.btn('再想想').click();
 assert.equal(ui.requests.length,1);ui.btn('领取女巫套装').click();ui.btn('确定').click();
 const req=ui.requests.at(-1).body,result=take(req);
 assert.equal(req.action,'witch');assert.equal(req.ticket,before.envoy.witch.ticket);
 const missing=structuredClone(result);missing.profile.inventory.caps=[];await ui.reply(missing);
 assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();assert.equal(ui.requests.at(-1).body.requestId,req.requestId);
 await ui.reply(take(req));assert.equal(ui.adopted[0].inventory.caps.at(-1)[0],'10271');
 ui.btn('去背包试戴').click();assert.equal(ui.messages[0].destination,'10271');
 for(const change of [
  v=>v.receipt.server=5,v=>v.envoy.witch.claim.itemId='10254',v=>v.envoy.witch.available=true,
  v=>v.profile.inventory.caps.at(-1)[4]='envoy-warrior-v1',v=>v.receipt.week++
 ]){
  const testUI=counter('envoy','1','#witch',{},structuredClone(before.profile));
  await testUI.reply(before);testUI.btn('领取女巫套装').click();testUI.btn('确定').click();
  const bad=structuredClone(result);
  bad.envoy.witch.claim.requestId=bad.receipt.requestId=testUI.requests.at(-1).body.requestId;change(bad);
  await testUI.reply(bad);assert.equal(testUI.adopted.length,0);assert.equal(testUI.btn('去背包试戴'),undefined);
 }
});

function decemberGift(t){
  const g=novemberGift(t),{a,read}=g;
  const receive=(p=a)=>{
    const {week,cherub}=read(p).envoy;
    return {action:'cherub',ticket:cherub.ticket,week,requestId:randomUUID(),confirmed:true};
  };
  return {...g,receive};
}

test('十二月密使礼包 · 需本人车站有效体验。可同时领取十一月，写入中断和重复确认都不多领',async t=>{
  const g=decemberGift(t),{a,b,read,activate,claim,witch,receive,take,tick,wallet,db}=g;
  const send=await activityApi(t,g),post=(cmd,p=a)=>send(p,'envoy/action',cmd);
  assert.throws(()=>take(receive()),{code:'ENVOY_EXPIRED'});
  claim();const east=receive();assert.equal(read().envoy.cherub.available,false);
  assert.throws(()=>take(east),{code:'ENVOY_STATION'});a.visit('1');activate(b);
  const old=receive();assert.throws(()=>take(east),{code:'ENVOY_CHANGED'});
  assert.equal((await post(old,b)).code,'ENVOY_CHANGED');
  assert.equal((await post({...old,ticket:witch().ticket})).code,'ENVOY_CHANGED');
  for(const more of [{confirmed:false},{itemId:'10355'},{price:0},{points:100}])
    assert.equal((await post({...old,...more})).code,'ENVOY_FORM');
  a.visit('1',20);assert.throws(()=>take(old),{code:'ENVOY_CHANGED'});
  const body=receive(),before=a.profile(),crystals=wallet();
  for(const action of ['INSERT ON envoy_cherub_gifts','UPDATE ON users']){
    db.exec("CREATE TRIGGER stop_gift BEFORE "+action+" BEGIN SELECT RAISE(ABORT,'stop'); END;");
    assert.throws(()=>take(body),/stop/);db.exec('DROP TRIGGER stop_gift');
    assert.equal(read().envoy.cherub.claim,null);assert.deepEqual(a.profile(),before);
  }
  const pair=await Promise.all([post(body),post(body)]);
  assert.deepEqual(pair.map(v=>v.replayed).sort(),[false,true]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal(pair[0].receipt.server,20);assert.equal(pair[0].receipt.scene,'1');
  assert.deepEqual(a.profile().inventory.caps,[...before.inventory.caps,['10355','爱神之子',0,'Infinity','envoy-cherub-v1']]);
  assert.equal(fleaItemDescriptor('caps',a.profile().inventory.caps.at(-1)),null);
  assert.deepEqual(a.profile().outfit,before.outfit);assert.equal(a.profile().coins,before.coins);assert.deepEqual(wallet(),crystals);
  for(const action of ['witch','warrior','wage','purple','cloak','whistle'])
    assert.throws(()=>take({...body,action}),{code:'ENVOY_CONFLICT'});
  const other=witch();take(other);assert.equal(read().envoy.witch.owned,true);
  assert.equal(read().envoy.cherub.claim.id,pair[0].receipt.id);
  assert.throws(()=>take({...body,requestId:other.requestId}),{code:'ENVOY_CONFLICT'});
  assert.throws(()=>take(receive()),{code:'ENVOY_TAKEN'});
  a.visit('1');assert.throws(()=>take(body),{code:'ENVOY_STATION'});
  a.visit('1',20);tick(7*86400000);assert.equal(read().envoy.expiresAt,null);
  assert.equal(take(body).replayed,true);assert.equal(read().envoy.cherub.owned,true);
  assert.equal(a.profile().inventory.caps.filter(v=>v[0]==='10355').length,1);
});

test('爱神之子 · 商城同款去重，免费领取不扣盒晶不涨积分，寄售中的付费帽不可再领',t=>{
  const {a,b,read,db,store,activate,receive,take,wallet}=decemberGift(t);
  for(const p of [a,b]){
    activate(p);
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',520000) WHERE account=?").run(p.account);
    store.exchangeBoxCrystals(p.account,{requestId:randomUUID(),quantity:499,coinsPerCrystal:1000});
  }
  const buy=p=>store.purchase(p.account,'10355',{requestId:randomUUID(),currency:'crystals',price:499});
  const funds=wallet();take(receive());assert.throws(()=>buy(a),{code:'ALREADY_OWNED'});
  assert.deepEqual(wallet(),funds);
  const old=receive(b);buy(b);assert.equal(wallet(b).balance,0);
  assert.throws(()=>take(old,b),{code:'ENVOY_TAKEN'});
  const account=b.account;
  store.savePosition(account,{scene:'shichang01',server:1,visitOwner:account});
  const market=fields=>store.fleaAction(account,{zone:1,requestId:randomUUID(),
    expectedVersion:store.getFlea(account,1).flea.version,...fields});
  const {stall}=market({action:'rent',slot:1});
  market({action:'list',stallId:stall.stallId,category:'caps',itemId:'10355',quantity:1,unitPrice:20});
  b.visit('1');assert.equal(read(b).envoy.cherub.listed,true);
  assert.equal(read(b).envoy.cherub.available,false);
  assert.throws(()=>take(receive(b),b),{code:'ENVOY_TRADE'});assert.equal(read(b).envoy.cherub.claim,null);
});

test('十二月密使礼包 · 车站体验券直达，城东先指路。取消、错单、重试和背包定位均独立',async t=>{
  const {a,read,store,claim,take}=decemberGift(t);
  claim();const east=counter('envoy','4','',{},a.profile());
  await east.reply(read());east.btn('十二月礼包').click();east.btn('去中央车站').click();
  assert.equal(east.messages[0].destination,'cherub');
  a.visit('1');const via=counter('station-trial','1','',{performance:{now:()=>0},setTimeout:()=>{}},a.profile());
  await via.reply(store.getStationTrial(a.account,a.context));via.btn('十二月礼包').click();
  assert.equal(via.messages[0].destination,'cherub');
  const ui=counter('envoy','1','#cherub',{},a.profile());await ui.reply(read());
  const old=ui.btn('领取爱神之子');ui.btn('十一月礼包').click();old.click();assert.equal(ui.btn('确定'),undefined);
  ui.btn('十二月礼包').click();ui.btn('领取爱神之子').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn('领取爱神之子').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body;assert.equal(body.action,'cherub');
  for(const change of [v=>v.receipt.itemId='10271',v=>v.receipt.server=20,v=>v.receipt.name='爱之翼',
    v=>v.profile.inventory.caps[0][4]='envoy-witch-v1',v=>v.profile.inventory.caps[0][3]=1234,
    v=>v.envoy.cherub.available=true,v=>v.profile.inventory.caps.push(v.profile.inventory.caps[0])]){
    const r=take(body);change(r);await ui.reply(r);assert.equal(ui.adopted.length,0);
    ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  }
  await ui.reply(take(body));ui.btn('去背包试戴').click();
  assert.equal(ui.messages.at(-1).destination,'10355');assert.equal(ui.messages.at(-1).rule,'envoy');
});
