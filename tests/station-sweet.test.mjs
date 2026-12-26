import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {lifeCatalog} from '../server/life-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {magicCount} from '../server/magic-catalog.mjs';

const midnight=Date.parse('2012-10-11T00:00:00+08:00'),day=86400000;
const pieces=['14109','14128','14139','14108','14133','14136','14121'];
function setup(t,at=midnight,options={}){
  const env=sceneActivity(t,options),{player,store,db,now,tick}=env;
  tick(at-now());
  const p=player('蜜糖小屋','1'),q=player('小小月台','1'),a=p.account;
  const get=(who=p)=>store.getStationSweet(who.account,who.context);
  const order=(action='daily',who=p)=>{
    const {sweet:s}=get(who),box=action==='box';
    return {action,confirmed:true,item:box?s.box.id:s.today,ticket:box?s.boxTicket:s.ticket,day:s.day,requestId:randomUUID()};
  };
  const send=(body,who=p)=>store.stationSweetAction(who.account,body,who.context);
  const trial=()=>{
    p.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
    store.dreamTrialAction(a,{action:'claim',day,slot,ticket,confirmed:true,requestId:randomUUID()},p.context);
    p.visit('1');
    return get().sweet.trialUntil;
  };
  const change=fn=>{
    const profile=p.profile();fn(profile.inventory);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  };
  return {...env,p,q,a,get,order,send,trial,change};
}

test('每日送家具 · 北京时间七款不同，跨年、跳日、换站、送出及原单重查',t=>{
  const {p,q,a,store,get,order,send,tick}=setup(t,midnight-1);
  const old=order();assert.equal(get().sweet.annual,false);tick();
  assert.throws(()=>send(old),{code:'SWEET_HOME_DAY'});
  const {items}=get().sweet;
  assert.deepEqual(items.map(g=>g.id),pieces);assert.ok(items.every(g=>existsSync('public'+g.image)));
  const before=p.profile(),receipts=[];
  for(let i=0;i<7;i++){
    const s=get().sweet,body=order();
    assert.equal(s.today,pieces[i]);assert.ok(s.canClaim&&s.annual);
    assert.throws(()=>send({...body,item:pieces[(i+1)%7]}),{code:'SWEET_HOME_STALE'});
    const paid=send(body);receipts.push([body,paid.receipt]);
    assert.equal(paid.replayed,false);assert.equal(paid.receipt.quantity,1);
    assert.equal(paid.sweet.items[i].owned,1);assert.equal(paid.sweet.items[i].received,s.day);
    assert.equal(paid.sweet.canClaim,false);assert.equal(paid.sweet.ticket,null);
    assert.throws(()=>send({...body,requestId:randomUUID()}),{code:'SWEET_HOME_TAKEN'});
    if(i<6)tick(day);
  }
  assert.equal(p.profile().coins,before.coins);assert.deepEqual(p.profile().inventory.items,before.inventory.items);
  assert.deepEqual(p.profile().inventory.furniture.map(x=>x[0]),pieces);
  tick(day-1);assert.ok(get().sweet.annual);tick();
  assert.equal(get().sweet.annual,false);assert.equal(get().sweet.today,null);
  store.respondFriend(q.account,store.requestFriend(a,q.account).request.id,'accept');
  store.giftHome(a,{recipient:q.account,itemId:pieces[0],quantity:1});
  assert.equal(get().sweet.items[0].owned,0);assert.equal(get().sweet.canClaim,false);
  assert.equal(get(q).sweet.today,pieces[0]);assert.equal(get(q).sweet.items[0].owned,1);
  p.visit('1',20);
  for(const [cmd,result] of receipts){
    const r=send(cmd);assert.equal(r.replayed,true);assert.deepEqual(r.receipt,result);
  }
  assert.equal(p.profile().inventory.furniture.length,6);
  tick(358*day);assert.equal(get().sweet.today,pieces[0]);assert.equal(get().sweet.canClaim,false);
});

test('每日送家具 · 仅领当日款，漏领按序重温，普通家具可以购买和摆放',t=>{
  const {a,p,store,tick,get,order,send}=setup(t,midnight+6*day);
  send(order());assert.equal(get().sweet.today,pieces[6]);tick(day);
  send(order());assert.equal(get().sweet.today,pieces[0]);assert.equal(get().sweet.canClaim,false);
  tick(day);assert.equal(get().sweet.today,pieces[1]);
  const room='mushroom1';p.visit(room);
  for(const itemId of [pieces[6],pieces[0]]){
    const order={action:'place',room,itemId,x:456,y:421};
    const {placement}=store.homeAction(a,order);assert.ok(placement.id);
    assert.throws(()=>store.homeAction(a,order),{code:'FURNITURE_UNAVAILABLE'});
    store.homeAction(a,{action:'store',placementId:placement.id});
  }
  store.homeAction(a,{action:'buy',itemId:pieces[1],quantity:1});p.visit('1');
  assert.equal(send(order()).sweet.items[1].owned,2);
});

test('每日送家具 · 密使可另领梳妆台和一支魔法棒，过期也可摆放和查原单',t=>{
  const {p,q,a,trial,store,get,order,send,now,tick}=setup(t,midnight+5*day);
  const normal=order(),vip={...order('box'),ticket:normal.ticket};
  assert.equal(get().sweet.boxTicket,null);assert.throws(()=>send(vip),{code:'SWEET_HOME_TRIAL'});
  const end=trial(),cmd=order('box');assert.ok(end>now());assert.notEqual(cmd.ticket,normal.ticket);
  const {sweet:s,receipt}=send(cmd);
  assert.equal(s.box.prop.owned,1);assert.equal(s.box.owned,1);assert.equal(s.boxTicket,null);
  assert.equal(s.ticket,normal.ticket);send(normal);
  assert.equal(magicCount(p.profile().inventory.items,'princessWand'),1);
  assert.throws(()=>send({...cmd,requestId:randomUUID()}),{code:'SWEET_HOME_TAKEN'});
  tick(end-now());assert.equal(get().sweet.trialUntil,null);
  assert.deepEqual(send(cmd).receipt,receipt);
  const itemId='14138',room='mushroom1',home=body=>store.homeAction(a,body);
  store.respondFriend(q.account,store.requestFriend(a,q.account).request.id,'accept');
  p.visit(room);const cat=lifeCatalog();
  assert.equal(cat.sweetVanity.id,itemId);assert.ok(existsSync('public'+cat.sweetVanity.image));
  assert.ok(!cat.furniture.some(it=>it.id===itemId));
  assert.equal(fleaItemDescriptor('furniture',[itemId,'甜心梳妆台',0,'Infinity']),null);
  assert.throws(()=>home({action:'buy',itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>home({action:'sellFurniture',room,itemId}),{code:'FURNITURE_NOT_FOUND'});
  assert.throws(()=>store.giftHome(a,{recipient:q.account,itemId,quantity:1}),{code:'FURNITURE_NOT_FOUND'});
  const place={action:'place',room,itemId,x:440,y:433},placementId=home(place).placement.id;
  assert.throws(()=>home(place),{code:'FURNITURE_UNAVAILABLE'});
  home({action:'move',placementId,x:515,y:444,rotation:180});
  const guest=store.getHome(q.account,a).home;
  assert.equal(guest.placements.at(-1).itemId,itemId);assert.equal(guest.placements.at(-1).rotation,180);
  assert.ok(!guest.inventory.some(it=>it.itemId===itemId));
  assert.equal(home({action:'store',placementId}).home.inventory.find(it=>it.itemId===itemId).available,1);
});

test('每日送家具 · 密使过期、两种库存满和收据写入失败都不发半盒',t=>{
  const {trial,send,order,db,p,change,get,now,tick}=setup(t,midnight+4*day);
  const end=trial(),gift=order('box'),one=order();
  change(g=>g.furniture=Array.from({length:200},()=>['14001','花盆',0,'Infinity']));
  for(const v of [gift,one])assert.throws(()=>send(v),{code:'SWEET_HOME_FULL'});
  change(g=>{g.furniture=[];g.items=[['公主魔法棒','princessWand',3,1000000]];});
  assert.throws(()=>send(gift),{code:'SWEET_HOME_ITEMS'});
  assert.deepEqual(p.profile().inventory.furniture,[]);assert.equal(get().sweet.box.received,null);
  change(g=>g.items[0][3]=7);
  db.exec("CREATE TRIGGER bad_gift BEFORE INSERT ON station_sweet_gifts BEGIN SELECT RAISE(ABORT,'pause'); END;");
  const before=p.profile();assert.throws(()=>send(gift),/pause/);assert.deepEqual(p.profile(),before);
  db.exec('DROP TRIGGER bad_gift');
  assert.equal(send(one).sweet.box.prop.owned,7);tick(end-now());
  assert.throws(()=>send(gift),e=>['SWEET_HOME_DAY','SWEET_HOME_TRIAL'].includes(e.code));
  assert.equal(get().sweet.box.owned,0);assert.equal(get().sweet.box.prop.owned,7);
});

test('每日送家具 · 账号与站台独立校验，并发、暂停、重试和离场',async t=>{
  let pause=false;
  const env=setup(t,midnight,{isDeploymentDraining:()=>pause});
  const {p,q,order,send,actors}=env,call=await activityApi(t,env);
  const path='station-sweet',post=(b,u=p)=>call(u,path+'/action',b);
  const first=order();
  assert.equal((await call(null,path)).status,401);assert.equal((await call(p,path)).status,200);
  assert.equal((await post(first,q)).status,409);
  for(const x of [{confirmed:false},{quantity:2},{action:'give'},{day:1},{item:14109}]){
    assert.equal((await post({...first,...x})).status,400);
  }
  p.visit('1',20);assert.throws(()=>send(first),{code:'SWEET_HOME_STALE'});
  const body=order();pause=true;assert.equal((await post(body)).status,503);pause=false;
  const responses=await Promise.all([post(body),post(order())]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.equal(p.profile().inventory.furniture.length,1);
  const won=responses.find(r=>r.status===200).receipt;
  const exact={...body,requestId:won.requestId};pause=true;
  assert.deepEqual((await post(exact)).receipt,won);
  assert.throws(()=>send({...exact,item:pieces[1]}),{code:'SWEET_HOME_REUSE'});
  p.visit('4');assert.equal((await post(exact)).status,409);
  p.visit('1');actors.delete(p.account);assert.equal((await call(p,path)).status,409);
});

test('每日送家具 · 取消、断线、次日重查、家装跳转和不可信回包',async t=>{
  const {p,get,order,send,trial,tick}=setup(t);
  const client=()=>counter('station-sweet','1','',{},p.profile());
  const ui=client();await ui.reply(get());assert.equal(ui.requests[0].url,'/api/station-sweet');
  ui.btn('免费领').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('免费领').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);
  const cmd=ui.requests[1].body;send(cmd);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick(day);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,cmd);
  await ui.reply(send(cmd));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.adopted.length,1);ui.btn('去摆甜心沙发').click();
  const msg=ui.messages.at(-1);assert.equal(msg.rule,'stationSweet');assert.equal(msg.destination,pieces[0]);
  assert.equal(msg.target.account,p.account);
  trial();const vip=client();await vip.reply(get());vip.btn('免费领礼盒').click();vip.btn('确定').click();
  const cmd2=vip.requests.at(-1).body,paid=send(cmd2);
  const bad=structuredClone(paid);bad.receipt.prop.owned++;
  await vip.reply(bad);assert.equal(vip.adopted.length,0);
  vip.btn('核对收据').click();await vip.reply(send(cmd2));assert.equal(vip.adopted.length,1);
  vip.btn('查看魔法棒').click();assert.equal(vip.messages.at(-1).destination,'princessWand');
  for(const change of [s=>s.items.pop(),s=>s.today=pieces[2],s=>s.items[1].owned++,
    s=>s.items[0].image=s.items[2].image,s=>s.items.reverse(),s=>s.box.received=null,
    s=>s.box.name='其他',s=>s.box.prop.quantity=4,s=>s.box.prop.owned=2,s=>s.ticket=null,
    s=>s.annual=false,s=>s.localContents=false]){
    const err=client(),v=get();change(v.sweet);await err.reply(v);
    assert.ok(!err.btn('免费领'));assert.ok(err.btn('刷新'));assert.equal(err.adopted.length,0);
  }
});
