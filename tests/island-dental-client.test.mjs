import test from 'node:test';
import assert from 'node:assert/strict';
import {createAntMall} from '../server/ant-mall.mjs';
import {supplies,islandItems} from '../server/island-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

const start=Date.parse('2012-09-20T00:00:00+08:00'),end=start+86400000;
const item='10263',title='利牙八哥';
const actor={account:'90710263',server:3,scene:'termitarium'};
const copy=value=>JSON.parse(JSON.stringify(value));
const visible=e=>e.elements.filter(n=>n.isConnected).map(n=>n.textContent).join('\n');
function click(e,name){
  const b=e.btn(name);assert.ok(b&&!b.disabled,name);b.click();return b;
}
// Real quote and coin settlement logic, with only an in-memory wallet and bag.
async function shop({at=start,coins=1000,owned=false,listed=false,route='#shop',edit}={}){
  const profile={...actor,coins,revision:8,outfit:{hat:'default'},
    inventory:{items:[],gems:[],caps:owned?[[item,title,0,'Infinity']]:[]}};
  const mall=createAntMall({
    wallet:()=>({getBoxCrystals:()=>({boxCrystals:{revision:1,balance:400,mallPoints:10}})}),
    activeTrial:()=>null,reserved:(_,id)=>id===item&&listed,
    shopPurchased(){},isDeploymentDraining:()=>false
  });
  const island={...actor,rule:'local-island-v1',items:islandItems.map(i=>({...i,quantity:0})),
    games:[],supplies,tokens:[],camps:[],journal:{posts:[],trips:[],fossils:[]}};
  const read=(time=at)=>({island,profile:copy(profile),...mall.quote(profile,time)});
  function pay(time=at){
    const receipt={...e.requests.at(-1).body,at:time};
    mall.buy(profile,receipt,actor);profile.revision++;
    return receipt;
  }
  const e=counter('island',actor.scene,route,{IslandBoard},copy(profile)),snapshot=read();
  edit?.(snapshot);await e.reply(snapshot);
  return {e,read,pay};
}

test('爱牙日 · 切换前后用北京时间的服务端报价，同期天秤座沿用既有价格',async()=>{
  for(const [at,price] of [[start-1,920],[start,100],[end-1,100],[end,920],[Date.parse('2026-09-20T03:00:00Z'),100]]){
    const {e,read}=await shop({at,coins:price});
    assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/island');
    assert.equal(e.elements.filter(n=>n.isConnected&&n.className==='ticket').length,supplies.length);
    const entry=click(e,title);entry.click();
    assert.equal(e.byId('title').textContent,'蚂蚁商城 · 全国爱牙日');
    assert.match(visible(e),/本机每年.*补绘/);
    assert.equal(read().dentalHat.price,price);
    assert.equal(visible(e).includes('原价 920 盒币'),price===100);
    click(e,'同期上新 · 天秤座');
    assert.equal(read().otherStars.find(x=>x.id==='10264').price,199);
    click(e,'购买天秤座');assert.match(visible(e),/199 盒晶/);click(e,'再想想');
    click(e,'返回蚂蚁商城');click(e,title);click(e,'购买利牙八哥');
    assert.ok(visible(e).includes('余额 '+price+' → 0 盒币'));
    click(e,'再想想');assert.equal(e.requests.length,1);
  }
});

test('八个方向共用公民背包五张补绘，切换冠军柜和爱牙日柜不混用朝向',async()=>{
  const {e}=await shop();
  click(e,title);
  const view=e.elements.find(n=>n.isConnected&&n.alt==='利牙八哥 · 正面');
  for(let i=0;i<8;i++){
    assert.equal(view.src,'dental/10263-'+Math.min(i,8-i)+'.svg');
    assert.equal(view.className==='flipped',i>4);
    click(e,'向右转');
  }
  click(e,'向左转');assert.equal(view.src,'dental/10263-1.svg');
  click(e,'返回蚂蚁商城');click(e,'冠军盒帽');
  assert.ok(e.elements.some(n=>n.isConnected&&n.alt==='爱心烛焰 · 正面'&&n.src.endsWith('10353-v1.png')));
  click(e,'返回蚂蚁商城');click(e,title);
  assert.ok(e.elements.some(n=>n.isConnected&&n.alt==='利牙八哥 · 左前方'));
  assert.equal(e.requests.length,1);
});

test('特价和日常价分别确认，取消无写入，双击只扣一次，购买后自主去背包试戴',async()=>{
  for(const [at,price] of [[start,100],[end,920]]){
    const {e,read,pay}=await shop({at});
    click(e,title);click(e,'购买利牙八哥');
    const old=e.btn('确定');click(e,'再想想');old.click();assert.equal(e.requests.length,1);
    click(e,'购买利牙八哥');const yes=click(e,'确定');yes.click();
    assert.equal(e.requests.length,2);const {body,url,method}=e.requests.at(-1);
    assert.equal(url,'/api/island/action');assert.equal(method,'POST');
    assert.deepEqual(copy(body),{action:'ant-hat',scene:actor.scene,server:actor.server,item,price,currency:'coins',
      ticket:read().dentalHat.ticket,requestId:body.requestId,confirmed:true});
    const receipt=pay();await e.reply({...read(),receipt,replayed:false});
    assert.equal(e.adopted.length,1);assert.equal(e.owner.coins,1000-price);
    assert.deepEqual(e.owner.inventory.caps,[[item,title,0,'Infinity']]);
    assert.equal(e.owner.outfit.hat,'default');assert.ok(!e.btn('购买利牙八哥'));
    click(e,'试戴利牙八哥');
    assert.deepEqual(copy(e.messages),[{type:'box-world:journey-go',rule:'ant-hat',target:actor,destination:item}]);
  }
});

test('跨午夜核对按原收据显示，旧报价过期不擅自用原价购买',async()=>{
  const {e,pay,read}=await shop({at:end-1});
  click(e,title);click(e,'购买利牙八哥');click(e,'确定');
  const original=copy(e.requests.at(-1).body),receipt=pay();
  e.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  click(e,'核对收据');assert.deepEqual(copy(e.requests.at(-1).body),original);
  await e.reply({...read(end),receipt,replayed:true});
  assert.equal(e.owner.coins,900);assert.match(visible(e),/原收据.*1000 → 900/);
  assert.ok(e.btn('试戴利牙八哥'));assert.ok(!e.btn('购买利牙八哥'));

  const other=await shop({at:end-1});click(other.e,title);click(other.e,'购买利牙八哥');click(other.e,'确定');
  assert.throws(()=>other.pay(end),/刷新后再确认/);
  other.e.pending.shift().reject(Object.assign(Error('报价已变'),{status:409}));
  await new Promise(resolve=>setImmediate(resolve));assert.ok(!other.e.btn('核对收据'));
  click(other.e,'刷新');assert.equal(other.e.requests.at(-1).method,'GET');await other.e.reply(other.read(end));
  click(other.e,'购买利牙八哥');assert.match(visible(other.e),/1000 → 80/);
  click(other.e,'再想想');assert.equal(other.e.adopted.length,0);
  assert.equal(other.e.requests.filter(req=>req.method==='POST').length,1);
});

test('缺盒币、已持有、寄售与换站不误购，离开后不采用回执',async()=>{
  const cheap=await shop({coins:99});click(cheap.e,title);
  assert.ok(cheap.e.btn('购买利牙八哥').disabled);assert.match(visible(cheap.e),/还差 1 盒币/);
  const expensive=await shop({at:end,coins:100});click(expensive.e,title);
  assert.ok(expensive.e.btn('购买利牙八哥').disabled);assert.match(visible(expensive.e),/还差 820 盒币/);
  const owned=await shop({owned:true});click(owned.e,title);assert.ok(!owned.e.btn('购买利牙八哥'));
  owned.e.owner.server++;owned.e.btn('试戴利牙八哥').click();assert.equal(owned.e.messages.length,0);
  const reserved=await shop({listed:true});click(reserved.e,title);
  assert.ok(!reserved.e.btn('购买利牙八哥'));assert.ok(!reserved.e.btn('试戴利牙八哥'));
  assert.match(visible(reserved.e),/跳蚤市场寄售中/);
  const {e,pay,read}=await shop();click(e,title);click(e,'购买利牙八哥');click(e,'确定');
  const receipt=pay();e.events.pagehide();await e.reply({...read(),receipt,replayed:false});
  assert.equal(e.adopted.length,0);
});

test('拒绝缺失或误套八折的报价、错单和错误扣款',async()=>{
  for(const edit of [
    x=>delete x.dentalHat,x=>x.dentalHat.id='10234',x=>x.dentalHat.name='利牙哥',
    x=>x.dentalHat.price=736,x=>x.dentalHat.price=920,x=>x.dentalHat.listPrice=900,
    x=>x.dentalHat.points=1,x=>x.dentalHat.currency='crystals',x=>x.dentalHat.expiresAt=end+1,
    x=>x.antQuotedAt=end,x=>x.dentalHat.owned=true,x=>x.dentalHat.bonuses={strength:1}
  ]){
    const {e}=await shop({edit});assert.ok(!e.btn(title));assert.ok(e.btn('刷新'));
  }
  for(const edit of [
    x=>x.receipt.price=920,x=>x.receipt.expiresAt=null,x=>x.receipt.payment.itemId='10234',
    x=>x.receipt.payment.coinsSpent=920,x=>x.receipt.payment.balanceAfter=999,
    x=>x.profile.inventory.caps.shift(),x=>x.profile.coins=999
  ]){
    const {e,pay,read}=await shop();click(e,title);click(e,'购买利牙八哥');click(e,'确定');
    const receipt=pay(),result={...read(),receipt,replayed:false};edit(result);await e.reply(result);
    assert.equal(e.adopted.length,0);assert.ok(e.btn('核对收据'));assert.ok(!e.btn('试戴利牙八哥'));
  }
});
