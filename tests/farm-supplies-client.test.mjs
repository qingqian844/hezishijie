import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fixture} from './helpers/farm-http-client-fixture.mjs';
import harness from './farm-progress-harness.cjs';
import {createMarketWalletFixture,plain,settle} from './episode2-market-wallet-harness.mjs';
import {FARM_SUPPLIES} from '../server/farm-supply-catalog.mjs';

async function environment(t,xp=160){
  const x=await fixture(t),{a,b,game}=x,{store}=game;
  for(const account of [a,b]){
    store.savePosition(account.account,{server:1,scene:'farm',x:510,y:420,visitOwner:''});
    x.setXp(account,xp);
    account.profile=store.getProfile(account.account);
  }
  const act=(action,params={})=>store.farmAction(a.account,{action,...params});
  const plant=(plot,cropId='22000016')=>{
    act('buy',{cropId,quantity:1});act('sow',{plot,cropId});
  };
  const read=()=>store.getFarm(a.account).farm;
  const open=async()=>{
    a.profile=store.getProfile(a.account);
    const h=x.adapter(a),{e}=h;
    const button=name=>{
      const control=harness.label(e,name);
      assert.ok(control,'visible control: '+name);
      return control;
    };
    const click=name=>{const control=button(name);assert.ok(!control.disabled,'enabled: '+name);control.click();};
    await h.drain();
    return {...h,button,click,el:s=>e.document.body.querySelector(s)};
  };
  return {...x,act,plant,store,read,open};
}

test('backpack art loads at entry; the room and offline catalogue still register supplies before the farm; art is self-contained',()=>{
  const read=path=>readFileSync(new URL('../public/legacy/'+path,import.meta.url),'utf8');
  const html=read('game.html');
  assert.match(html,/src="local-farm-art\.js/);assert.doesNotMatch(html,/src="local-farm(?:-supplies)?\.js/);
  for(const file of ['local-scene-loading.js','local-loading.js']){
    const src=read(file),first=src.indexOf('local-farm-supplies.js');
    assert.ok(first>=0&&first<src.indexOf('local-farm.js'),file);
  }
  for(const item of FARM_SUPPLIES){
    const paths=[item.art];
    if(item.days)paths.push(item.art.replace('.svg','-view.svg'));
    for(const path of paths){
      const svg=read(path.slice('/legacy/'.length));
      assert.match(svg,/<svg\b/);assert.doesNotMatch(svg,/<script|<foreignObject|href="(?!#)|onload=/i);
    }
  }
});

test('episode 2 trial, feed and four successive doses use farm HTTP; no movement, water or duplicate harvest',async t=>{
  const x=await environment(t);
  const names=['点子草','书页花','满天星','点子草'];
  ['22000016','22000017','22000026','22000016'].forEach((id,plot)=>x.plant(plot,id));
  const {click,button,drain,e,el}=await x.open();
  const before=x.read(),postCount=()=>e.requests.filter(r=>r.options?.method==='POST').length;
  assert.ok(e.api.showDrawer('tools'));
  const old=button('领取试用农具');old.click();old.click();await drain();
  assert.equal(postCount(),1);assert.ok(!harness.label(e,'领取试用农具'));
  assert.equal(el('.farm-supply-grid').children.length,6);
  click('使用天然营养剂，数量 1');click('第 2 盆书页花，点击浇水');await drain();
  assert.equal(x.read().plots[1].foodBonus,2);assert.ok(!el('.farm-dose-pointer'));
  click('使用高速生长剂，数量 10');
  for(const [index,name]of names.entries()){
    const amount=10-index;
    assert.equal(button('使用高速生长剂，数量 '+amount).getAttribute('aria-pressed'),'true');
    assert.ok(el('.farm-dose-pointer'));
    click('第 '+(index+1)+' 盆'+name+'，点击浇水');await drain();
    assert.equal(x.read().supplies.stock.speed,amount-1);
    assert.equal(x.read().plots[index].ready,true);
  }
  assert.equal(x.read().water,before.water);assert.equal(e.moves.length,0);
  click('第 2 盆书页花，点击收获');await drain();
  assert.equal(postCount(),6,'keep the bag instead of harvesting or spending it on a mature plant');
  assert.equal(e.api.handleKeydown({key:'Escape',preventDefault(){},stopPropagation(){}}),true);
  assert.ok(!el('.farm-dose-pointer'));
  assert.equal(button('使用高速生长剂，数量 6').getAttribute('aria-pressed'),'false');
  click('第 2 盆书页花，点击收获');await drain();
  assert.equal(x.read().produce['22000017'],10);
  click('常用工具');assert.ok(button('浇水壶'));click('返回农具');assert.ok(button('使用高速生长剂，数量 6'));
  assert.equal(postCount(),7);
});

test('farm trial is gated, old tabs remain operable and a guest cannot get or spend owner tools',async t=>{
  const x=await environment(t,0);
  await x.friends();
  const {button,drain,e,el}=await x.open();
  e.api.showDrawer('tools');assert.equal(button('领取试用农具').disabled,true);
  e.api.setOwner(x.b.account);await drain();
  e.api.showDrawer('tools');
  assert.ok(!el('.farm-supply-trial'));assert.ok(!el('.farm-supply-slot'));
  assert.equal(e.api.showMarket(),false);
  assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
});

test('two bottles cost 100 coins; confirmation completes only the selected jar, explicit collection awards seeds',async t=>{
  const x=await environment(t);
  x.plant(0,'22000001');x.act('water',{plot:0});x.act('sun',{plot:0});x.act('closeWater');
  x.act('buy',{cropId:'22000002',quantity:2});
  const {click,button,drain,e,el}=await x.open(),coins=x.store.getProfile(x.a.account).coins;
  e.api.showMarket();click('合成剂');click('购买元素融合剂');
  const input=el('.farm-supply-count');
  for(const n of ['0','-1','100','1.5','1e1','01','2 ']){
    input.value=n;input.emit('input');assert.equal(button('确认购买元素融合剂').disabled,true);
  }
  input.value='1';input.emit('input');click('增加道具数量');
  assert.match(el('.farm-supply-cost').textContent,/共计 100 盒币/);
  click('确认购买元素融合剂');await drain();
  assert.equal(x.store.getProfile(x.a.account).coins,coins-100);
  assert.equal(el('.farm-supply-checkout').querySelector('.farm-close').disabled,false);
  click('去农场仓库');click('使用元素融合剂，数量 2');click('开始培育种子');await drain();
  const job=x.read().breeding[0];assert.equal(job.ready,false);
  click('使用元素融合剂完成土豆培育');click('确认使用元素融合剂');await drain();
  const after=x.read();assert.equal(after.breeding[0].ready,true);assert.equal(after.supplies.stock.fusion,1);
  assert.equal(after.seeds[job.resultId]||0,0);
  click('领取培育好的种子');await drain();
  assert.equal(x.read().breeding.length,0);assert.equal(x.read().seeds[job.resultId],job.resultQuantity);
});

test('lost purchase reply: real HTTP retry uses one ticket, replay returns current balance and gets no second charge',async t=>{
  const x=await environment(t);
  const {click,capture,drain,e,el}=await x.open();
  e.api.showMarket();click('合成剂');click('购买元素融合剂');
  const before=x.store.getProfile(x.a.account).coins;
  click('确认购买元素融合剂');const request=e.requests.at(-1),held=await capture(request);
  assert.equal(held.result.status,200);
  request.reject(new Error('lost connection'));await drain();
  assert.match(el('.farm-supply-error').textContent,/上次/);
  click('确认购买元素融合剂');await drain();
  const posts=e.requests.filter(r=>r.options?.method==='POST');
  assert.equal(posts.length,2);
  assert.deepEqual(plain(posts[0].options.body),plain(posts[1].options.body));assert.equal(posts[1].reply.replayed,true);
  assert.equal(x.read().supplies.stock.fusion,1);assert.equal(x.store.getProfile(x.a.account).coins,before-50);
  assert.match(el('.farm-supply-checkout').textContent,/已核对购买/);
});

const storageKey='box-farm-supplies-v1';
async function marketWallet(t,crystals=130){
  const x=await environment(t),a=x.a.account;
  x.fund(x.a,crystals*1000+3000);
  x.store.exchangeBoxCrystals(a,{quantity:crystals,requestId:randomUUID(),coinsPerCrystal:1000});
  const open=async(savedSession=[])=>{
    const h=await createMarketWalletFixture({
      profile:x.store.getProfile(a),farmSnapshot:x.read(),savedSession
    });
    const click=name=>{
      const button=h.label(name);
      assert.ok(button&&!button.disabled,'enabled control: '+name);button.click();
    };
    async function serve(request=h.posts().at(-1)){
      assert.ok(!request.settled);
      const reply=await x.ok(request.url,{...request.options,cookie:x.a.cookie});
      return reply.data;
    }
    async function deliver(request=h.posts().at(-1)){
      const data=await serve(request);
      request.resolve(data);await settle();return data;
    }
    async function sync(){
      for(const request of h.pendingWalletReads())await deliver(request);
    }
    const tickets=()=>JSON.parse(h.context.sessionStorage.getItem(storageKey)||'[]');
    h.showMarket();await sync();
    return {h,click,sync,tickets,serve,deliver};
  };
  return {x,open,balance:()=>x.store.getBoxCrystals(a).boxCrystals.balance};
}

test('real BoxCrystals: preview is read-only, purchase has one debit, equip and restore are independent operations',async t=>{
  const {x,open,balance}=await marketWallet(t);
  const {h,click,deliver,sync,tickets}=await open();
  click('背景');await sync();
  assert.equal(h.all('.farm-supply-tile').length,4);
  click('购买欢乐雪地');click('预览欢乐雪地');
  assert.match(h.get('.farm-scenery').style.backgroundImage,/snow-view/);
  assert.equal(h.posts().length,0);assert.equal(balance(),130);
  click('返回购买');await sync();
  assert.equal(h.get('.farm-scenery'),null);
  const buy=h.label('确认购买欢乐雪地');assert.ok(!buy.disabled);
  buy.click();buy.click();
  assert.equal(h.posts().length,1);assert.equal(h.wallet.state.pending,true);assert.equal(tickets().length,1);
  await deliver();
  assert.equal(h.wallet.state.boxCrystals.balance,31);assert.equal(h.wallet.state.pending,false);
  assert.equal(balance(),31);assert.equal(x.read().supplies.active,null);assert.equal(tickets().length,0);
  click('去农场仓库');click('预览欢乐雪地');click('使用欢乐雪地');await deliver();
  assert.equal(x.read().supplies.active,'snow');assert.ok(h.get('.farm-scenery'));
  h.farm.showDrawer('backgrounds');click('恢复原农场背景');await deliver();
  assert.equal(x.read().supplies.active,null);assert.equal(h.get('.farm-scenery'),null);
  assert.equal(balance(),31);assert.equal(h.errors.length,0);
});

test('a malformed crystal receipt cannot adopt the wallet; reloading and reconciling replays only the purchased stack',async t=>{
  const {x,open,balance}=await marketWallet(t,16);
  const {h,click,sync,serve,tickets}=await open();
  click('农具');await sync();click('购买高速生长剂');
  click('增加道具数量');click('增加道具数量');
  assert.equal(h.label('确认购买高速生长剂').disabled,true,'three bags exceed 16 crystals');
  click('减少道具数量');click('确认购买高速生长剂');
  const post=h.posts()[0],result=await serve(post);
  assert.equal(balance(),0);assert.equal(x.read().supplies.stock.speed,2);
  result.supply.walletReceipt.crystalsSpent=1;
  post.resolve(result);await settle();
  assert.equal(h.wallet.state.pending,false);assert.equal(h.wallet.state.boxCrystals.balance,16);
  assert.equal(tickets().length,1);assert.ok(!h.label('去农场仓库'));
  const saved=h.context.sessionStorage.getItem(storageKey);
  h.windowEvent('pagehide');
  const after=await open([[storageKey,saved]]);
  assert.equal(after.h.wallet.state.boxCrystals.balance,0);
  after.click('核对上次农场道具操作');
  const same=after.h.posts()[0];
  assert.deepEqual(same.options.body,post.options.body);
  assert.equal((await after.deliver()).replayed,true);
  assert.equal(after.tickets().length,0);assert.equal(balance(),0);assert.equal(x.read().supplies.stock.speed,2);
  assert.equal(after.h.get('.farm-supply-retry'),null);
});

test('a late purchase response after visiting a friend never adopts a wallet or shows stock in that visit',async t=>{
  const {open}=await marketWallet(t,8);
  const {h,click,sync,serve,tickets}=await open();
  click('农具');await sync();click('购买高速生长剂');click('确认购买高速生长剂');
  const post=h.posts()[0],result=await serve(post);
  h.setOwner('1234');await h.loadFarmReads();
  post.resolve(result);await settle();
  assert.equal(h.farm.ownerAccount,'1234');assert.ok(!h.get('.farm-supply-checkout'));
  assert.ok(!h.get('.farm-supply-retry'));assert.ok(!h.get('.farm-supply-slot'));
  assert.equal(h.wallet.state.pending,false);assert.equal(h.wallet.state.boxCrystals.balance,8);
  assert.equal(tickets().length,1);
});

test('the permanent first landscape tile also restores a purchased theme without another debit',async t=>{
  const {x,open,balance}=await marketWallet(t),{h,click,deliver,sync}=await open();
  click('背景');await sync();click('购买欢乐雪地');await sync();click('确认购买欢乐雪地');await deliver();
  click('去农场仓库');click('预览欢乐雪地');click('使用欢乐雪地');await deliver();
  h.farm.showDrawer('backgrounds');
  assert.equal(x.read().supplies.active,'snow');assert.equal(balance(),31);
  click('使用永久农场原景');await deliver();
  assert.equal(x.read().supplies.active,null);assert.equal(balance(),31);
  assert.ok(h.label('使用永久农场原景').disabled);
  assert.ok(h.label('预览欢乐雪地'));assert.equal(h.errors.length,0);
});

test('仓库的两件免费农具分开选目标，解冻后能实际播种，生长剂只减三分钟',async t=>{
  const x=await environment(t);
  for(let i=0;i<10;i++){
    x.plant(0,'22000001');const {cropId,plantedAt}=x.read().plots[0];
    x.act('remove',{plot:0,cropId,plantedAt});
  }
  x.plant(1,'22000002');
  const {click,drain,e,el}=await x.open();
  assert.equal(el('.farm-frozen-label').textContent,'已冻结');
  e.api.showDrawer('tools');click('领取试用农具');await drain();
  const posts=()=>e.requests.filter(r=>r.options?.method==='POST').length,before=posts();
  click('使用免费营养剂，数量 1');
  el('[data-plot="1"]').click();await drain();assert.equal(posts(),before);
  el('[data-plot="0"]').click();await drain();
  assert.equal(posts(),before+1);assert.equal(x.read().plots[0].sowRemaining,1);
  assert.ok(!el('.farm-frozen-label'));assert.ok(!el('.farm-dose-pointer'));
  assert.match(el('.farm-notice').textContent,/已解冻，今天还能播种 1 次/);
  const previous=x.read().plots[1].readyAt;
  click('使用免费生长剂，数量 1');el('[data-plot="1"]').click();await drain();
  assert.equal(x.read().plots[1].readyAt,previous-180000);
  assert.equal(x.read().supplies.stock['free-food'],0);
  x.plant(0,'22000001');assert.equal(x.read().plots[0].sownToday,11);
});
