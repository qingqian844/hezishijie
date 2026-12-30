import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const band='64000001',broom='local:witch-broom',peanut='relic:61020000',noodle='relic:61020003';
const lookup=({owner,requestId})=>({action:'checkBands',owner,requestId});
const rejects=(fn,code)=>assert.throws(fn,{code});

function world(t){
  let time=Date.parse('2026-09-10T13:00:00+08:00'),number=7751300,paused=false;
  const live=new Map(),now=()=>time,hints=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onKunta:(account,revision)=>hints.push([account,revision])});
  function player(name='小木匠',enroll=true){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated-bands'}),ctx=store.createSession(account);
    const profile=()=>store.getProfile(account),read=()=>store.getKunta(account),k=()=>read().kunta;
    const send=b=>store.kuntaAction(account,b,ctx),act=(action,fields={})=>send({action,requestId:randomUUID(),expectedRevision:k()?.revision??0,...fields});
    const fund=(quantity=2,requestId=randomUUID())=>store.exchangeBoxCrystals(account,{requestId,quantity,coinsPerCrystal:1000});
    function enter(scene,server=1,owner=''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      live.set(account,{account,scene,server,owner,sessionId:ctx.sessionId});
    }
    enter('midao');
    if(enroll){store.yinweiMissionAction(account,{action:'guard',missionId:1});act('enroll');}
    function formula(itemId=peanut,kind='relic'){
      const {scene,server}=profile(),{kunta,bandShop,boxCrystals:w}=read();
      const recipe=store.kuntaCatalog().relics[kind==='weapon'?'weaponRecipes':'recipes'].find(r=>r.itemId===itemId);
      const held=kunta.relicStock[band],quantity=recipe.costs.find(([id])=>id===band)[1]-held;
      const instanceId=kind==='weapon'?kunta.bag.find(row=>row.itemId===itemId)?.instanceId??null:null;
      return {action:'buyBands',owner:account,scene,server,requestId:randomUUID(),expectedRevision:kunta.revision,
        kind,itemId,instanceId,materialId:band,held,quantity,currency:bandShop.currency,unitPrice:bandShop.unitPrice,
        price:quantity*bandShop.unitPrice,balance:w.balance,walletRevision:w.revision,confirmed:true};
    }
    function craft(itemId=peanut,weapon=false){
      const {scene,server}=profile();
      return act(weapon?'craftWeapon':'craftRelic',{scene,server,itemId,...(weapon?{
        instanceId:k().bag.find(row=>row.itemId===itemId)?.instanceId??null,confirmed:true}:{})});
    }
    function train(){
      enter('meditationRoom');const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
      time+=3600000;act('claimTraining',{trainingId});
    }
    async function http(body){
      const raw=Buffer.from(JSON.stringify(body||{}));
      const req=Object.assign(Readable.from([raw]),{method:body?'POST':'GET',url:body?'/api/kunta/action':'/api/kunta',
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,data;await api(req,{writeHead(n){status=n;},end(v){data=JSON.parse(v);this.writableEnded=true;}});
      return {status,...data};
    }
    const wall=()=>store.getMedals(account,ctx).wall;
    const medal=()=>wall().rows.find(row=>row.id==='weapon-broom');
    const claim=()=>store.medalsAction(account,{action:'claim',id:'weapon-broom',ticket:wall().ticket,requestId:randomUUID()},ctx);
    return {account,ctx,enter,profile,read,k,send,act,formula,fund,craft,train,http,medal,claim};
  }
  return {store,player,live,hints,tick:ms=>time+=ms,pause:value=>paused=value};
}

test('本机盒晶按缺口补两根，重复提交只结算一次，换站后查原单并另行合成',async t=>{
  const {player,hints,store}=world(t),x=player();x.fund(3);
  const start=await x.http(),q=x.formula(),before=x.profile();
  assert.deepEqual(start.bandShop,{materialId:band,name:'橡皮筋',unitPrice:1,currency:'crystals',local:true});
  assert.equal(q.quantity,2);assert.equal((await x.http(lookup(q))).bandPurchase,null);assert.deepEqual(hints,[]);
  const replies=await Promise.all([x.http(q),x.http(q)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  const hit=replies.find(r=>!r.replayed),r=hit.bandPurchase;
  const {confirmed,...intent}=q;
  assert.match(r.paymentId,/^[0-9a-f-]{36}$/);assert.equal(r.at,start.serverTime);
  assert.deepEqual(r,{...intent,paymentId:r.paymentId,after:2,balanceAfter:1,at:r.at,revision:q.expectedRevision+1,walletRevisionAfter:q.walletRevision+1});
  assert.deepEqual(replies[0].bandPurchase,replies[1].bandPurchase);assert.deepEqual(hints,[[x.account,r.revision]]);
  assert.equal(hit.boxCrystals.balance,1);assert.equal(hit.boxCrystals.mallPoints,start.boxCrystals.mallPoints);
  assert.equal(hit.profile,undefined);assert.deepEqual(x.profile(),before);
  assert.equal(hit.kunta.relicStock[band],2);assert.equal(hit.kunta.dojo.bands,2);
  assert.deepEqual(hit.kunta.bag,start.kunta.bag);assert.deepEqual(hit.kunta.forgedWeapons,[]);
  assert.equal(store.getPublicKunta(x.account).bandShop,undefined);
  rejects(()=>x.send({...q,itemId:noodle}),'KUNTA_REQUEST_CONFLICT');
  rejects(()=>x.send({...q,requestId:randomUUID()}),'KUNTA_REVISION');
  x.enter('4',3);rejects(()=>x.send(q),'KUNTA_RELIC_LOCATION');
  const found=await x.http(lookup(q));assert.deepEqual(found.bandPurchase,r);assert.equal(found.replayed,true);
  assert.equal(hints.length,1);
  const forged=x.craft();assert.equal(forged.crafted.itemId,peanut);assert.equal(forged.kunta.relicStock[band],0);
  assert.equal(forged.kunta.bag.filter(i=>i.itemId===peanut).length,1);
  assert.deepEqual(x.send(lookup(q)).bandPurchase,r);
  x.enter('midao');const replay=x.send(q);
  assert.equal(replay.replayed,true);assert.equal(replay.kunta.relicStock[band],0);assert.equal(replay.boxCrystals.balance,1);
  rejects(()=>x.send(x.formula()),'KUNTA_RELIC_OWNED');
});

test('道场训练后按实有库存补一根，手动合成女巫扫把才有勋章资格',t=>{
  const {player}=world(t),x=player();x.train();
  assert.equal(x.k().dojo.bands,5);assert.equal(x.k().dojo.mud,1);
  x.craft();x.craft(noodle);x.fund(1);
  const order=x.formula(broom,'weapon');assert.equal(order.quantity,1);assert.equal(order.held,1);
  rejects(()=>x.send({...order,quantity:2,price:2}),'KUNTA_BANDS_CHANGED');
  rejects(()=>x.send({...order,instanceId:'wrong-instance'}),'KUNTA_WEAPON_CHANGED');
  const done=x.send(order);assert.equal(done.kunta.dojo.bands,2);assert.equal(done.kunta.dojo.mud,1);
  assert.equal(done.boxCrystals.balance,0);assert.equal(x.medal().eligible,false);
  rejects(()=>x.claim(),'MEDAL_CLAIM');
  const full={...order,requestId:randomUUID(),held:2,expectedRevision:done.kunta.revision};
  rejects(()=>x.send(full),'KUNTA_BANDS_CHANGED');
  x.enter('4',2);
  const made=x.craft(broom,true);assert.equal(made.crafted.reforged,false);
  assert.deepEqual(made.crafted.costs,[[band,2],['64000002',1]]);
  assert.equal(made.kunta.dojo.bands,0);assert.equal(made.kunta.dojo.mud,0);
  assert.equal(x.medal().eligible,true);assert.equal(x.medal().owned,false);
  rejects(()=>x.send(x.formula(broom,'weapon')),'KUNTA_FORGED');x.claim();assert.equal(x.medal().owned,true);
  const check=x.send(lookup(order));assert.deepEqual(check.bandPurchase,done.bandPurchase);
  assert.equal(check.kunta.relicStock[band],0);assert.equal(check.boxCrystals.balance,0);
});

test('原余额、单价、数量和消耗类型须一致，错误报价及其他商城单不会变成补购',t=>{
  const {player}=world(t),x=player(),empty=x.formula();
  rejects(()=>x.send(empty),'BOX_CRYSTAL_INSUFFICIENT');
  assert.equal(x.send(lookup(empty)).bandPurchase,null);
  const nonce=randomUUID();x.fund(2,nonce);rejects(()=>x.send(empty),'KUNTA_BANDS_QUOTE');
  const q=x.formula(),before=x.read();
  for(const change of [{price:0},{unitPrice:3},{price:999999},{balance:1},{walletRevision:0}])
    rejects(()=>x.send({...q,...change}),'KUNTA_BANDS_QUOTE');
  for(const change of [{quantity:1,price:1},{held:1},{itemId:'relic:61020002'}])
    rejects(()=>x.send({...q,...change}),'KUNTA_BANDS_CHANGED');
  for(const change of [{bonus:true},{quantity:3},{quantity:0},{quantity:'2'},{currency:'coins'},
    {materialId:'64000002'},{instanceId:'other'},{confirmed:false},{kind:'furniture'}])
    rejects(()=>x.send({...q,...change}),'KUNTA_FIELDS');
  rejects(()=>x.send({...q,expectedRevision:1.5}),'KUNTA_REVISION');
  rejects(()=>x.send({...q,itemId:'relic:61020008'}),'KUNTA_RELIC_LEVEL');
  rejects(()=>x.send({...q,requestId:nonce}),'BOX_CRYSTAL_REQUEST_REUSED');
  rejects(()=>x.send({...lookup(q),quantity:2}),'KUNTA_FIELDS');
  assert.deepEqual(x.read(),before);assert.equal(x.send(lookup(q)).bandPurchase,null);
  const paid=x.send(q);assert.equal(paid.boxCrystals.balance,0);
  rejects(()=>x.fund(1,q.requestId),'BOX_CRYSTAL_REQUEST_REUSED');
  rejects(()=>x.send(lookup({...q,requestId:'A'.repeat(32)})),'KUNTA_REQUEST');
});

test('核单只读、按账号隔离，旧会话与错误站台、作客、组队、断线和暂停不得新扣',t=>{
  const {player,live,store,pause}=world(t),x=player(),y=player('小木钉'),guest=player('新手',false);
  x.fund();y.fund();const q=x.formula(),before=x.read();
  assert.equal(guest.read().bandShop,undefined);
  rejects(()=>guest.send({...q,owner:guest.account,expectedRevision:0}),'KUNTA_NOT_ENROLLED');
  rejects(()=>y.send(q),'KUNTA_BANDS_OWNER');rejects(()=>y.send(lookup(q)),'KUNTA_BANDS_OWNER');
  const actor=live.get(x.account);
  rejects(()=>store.kuntaAction(x.account,q,{sessionId:'old-session'}),'KUNTA_RELIC_LOCATION');
  for(const override of [{owner:y.account},{teamId:12},{account:y.account},{scene:'4'},{server:4}]){
    live.set(x.account,{...actor,...override});rejects(()=>x.send(q),'KUNTA_RELIC_LOCATION');
  }
  live.delete(x.account);rejects(()=>x.send(q),'KUNTA_RELIC_LOCATION');
  x.enter('farm',1,y.account);rejects(()=>x.send({...q,scene:'farm'}),'KUNTA_RELIC_LOCATION');
  x.enter('midao');pause(true);
  rejects(()=>x.send(q),'DEPLOYMENT_DRAIN');assert.equal(x.send(lookup(q)).bandPurchase,null);
  assert.deepEqual(x.read(),before);pause(false);
  const first=x.send(q);const own={...q,owner:y.account};
  assert.equal(y.send(lookup(own)).bandPurchase,null);
  assert.notEqual(y.send(own).bandPurchase.paymentId,first.bandPurchase.paymentId);
  store.deleteSession('box_session='+x.ctx.token);Object.assign(x.ctx,store.createSession(x.account));x.enter('4',5);
  assert.deepEqual(x.send(lookup(q)).bandPurchase,first.bandPurchase);
  assert.equal(x.read().boxCrystals.balance,0);
});

test('道场免费途径仍有效，战斗期间和已补足后不能消费原报价',t=>{
  const {player}=world(t),x=player();x.fund();
  const stale=x.formula(),battle=x.act('startPractice').kunta.practice;
  rejects(()=>x.send(x.formula()),'KUNTA_BUSY');
  x.send({action:'abandon',battleId:battle.id,requestId:randomUUID()});
  x.train();rejects(()=>x.send(stale),'KUNTA_RELIC_LOCATION');
  x.enter('midao');rejects(()=>x.send(stale),'KUNTA_REVISION');
  const q={...stale,expectedRevision:x.k().revision};
  rejects(()=>x.send(q),'KUNTA_BANDS_CHANGED');
  assert.equal(x.k().dojo.bands,5);assert.equal(x.read().boxCrystals.balance,2);
  const win=x.craft();assert.equal(win.kunta.relicStock[band],3);assert.equal(win.boxCrystals.balance,2);
});

test('补购不会顺手买臭臭泥、触发合成事件或给勋章，随后材料被使用也只查旧单',t=>{
  const {player}=world(t),x=player();x.fund();
  const q={...x.formula(broom,'weapon'),requestId:randomUUID().replaceAll('-','')};
  const paid=x.send(q);assert.equal(paid.kunta.dojo.mud,0);
  assert.equal(paid.kunta.relicStock[band],2);assert.equal(x.medal().eligible,false);
  rejects(()=>x.craft(broom,true),'KUNTA_RELIC_COST');rejects(()=>x.claim(),'MEDAL_CLAIM');
  assert.equal(x.k().dojo.bands,2);assert.equal(x.medal().eligible,false);
  x.craft();x.fund(1);
  const retry=x.send(q);
  assert.deepEqual(retry.bandPurchase,paid.bandPurchase);
  assert.equal(retry.bandPurchase.balanceAfter,0);assert.equal(retry.boxCrystals.balance,1);
  assert.equal(retry.kunta.dojo.bands,0);assert.equal(x.medal().eligible,false);
});

test('赠送的扫把要核对原件，补购不算重铸，另行确认后原实例和佩戴不变',t=>{
  const {store,player,tick}=world(t),x=player();
  const mission=b=>store.yinweiMissionAction(x.account,{requestId:randomUUID(),...b}).yinweiMissions.battle;
  let battle=mission({action:'startBattle',missionId:1,weapon:'bamboo'});
  while(battle.status==='active'){
    tick(405);battle=mission({action:'turn',battleId:battle.battleId,turn:battle.turn,move:'attack'});
  }
  store.yinweiMissionAction(x.account,{action:'complete',missionId:1});
  const original=x.k().bag.find(i=>i.itemId===broom);assert.ok(original);
  x.act('equip',{slot:'weapon',instanceId:original.instanceId});x.train();
  x.craft();x.craft(noodle);x.fund(1);
  const q=x.formula(broom,'weapon'),gear=x.k().loadout;
  assert.equal(q.instanceId,original.instanceId);
  rejects(()=>x.send({...q,instanceId:null}),'KUNTA_WEAPON_CHANGED');
  x.send(q);assert.equal(x.medal().eligible,false);assert.deepEqual(x.k().loadout,gear);
  const done=x.craft(broom,true);assert.equal(done.crafted.reforged,true);
  assert.equal(done.crafted.instanceId,original.instanceId);assert.deepEqual(done.kunta.loadout,gear);
  assert.equal(done.kunta.bag.filter(i=>i.itemId===broom).length,1);assert.equal(x.medal().eligible,true);
});

test('写回执或隐卫背包失败时，真实商城扣款、材料、订单与昆塔版本全部回滚',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;
    CREATE TABLE saves(account TEXT,slot TEXT,data TEXT);
    CREATE TABLE yinwei_mission_state(account TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;`);
  const now=()=>Date.parse('2026-09-10T11:00:00+08:00'),a='7788001',ctx={sessionId:'bands'};
  const one=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
  function transaction(fn){
    if(db.isTransaction)return fn();
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  run('INSERT INTO users VALUES(?,?)',a,JSON.stringify({...defaultProfile(a,'材料工匠'),scene:'midao',server:1}));
  run('INSERT INTO yinwei_mission_state VALUES(?,?)',a,JSON.stringify({index:0,progress:{guard:true,guardAt:now()}}));
  const options={db,one,run,transaction,now,requireProfile,persist,
    getLiveActor:()=>({account:a,sessionId:ctx.sessionId,scene:'midao',server:1})};
  const wallet=createBoxCrystalStore(options),open=()=>createKuntaStore({...options,...wallet});
  const k=open(),act=b=>k.kuntaAction(a,b,ctx);
  const init=act({action:'enroll',expectedRevision:0,requestId:randomUUID()});
  wallet.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity:2,coinsPerCrystal:1000});
  const q={action:'buyBands',owner:a,scene:'midao',server:1,requestId:randomUUID(),expectedRevision:init.kunta.revision,
    kind:'relic',itemId:peanut,instanceId:null,materialId:band,held:0,quantity:2,
    currency:'crystals',unitPrice:1,price:2,balance:2,walletRevision:1,confirmed:true};
  const rows=()=>['kunta_state','kunta_actions','kunta_events','users','box_crystal_wallets','box_crystal_shop_receipts']
    .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  const before=rows();
  for(const table of ['kunta_state','kunta_actions']){
    db.exec("CREATE TEMP TRIGGER no_receipt BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'no receipt'); END;");
    assert.throws(()=>act(q),/no receipt/);db.exec('DROP TRIGGER no_receipt');
    assert.equal(act(lookup(q)).bandPurchase,null);assert.deepEqual(rows(),before);
  }
  const win=act(q);assert.equal(win.bandPurchase.after,2);
  assert.equal(one('SELECT count(*) n FROM box_crystal_shop_receipts').n,1);
  const fresh=open(),after=rows();
  // Start the read transaction before prohibiting writes. BEGIN IMMEDIATE
  // itself requires a write lock even if all statements are SELECTs.
  db.exec('BEGIN; PRAGMA query_only=ON');
  const found=fresh.kuntaAction(a,lookup(q),ctx);
  assert.deepEqual(found.bandPurchase,win.bandPurchase);assert.equal(found.boxCrystals.balance,0);assert.deepEqual(rows(),after);
  db.exec('COMMIT');
});

test('使命之塔一层的真实进账会缩小缺口，旧两根报价失效，补一根后按原配方合成',t=>{
  const {player,tick}=world(t),x=player();x.enter('tower1F');x.fund();
  const old=x.formula();let r=x.act('startTower',{targetId:1000});
  for(let turn=0;r.kunta.tower.status==='active'&&turn<60;turn++){
    const b=r.kunta.tower;tick(401);
    r=x.send({action:'towerTurn',targetId:1000,battleId:b.id,turn:b.turn,move:'attack',requestId:randomUUID()});
  }
  assert.equal(r.growth.prize,'awarded');assert.equal(r.growth.bandsAdded,1);
  assert.equal(r.kunta.relicStock[band],1);rejects(()=>x.send(old),'KUNTA_REVISION');
  assert.equal(x.read().boxCrystals.balance,2);
  const q=x.formula();assert.equal(q.held,1);assert.equal(q.quantity,1);
  const paid=x.send(q);assert.equal(paid.boxCrystals.balance,1);assert.equal(paid.kunta.dojo.bands,2);
  assert.equal(paid.kunta.totalXp,r.kunta.totalXp);assert.equal(paid.kunta.secretOrders,r.kunta.secretOrders);
  const made=x.craft();assert.deepEqual(made.crafted.costs,[[band,2]]);assert.equal(made.kunta.relicStock[band],0);
});
