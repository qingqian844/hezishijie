import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {CATALOG} from '../server/catalog.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';

const itemId='40034';
const item=CATALOG.find(row=>row.id===itemId);

// Only the new test controls the existing fixture's modal responses. The shared
// DOM and purchase transport remain unchanged and never contact a real account.
function controlConfirmation(e){
  const pending=[];
  e.context.swal=(...args)=>{
    e.dialogs.push(args);
    if(args[0]&&typeof args[0]==='object'&&args[0].buttons){
      return new Promise(resolve=>pending.push({options:args[0],resolve}));
    }
    return Promise.resolve(true);
  };
  return pending;
}
const successes=e=>e.dialogs.filter(args=>args[0]?.className==='mall-purchase-success');
function successCopy(e){
  const options=successes(e).at(-1)?.[0];
  assert.ok(options?.content,'success must provide a real DOM content node');
  assert.equal(options.button.text,'知道了');
  assert.equal(options.button.className,'mall-purchase-success-confirm');
  const node=options.content;
  const copy=node.className.split(/\s+/).includes('mall-purchase-success-copy')?node:node.querySelector('.mall-purchase-success-copy');
  assert.ok(copy,'success must expose the item receipt as readable text');
  return copy;
}
function acknowledge(e,name=item.name,withItem=true){
  const profile={...e.profile,coins:e.profile.coins-item.price,inventory:{...e.profile.inventory,transports:[[itemId,name,0,'Infinity']]}};
  const data={profile};
  if(withItem)data.item={...item,name};
  e.purchases[0].resolve(data);
  return profile;
}
async function start(e,pending){
  e.openTransportSource();
  e.card(itemId).querySelector('input').click();
  assert.equal(e.purchases.length,0,'confirmation alone must not purchase');
  pending.at(-1).resolve(true);
  await settle();
  assert.equal(e.purchases.length,1);
  assert.equal(e.purchases[0].itemId,itemId);
}

test('mall purchase confirmation and pending request cannot show success before the actual acknowledgement',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),coins=e.profile.coins;
  e.openTransportSource();e.card(itemId).querySelector('input').click();
  assert.equal(pending.length,1);const {options}=pending[0];assert.equal(options.title,'购买');
  assert.equal(options.className,'mall-purchase-confirm');
  assert.equal(options.content.querySelector('.mall-order-name').textContent,item.name);
  assert.equal(options.content.querySelector('.mall-order-total').textContent,'价格　100 盒币');
  assert.equal(options.content.querySelector('img').src,'assets/wear/teacup.png');
  assert.match(options.content.textContent,/确定要购买该物品吗？/);
  assert.deepEqual(Array.from(options.buttons),['取消','购买']);
  assert.equal(e.purchases.length,0);assert.equal(successes(e).length,0);
  pending[0].resolve(true);await settle();
  assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,itemId);
  assert.equal(successes(e).length,0);assert.equal(e.context.coin,coins);
  assert.equal(e.context.bpTransList.length,0);assert.ok(e.all('.mallItem input').every(node=>node.disabled));
  const actualName='实际回执的茶杯名称',profile=acknowledge(e,actualName);await settle();
  assert.equal(successes(e).length,1);assert.equal(successCopy(e).textContent,'“'+actualName+'”已经放入“交通工具”');
  assert.equal(e.context.coin,profile.coins);assert.equal(e.context.bpTransList[0][0],itemId);
  const owned=e.card(itemId).querySelector('input');
  assert.equal(owned.disabled,true);assert.equal(owned.value,'已拥有');
  owned.fire('click');await settle();assert.equal(e.purchases.length,1);
});

test('mall purchase success falls back to the selected product name when its acknowledgement has no item name',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e);await start(e,pending);
  acknowledge(e,item.name,false);await settle();
  assert.equal(successes(e).length,1);assert.equal(successCopy(e).textContent,'“'+item.name+'”已经放入“交通工具”');
  assert.equal(e.purchases.length,1);assert.equal(e.context.bpTransList[0][0],itemId);
});

test('mall purchase receipt treats an HTML-looking authoritative item name as text',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e);await start(e,pending);
  const name='<img src=x onerror="alert(1)"> & <script>unsafe()</script>';
  acknowledge(e,name);await settle();const copy=successCopy(e);
  assert.equal(copy.textContent,'“'+name+'”已经放入“交通工具”');
  assert.equal(copy.querySelector('img'),null);assert.equal(copy.querySelector('script'),null);
  assert.equal(copy.children.length,0);assert.equal(successes(e).length,1);
});

test('a rejected mall purchase keeps the original system message and cannot show a success receipt',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),before=JSON.stringify(e.profile);await start(e,pending);
  e.purchases[0].reject(Error('服务器拒绝购买'));await settle();
  assert.equal(successes(e).length,0);assert.equal(e.dialogs.at(-1)[0],'系统提示');
  assert.equal(e.dialogs.at(-1)[1],'购买未完成');assert.equal(JSON.stringify(e.profile),before);
  assert.equal(e.context.bpTransList.length,0);assert.equal(e.card(itemId).querySelector('input').disabled,false);
  e.card(itemId).querySelector('input').click();pending.at(-1).resolve(false);await settle();
  assert.equal(e.purchases.length,1);assert.equal(successes(e).length,0);
});

test('cancelled and repeated mall confirmations preserve a single purchase and one success acknowledgement',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),coins=e.profile.coins;e.openTransportSource();
  const control=e.card(itemId).querySelector('input');control.click();pending[0].resolve(false);await settle();
  assert.equal(e.purchases.length,0);assert.equal(successes(e).length,0);assert.equal(e.profile.coins,coins);
  control.click();control.click();assert.equal(pending.length,2,'repeated click cannot open a second confirmation');
  pending[1].resolve(true);await settle();
  assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,itemId);assert.equal(successes(e).length,0);
  control.fire('click');control.click();assert.equal(pending.length,2);assert.equal(e.purchases.length,1);
  acknowledge(e);await settle();assert.equal(e.purchases.length,1);assert.equal(successes(e).length,1);
  assert.equal(successCopy(e).textContent,'“'+item.name+'”已经放入“交通工具”');
});

const duplicates=e=>e.dialogs.filter(([dialog])=>dialog?.className==='mall-purchase-duplicate');
const ownedError=()=>Object.assign(Error('不要把服务器原文插到便签里'),{status:409,code:'ALREADY_OWNED'});
function withFlower(p){
  return {...p,revision:p.revision+1,coins:p.coins-313,
    inventory:{...p.inventory,caps:[['10121','盒花开',0,'Infinity']]}};
}
function buyFlower(e){
  e.get('#tabSq').click();
  const buy=e.card('10121').querySelector('input');
  assert.equal(buy.disabled,false);buy.click();
  return buy;
}

test('第二集 31:20：另一个窗口买了盒花开，重复订单只显示哭脸便签，背包和余额等待读取',async()=>{
  const e=await createMallFixture(),before=e.profile,fromServer=withFlower(before);
  const buy=buyFlower(e);await settle();
  assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,'10121');
  let resume,reads=0;
  e.context.BoxAPI.request=(path,options)=>{
    assert.equal(path,'/api/session');assert.equal(options.adoptProfile,false);reads++;
    return new Promise(resolve=>{resume=resolve;});
  };
  e.purchases[0].reject(ownedError());await settle();
  assert.equal(reads,1);assert.equal(successes(e).length,0);assert.equal(duplicates(e).length,1);
  const [dialog]=duplicates(e)[0];
  assert.equal(dialog.content.textContent,'购买失败！你已经有这件物品啦！');
  assert.equal(dialog.button,'知道了');
  assert.equal(e.profile,before);assert.equal(e.context.bpCapList.length,0);
  assert.equal(buy.disabled,true);buy.fire('click');e.get('.mall-recent-buy').click();
  assert.equal(e.dialogs.length,2);
  resume({profile:fromServer});await settle();
  assert.equal(e.profile,fromServer);assert.equal(e.context.bpCapList,fromServer.inventory.caps);
  assert.equal(e.get('#coin').textContent,String(before.coins-313));assert.equal(e.context.coin,fromServer.coins);
  assert.equal(buy.value,'已拥有');assert.equal(buy.disabled,true);
  assert.equal(e.get('.mall-recent-buy').textContent,'已拥有');assert.equal(e.get('.mall-recent-buy').disabled,true);
  assert.equal(e.context.BoxMallStore.state.notice,'');
  buy.fire('click');e.get('.mall-recent-buy').click();await settle();
  assert.equal(reads,1);assert.equal(e.purchases.length,1);assert.equal(e.dialogs.length,2);
});

test('购买单打开期间背包已收到同一件物品：不请求扣款；取消不会误弹失败便签',async()=>{
  for(const confirm of [false,true]){
    const e=await createMallFixture(),pending=controlConfirmation(e),next=withFlower(e.profile);
    const buy=buyFlower(e);let requests=0;
    e.context.BoxAPI.request=async()=>{requests++;throw Error('不应请求');};
    e.context.BoxAPI.adopt(next);pending[0].resolve(confirm);await settle();
    assert.equal(requests,0);assert.equal(duplicates(e).length,Number(confirm));assert.equal(successes(e).length,0);
    assert.equal(e.profile,next);assert.equal(buy.value,'已拥有');assert.equal(buy.disabled,true);
  }
});

test('网络结果待确认、余额不足、非冲突或只有相似文字时不猜测重复购买',async()=>{
  for(const fields of [{status:409,code:'INSUFFICIENT_FUNDS'},{status:409},
    {status:500,code:'ALREADY_OWNED'},{status:409,code:'ALREADY_OWNED',pending:true}]){
    const e=await createMallFixture(),pending=controlConfirmation(e),before=e.profile;await start(e,pending);
    let reads=0;e.context.BoxAPI.request=async()=>{reads++;return {profile:before};};
    e.purchases[0].reject(Object.assign(Error('你已经拥有这件商品'),fields));await settle();
    assert.equal(reads,0);assert.equal(e.dialogs.at(-1)[0],'系统提示');
    assert.equal(duplicates(e).length,0);assert.equal(successes(e).length,0);assert.equal(e.profile,before);
  }
});

test('重复订单之后读不到同一份存档时不凭空补物品、不改余额；切换场景后不接受旧结果',async()=>{
  for(const reason of ['read-failed','not-owned','other-account','left-before-conflict','left-during-read']){
    const e=await createMallFixture(),before=e.profile,late=withFlower(before),away={...before,scene:'2',revision:3};
    buyFlower(e);await settle();
    let reads=0;
    e.context.BoxAPI.request=async()=>{
      reads++;
      if(reason==='read-failed')throw Error('离线');
      if(reason==='left-during-read')e.context.BoxAPI.adopt(away);
      if(reason==='other-account')return {profile:{...late,account:'100002'}};
      return {profile:reason==='not-owned'?before:late};
    };
    if(reason==='left-before-conflict')e.context.BoxAPI.adopt(away);
    e.purchases[0].reject(ownedError());await settle();
    assert.equal(e.profile,reason.startsWith('left')?away:before);
    assert.equal(e.profile.coins,before.coins);assert.equal(e.context.bpCapList.length,0);
    assert.equal(reads,reason==='left-before-conflict'?0:1);assert.equal(duplicates(e).length,reads);
    assert.equal(successes(e).length,0);assert.equal(e.purchases.length,1);
    if(!reason.startsWith('left'))assert.match(e.context.BoxMallStore.state.notice,/重新打开商城/);
  }
});

async function crystalConflict(order){
  const e=await createMallFixture(),before=e.profile,paths=[];
  const projection={...before,revision:2,inventory:{...before.inventory,caps:[['10358','摩羯座',0,'Infinity']]}};
  const wallet=e.context.BoxCrystals={
    status:'ready',state:{canTrade:true,pending:false},capture:()=>({}),
    snapshot:{revision:1,balance:410,mallPoints:0,rules:{coinsPerCrystal:1000,initialBalance:0,towerSkipCost:2,singlePlayerOnly:true}},
    setOperationPending(id,scope,pending){
      if(order==='unresolved'&&!pending)return false;
      this.state.pending=pending;return true;
    },
    async refresh({isCurrent}){
      assert.equal(isCurrent(),true);assert.equal(this.state.pending,false);paths.push('钱包');
      this.snapshot={...this.snapshot,revision:3,balance:211,mallPoints:20};
    }
  };
  e.context.crypto={randomUUID};
  e.context.BoxAPI.request=async(path,{body})=>{
    paths.push(path);
    if(path==='/api/shop/purchase'){
      assert.equal(body.currency,'crystals');assert.equal(body.itemId,'10358');
      if(order==='profile-first')e.context.BoxAPI.adopt(projection);
      throw ownedError();
    }
    return {profile:projection};
  };
  e.get('#tabSq').click();const button=e.card('10358').querySelector('input');button.click();await settle();
  return {e,before,wallet,paths,button};
}

test('盒晶款重复购买：即使背包先一步同步，余额和积分仍须等钱包确认',async()=>{
  for(const order of ['conflict-first','profile-first']){
    const {e,before,wallet,paths,button}=await crystalConflict(order);
    assert.deepEqual(paths,order==='profile-first'?['/api/shop/purchase','钱包']:['/api/shop/purchase','/api/session','钱包']);
    assert.equal(wallet.snapshot.balance,211);assert.equal(e.get('#mallPointsBalance').textContent,'20');
    assert.equal(button.value,'已拥有');assert.equal(button.disabled,true);assert.equal(e.profile.coins,before.coins);
    assert.equal(duplicates(e).length,1);assert.equal(successes(e).length,0);
    assert.equal(e.context.BoxMallStore.state.notice,'');assert.equal(e.context.BoxMallStore.state.pending,null);
  }
});

test('盒晶钱包不能解除原请求的占用时仍按结果待确认处理，不能变成哭脸或成功',async()=>{
  const {e,before,paths,button}=await crystalConflict('unresolved');
  assert.deepEqual(paths,['/api/shop/purchase']);assert.equal(e.profile,before);assert.equal(button.disabled,true);
  assert.equal(duplicates(e).length,0);assert.equal(successes(e).length,0);
  assert.equal(e.context.BoxMallStore.state.pending.itemId,'10358');assert.match(e.context.BoxMallStore.state.notice,/待确认/);
  assert.equal(e.dialogs.at(-1)[0],'系统提示');
});
