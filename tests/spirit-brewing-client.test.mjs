import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const {dom,settle}=fixture;
const code=readFileSync(new URL('../public/legacy/local-spirit-brewing.js',import.meta.url),'utf8');
function ui(t){
 const {store,actors,player,tick,db}=sceneActivity(t),{account,context,profile}=player('南莓','home');
 function enter(scene){
  actors.set(account,{account,scene,server:1,owner:account,sessionId:context.sessionId});
  store.savePosition(account,{server:1,scene,visitOwner:account});
 }
 enter('farm');
 const farm=body=>store.farmAction(account,body,context);
 const cropId='22000002';
 farm({action:'buy',cropId,quantity:1});farm({action:'sow',cropId,plot:0});tick(540000);farm({action:'harvest',plot:0});
 farm({action:'buySupply',supplyId:'fusion',quantity:2,requestId:randomUUID(),currency:'coins',unitPrice:50});
 const {document,Element,Events}=dom(),root=new Events(),calls=[],updates=[],rooms=[];
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 Element.prototype.focus=function(){document.activeElement=this;};
 const anchor=document.createElement('button');document.body.append(anchor);anchor.focus();
 let local=profile(),owner=account,refresh=0;
 Object.assign(root,{window:root,document,crypto:{randomUUID},AbortController,BoxScenes:{current:'farm'},
  BoxSocial:{ownerForScene:()=>owner,goHome:opts=>rooms.push(opts)},
  BoxAPI:{getProfile:()=>local,adopt:p=>{local=p;updates.push(p);},
   request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))},
  BoxFarmArt:{backpackPicture:()=>document.createElement('img')},BoxFarm:{refresh:()=>refresh++}});
 runInNewContext(code,root);
 const select=s=>document.querySelector(s);
 const click=s=>{const b=select(s);assert.ok(b&&!b.disabled,s);b.focus();b.click();return b;};
 const read=()=>store.getSpiritBrewing(account,context);
 const result=()=>store.spiritBrewingAction(account,calls.at(-1).options.body,context);
 const show=async ()=>{
  assert.equal(root.BoxBrewing.open(),true);calls.at(-1).resolve(read());await settle();
 };
 const shop=()=>store.getSpiritShop(account,context);
 const order=()=>store.spiritShopAction(account,calls.at(-1).options.body,context);
 const trial=()=>{
  actors.set(account,{account,scene:'4',server:1,sessionId:context.sessionId});
  store.savePosition(account,{server:1,scene:'4',visitOwner:''});
  const {day,slot,ticket}=store.getDreamTrial(account,context).trial;
  store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},context);
 };
 return {root,calls,updates,shop,order,store,db,account,rooms,anchor,document,select,click,read,result,show,trial,refresh:()=>refresh,
  owner:v=>owner=v,enter:scene=>{enter(scene);root.BoxScenes.current=scene;local=profile();}};
}

test('合成要二次确认，丢响应只查原笔，立即重复点与失效按钮不另扣',async t=>{
 const e=ui(t),{show,root,click,select,calls,updates,document}=e;
 await show();
 assert.equal(calls[0].url,'/api/spirits/brewing');assert.equal(calls[0].options.adoptProfile,false);
 assert.equal(document.activeElement,select('.brew-close'));
 const detached=click('.brew-primary');click('.brew-secondary');detached.click();
 assert.equal(calls.length,1);assert.equal(select('.brew-primary').textContent,'合成配方');
 click('.brew-primary');const yes=click('.brew-primary');yes.click();
 assert.equal(calls.length,2);assert.equal(updates.length,1);assert.equal(select('.brew-go').disabled,true);
 const {options,url}=calls[1],original=e.result();
 assert.equal(url,'/api/spirits/brewing/action');assert.equal(options.body.expectedCount,0);
 calls[1].reject(Error('lost'));await settle();
 assert.equal(e.refresh(),0);assert.equal(select('.brew-primary').textContent,'查收回执');
 assert.equal(select('.brew-reload').disabled,true);assert.equal(select('.brew-select').disabled,true);
 click('.brew-primary');assert.deepEqual(calls[2].options.body,options.body);
 const second=e.result();assert.equal(second.receipt.id,original.receipt.id);assert.equal(second.replayed,true);
 calls[2].resolve(second);await settle();
 assert.match(select('.brew-message').textContent,/原回执.*配方 \+1/);
 assert.equal(e.refresh(),1);assert.equal(e.read().brewing.fusion,1);
 select('#spiritBrewing').emit('keydown',{key:'Escape'});
 assert.equal(root.BoxBrewing.visible,false);assert.equal(document.activeElement,e.anchor);
});

test('两地带回当前配方，制药不预扣，回执与实际入包一致',async t=>{
 const e=ui(t);await e.show();const {click,select,calls,rooms,updates}=e;
 click('.brew-primary');click('.brew-primary');calls.at(-1).resolve(e.result());await settle();
 click('.brew-go');assert.equal(rooms[0].scene,'spiritRoom');
 e.enter('spiritRoom');rooms[0].onReady();calls.at(-1).resolve(e.read());await settle();
 assert.ok(select('.brew-pharmacy'));assert.match(select('.brew-heading').textContent,/草莓味/);
 const before=updates.at(-1).coins;
 click('.brew-primary');assert.match(select('.brew-message').textContent,/10 盒币/);
 click('.brew-primary');assert.equal(calls.at(-1).options.body.action,'brew');
 const paid=e.result();assert.equal(updates.at(-1).coins,before);
 const wrong=structuredClone(paid);wrong.brewing.last.coinsAfter=1;
 calls.at(-1).resolve(wrong);await settle();
 assert.equal(updates.at(-1).coins,before);assert.match(select('.brew-message').textContent,/未核实/);
 click('.brew-primary');calls.at(-1).resolve(e.result());await settle();
 assert.equal(updates.at(-1).coins,before-10);assert.equal(select('.brew-primary').disabled,true);
 assert.match(select('.brew-last').textContent,/0 → 1 份/);
 click('.brew-go');assert.equal(rooms[1].scene,'farm');
});

test('作物数量、费用、药效或站台不符拒绝渲染，换主人和离场后不接收旧响应',async t=>{
 const e=ui(t),{root,click,calls,select,updates}=e;
 e.owner('other');assert.equal(root.BoxBrewing.open(),false);e.owner(e.read().profile.account);
 root.BoxBrewing.open();
 for(const patch of [m=>m.rows[0].inputs[0].quantity=1,m=>m.rows[0].fee=0,m=>m.rows[2].mp=50,
   m=>m.rows[0].id=['berry'],m=>m.rows.pop(),m=>m.server=2]){
  const reply=e.read();patch(reply.brewing);calls.at(-1).resolve(reply);await settle();
  assert.equal(select('.brew-card'),null);assert.equal(updates.length,0);click('.brew-reload');
 }
 const late=calls.at(-1),data=e.read();
 root.emit('box:scenechanged');assert.equal(late.options.signal.aborted,true);
 late.resolve(data);await settle();assert.equal(root.BoxBrewing.visible,false);assert.equal(updates.length,0);
 await e.show();click('.brew-primary');click('.brew-primary');const paid=e.result();
 e.owner('other');root.emit('box:profile');calls.at(-1).resolve(paid);await settle();
 assert.equal(select('#spiritBrewing'),null);assert.equal(updates.length,1);
});

test('旧版本响应或明确的库存冲突均不能更新本地余额',async t=>{
 const {show,click,select,calls,updates,read}=ui(t);
 await show();click('.brew-reload');
 const stale=read();stale.profile.revision--;calls.at(-1).resolve(stale);await settle();
 assert.equal(updates.length,1);assert.equal(select('.brew-card'),null);
 click('.brew-reload');calls.at(-1).resolve(read());await settle();
 click('.brew-primary');click('.brew-primary');
 calls.at(-1).reject(Object.assign(new Error('库存已变'),{status:409}));await settle();
 assert.match(select('.brew-wait').textContent,/库存已变/);assert.equal(select('.brew-primary'),null);
 click('.brew-reload');assert.equal(calls.at(-1).options.method,'GET');
});

test('精灵商城只在本人小屋开启，取消、数量输入、重复确认和遗失回执各自核对',async t=>{
 const {root,select,click,calls,enter,shop,order,updates,document}=ui(t);
 assert.equal(root.BoxBrewing.openShop(),false);enter('spiritRoom');
 assert.equal(root.BoxBrewing.openShop('spring'),true);
 assert.equal(calls[0].url,'/api/spirits/shop');calls[0].resolve(shop());await settle();
 assert.match(select('.brew-heading').textContent,/蓝泉水/);
 const input=select('.shop-count');
 for(const value of ['-1','01','0','100','2.3','3e1',' ','99']){
  input.value=value;input.emit('input');assert.equal(select('.brew-primary').disabled,true);
 }
 input.value='1';input.emit('input');click('.shop-plus');
 assert.match(select('.shop-sum').textContent,/360 盒币/);
 const old=click('.brew-primary');assert.equal(select('.shop-count').disabled,true);
 assert.equal(document.activeElement,select('.brew-secondary'));click('.brew-secondary');old.click();
 assert.equal(calls.length,1);click('.brew-primary');const yes=click('.brew-primary');yes.click();
 assert.equal(calls.length,2);assert.equal(calls[1].url,'/api/spirits/shop/action');
 const paid=order();assert.equal(paid.receipt.quantity,2);const before=updates.at(-1).coins;
 assert.equal(paid.profile.coins,before-360);
 calls[1].reject(Error('lost'));await settle();
 assert.equal(updates.at(-1).coins,before);assert.equal(select('.brew-reload').disabled,true);
 assert.equal(select('.brew-primary').textContent,'查收回执');assert.equal(select('.brew-select').disabled,true);
 click('.brew-primary');assert.deepEqual(calls.at(-1).options.body,calls[1].options.body);
 const checked=order();assert.equal(checked.replayed,true);calls.at(-1).resolve(checked);await settle();
 assert.equal(updates.at(-1).coins,before-360);
 assert.match(select('.shop-paid').textContent,/0 → 2/);assert.equal(select('.shop-count'),null);
 assert.equal(select('.brew-primary').textContent,'继续选购');click('.brew-primary');
 assert.equal(select('.shop-count').value,'1');assert.equal(calls.length,3);
 click('.brew-go');assert.equal(calls.at(-1).url,'/api/spirits/brewing');
});

test('商城拒收错价、错药、错数量和旧站台的回执，关闭后不复活窗口',async t=>{
 const {root,select,click,calls,enter,shop,order,updates}=ui(t);
 enter('spiritRoom');root.BoxBrewing.openShop();const stale=shop();
 stale.shop.rows[0].unitPrice=1;calls.at(-1).resolve(stale);await settle();
 assert.equal(select('.brew-select'),null);assert.equal(updates.length,0);
 click('.brew-reload');calls.at(-1).resolve(shop());await settle();
 click('.brew-primary');click('.brew-primary');const good=order();
 for(const patch of [r=>r.receipt.medicineId='berry',r=>r.receipt.quantity=7,r=>r.shop.rows[0].stock++,
   r=>r.receipt.requestId=randomUUID(),r=>r.shop.server++,r=>r.profile.coins++]){
  const bad=structuredClone(good);patch(bad);calls.at(-1).resolve(bad);await settle();
  assert.match(select('.brew-message').textContent,/未核实/);assert.equal(updates.length,1);
  click('.brew-primary');
 }
 const last=calls.at(-1);root.emit('box:scenechanged');assert.equal(last.options.signal.aborted,true);
 last.resolve(order());await settle();assert.equal(updates.length,1);assert.equal(select('.brew-shop'),null);
});

test('夏日赠礼 · 不冒充购买，重查同一笔，错误品种和数量不能入包，恢复后直达正确药品',async t=>{
 const {root,select,click,calls,enter,shop,order,trial,updates}=ui(t);
 trial();enter('spiritRoom');
 const found=[];
 root.BoxCompanions={openMedicines:id=>found.push(id)};
 assert.ok(root.BoxBrewing.openShop());calls.at(-1).resolve(shop());await settle();
 click('.shop-gift');assert.match(select('.shop-summer').textContent,/小型营养药剂/);
 click('.brew-primary');assert.ok(select('.shop-gift').disabled);click('.brew-secondary');
 assert.equal(calls.length,1);
 click('.brew-primary');const button=click('.brew-primary');button.click();
 const call=calls.at(-1),data=order();assert.equal(calls.length,2);
 const original=structuredClone(data);
 data.receipt.items[2].id='leaf';call.resolve(data);await settle();
 assert.equal(updates.length,1);assert.equal(select('.brew-primary').textContent,'查收回执');
 click('.brew-primary');const retry=calls.at(-1);
 assert.deepEqual(retry.options.body,call.options.body);const broken=order();
 broken.shop.summer.rows[0].count=2;retry.resolve(broken);await settle();
 assert.equal(updates.length,1);click('.brew-primary');const reply=order();
 assert.equal(reply.replayed,true);assert.deepEqual(reply.receipt,original.receipt);
 calls.at(-1).resolve(reply);await settle();assert.equal(updates.length,2);
 assert.match(select('.brew-message').textContent,/原回执/);
 assert.equal(select('.brew-primary').textContent,'去精灵背包');click('.brew-primary');
 assert.deepEqual(found,['summerPower']);assert.equal(select('.brew-shop'),null);
});

async function shelf(t){
 const e=ui(t),{root,click,calls,shop,db,account,store}=e;
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',8500) WHERE account=?").run(account);
 store.chooseStarterEgg(account,'seedBaby','manual');
 store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:8,coinsPerCrystal:1000});
 const seen=[],claims=[],released=[],open=[];
 root.BoxCompanions={openIncubator:(load,egg)=>open.push([load,egg.eggId])};
 root.BoxCrystals={capture:()=>account,
  accept:({boxCrystals:w},scope)=>{assert.equal(scope,account);seen.push(w.balance);return true;},
  reserveOperation:(id,scope)=>{assert.equal(scope,account);claims.push(id);return ()=>released.push(id);}};
 e.enter('spiritRoom');assert.ok(root.BoxBrewing.openShop());calls.at(-1).resolve(shop());await settle();
 click('.shop-new');
 return {...e,seen,claims,released,open};
}
test('小书虫蛋确认前可退回，回执丢失保留原单，买两次后从商城找第二枚',async t=>{
 const {root,click,calls,shop,order,seen,claims,released,open,select}=await shelf(t);
 assert.match(select('.book-stock').textContent,/8 盒晶/);
 click('.brew-primary');assert.equal(select('.shop-new').disabled,true);
 assert.equal(select('.shop-gift').disabled,true);click('.brew-secondary');
 assert.equal(calls.length,1);
 click('.brew-primary');const yes=click('.brew-primary');yes.click();
 assert.equal(calls.length,2);
 const one=calls.at(-1).options.body,paid=order();
 assert.equal(one.price,4);assert.equal(one.walletRevision,1);
 calls.at(-1).reject(new Error('丢失回执'));await settle();
 assert.equal(select('.brew-primary').textContent,'查收回执');
 assert.equal(select('.brew-reload').disabled,true);
 click('.brew-primary');assert.deepEqual(calls.at(-1).options.body,one);
 const back=order();assert.ok(back.replayed);calls.at(-1).resolve(back);await settle();
 assert.deepEqual(seen,[8,4]);assert.deepEqual(claims,[one.requestId,one.requestId]);assert.deepEqual(claims,released);
 assert.match(select('.brew-message').textContent,/已查到原回执/);
 click('.brew-primary');click('.brew-primary');
 const second=order();assert.notEqual(second.receipt.eggId,paid.receipt.eggId);calls.at(-1).resolve(second);await settle();
 assert.equal(shop().shop.bookworm.eggs.length,2);assert.deepEqual(seen,[8,4,0]);assert.deepEqual(claims,released);
 click('.brew-secondary');assert.equal(root.BoxBrewing.visible,false);assert.deepEqual(open,[[true,second.receipt.eggId]]);
});
test('小书虫蛋不采纳错单、错蛋、错余额或旧报价。离开小屋后只解除交易占用',async t=>{
 const {click,calls,order,select,updates,seen,claims,released,root,enter}=await shelf(t);
 click('.brew-primary');click('.brew-primary');
 const buy=calls.at(-1).options.body;
 for(const edit of [r=>r.receipt.eggId=randomUUID(),r=>r.shop.bookworm.boxCrystals.balance=5,
  r=>r.receipt.requestId=randomUUID(),r=>r.shop.bookworm.price=2,r=>r.shop.bookworm.last=null,
  r=>r.receipt.walletRevision++,r=>r.receipt.before++,r=>r.shop.bookworm.eggs.push('x')]){
  const answer=order();edit(answer);calls.at(-1).resolve(answer);await settle();
  assert.deepEqual(seen,[8]);assert.equal(updates.length,1);assert.deepEqual(claims,released);
  assert.equal(select('.brew-primary').textContent,'查收回执');click('.brew-primary');
  assert.deepEqual(calls.at(-1).options.body,buy);
 }
 const valid=order();assert.equal(valid.replayed,true);enter('farm');root.BoxBrewing.close();
 calls.at(-1).resolve(valid);await settle();
 assert.deepEqual(claims,released);assert.deepEqual(seen,[8]);assert.equal(updates.length,1);
 assert.equal(select('.shop-book'),null);
});

test('小绿芽 · 取消不发单，丢失回执后核对同一枚，错领人、错时间和错蛋号不能替换本地资料',async t=>{
 const {root,click,select,calls,shop,trial,enter,store,account,order,updates}=ui(t);
 const opened=[];
 root.BoxCompanions={openIncubator:(more,target)=>opened.push([more,target.eggId])};
 store.chooseStarterEgg(account,'seedBaby','manual');
 trial();enter('spiritRoom');
 assert.ok(root.BoxBrewing.openShop());calls.at(-1).resolve(shop());await settle();
 click('.shop-sprout-tab');assert.match(select('.shop-sprout').textContent,/小绿芽精灵蛋/);
 click('.brew-primary');assert.equal(select('.shop-gift').disabled,true);click('.brew-secondary');
 assert.equal(calls.length,1);
 click('.brew-primary');const yes=click('.brew-primary');yes.click();
 assert.equal(calls.length,2);
 const first=calls.at(-1).options.body,ok=order(),before=updates.length;
 assert.equal(first.action,'sproutEgg');assert.equal(ok.replayed,false);
 calls.at(-1).reject(Error('断线'));await settle();
 for(const patch of [v=>v.receipt.account+='y',v=>v.receipt.until++,v=>v.receipt.eggId=randomUUID(),
  v=>v.shop.sprout.waiting=false,v=>v.shop.sprout.claim=null,v=>v.receipt.requestId=randomUUID(),
  v=>v.shop.sprout.until--,v=>{v.profile.coins--;v.shop.coins--;}]){
   assert.equal(select('.brew-primary').textContent,'查收回执');
   click('.brew-primary');assert.deepEqual(calls.at(-1).options.body,first);
   const bad=structuredClone(ok);patch(bad);calls.at(-1).resolve(bad);await settle();
   assert.equal(updates.length,before);assert.match(select('.brew-message').textContent,/未核实/);
 }
 click('.brew-primary');const back=order();assert.ok(back.replayed);
 calls.at(-1).resolve(back);await settle();assert.equal(updates.length,before+1);
 assert.match(select('.brew-message').textContent,/已查到原回执/);
 click('.brew-primary');assert.deepEqual(opened,[[true,ok.receipt.eggId]]);
 assert.equal(select('.brew-shop'),null);
});
