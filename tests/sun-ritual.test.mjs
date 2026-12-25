import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {stoneRow,stoneCount} from '../server/sun-stones.mjs';

const start=Date.parse('2012-08-23T00:00:00+08:00'),end=start+7*86400000;
function fixture(t,options={}){
  const x=sceneActivity(t,options),{store,db,player,now,tick}=x;
  const at=time=>tick(time-now());at(start);
  const a=player('小勇士','1'),{account,context,visit,profile}=a;
  const read=()=>store.getSunRitual(account,context);
  const state=()=>read().sunRitual;
  const act=body=>store.sunRitualAction(account,body,context);
  const row=()=>JSON.parse(db.prepare('SELECT data FROM spirit_state WHERE account=?').get(account)?.data??'{}');
  const supply=(n,others=[],caps=[])=>{
    const p=profile();p.inventory.items.push(...Array.from({length:n},stoneRow),...others);
    p.inventory.caps.push(...caps);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
  };
  const order=(type='spirit')=>{
    const {sunRitual:{ticket},boxCrystals:w}=read();
    const fields=type==='claim'?{action:type}:type==='bundle'?{action:type,price:79,currency:'crystals',
      expectedBalance:w.balance,walletRevision:w.revision}:{action:'gift',gift:type};
    return {...fields,ticket,requestId:randomUUID(),confirmed:true};
  };
  const receive=(type='spirit')=>act(order(type));
  const starter=()=>store.chooseStarterEgg(account,'dropBaby','manual');
  const wallet=()=>store.getBoxCrystals(account).boxCrystals;
  function fund(quantity=80){
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(quantity*1000+17,account);
    store.exchangeBoxCrystals(account,{requestId:randomUUID(),coinsPerCrystal:1000,quantity});
  }
  const snapshot=()=>JSON.stringify(['users','spirit_state','sun_ritual_receipts','box_crystal_wallets',
    'box_crystal_shop_receipts','mall_point_awards'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all()));
  const denies=(body,code)=>{
    const before=snapshot();assert.throws(()=>act(body),{code});assert.equal(snapshot(),before);
  };
  return {...x,a,account,context,visit,profile,at,read,state,act,row,supply,order,receive,starter,wallet,fund,snapshot,denies};
}

test('菠菜 · 仅在车站或城东当面交换，五颗普通石给五点，选蓝泉水或中瓶药水',t=>{
  const {at,visit,state,supply,denies,receive,row,profile,order,act,wallet}=fixture(t);
  const other=[['月光石','12152',3],['日光石','12151',7],['日光石','12151',3,4],['日光石','121510',3]];
  supply(4,other);at(start-1);
  assert.equal(state().week,null);denies(order(),'SUN_RITUAL_CLOSED');
  at(start);assert.equal(state().week.end,end);denies(order(),'SUN_RITUAL_STONES');
  supply(4,[['日光石',12151],['日光石','12151']]);
  const w=wallet(),initial=profile().coins;
  const first=order(),paid=act(first);assert.equal(paid.sunRitual.points,5);
  assert.equal(paid.receipt.stonesBefore,10);assert.equal(paid.receipt.stonesAfter,5);
  assert.equal(row().medicines.spring,1);assert.deepEqual(row().eggs,[]);
  assert.deepEqual(paid.receipt.gifts,[{id:'spring',name:'蓝泉水',count:1}]);
  assert.deepEqual(act(first).receipt,paid.receipt);
  const old=order('guard');
  visit('4',20);denies(old,'SUN_RITUAL_STALE');
  at(end-1);const second=receive('guard');
  assert.equal(second.sunRitual.points,10);assert.equal(second.sunRitual.turns,2);
  assert.equal(second.sunRitual.stones,0);assert.equal(row().medicines.spring,1);
  for(const item of other)assert.ok(profile().inventory.items.some(r=>JSON.stringify(r)===JSON.stringify(item)));
  assert.deepEqual(profile().inventory.items.at(-1),['中瓶药水','60040001',3]);
  assert.equal(profile().coins,initial);assert.deepEqual(wallet(),w);
  at(end);assert.equal(state().week,null);assert.equal(state().points,10);
  assert.ok(act(first).replayed);assert.equal(state().stones,0);
  at(Date.parse('2013-08-23T00:00+08:00'));assert.ok(state().week);
  assert.equal(state().points,0);assert.equal(state().latest.after,10);
  denies(order('claim'),'SUN_RITUAL_PRIZE');
});

test('菠菜 · 超值礼物扣五颗石和七十九盒晶，保留初始领蛋，写入手孵蛋和两类实物道具',t=>{
  const {account,context,state,at,order,denies,supply,starter,act,fund,row,wallet,profile,snapshot,filename,actors,now}=fixture(t);
  supply(10);denies(order('bundle'),'SUN_RITUAL_STARTER');
  starter();denies(order('bundle'),'SUN_RITUAL_BALANCE');
  const stale=order('bundle');fund();denies(stale,'SUN_RITUAL_WALLET');
  const w=wallet(),body=order('bundle');body.requestId=body.requestId.replaceAll('-','');
  const first=act(body),{receipt:r}=first;
  assert.equal(r.after,50);assert.equal(state().stones,5);assert.equal(r.payment.crystalsSpent,79);
  assert.equal(state().turns,1);assert.equal(wallet().balance,1);assert.equal(wallet().revision,w.revision+1);
  assert.equal(wallet().mallPoints,w.mallPoints);assert.equal(profile().coins,17);
  assert.deepEqual(row().eggs.map(e=>e.id),['dropBaby','seedBaby']);
  assert.ok(row().eggs[1].manual);assert.equal(row().eggs[1].startedAt,null);
  assert.equal(row().eggs[1].eggId,r.eggId);
  for(const id of ['leaf','spring'])assert.equal(row().medicines[id],2);
  for(const id of ['60040001','60040005'])assert.equal(profile().inventory.items.filter(i=>i[1]===id).length,2);
  assert.equal(r.gifts.length,5);const before=snapshot();
  assert.ok(act(body).replayed);assert.equal(snapshot(),before);
  denies({...body,expectedBalance:0},'SUN_RITUAL_REUSE');
  at(end+1);
  const other=createStore({filename,now,getLiveActor:(id,c)=>actors.get(id)?.sessionId===c?.sessionId?actors.get(id):null});
  try{
    const v=other.sunRitualAction(account,body,context);
    assert.equal(v.replayed,true);assert.deepEqual(v.receipt,r);
    assert.deepEqual(v.sunRitual.latest,r);assert.equal(v.boxCrystals.balance,1);
  }finally{other.close();}
  assert.equal(snapshot(),before);
});

test('菠菜 · 一千点后可领日光瓶，跨年保留领奖权，两个场景和旧帽别名只认一顶',t=>{
  const {store,state,receive,denies,visit,profile,db,account,at,order,act,supply}=fixture(t);
  supply(1005);
  for(let i=0;i<199;i++){
    const r=receive(i%2?'guard':'spirit');assert.equal(r.receipt.after,(i+1)*5);
    if(i===90)visit('4',20);
  }
  assert.equal(state().points,995);denies(order('claim'),'SUN_RITUAL_PRIZE');
  receive();assert.equal(state().prize,'ready');assert.equal(state().qualified,2012);
  const before=profile().inventory.caps;
  supply(0,[],[['10258','日光瓶',0,'Infinity']]);assert.equal(state().prize,'owned');
  denies(order('claim'),'SUN_RITUAL_PRIZE');
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify(before),account);
  at(Date.parse('2013-08-23T00:00:00+08:00'));
  assert.equal(state().points,0);assert.equal(state().qualified,2012);
  const body=order('claim'),v=act(body);
  assert.equal(v.receipt.earnedYear,2012);assert.equal(v.receipt.spent,0);
  assert.deepEqual(profile().inventory.caps.at(-1),['sunbottle','日光瓶',0,'Infinity','sun-ritual-v1']);
  assert.equal(state().prize,'claimed');assert.equal(state().stones,5);
  visit('1');assert.ok(act(body).replayed);denies(order('claim'),'SUN_RITUAL_PRIZE');
  assert.equal(store.getProfile(account).inventory.caps.length,before.length+1);
  assert.equal(receive().sunRitual.points,5);
});

test('菠菜 · 库位已满、错误站点、拜访房间、错会话和无效报价在写入前拦下',t=>{
  let pause=false;
  const {account,actors,context,db,denies,order,starter,fund,supply,store,visit,act,state}=fixture(t,{isDeploymentDraining:()=>pause});
  supply(10);starter();fund();const small=order(),large=order('bundle');
  for(const changes of [{gift:'seedBaby'},{confirmed:false},{quantity:1},{points:500},{cost:0},{price:0},{action:['gift']},{requestId:null}])
    denies({...small,...changes},'SUN_RITUAL_FORM');
  for(const changes of [{currency:'coins'},{price:78},{expectedBalance:'80'},{walletRevision:-1},{gift:'spirit'},{confirmed:1}])
    denies({...large,...changes},'SUN_RITUAL_FORM');
  const saved=actors.get(account);
  for(const changes of [{sessionId:'ended'},{scene:'4'},{server:20},{teamId:1},{owner:account}]){
    actors.set(account,{...saved,...changes});denies(large,'SUN_RITUAL_ROOM');
  }
  actors.set(account,saved);
  assert.throws(()=>store.getSunRitual(account),{code:'SUN_RITUAL_ROOM'});
  visit('farm');denies(small,'SUN_RITUAL_ROOM');visit('1');
  pause=true;denies(large,'SUN_RITUAL_PAUSE');pause=false;
  const data=JSON.parse(db.prepare('SELECT data FROM spirit_state WHERE account=?').get(account).data);
  data.eggs=Array.from({length:SPIRIT_RULES.maxOwned},()=>({...data.eggs[0],eggId:randomUUID()}));
  db.prepare('UPDATE spirit_state SET data=? WHERE account=?').run(JSON.stringify(data),account);
  assert.ok(!state().space);denies(large,'SUN_RITUAL_TRAY');
  store.sunRitualAction(account,small,context);
  denies({...small,requestId:randomUUID()},'SUN_RITUAL_STALE');
  assert.equal(act(small).replayed,true);
});

test('菠菜 · 盒晶账本、精灵蛋、两种药、道具、日光值和背包同事务，写入失败可以原单重试',t=>{
  const {db,supply,order,fund,starter,act,snapshot,state,row}=fixture(t);
  supply(5);starter();fund();
  const body=order('bundle'),before=snapshot();
  for(const event of ['INSERT ON sun_ritual_receipts','UPDATE ON users','UPDATE ON spirit_state']){
    db.exec("CREATE TRIGGER stop_gift BEFORE "+event+" BEGIN SELECT RAISE(ABORT,'stop_gift'); END");
    assert.throws(()=>act(body),/stop_gift/);
    db.exec('DROP TRIGGER stop_gift');
    assert.equal(snapshot(),before);
  }
  assert.equal(act(body).boxCrystals.balance,1);
  assert.equal(state().points,50);assert.equal(row().eggs.length,2);
});

test('菠菜 · 双页面并发只消耗一组五颗，同账号不同请求不能重用，旁人不能代兑',async t=>{
  const f=fixture(t),{a,player,supply,order,state,profile,wallet}=f,req=await activityApi(t,f);
  const other=player('另一家','1'),path='sun-ritual',post=(user,body)=>req(user,path+'/action',body);
  supply(10);const body=order(),w=wallet();
  assert.equal((await req(null,path)).status,401);
  assert.equal((await req(a,path)).sunRitual.stones,10);
  assert.equal((await post(other,body)).code,'SUN_RITUAL_STALE');
  assert.equal((await req(a,path+'/action',body,'https://example.org')).status,403);
  const results=await Promise.all([body,{...body,requestId:randomUUID()}].map(o=>post(a,o)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const paid=results.find(r=>r.status===200);
  assert.equal((await post(a,{...body,requestId:paid.receipt.requestId})).replayed,true);
  assert.equal(state().points,5);assert.equal(stoneCount(profile().inventory.items),5);
  assert.equal((await req(other,path)).sunRitual.points,0);assert.deepEqual(wallet(),w);
});

import counter from './helpers/scene-counter.cjs';
async function panel(t,setup){
  const f=fixture(t);setup(f);
  const wallets=[];
  const BoxCrystals={capture:()=>({account:f.account}),accept:(result,scope)=>{
    wallets.push([result.boxCrystals.balance,scope.account]);return true;
  }};
  const ui=counter('sun-ritual',f.profile().scene,'',{BoxCrystals},f.profile());
  const click=label=>{const b=ui.btn(label);assert.ok(b,label);b.click();};
  const command=()=>structuredClone(ui.requests.at(-1).body);
  const settle=()=>ui.reply(f.act(command()));
  const lose=async()=>{ui.pending.shift().reject(Error('网络断开'));await new Promise(r=>setImmediate(r));};
  assert.equal(ui.requests[0].url,'/api/sun-ritual');await ui.reply(f.read());
  return {...f,ui,click,command,settle,lose,wallets};
}

test('菠菜面板 · 两类普通礼物分别确认和取消，不替用户付费，领完可定位背包道具',async t=>{
  const {ui,click,command,settle,state,account,wallets}=await panel(t,f=>f.supply(10));
  assert.ok(ui.btn('兑换超值礼物').disabled);
  click('兑换礼物');const old=ui.btn('确认用 5 颗日光石');click('再想想');
  old.click();click('隐卫 · 中瓶药水');click('兑换礼物');assert.equal(ui.requests.length,1);
  const yes=ui.btn('确认用 5 颗日光石');yes.click();yes.click();
  assert.equal(ui.requests.length,2);
  assert.equal(ui.requests[1].url,'/api/sun-ritual/action');
  assert.equal(command().gift,'guard');assert.equal(command().price,undefined);
  await settle();assert.equal(state().stones,5);assert.match(ui.byId('hint').textContent,/中瓶药水/);
  assert.equal(ui.adopted.length,1);assert.deepEqual(wallets,[]);
  click('中瓶药水');assert.equal(ui.messages[0].destination,'potion');
  assert.equal(ui.messages[0].target.account,account);
});

test('菠菜面板 · 超值礼包在丢包后同单核对，换场和收据错配不采纳余额或资料',async t=>{
  const {ui,click,command,act,settle,lose,wallets,state,account}=await panel(t,f=>{
    f.visit('4',20);f.supply(5);f.starter();f.fund();
  });
  click('兑换超值礼物');click('再想想');assert.equal(ui.requests.length,1);
  click('兑换超值礼物');click('确认花 79 盒晶和 5 颗日光石');
  const body=command(),result=act(body);
  assert.equal(body.expectedBalance,80);assert.equal(body.price,79);
  await lose();assert.equal(ui.adopted.length,0);
  for(const mutate of [r=>r.receipt.after=500,r=>r.receipt.payment.crystalsSpent=78,
    r=>r.receipt.gifts[0].id='dropBaby',r=>r.profile.inventory.items.pop(),r=>r.boxCrystals.balance=80]){
    click('核对收据');assert.deepEqual(command(),body);
    const copy=structuredClone(result);mutate(copy);await ui.reply(copy);
    assert.match(ui.byId('hint').textContent,/收据没有核对上/);
    assert.deepEqual(wallets,[]);assert.equal(ui.adopted.length,0);
  }
  click('核对收据');await settle();
  assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(state().points,50);assert.deepEqual(wallets,[[1,account]]);
  assert.equal(ui.adopted.length,1);
  click('刷新');ui.owner.scene='1';await ui.reply(result);
  assert.equal(ui.adopted.length,1);assert.equal(wallets.length,1);
});

test('菠菜面板 · 切号前已打开的确认框不能扣款，清空的背包、过期活动不能开始兑换',async t=>{
  const {click,ui,state}=await panel(t,f=>{f.supply(5);f.starter();f.fund();});
  click('兑换超值礼物');ui.owner.account='7591234';click('确认花 79 盒晶和 5 颗日光石');
  assert.equal(ui.requests.length,1);assert.equal(state().stones,5);
  const closed=await panel(t,f=>{f.supply(5);f.at(end);});
  assert.ok(closed.ui.btn('兑换礼物').disabled);assert.ok(closed.ui.btn('兑换超值礼物').disabled);
  const empty=await panel(t,()=>{});
  assert.ok(empty.ui.btn('兑换礼物').disabled);assert.ok(empty.ui.btn('兑换超值礼物').disabled);
});
