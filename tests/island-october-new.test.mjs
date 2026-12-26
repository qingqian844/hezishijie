import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

const start=Date.parse('2012-10-11T00:00:00+08:00'),day=86400000,end=start+7*day;
const ids=['10268','10270','10269'],names=['天蝎座','大灰狼帽','猎人帽'];
const shelf=v=>v.octoberHats;
import vm from 'node:vm';
import fs from 'node:fs';
import {coinHatInfo} from '../server/ant-mall.mjs';

function setup(t,when=start,options={}){
  const x=sceneActivity(t,options),{db,store,player,now,tick}=x;
  tick(when-now());
  const p=player('十月童话','termitarium'),a=p.account;
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',1503000) WHERE account=?").run(a);
  const read=()=>store.getIsland(a,p.context);
  const rows=()=>shelf(read()),prices=()=>rows().map(g=>g.price);
  const order=i=>{
    const {id:item,ticket,price,currency}=rows()[i];
    return {action:'ant-hat',item,ticket,price,currency,scene:'termitarium',server:p.profile().server,
      requestId:randomUUID(),confirmed:true};
  };
  const claim=()=>{
    p.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
    store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
    p.visit('termitarium');
  };
  const buy=body=>store.islandAction(a,body,p.context);
  const fund=()=>store.exchangeBoxCrystals(a,{quantity:1500,requestId:randomUUID(),coinsPerCrystal:1000});
  return {...x,p,a,fund,read,prices,rows,order,buy,claim};
}

test('十月上新 · 只是同店新货，不混入上一期八折，三种报价和图源独立',t=>{
  const {rows,read,claim,tick}=setup(t,start);
  const check=()=>{
    assert.deepEqual(rows().map(g=>[g.id,g.name,g.price,g.listPrice,g.currency,g.points,g.expiresAt]),[
      ['10268','天蝎座',199,199,'crystals',20,null],['10270','大灰狼帽',99,99,'crystals',10,null],
      ['10269','猎人帽',1000,1000,'coins',0,null]
    ]);
    assert.equal(new Set(rows().map(g=>g.ticket)).size,3);
    assert.equal(read().otherStars.some(g=>ids.includes(g.id)),false);
  };
  check();assert.equal(read().gemini.price,159);tick(end-start);check();
  assert.equal(read().gemini.price,199);claim();assert.equal(read().gemini.price,159);check();
  assert.equal(coinHatInfo('10270'),null);assert.equal(coinHatInfo('10268'),null);
  assert.deepEqual(coinHatInfo('10269'),{name:'猎人帽',icon:'/legacy/life/episode2/theater-hunter-cap-v1.png'});
});

test('十月上新 · 盒币与盒晶独立、额外字段或旧报价不扣费，购买后可试戴，隔周查原收据',t=>{
  const {order,store,p,a,fund,buy,read,rows,tick}=setup(t,end);
  assert.throws(()=>buy(order(1)),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  const stale=order(2);fund();
  assert.throws(()=>buy(stale),{code:'ISLAND_QUOTE'});
  for(let i=0;i<3;i++){
    const req=order(i);
    for(const field of [{currency:i===2?'crystals':'coins'},{quantity:1},{item:'10221'},{confirmed:false}]){
      assert.throws(()=>buy({...req,...field}),{status:400});
    }
    assert.throws(()=>buy({...req,price:req.price-1}),{code:'ISLAND_QUOTE'});
  }
  const original=p.profile().outfit.hat,orders=[];
  for(const i of [0,1,2]){
    const body=order(i),reply=buy(body),paid=reply.receipt.payment;
    assert.equal(paid.itemId,ids[i]);assert.equal(paid.currency,i===2?'coins':'crystals');
    assert.equal(paid.coinsSpent??paid.crystalsSpent,[199,99,1000][i]);
    orders.push([body,reply.receipt]);assert.equal(rows()[i].owned,true);
    assert.throws(()=>buy(order(i)),{code:'ISLAND_OWNED'});
    assert.equal(p.profile().outfit.hat,original);
  }
  assert.equal(p.profile().coins,2000);assert.equal(read().boxCrystals.balance,1202);assert.equal(read().boxCrystals.mallPoints,30);
  assert.deepEqual(p.profile().inventory.caps.map(c=>c.slice(0,2)),ids.map((id,i)=>[id,names[i]]));
  for(const hat of ids)assert.equal(store.updateProfile(a,{outfit:{hat}}).outfit.hat,hat);
  for(const i of [0,1])assert.throws(()=>store.purchase(a,ids[i],{price:[199,99][i],currency:'crystals',requestId:randomUUID()}),{code:'ALREADY_OWNED'});
  tick(14*day);
  for(const [req,bill] of orders){
    const again=buy(req);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,bill);
  }
  assert.equal(read().boxCrystals.balance,1202);assert.equal(p.profile().coins,2000);
});

test('十月上新 · 猎人帽用本机剧场配图，八向的帽檐跟随盒盖，镜像只翻帽子',()=>{
  const window={};
  vm.runInNewContext(fs.readFileSync('public/legacy/local-inventory.js','utf8'),{window,document:{}});
  const hat=window.BoxInventory.describeHat,icon=coinHatInfo('10269').icon;
  const src=fs.readFileSync('public'+icon);
  assert.deepEqual([src.readUInt32BE(16),src.readUInt32BE(20)],[1536,1024]);
  for(let dir=0;dir<8;dir++){
    const g=hat('10269',dir),other=hat('10035',dir);
    assert.equal(g.src,icon.slice(8));assert.equal(g.id,'10269');
    assert.equal(g.mirror,(3-dir+8)%8<=2);assert.equal(g.seatStrategy,'surface');
    assert.ok(g.showFoot&&g.showBody&&g.headAnchor.placementAlreadyApplied);
    const [x,y]=g.headAnchor.source,[u,v]=other.headAnchor.target;
    assert.ok(Math.abs(g.left+(g.mirror?1536-x:x)*g.width/1536-u)<1e-7);
    assert.ok(Math.abs(g.top+y*g.height/1024-v)<1e-7);
  }
});

test('十月上新 · 普通商城先买、换站、挂摊与抢购同一顶，旧票据不再扣款',async t=>{
  let draining=false;
  const x=setup(t,end,{isDeploymentDraining:()=>draining}),{store,p,a,buy,read,rows,order,fund,tick}=x;
  fund();
  const call=await activityApi(t,x),post=body=>call(p,'island/action',body);
  for(const i of [0,1]){
    store.purchase(a,ids[i],{currency:'crystals',price:[199,99][i],requestId:randomUUID()});
    assert.equal(rows()[i].owned,true);assert.throws(()=>buy(order(i)),{code:'ISLAND_OWNED'});
  }
  const cmd=order(2);p.visit('termitarium',20);
  assert.throws(()=>buy({...cmd,server:20}),{code:'ISLAND_QUOTE'});
  p.visit('termitarium');draining=true;
  assert.throws(()=>buy(cmd),{code:'ISLAND_PAUSE'});draining=false;
  const requests=[cmd,order(2)],result=await Promise.all(requests.map(post));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  draining=true;
  const again=await post(requests[result.findIndex(r=>r.status===200)]);
  assert.ok(again.replayed);draining=false;
  assert.equal(p.profile().coins,2000);assert.equal(read().boxCrystals.balance,1202);assert.equal(read().boxCrystals.mallPoints,30);
  tick(day/2);
  store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
  const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
  const {stall}=trade({action:'rent',slot:1});
  trade({action:'list',stallId:stall.stallId,category:'caps',itemId:'10269',quantity:1,unitPrice:100});
  p.visit('termitarium');assert.ok(rows()[2].listed);assert.equal(rows()[2].owned,false);
  assert.throws(()=>buy(order(2)),{code:'ISLAND_OWNED'});
  p.visit('4');assert.equal(read().octoberHats,undefined);
});

test('十月上新 · 两个入口、撤销、重试、试戴与三款报价核对',async t=>{
  const x=setup(t,end-1),{p,read,fund,tick}=x;
  fund();const call=await activityApi(t,x);
  const client=()=>counter('island','termitarium','#shop',{IslandBoard},p.profile());
  const ui=client();await ui.reply(read());
  ui.btn('星座八折').click();ui.btn('十月上新').click();
  assert.ok(names.every(n=>ui.btn('购买'+n)));ui.btn('购买大灰狼帽').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);
  ui.btn('返回蚂蚁商城').click();ui.btn('十月上新').click();
  ui.btn('购买猎人帽').click();const yes=ui.btn('确定');yes.click();yes.click();
  const body=ui.requests.at(-1).body;assert.equal(body.price,1000);assert.equal(body.currency,'coins');assert.equal(body.item,'10269');
  assert.equal(ui.requests.length,2);
  const paid=await call(p,'island/action',body);assert.equal(paid.status,200);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick();
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(await call(p,'island/action',body));
  assert.match(ui.byId('hint').textContent,/原收据/);assert.equal(ui.adopted.length,1);
  assert.equal(ui.adopted[0].coins,2000);assert.equal(ui.adopted[0].inventory.caps.length,1);
  ui.btn('十月八款星座帽').click();ui.btn('下一页 · 巨蟹到天秤').click();ui.btn('十月上新').click();
  ui.btn('试戴猎人帽').click();const msg=ui.messages.at(-1);
  assert.equal(msg.rule,'ant-hat');assert.equal(msg.destination,'10269');assert.equal(msg.target.account,p.account);
  for(const edit of [
    v=>delete v.octoberHats,v=>v.octoberHats.pop(),v=>v.octoberHats.reverse(),v=>v.octoberHats[0].name='天秤座',
    v=>v.octoberHats[0].price=159,v=>v.octoberHats[0].expiresAt=end+day,v=>v.octoberHats[1].points=0,
    v=>v.octoberHats[1].listPrice=100,v=>v.octoberHats[2].currency='crystals',v=>v.octoberHats[2].owned=false]){
    const bad=read();edit(bad);const testUI=client();await testUI.reply(bad);
    assert.equal(testUI.adopted.length,0);assert.ok(!testUI.btn('十月上新'));assert.ok(testUI.btn('刷新'));
  }
});
