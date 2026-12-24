import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {MALL_POINTS} from '../server/mall-points.mjs';
import {zodiacPrice,zodiacShow} from '../server/zodiac-sale.mjs';

const names='白羊座 金牛座 双子座 巨蟹座 狮子座 处女座 天秤座 天蝎座 射手座 摩羯座 水瓶座 双鱼座'.split(' ');
const ids=names.map(name=>CATALOG.find(item=>item.name===name).id);
const start=Date.parse('2013-04-25T00:00:00+08:00'),end=Date.parse('2013-05-02T00:00:00+08:00');
const order=(itemId,price=119)=>({itemId,price,currency:'crystals',requestId:randomUUID()});
function fixture(t,at){
  const x=sceneActivity(t),move=time=>x.tick(time-x.now());move(at);
  const p=x.player('星空','1'),a=p.account;
  x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',2000000) WHERE account=?").run(a);
  x.store.exchangeBoxCrystals(a,{quantity:2000,requestId:randomUUID(),coinsPerCrystal:1000});
  const wallet=()=>x.store.getBoxCrystals(a).boxCrystals;
  const records=()=>x.db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts WHERE account=?').get(a).n;
  return {...x,p,a,wallet,records,move};
}

test('星座展按北京时间重温，十二款都从原价算六折，不叠金牛和巨蟹的八折，不改常设目录',()=>{
  const before=structuredClone(CATALOG);
  for(const [time,active,next] of [[start-1,false,start],[start,true,end],[end-1,true,end],
    [end,false,Date.parse('2014-04-25T00:00:00+08:00')]]){
    const show=zodiacShow(time);
    assert.deepEqual(show,{ids,active,serverTime:time,changeAt:next});
    let count=0;
    for(const item of CATALOG){
      const quoted=zodiacPrice(item,show);
      if(!active||!ids.includes(item.id))assert.equal(quoted,item);
      else{
        assert.deepEqual(quoted,{...item,price:119,originalPrice:199,discountLabel:'6折',zodiacUntil:end});
        count++;
      }
    }
    assert.equal(count,active?12:0);
  }
  assert.deepEqual(CATALOG,before);
  assert.equal(zodiacShow(Date.parse('2028-04-30T23:59:59+08:00')).active,true);
});

test('商城十二款原名依次买入，余额、积分、背包和收据一致，重复并发不再付款',async t=>{
  const x=fixture(t,start-1),call=await activityApi(t,x),post=q=>call(x.p,'shop/purchase',q);
  const pre=await call(null,'catalog');
  assert.equal(pre.zodiac.active,false);
  assert.deepEqual(ids.map(id=>pre.items.find(row=>row.id===id).price),[199,159,199,159,199,199,199,199,199,199,199,199]);
  x.tick();
  const {items,zodiac}=await call(null,'catalog');
  assert.deepEqual(zodiac,zodiacShow(start));
  const q=order(ids[0]),w=x.wallet();
  for(const input of [{...q,price:199},{...q,price:0},{...q,zodiacUntil:end},{...q,mallPointsAwarded:200}]){
    assert.ok((await post(input)).status>=400);
  }
  assert.deepEqual(x.wallet(),w);assert.equal(x.records(),0);
  for(const [i,id] of ids.entries()){
    const item=items.find(row=>row.id===id),body=i?order(id):q;
    assert.deepEqual([item.name,item.price,item.originalPrice,item.discountLabel,item.zodiacUntil],[names[i],119,199,'6折',end]);
    const result=await Promise.all([post(body),post(body)]);
    assert.equal(result.filter(r=>r.replayed).length,1);
    assert.deepEqual(result[0].receipt,result[1].receipt);
    for(const {receipt,boxCrystals,status,profile} of result){
      assert.equal(status,200);
      assert.deepEqual([receipt.createdAt,receipt.crystalsSpent,receipt.mallPointsAwarded],[start,119,20]);
      assert.equal(boxCrystals.balance,2000-(i+1)*119);
      assert.equal(boxCrystals.mallPoints,(i+1)*20);
      assert.deepEqual(profile.inventory.caps.filter(row=>row[0]===id),[[id,names[i],0,'Infinity']]);
    }
  }
  assert.equal((await post(order(ids[1]))).status,409);
  assert.equal((await post({...q,itemId:ids[1]})).status,409);
  assert.equal(x.records(),12);assert.equal(x.wallet().balance,572);assert.equal(x.wallet().mallPoints,240);
});

test('跨期拒收旧报价，已付的原价、六折和八折都按旧单回放，其他玩家不受影响',t=>{
  const x=fixture(t,start-1);
  const buy=({itemId,...rest})=>x.store.purchase(x.a,itemId,rest);
  const old=order(ids[0],199),fresh=order(ids[3]),regular=order(ids[1],159);
  const first=buy(old);
  assert.equal(first.receipt.crystalsSpent,199);
  x.tick();
  assert.deepEqual(buy(old).receipt,first.receipt);
  assert.throws(()=>buy(regular),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
  assert.throws(()=>buy(order(ids[3],95)),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
  x.move(end-1);
  const second=buy(fresh);
  x.tick();
  assert.throws(()=>buy(order(ids[2])),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
  assert.deepEqual(buy(fresh).item,second.item);assert.deepEqual(buy(fresh).receipt,second.receipt);
  const third=buy(regular);
  assert.equal(third.item.discountLabel,'8折');
  assert.equal(third.receipt.crystalsSpent,159);
  x.move(Date.parse('2014-04-25T00:00+08:00'));
  assert.deepEqual(buy(regular).receipt,third.receipt);
  assert.equal(x.wallet().balance,1523);assert.equal(x.wallet().mallPoints,60);assert.equal(x.records(),3);
  const another=x.player('新星','1');
  assert.equal(x.store.getBoxCrystals(another.account).boxCrystals.mallPoints,0);
  assert.equal(another.profile().inventory.caps.some(row=>ids.includes(row[0])),false);
});

async function mall(now=end-1000,change=()=>{}){
  const zodiac=zodiacShow(now),data=structuredClone({items:CATALOG.map(item=>zodiacPrice(item,zodiac)),zodiac,mallPoints:MALL_POINTS});
  change(data);
  let ms=10;const timers=[];
  const profile={account:'7512414',server:1,scene:'1',revision:1,coins:0,skin:'lightblue',inventory:{caps:[],transports:[],items:[]}};
  const e=await createMallFixture({catalogReady:Promise.resolve(data),envoy:{
    profile,crypto:{randomUUID},performance:{now:()=>ms},setTimeout:(fn,delay)=>timers.push({fn,delay}),
    request:async()=>({profile,serverTime:now})
  }});
  const w=e.context.BoxCrystals={
    status:'ready',state:{canTrade:true,pending:false},capture:()=>({}),
    snapshot:{balance:500,revision:1,mallPoints:0,rules:{coinsPerCrystal:1000,initialBalance:0,towerSkipCost:2,singlePlayerOnly:true}},
    setOperationPending(id,scope,value){w.state.pending=value;return true;},
    accept(data){w.snapshot=data.boxCrystals;return true;}
  };
  e.context.heziCoin.paint();
  return {...e,shop:e.context.BoxMallStore,w,timers,advance(n){ms+=n;}};
}

test('星座展两页可试戴，显示折前价与赠分，时间到后连社区页的同款也停止收款',async()=>{
  const e=await mall(),tab=e.get('#mallZodiac'),note=e.get('#mallZodiacNote');
  assert.equal(e.shop.state.ready,true);
  assert.equal(tab.textContent,'星座六折');assert.equal(tab.hidden,false);tab.click();
  assert.equal(note.hidden,false);assert.match(note.textContent,/4月25日.*5月1日/);
  const shown=()=>e.all('.mallItem').map(el=>el.dataset.itemId);
  assert.deepEqual(shown(),ids.slice(0,9));
  for(const id of ids.slice(6,9))assert.equal(e.card(id).querySelector('dt img').src,'/legacy/assets/wear/crystal-shop/'+id+'-front-v1.png');
  const card=e.card(ids[1]);
  assert.match(card.querySelector('.mall-price').getAttribute('aria-label'),/119.*199.*6折/);
  assert.match(card.querySelector('.mall-source-points').getAttribute('aria-label'),/20点/);
  assert.equal(card.querySelector('input').disabled,false);
  card.querySelector('dt').click();assert.equal(e.purchases.length,0);
  e.get('#p2').click();assert.deepEqual(shown(),ids.slice(9));
  assert.equal(e.timers[0].delay,1000);
  e.advance(1000);e.timers[0].fn();await settle();
  assert.equal(e.shop.state.zodiacExpired,true);
  assert.match(note.textContent,/重新打开/);
  assert.equal(e.card(ids[9]).querySelector('input').disabled,true);
  await assert.rejects(()=>e.shop.purchase(ids[9]),/重新打开/);
  e.get('#tabSq').click();assert.equal(note.hidden,true);
  assert.equal(e.card(ids[9]).querySelector('input').disabled,true);
  assert.equal(e.purchases.length,0);
  const next=await mall(end);
  assert.equal(next.timers.length,0);
  assert.equal(next.get('#mallZodiac').textContent,'星座展');next.get('#mallZodiac').click();
  assert.match(next.card(ids[1]).querySelector('.mall-price').getAttribute('aria-label'),/159.*199.*8折/);
  assert.equal(next.card(ids[1]).querySelector('input').disabled,false);
});

test('星座展缺失、重复或错价的活动报价不可购买',async()=>{
  for(const change of [d=>delete d.zodiac,d=>d.zodiac.ids.pop(),d=>d.zodiac.ids[1]=ids[0],
    d=>d.items.find(row=>row.id===ids[1]).price=95,d=>d.zodiac.changeAt--]){
    const e=await mall(end-1000,change);
    await assert.rejects(e.shop.ready,/星座展价格/);
    assert.equal(e.shop.state.ready,false);assert.equal(e.purchases.length,0);
  }
});

test('活动收据无法核对不更新钱包，过期后仍能按已提交的原单确认结果',async t=>{
  const x=fixture(t,end-1000),e=await mall(),posts=[];
  e.context.BoxAPI.request=async(path,{body})=>{
    assert.equal(path,'/api/shop/purchase');posts.push(body);
    const {itemId,...input}=body,data=x.store.purchase(x.a,itemId,input);
    data.profile={...data.profile,account:e.profile.account};
    if(posts.length===1)data.receipt.mallPointsAwarded=200;
    if(posts.length===2)data.item.zodiacUntil=end+1;
    return data;
  };
  await assert.rejects(()=>e.shop.purchase(ids[2]),/星座展收据/);
  assert.equal(e.w.snapshot.balance,500);assert.equal(e.shop.state.pending.itemId,ids[2]);
  e.advance(2000);
  await assert.rejects(()=>e.shop.retry(),/星座展收据/);
  const result=await e.shop.retry();
  assert.equal(result.replayed,true);assert.equal(e.shop.state.pending,null);
  assert.equal(x.records(),1);assert.equal(e.w.snapshot.balance,1881);assert.equal(e.w.snapshot.mallPoints,20);
  assert.deepEqual(posts[0],posts[1]);assert.deepEqual(posts[1],posts[2]);
});
