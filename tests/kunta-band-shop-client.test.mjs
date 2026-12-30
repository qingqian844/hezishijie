import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createStore} from '../server/store.mjs';
import fixture from './helpers/auth-kunta-fixture.cjs';

const {clone,setup,settle}=fixture;
const source=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
const peanut='relic:61020000',broom='local:witch-broom',band='64000001';
const posts=e=>e.requests.filter(q=>q.options.method==='POST');
const click=(e,text)=>{
  const b=e.button(text);
  assert.ok(b,'没有找到 '+text+'，当前 '+e.app.textContent.slice(-370));
  assert.equal(b.disabled,false,text+' 未激活');b.click();return b;
};
const resolve=async(e,data)=>{e.ack(e.requests.at(-1),data);await settle();};
const send=async(e,p)=>{const q=posts(e).at(-1);assert.equal(q.url,'/api/kunta/action');assert.equal(q.options.adoptProfile,false);
  const body=clone(q.options.body);await resolve(e,p.action(body));return body;};

// Route real forge packets through an in-memory account and the shared wallet.
// Navigation is captured by the existing iframe fixture. No game server listens.
function player(t,fund=2){
  let time=Date.UTC(2026,9,10,6),live;
  const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
  const store=createStore({filename:':memory:',accountNumber:()=> '7515001',now:()=>time,
    getLiveActor:(a,c)=>a===live?.account&&c?.sessionId===live?.sessionId?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'纸鹤',passwordHash:'scrypt$isolated-forge'}),ctx=store.createSession(account);
  const read=()=>store.getKunta(account),action=b=>store.kuntaAction(account,b,ctx);
  const act=(name,extra={})=>action({action:name,expectedRevision:read().kunta?.revision??0,requestId:randomUUID(),...extra});
  function enter(scene='midao',server=1){
    store.savePosition(account,{scene,server,visitOwner:''});live={account,scene,server,owner:'',sessionId:ctx.sessionId};
  }
  enter();store.yinweiMissionAction(account,{action:'guard',missionId:1});act('enroll');
  if(fund)store.exchangeBoxCrystals(account,{requestId:randomUUID(),quantity:fund,coinsPerCrystal:1000});
  function train(){
    enter('meditationRoom');
    const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
    time+=3600000;act('claimTraining',{trainingId});
  }
  const craft=itemId=>act('craftRelic',{itemId,scene:live.scene,server:live.server});
  async function open({snapshot=read(),hash='#forge',...options}={}){
    const {server,scene}=live;
    const e=setup({account,scene,server,hash,search:'?view=bag',...options});
    e.context.sessionStorage=storage;
    Object.assign(e.host,{window:e.host,parent:e.host,document:e.document,
      BoxOnline:{ready:true,room:{server,scene,owner:''},sceneEpoch:'1:1'}});
    vm.runInNewContext(source('local-box-crystals.js'),e.host);
    await e.boot(snapshot,{catalog:store.kuntaCatalog()});return e;
  }
  return {read,action,act,train,craft,enter,open,store,account,ctx,tick:()=>{time+=405;}};
}

test('隐卫背包 → 法宝合成 → 缺口报价，取消、返回和闯塔不扣盒晶',async t=>{
  const p=player(t),e=await p.open({hash:''});
  click(e,'法宝合成');click(e,'配方：嘎嘣花生');
  assert.match(e.get('.ak-band-row').textContent,/橡皮筋 0\/2.*本机 1 盒晶/);
  click(e,'补购 2 根');
  const stale=e.button('确认补购');
  assert.match(e.get('.ak-band-sheet').textContent,/嘎嘣花生.*橡皮筋.*0 → 2 根.*本机盒晶.*2 → 0.*共 2 盒晶/);
  click(e,'取消');stale.click();
  click(e,'补购 2 根');e.context.emit('keydown',{key:'Escape'});
  assert.equal(e.get('.ak-band-sheet'),null);assert.ok(e.get('.ak-forge'));
  click(e,'去闯塔');
  assert.deepEqual(e.messages[0].data,{type:'box-world:yinwei-mission-nav',scene:'tower1F',view:'kunta',combatMode:'kunta'});
  assert.equal(posts(e).length,0);assert.equal(e.saveAccess,0);
});

test('真实盒晶报价与旧合成分两次确认，双按只买一次，不代合成、授章',async t=>{
  const p=player(t,3),e=await p.open(),view=p.read(),wallet=e.host.BoxCrystals;
  click(e,'补购 2 根');const btn=click(e,'确认补购');btn.click();
  assert.equal(posts(e).length,1);assert.equal(wallet.state.pending,true);
  const body=await send(e,p);
  assert.deepEqual(body,{action:'buyBands',owner:p.account,scene:'midao',server:1,expectedRevision:view.kunta.revision,
    requestId:body.requestId,kind:'relic',itemId:peanut,instanceId:null,materialId:band,held:0,quantity:2,
    unitPrice:1,currency:'crystals',price:2,balance:3,walletRevision:view.boxCrystals.revision,confirmed:true});
  assert.equal(wallet.state.pending,false);assert.equal(wallet.snapshot.balance,1);
  assert.match(e.get('.ak-band-sheet').textContent,/橡皮筋已入包.*当前背包 2 根.*当前余额 1 盒晶/);
  assert.equal(e.api.state.bag.some(i=>i.itemId===peanut),false);
  click(e,'回到配方');assert.equal(e.get('.ak-band-row'),null);
  click(e,'合成法宝');click(e,'取消');assert.equal(posts(e).length,1);
  click(e,'合成法宝');click(e,'确认扣料合成');assert.equal((await send(e,p)).action,'craftRelic');
  assert.equal(e.api.state.relicStock[band],0);assert.ok(e.api.state.bag.some(i=>i.itemId===peanut));
  click(e,'查看补购原单');const check=await send(e,p);
  assert.deepEqual(check,{action:'checkBands',owner:p.account,requestId:body.requestId});
  assert.match(e.get('.ak-band-sheet').textContent,/已核对补购原单.*0 → 2 根.*当前背包 0 根/);
  assert.equal(e.api.state.relicStock[band],0);assert.equal(wallet.snapshot.balance,1);
});

test('女巫扫把明列臭臭泥缺口，补购只补橡皮筋且保留紧凑单号',async t=>{
  const p=player(t),e=await p.open({secureRandomOnly:true});
  click(e,'武器勋章');click(e,'配方：女巫扫把');click(e,'补购 2 根');
  assert.match(e.get('.ak-band-sheet').textContent,/还缺 臭臭泥 ×1（道场训练），暂不能合成/);
  click(e,'确认补购');const order=await send(e,p);
  assert.match(order.requestId,/^[a-f0-9]{32}$/);
  assert.equal(order.kind,'weapon');assert.equal(order.itemId,broom);assert.equal(order.instanceId,null);
  click(e,'回到配方');assert.ok(!e.button('合成武器'));assert.match(e.get('.ak-make').textContent,/还需要收集材料/);
  assert.equal(e.api.state.dojo.mud,0);assert.ok(e.button('查看武器勋章'));
  click(e,'查看补购原单');assert.equal((await send(e,p)).requestId,order.requestId);
});

test('赠品原件按缺口补一根，另行重铸后才可在荣誉墙领奖',async t=>{
  const p=player(t,1),mission=b=>p.store.yinweiMissionAction(p.account,{requestId:randomUUID(),...b}).yinweiMissions.battle;
  let battle=mission({action:'startBattle',missionId:1,weapon:'bamboo'});
  while(battle.status==='active'){p.tick();battle=mission({action:'turn',battleId:battle.battleId,turn:battle.turn,move:'attack'});}
  p.store.yinweiMissionAction(p.account,{action:'complete',missionId:1});
  const orig=p.read().kunta.bag.find(i=>i.itemId===broom).instanceId;
  p.train();p.craft(peanut);p.craft('relic:61020003');
  const e=await p.open({hash:'#weapon-broom'});
  const medal=()=>p.store.getMedals(p.account,p.ctx).wall.rows.find(x=>x.id==='weapon-broom');
  click(e,'补购 1 根');
  assert.match(e.get('.ak-band-sheet').textContent,/女巫扫把 · 重铸.*1 → 2 根.*1 → 0/);
  click(e,'确认补购');const body=await send(e,p);
  assert.equal(body.instanceId,orig);assert.equal(body.held,1);assert.equal(body.quantity,1);
  assert.equal(body.price,1);assert.equal(medal().eligible,false);
  click(e,'回到配方');click(e,'重铸武器');click(e,'确认扣料重铸');const reforge=await send(e,p);
  assert.equal(reforge.action,'craftWeapon');assert.equal(reforge.instanceId,orig);
  assert.equal(medal().eligible,true);assert.equal(medal().owned,false);
  assert.equal(posts(e).length,2);assert.equal(e.get('.ak-band-row'),null);
});

test('盒晶不足、满额或材料数据异常均不发起支付，原式配方照旧可用',async t=>{
  const p=player(t,0),e=await p.open();
  click(e,'补购 2 根');assert.ok(e.button('确认补购').disabled);
  assert.match(e.get('.ak-band-sheet').textContent,/盒晶不足.*使命之塔/);click(e,'取消');
  for(const change of [d=>delete d.bandShop,d=>d.bandShop.unitPrice++,d=>d.kunta.dojo.bands++,
                      d=>d.boxCrystals.balance=-1,d=>d.boxCrystals.rules.singlePlayerOnly=false]){
    const snapshot=clone(p.read());change(snapshot);
    const old=await p.open({snapshot});assert.equal(old.get('.ak-band-row'),null);
    assert.match(old.get('.ak-cost').textContent,/橡皮筋.*道场训练、闯塔/);
  }
  p.train();const full=await p.open();
  assert.equal(full.get('.ak-band-row'),null);
  click(full,'合成法宝');click(full,'取消');
  assert.equal(posts(e).length+posts(full).length,0);
});

test('同场核对角色、作客、队伍和站台，换站收起结账，旧按钮失效',async t=>{
  const p=player(t);
  for(const patch of [
    e=>e.host.BoxOnline.ready=false,
    e=>e.host.BoxOnline.room.server=2,
    e=>e.host.BoxOnline.room.scene='1',
    e=>e.host.BoxOnline.sceneEpoch='1:3',
    e=>e.update({visitOwner:'7515002'}),
    e=>e.host.BoxOnline.room.teamId=3,
    e=>e.update({visitTeamId:2}),
    e=>e.host.BoxCrystals.accept({boxCrystals:{...p.read().boxCrystals,balance:1,revision:7}}),
    e=>e.api.state.relicStock[band]++
  ]){
    const e=await p.open();click(e,'补购 2 根');patch(e);
    click(e,'确认补购');assert.equal(posts(e).length,0);assert.ok(e.button('重读背包'));
  }
  for(const next of [{scene:'1'},{server:7},{account:'7515002'}]){
    const e=await p.open();click(e,'补购 2 根');const stale=e.button('确认补购');
    e.update(next);stale.click();assert.equal(posts(e).length,0);assert.equal(e.app.textContent,'');
  }
  const legacy=await p.open({nonceUnavailable:true});click(legacy,'补购 2 根');click(legacy,'确认补购');
  assert.equal(posts(legacy).length,0);assert.match(legacy.get('.ak-band-sheet').textContent,/无法生成单号/);
});

test('昆塔提示使旧报价失效，训练后重读按实时库存，不可拿原价补足',async t=>{
  const p=player(t);p.enter('meditationRoom');const e=await p.open();click(e,'补购 2 根');
  const stale=e.button('确认补购');p.train();
  e.emit('box:kunta-updated',{account:p.account,revision:p.read().kunta.revision});
  assert.equal(e.requests.at(-1).url,'/api/kunta');stale.click();await resolve(e,p.read());
  assert.match(e.get('.ak-band-sheet').textContent,/已.*变化/);
  assert.equal(posts(e).length,0);click(e,'回到配方');assert.equal(e.get('.ak-band-row'),null);
  click(e,'合成法宝');click(e,'取消');
});

test('补购丢回执，重开或换站只查本人原单，已合成也不恢复旧数量',async t=>{
  const p=player(t),e=await p.open({secureRandomOnly:true});
  click(e,'补购 2 根');click(e,'确认补购');
  const req=posts(e)[0],body=clone(req.options.body);p.action(body);req.reject(Error('掉线'));await settle();
  assert.equal(e.button('重试刚才的操作'),undefined);assert.equal(e.host.BoxCrystals.state.pending,false);
  assert.ok(e.button('核对原单'));click(e,'回到配方');assert.ok(e.get('.ak-band-buy').disabled);
  e.context.emit('pagehide');p.craft(peanut);p.enter('4',5);
  const reopen=await p.open();
  assert.equal(posts(reopen).length,0);assert.equal(reopen.host.BoxCrystals.snapshot.balance,0);
  click(reopen,'补购待核对');const check=await send(reopen,p);
  assert.deepEqual(check,{action:'checkBands',owner:p.account,requestId:body.requestId});
  assert.match(reopen.get('.ak-band-sheet').textContent,/已核对补购原单.*第 1 站.*当前背包 0 根.*当前余额 0 盒晶/);
  assert.equal(reopen.api.state.relicStock[band],0);assert.equal(reopen.profile.server,5);
  const diff=clone(p.read());diff.kunta.account='7515009';
  const other=await p.open({account:'7515009',snapshot:diff});
  assert.equal(other.get('.ak-band-lookup'),null);assert.equal(posts(other).length,0);
});

test('查无原单须重读后再决定，过期报价和余额不足均不自动重发',async t=>{
  const p=player(t),e=await p.open();
  click(e,'补购 2 根');click(e,'确认补购');
  posts(e)[0].reject(Object.assign(Error('未收到回执'),{status:503}));await settle();
  click(e,'核对原单');assert.equal((await send(e,p)).action,'checkBands');
  assert.match(e.get('.ak-band-sheet').textContent,/没有查到这笔补购/);assert.equal(posts(e).length,2);
  click(e,'重读背包');assert.equal(e.requests.at(-1).url,'/api/kunta');await resolve(e,p.read());
  assert.equal(e.get('.ak-band-lookup'),null);assert.equal(posts(e).length,2);
  for(const message of ['余额或补购价格已变化','本机盒晶不足','背包已满']){
    click(e,'补购 2 根');click(e,'确认补购');
    posts(e).at(-1).reject(Object.assign(Error(message),{status:409}));await settle();
    assert.ok(e.get('.ak-band-sheet').textContent.includes(message));assert.ok(!e.button('核对原单'));
    click(e,'回到配方');const n=posts(e).length;click(e,'重读报价');
    assert.equal(e.requests.at(-1).url,'/api/kunta');await resolve(e,p.read());
    assert.equal(posts(e).length,n);assert.equal(e.host.BoxCrystals.snapshot.balance,2);
  }
  const ids=new Set(posts(e).filter(q=>q.options.body.action==='buyBands').map(q=>q.options.body.requestId));
  assert.equal(ids.size,4);
});

test('错单或不符合收支的回包不入账，重新核对只读，缺收据仍可继续核单',async t=>{
  const p=player(t),e=await p.open();click(e,'补购 2 根');click(e,'确认补购');
  const body=clone(posts(e)[0].options.body),paid=p.action(body);
  const bad=clone(paid);bad.bandPurchase.itemId=broom;await resolve(e,bad);
  assert.ok(e.button('核对原单'));
  const fields=[
   d=>d.bandPurchase.owner='7515011',d=>d.bandPurchase.requestId=randomUUID(),d=>d.bandPurchase.price=1,
   d=>d.bandPurchase.walletRevisionAfter++,d=>d.bandPurchase.revision++,d=>d.bandPurchase.balanceAfter=88,
   d=>d.bandPurchase.at=d.serverTime+20,d=>d.bandPurchase.paymentId='x',d=>d.bandPurchase.after=1,
   d=>d.boxCrystals.balance=2,d=>d.replayed=false,d=>d.kunta.relicStock[band]=1,d=>delete d.bandPurchase
  ];
  for(const change of fields){
    click(e,'核对原单');const check=clone(posts(e).at(-1).options.body);
    assert.deepEqual(check,{action:'checkBands',owner:p.account,requestId:body.requestId});
    const data=clone(p.action(check));change(data);await resolve(e,data);
    assert.ok(e.button('核对原单'));assert.equal(e.api.state.dojo.bands,0);assert.equal(e.host.BoxCrystals.snapshot.balance,2);
  }
  click(e,'核对原单');await send(e,p);
  assert.equal(e.api.state.dojo.bands,2);assert.equal(e.host.BoxCrystals.snapshot.balance,0);
  assert.equal(posts(e).filter(q=>q.options.body.action==='buyBands').length,1);
});

test('换站前的迟到单不改新界面，站台同步后仍可调出原单',async t=>{
  const p=player(t),e=await p.open();
  click(e,'补购 2 根');click(e,'确认补购');
  const paid=p.action(clone(posts(e)[0].options.body));assert.ok(e.host.BoxCrystals.state.pending);
  e.update({server:2});await resolve(e,paid);
  assert.equal(e.app.textContent,'');assert.equal(e.api.state,null);assert.equal(e.host.BoxCrystals.state.pending,false);
  p.enter('midao',2);const after=await p.open();
  assert.equal(after.get('.ak-band-row'),null);
  click(after,'补购待核对');assert.equal((await send(after,p)).action,'checkBands');
  assert.match(after.get('.ak-band-sheet').textContent,/已核对补购原单/);
});

test('新界面只在隐卫背包按需加载，沿用原图和双行材料高度',()=>{
  const html=source('canvas/yinwei/kunta.html'),css=source('canvas/yinwei/kunta.css');
  assert.match(html,/defer src="band-shop\.js[^"]*"[\s\S]*defer src="kunta\.js/);
  assert.match(source('canvas/yinwei/assets/dojo-bands.svg'),/<svg/);
  assert.match(css,/\.ak-band-row \.ak-band-buy\{grid-column:4;grid-row:1\/3/);
  assert.match(css,/\.ak-band-sheet\{[^}]*overflow:auto/);
  assert.match(css,/\.ak-band-actions \.ak-button\{[^}]*min-height:46px/);
});

test('另一个余额更新抢先到达时，迟到的补购原单只显示原值，重读再看现有余额',async t=>{
  const p=player(t),e=await p.open();
  click(e,'补购 2 根');click(e,'确认补购');
  const paid=p.action(clone(posts(e)[0].options.body));
  p.store.exchangeBoxCrystals(p.account,{requestId:randomUUID(),quantity:1,coinsPerCrystal:1000});
  e.host.BoxCrystals.accept({boxCrystals:p.read().boxCrystals});await resolve(e,paid);
  assert.equal(e.host.BoxCrystals.snapshot.balance,1);
  assert.match(e.get('.ak-band-sheet').textContent,/请重新读取当前库存/);
  assert.doesNotMatch(e.get('.ak-band-sheet').textContent,/当前余额 0/);
  click(e,'重读背包');await resolve(e,p.read());
  click(e,'查看补购原单');await send(e,p);
  assert.match(e.get('.ak-band-sheet').textContent,/当前余额 1 盒晶/);
});
