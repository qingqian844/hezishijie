import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2012-05-31T00:00:00+08:00'),day=86400000,end=start+7*day;
const names=['princessWand','sparkler','spotlight','bubblegum','libao','qingteng','bianbiandou'];
function setup(t,when=start,options={}){
  const g=sceneActivity(t,options),{db,player,store,tick,now}=g;tick(when-now());
  const p=player('夏日铃铛','1'),a=p.account,b=player('风车叶','1');
  const read=(q=p)=>store.getGiftCastle(q.account,q.context);
  const cmd=(action='claim',item=names[0],q=p)=>{
    const {castle:{ticket,dayStart}}=read(q);
    return {ticket,dayStart,action,requestId:randomUUID(),item:action==='start'?null:item,price:action==='extra'?8:0,confirmed:true};
  };
  const send=(body=cmd(),q=p)=>store.giftCastleAction(q.account,body,q.context);
  const at=t=>tick(t-now());
  const member=()=>{
    p.visit('4');
    const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
    const {receipt}=store.dreamTrialAction(a,{day,slot,ticket,action:'claim',confirmed:true,requestId:randomUUID()},p.context);
    p.visit('1');return receipt.expiresAt;
  };
  const fund=(quantity=24,requestId=randomUUID())=>{
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',60000) WHERE account=?").run(a);
    return store.exchangeBoxCrystals(a,{quantity,requestId,coinsPerCrystal:1000});
  };
  const rows=table=>db.prepare('SELECT count(*) AS n FROM '+table+' WHERE account=?').get(a).n;
  return {...g,p,b,a,cmd,send,at,read,member,fund,rows};
}

test('六一城堡 · 5 月 31 日至 6 月 6 日七个自然日，次日不累积，逐项检查背包和跨月记录',t=>{
  const {p,b,at,read,cmd,send,rows}=setup(t,start-1);
  const open=cmd('start');
  assert.equal(read().castle.mode,'ready');assert.throws(()=>send(),{code:'CASTLE_TIME'});
  at(start);assert.throws(()=>send(open),{code:'CASTLE_STALE'});
  assert.equal(read().castle.mode,'annual');
  assert.throws(()=>send(cmd('start')),{code:'CASTLE_TIME'});
  const early=cmd('extra');
  assert.throws(()=>send(early),{code:'CASTLE_FREE'});
  const first=cmd();
  for(let i=0;i<7;i++){
    at(start+i*day);
    const c=read().castle;
    assert.equal(c.start,start);assert.equal(c.dayStart,start+i*day);
    assert.equal(c.days.length,7);assert.equal(c.left,1);assert.equal(c.limit,1);
    assert.deepEqual(c.stock.map(r=>r.id),names);
    const order=i===0?first:cmd('claim',names[i]);
    at(start+(i+1)*day-1);
    const result=send(order),r=result.receipt;
    assert.deepEqual([r.before,r.after,r.slot,r.price,result.castle.left],[0,1,1,0,0]);
    assert.ok(!r.payment);assert.equal(result.profile.coins,3000);
    assert.deepEqual(result.castle.days.map(d=>d.free),names.map((_,index)=>index<=i?1:0));
    assert.equal(result.castle.last.item,names[i]);
    assert.throws(()=>send({...order,requestId:randomUUID()}),{code:'CASTLE_STALE'});
    assert.throws(()=>send(),{code:'CASTLE_USED'});
    assert.equal(read(b).castle.left,1);
  }
  assert.deepEqual(p.profile().inventory.items.map(r=>r[1]),names);
  assert.equal(rows('magic_purchases'),0);assert.equal(rows('box_crystal_shop_receipts'),0);
  assert.equal(rows('gift_castle_receipts'),7);
  at(end);assert.equal(read().castle.mode,'ready');assert.equal(read().castle.last,null);
  assert.equal(send(first).replayed,true);
  at(Date.UTC(2013,5,4));assert.equal(read().castle.left,1);assert.ok(read().castle.days.every(d=>d.free===0));
  assert.equal(send().receipt.after,2);
});

test('六一城堡 · 体验中途生效补足第二次，到期不减库存，免费优先且未确认不能自动扣盒晶',t=>{
  const {at,read,member,cmd,send,fund,p,b,rows}=setup(t,start+day/2);
  fund(30);send();const paid=cmd('extra');
  const expires=member();assert.equal(expires,start+1.5*day);
  assert.throws(()=>send(paid),{code:'CASTLE_STALE'});
  assert.equal(read().castle.limit,2);assert.equal(read().castle.left,1);
  assert.throws(()=>send(cmd('extra')),{code:'CASTLE_FREE'});
  assert.equal(send().receipt.slot,2);
  assert.equal(read().castle.balance,30);assert.equal(read(b).castle.limit,1);
  at(start+day);assert.equal(read().castle.left,2);
  send(cmd('claim','libao'));const before=cmd();
  at(expires);assert.throws(()=>send(before),{code:'CASTLE_STALE'});
  assert.equal(read().castle.limit,1);assert.equal(read().castle.left,0);
  assert.equal(read().castle.days[0].free,2);assert.equal(rows('box_crystal_shop_receipts'),0);
  assert.equal(magicCount(p.profile().inventory.items,'princessWand'),2);
  at(start+4*day);assert.equal(read().castle.left,1);assert.equal(read().castle.days[3].free,0);
});

test('六一城堡 · 每次加领独立确认，旧报价、错单号与背包满不扣费，重启后不重复加道具',t=>{
  const {at,store,db,p,a,actors,read,cmd,send,fund,rows,filename,now}=setup(t);
  send();const empty=cmd('extra');
  assert.throws(()=>send(empty),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  const requestId=randomUUID();fund(16,requestId);
  assert.throws(()=>send(empty),{code:'CASTLE_STALE'});
  const order=cmd('extra');order.requestId=randomUUID().replaceAll('-','');
  assert.throws(()=>send({...order,requestId}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
  const credit=read();
  db.exec("CREATE TRIGGER no_gift BEFORE INSERT ON gift_castle_receipts BEGIN SELECT RAISE(ABORT,'reject late receipt'); END");
  assert.throws(()=>send(order),/reject late receipt/);
  assert.deepEqual(read(),credit);assert.equal(rows('box_crystal_shop_receipts'),0);
  db.exec("DROP TRIGGER no_gift");
  const paid=send(order),bill=paid.receipt.payment;
  assert.deepEqual([paid.receipt.before,paid.receipt.after,bill.balanceBefore,bill.balanceAfter,bill.crystalsSpent],[1,2,16,8,8]);
  assert.equal(paid.boxCrystals.mallPoints,0);assert.equal(paid.castle.paid,1);
  assert.equal(bill.requestId.replaceAll('-',''),order.requestId);
  assert.throws(()=>send({...order,requestId:randomUUID()}),{code:'CASTLE_STALE'});
  assert.throws(()=>send({...order,item:'libao'}),{code:'CASTLE_CONFLICT'});
  assert.throws(()=>send({...order,requestId:bill.requestId}),{code:'CASTLE_CONFLICT'});
  const replace=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify([['公主魔法棒','princessWand',3,n]]),a);
  const stale=cmd('extra');replace(1000000);
  assert.throws(()=>send(stale),{code:'CASTLE_STALE'});
  assert.throws(()=>send(cmd('extra')),{code:'CASTLE_FULL'});
  assert.equal(read().castle.balance,8);replace(2);
  assert.equal(send(cmd('extra','sparkler')).receipt.slot,2);
  assert.equal(read().castle.balance,0);assert.equal(rows('gift_castle_receipts'),3);
  assert.equal(rows('box_crystal_shop_receipts'),2);assert.equal(rows('magic_purchases'),0);
  assert.equal(p.profile().coins,44000);assert.equal(p.profile().inventory.items.length,2);
  at(end);assert.equal(send(order).castle.paid,0);
  const fresh=createStore({now,filename,getLiveActor:k=>actors.get(k)});
  try{
    const copy=fresh.giftCastleAction(a,order,p.context);
    assert.deepEqual(copy.receipt,paid.receipt);assert.ok(copy.replayed);
    assert.deepEqual(copy.profile,p.profile());assert.equal(copy.boxCrystals.balance,0);
  }finally{fresh.close();}
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(store.getBoxCrystals(a).boxCrystals.mallPoints,0);
});

test('六一城堡 · 平时手动开始七天重温，跨进活动日按同一本日历，七天后可再开',t=>{
  const {read,cmd,send,at,p}=setup(t,start-2*day+31000);
  const b=cmd('start'),opened=send(b);
  assert.equal(opened.castle.mode,'replay');assert.equal(opened.castle.start,start-2*day);
  assert.equal(opened.castle.days[6].day,start+4*day);
  assert.equal(opened.castle.left,1);assert.equal(p.profile().inventory.items.length,0);
  assert.equal(send(b).replayed,true);assert.throws(()=>send(cmd('start')),{code:'CASTLE_TIME'});
  send();at(start-1);const old=cmd();at(start);assert.throws(()=>send(old),{code:'CASTLE_STALE'});
  assert.equal(read().castle.mode,'annual');send();
  assert.throws(()=>send(),{code:'CASTLE_USED'});
  at(end);send(cmd('start'));send();at(end+7*day-1);assert.equal(read().castle.left,1);
  at(end+7*day);assert.equal(read().castle.mode,'ready');assert.equal(send(cmd('start')).castle.left,1);
});

test('六一城堡 · 登录、原站台和当前票据，不能拿他人的收据或任意指定奖品、代价和数量',async t=>{
  let paused=false;
  const x=setup(t,start,{isDeploymentDraining:()=>paused});
  const {cmd,p,a,actors,store,read,b,send,rows}=x;
  const body=cmd(),api=await activityApi(t,x);
  assert.equal((await api(null,'gift-castle')).status,401);
  assert.equal((await api(p,'gift-castle/action',body,'https://elsewhere.invalid')).status,403);
  assert.equal((await api(b,'gift-castle/action',body)).status,409);
  assert.throws(()=>store.getGiftCastle(a,{}),{code:'CASTLE_ROOM'});
  for(const patch of [{price:8},{ticket:false},{item:'scepter'},{item:'16046'},{action:'exchange'},
    {item:'toString'},{action:'start'},{confirmed:false},{quantity:20},{balance:500},{requestId:'bad'},
    {action:'extra',price:0},{dayStart:start+1}])
    assert.throws(()=>send({...body,...patch}),{code:'CASTLE_FORM'});
  actors.get(a).owner=b.account;assert.throws(()=>send(body),{code:'CASTLE_ROOM'});
  p.visit('1',10);assert.throws(()=>send(body),{code:'CASTLE_STALE'});
  p.visit('4');assert.throws(()=>read(),{code:'CASTLE_ROOM'});
  p.visit('1');paused=true;assert.throws(()=>send(body),{code:'CASTLE_PAUSE'});paused=false;
  assert.equal(rows('gift_castle_receipts'),0);
  assert.equal((await api(p,'gift-castle')).castle.left,1);
  const reply=await api(p,'gift-castle/action',body);
  assert.equal(reply.status,200);assert.equal(reply.castle.left,0);
  paused=true;assert.deepEqual(send(body).receipt,reply.receipt);
  p.visit('4');assert.throws(()=>send(body),{code:'CASTLE_ROOM'});
  assert.equal(rows('gift_castle_receipts'),1);
});

test('六一城堡 · 自选前确认、取消、错单、断线后跨日查原收据，再从柜台定位道具',async t=>{
  const x=setup(t,start+day/2);
  const {cmd,send,read,at,fund}=x;
  fund(16);const initial=read();
  const panel=x=>counter('gift-castle','1','',{},structuredClone(x.profile));
  const ui=panel(initial);
  assert.equal(ui.requests[0].url,'/api/gift-castle');await ui.reply(initial);
  assert.ok(ui.btn('免费领取公主魔法棒')&&!ui.btn('加领公主魔法棒'));
  ui.btn('免费领取礼炮').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);assert.equal(read().castle.left,1);
  ui.btn('免费领取礼炮').click();ui.btn('确定').click();
  const free=ui.requests.at(-1).body;
  assert.equal(free.action,'claim');assert.equal(free.price,0);assert.equal(free.item,'libao');
  await ui.reply(send(free));
  assert.equal(ui.adopted.length,1);assert.ok(ui.btn('加领烟花棒'));
  ui.btn('加领烟花棒').click();
  let summary=ui.byId('list').children[0].textContent;
  assert.match(summary,/16 → 8/);assert.match(summary,/10 盒币/);
  ui.btn('再想想').click();assert.equal(ui.requests.length,2);
  const before=read();
  ui.btn('加领烟花棒').click();ui.btn('确定').click();
  const extra=ui.requests.at(-1).body;
  assert.equal(extra.action,'extra');assert.equal(extra.price,8);
  const got=send(extra);
  for(const corrupt of [x=>x.receipt.payment.crystalsSpent=1,x=>x.receipt.payment.itemId='giftCastle:libao',
      x=>x.receipt.payment.balanceAfter++,x=>x.receipt.after++,x=>x.castle.days[0].paid++,x=>x.receipt.slot++,
      x=>x.castle.ticket='?',x=>x.profile.inventory.items.pop(),x=>x.boxCrystals.balance++,x=>x.castle.left++,
      x=>x.receipt.payment.walletRevision++,x=>x.receipt.price=0,x=>x.receipt.payment.mallPointsAwarded=20,x=>x.receipt.changed=false]){
    const bad=panel(before);await bad.reply(structuredClone(before));
    bad.btn('加领烟花棒').click();bad.btn('确定').click();
    const v=structuredClone(got);v.receipt.requestId=v.receipt.payment.requestId=bad.requests.at(-1).body.requestId;
    corrupt(v);await bad.reply(v);
    assert.equal(bad.adopted.length,0);assert.ok(bad.btn('核对收据'));
  }
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));at(start+day);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,extra);
  await ui.reply(send(extra));
  assert.match(ui.byId('hint').textContent,/原收据/);assert.equal(ui.adopted.length,2);
  assert.equal(read().castle.left,1);assert.equal(read().castle.balance,8);
  ui.btn('去背包找烟花棒').click();assert.equal(ui.messages[0].destination,'sparkler');
  assert.equal(ui.messages[0].rule,'castle-gift');assert.equal(ui.messages[0].target.scene,'1');
});

test('六一城堡 · 平日只预览，体验前不领礼物。换站、错日历或错误奖品数据都不能采纳',async t=>{
  const {read,send}=setup(t,end+day);
  const panel=()=>counter('gift-castle','1','',{},read().profile);
  for(const change of [x=>x.castle.mode='annual',x=>x.castle.limit=2,x=>x.castle.stock[1].name='礼炮',
      x=>x.castle.stock[0].id='scepter',x=>x.castle.stock[1].price=1,x=>x.castle.scene='4',x=>x.castle.start=end,
      x=>x.castle.trialEnd=end,x=>x.castle.balance=-1,x=>x.castle.days.push({})]){
    const ui=panel(),v=read();change(v);await ui.reply(v);assert.ok(ui.btn('刷新')&&!ui.btn('开始七天重温'));
  }
  const ui=panel();await ui.reply(read());assert.ok(ui.btn('免费领取礼炮').disabled);
  ui.btn('开始七天重温').click();ui.btn('确定').click();await ui.reply(send(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,0);assert.equal(ui.btn('免费领取礼炮').disabled,false);
  ui.btn('免费领取礼炮').click();ui.btn('确定').click();
  ui.owner.server=20;ui.events['box:profile']();
  await ui.reply(send(ui.requests.at(-1).body));assert.equal(ui.adopted.length,0);
  assert.equal(ui.messages[0].type,'box-world-close-game');
});

test('六一城堡 · 两个窗口同时领取，免费重发只入包一次，两份加领确认也只付一次',async t=>{
  const x=setup(t,start+120000),{p,cmd,fund,read,rows,at}=x;
  const signals=[];
  const call=await activityApi(t,x,{onProfile:p=>signals.push(p.revision)}),post=body=>call(p,'gift-castle/action',body);
  fund(24);
  const one=cmd('claim','qingteng');
  const twins=await Promise.all([post(one),post(one)]);
  assert.deepEqual(twins.map(v=>v.status),[200,200]);
  assert.deepEqual(twins.map(v=>v.replayed).sort(),[false,true]);
  assert.deepEqual(twins[0].receipt,twins[1].receipt);
  assert.deepEqual(signals,[p.profile().revision]);
  const orders=[cmd('extra','sparkler'),cmd('extra','bubblegum')];
  const race=await Promise.all(orders.map(post));
  assert.deepEqual(race.map(v=>v.status).sort(),[200,409]);
  const result=race.find(v=>v.status===200),i=race.indexOf(result);
  assert.equal(result.receipt.item,orders[i].item);
  assert.equal(read().castle.balance,16);assert.equal(read().castle.paid,1);
  assert.equal(rows('box_crystal_shop_receipts'),1);assert.equal(rows('gift_castle_receipts'),2);
  assert.deepEqual(p.profile().inventory.items.map(r=>r[1]),['qingteng',orders[i].item]);
  at(start+119999);
  assert.throws(()=>read(),{code:'CASTLE_CLOCK'});
  at(start+120001);
  assert.equal((await post(orders[i])).replayed,true);
  assert.equal(signals.length,2);assert.ok(signals[0]<signals[1]);
  assert.equal(signals[1],p.profile().revision);
  at(end);
  assert.equal((await post(cmd('start'))).receipt.changed,false);assert.equal(signals.length,2);
  assert.equal(read().castle.balance,16);
});
