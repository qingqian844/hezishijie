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
