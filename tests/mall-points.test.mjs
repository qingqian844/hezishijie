import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {MAGIC_ITEMS} from '../server/magic-catalog.mjs';
import {MALL_POINTS,mallAward} from '../server/mall-points.mjs';

async function opened(){
  const data=structuredClone({items:CATALOG,magicItems:MAGIC_ITEMS,mallPoints:MALL_POINTS});
  const e=await createMallFixture({catalogReady:Promise.resolve(data)});
  const w=e.context.BoxCrystals={
    status:'ready',state:{canTrade:true,pending:false},capture:()=>({}),
    snapshot:{balance:599,revision:1,mallPoints:10,rules:{coinsPerCrystal:1000,initialBalance:0,towerSkipCost:2,singlePlayerOnly:true}},
    setOperationPending(id,scope,value){w.state.pending=value;return true;},
    accept(data){w.snapshot=data.boxCrystals;return true;}
  };
  e.context.crypto={randomUUID};e.context.heziCoin.paint();
  return e;
}

test('录像中的积分标签、非积分款式与交通工具，赠分不受打折和购买包件数的影响',async()=>{
  const e=await opened();
  const check=(id,number)=>{
    const card=e.card(id),star=card.querySelector('.mall-source-points'),tip=card.querySelector('.mall-source-description');
    if(!number){assert.equal(star,null,id);return;}
    assert.match(star.getAttribute('aria-label'),new RegExp(number+'点商城积分'),id);
    card.fire('pointerenter');assert.equal(tip.hidden,false);
    assert.ok(tip.textContent.includes('购买可获得'+number+'点商城积分'),id);
    card.fire('pointerleave');assert.equal(tip.hidden,true);
  };
  e.get('#tabJt').click();check('40029',38);check('40028',38);check('40034',0);
  e.get('#tabSq').click();check('10358',20);check('10254',38);check('10121',0);
  e.get('#p2').click();check('10195',38);check('10271',50);
  e.get('#p4').click();check('10252',20);check('ice',20);check('10161',20);
  e.get('#p6').click();check('10076',20);check('10017',0);check('10016',0);check('10081',0);
  e.get('#mallCategoryMagic').click();check('scepter',8);check('partyBomb',8);check('waterball',0);
  assert.equal(e.purchases.length,0);
  for(const [id,value] of Object.entries(MALL_POINTS.awards)){
    const row=[...CATALOG,...MAGIC_ITEMS].find(v=>v.id===id);
    assert.equal(mallAward(row),value,id);assert.equal(row.currency,'crystals');
  }
});

test('商城积分跟随付款回执而非本地累加，余额不可读时不显示假 0',async()=>{
  const e=await opened(),w=e.context.BoxCrystals,read=()=>e.get('#mallPointsBalance').textContent;
  assert.equal(read(),'10');w.status='unavailable';e.context.heziCoin.paint();assert.equal(read(),'—');
  w.status='ready';delete w.snapshot.mallPoints;e.context.heziCoin.paint();assert.equal(read(),'—');
  w.snapshot.mallPoints=0;e.context.heziCoin.paint();assert.equal(read(),'0');
  e.context.BoxAPI.request=async(path,{body})=>{
    assert.equal(path,'/api/shop/purchase');assert.equal(body.itemId,'partyBomb');
    assert.equal(Object.hasOwn(body,'mallPoints'),false);
    const item=MAGIC_ITEMS.find(r=>r.id===body.itemId),p=structuredClone(e.profile);
    p.revision++;p.inventory.items.push([item.name,item.id,3,10]);
    return {item,profile:p,boxCrystals:{...w.snapshot,balance:520,revision:4,mallPoints:66},
      receipt:{id:randomUUID(),kind:'shopPurchase',currency:'crystals',requestId:body.requestId,itemId:item.id,
        quantity:1,units:10,balanceBefore:599,balanceAfter:520,crystalsSpent:79,mallPointsAwarded:8,walletRevision:4,createdAt:111}};
  };
  e.get('#tabSq').click();e.get('#mallCategoryMagic').click();
  e.card('partyBomb').querySelector('input').click();await settle();
  assert.equal(read(),'66');
  const success=e.dialogs.at(-1)[0];assert.match(success.content.textContent,/商城积分.*8/);
  assert.match(success.content.textContent,/放入“背包”/);
  await e.context.BoxMallStore.refreshWallet();assert.equal(read(),'66');
});

test('积分商品按照旧目录翻阅二十六件，不混入魔法页，点击不购买、不扣款、不收取地址',async()=>{
  const e=await opened(),before=structuredClone(e.profile),points=e.get('#tabDj');
  const dom=readFileSync(new URL('../public/legacy/canvas/mall/mall.html',import.meta.url),'utf8');
  assert.match(dom,/id='mallPointsBalance'/);assert.match(dom,/兑换盒晶/);assert.match(dom,/ATM提款/);
  assert.equal(points.getAttribute('aria-disabled'),'false');points.click();
  const all=[];
  for(const pg of [1,2,3]){
    e.get('#p'+pg).click();assert.equal(e.document.body.dataset.mallCategory,'dj');
    const cards=e.all('.mall-exhibit');assert.equal(cards.length,pg===3?8:9);
    assert.equal(e.all('.mallItem input').length,0);
    for(const el of cards){
      all.push(el.dataset.exhibit);el.click();
      assert.equal(e.get('#pvName').textContent,MALL_POINTS.exhibits[all.length-1].name);
    }
    assert.equal(e.all('.mall-empty-cell').length,pg===3?1:0);
  }
  assert.deepEqual(all,MALL_POINTS.exhibits.map(o=>o.id));
  assert.equal(e.purchases.length,0);assert.equal(e.dialogs.length,0);assert.deepEqual(e.profile,before);
  await assert.rejects(e.context.BoxMallStore.purchase('80001'));
  e.get('#tabSq').click();assert.equal(e.all('.mall-exhibit').length,0);
  assert.equal(e.all('.mallItem').length,9);assert.ok(e.card('10358'));
  e.get('#mallCategoryMagic').click();assert.equal(e.all('.mallItem').length,9);assert.ok(e.card('scepter'));
});
