import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const pencil='relic:61020013',orders='secretOrders';
const offer={itemId:pencil,name:'2B铅笔',currency:orders,price:2,limit:10000,local:true};
const pencils=k=>k.bag.filter(i=>i.itemId===pencil);
const check=({owner,requestId})=>({action:'checkPencil',owner,requestId});
const reject=(fn,code)=>assert.throws(fn,{code});
function quote(owner,{scene,server},k){
  return {action:'buyPencil',owner,scene,server,requestId:randomUUID(),expectedRevision:k?.revision??0,
    itemId:pencil,currency:orders,price:2,balance:k?.secretOrders??0,confirmed:true};
}

// Private in-memory request/response streams. No HTTP listener.
function world(t){
  let time=Date.parse('2026-09-10T13:00:00+08:00'),number=7736000,paused=false;
  const live=new Map(),now=()=>time,hints=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,c)=>live.get(a)?.sessionId===c?.sessionId?live.get(a):null,isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onKunta:(account,revision)=>hints.push([account,revision])});
  function player(name='小铅笔',enroll=true){
    const {account}=store.createUser({name,passwordHash:'scrypt$synthetic-pencil'}),ctx=store.createSession(account);
    const profile=()=>store.getProfile(account),read=()=>store.getKunta(account),k=()=>read().kunta;
    const send=b=>store.kuntaAction(account,b,ctx),act=(action,fields={})=>send({action,requestId:randomUUID(),expectedRevision:k()?.revision??0,...fields});
    function enter(scene,server=1,owner=''){
      store.savePosition(account,{scene,server,visitOwner:owner});
      live.set(account,{account,scene,server,owner,sessionId:ctx.sessionId});
    }
    enter('midao');
    if(enroll){store.yinweiMissionAction(account,{action:'guard',missionId:1});act('enroll');}
    const order=()=>quote(account,profile(),k());
    function craft(){
      const {scene,server}=profile();
      return act('craftRelic',{scene,server,itemId:pencil});
    }
    function train(){
      enter('meditationRoom');const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
      time+=3600000;act('claimTraining',{trainingId});
    }
    async function request(body){
      const raw=Buffer.from(JSON.stringify(body||{}));
      const req=Object.assign(Readable.from([raw]),{method:body?'POST':'GET',url:body?'/api/kunta/action':'/api/kunta',
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(raw.length)}});
      let status,data;await api(req,{writeHead(n){status=n;},end(v){data=JSON.parse(v);this.writableEnded=true;}});
      return {status,...data};
    }
    const medals=()=>store.getMedals(account,ctx).wall.rows.filter(r=>r.source==='weapon');
    return {account,ctx,enter,profile,read,k,send,act,order,craft,train,request,medals};
  }
  return {store,player,live,hints,pause:value=>paused=value};
}

test('一节拉筋练骨后可按 2 密令买入一支，原请求并发仅扣一次，另装辅助位才影响战斗',async t=>{
  const {player,store,hints}=world(t),x=player();
  x.train();
  const start=await x.request(),q=x.order(),p=x.profile(),medals=x.medals();
  assert.deepEqual(start.pencilShop,offer);assert.equal(start.kunta.secretOrders,2);
  assert.equal(start.kunta.dojo.bands,5);assert.ok(medals.some(m=>m.id==='weapon-broom'));
  assert.equal((await x.request(check(q))).pencilPurchase,null);assert.deepEqual(hints,[]);
  const replies=await Promise.all([x.request(q),x.request(q)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  const hit=replies.find(r=>!r.replayed),r=hit.pencilPurchase;
  const {confirmed,...intent}=q;
  assert.match(r.instanceId,/^[a-f0-9-]{36}$/);
  assert.deepEqual(r,{...intent,instanceId:r.instanceId,after:0,revision:q.expectedRevision+1,at:start.serverTime});
  assert.deepEqual(replies[0].pencilPurchase,replies[1].pencilPurchase);
  assert.equal(hit.crafted,undefined);assert.equal(hit.profile,undefined);
  assert.deepEqual(hints,[[x.account,r.revision]]);
  assert.deepEqual(x.profile(),p);assert.deepEqual(hit.boxCrystals,start.boxCrystals);
  const k=hit.kunta;
  assert.equal(k.secretOrders,0);assert.equal(k.revision,r.revision);
  assert.deepEqual(k.relicStock,start.kunta.relicStock);
  assert.deepEqual(k.forgedWeapons,start.kunta.forgedWeapons);
  assert.deepEqual(k.stats,start.kunta.stats);assert.equal(k.totalXp,start.kunta.totalXp);
  const [item]=pencils(k);
  assert.equal(pencils(k).length,1);assert.equal(item.instanceId,r.instanceId);assert.equal(item.equippedSlot,null);
  assert.equal(item.name,offer.name);assert.equal(item.originalItemId,'61020013');
  assert.equal(item.type,'auxiliary');assert.equal(item.levelReq,1);assert.equal(item.bonuses.agility,1);
  assert.equal(store.getPublicKunta(x.account).pencilShop,undefined);
  assert.equal(store.getPublicKunta(x.account).bag,undefined);
  const equip=slot=>x.act('equip',{instanceId:r.instanceId,slot});
  reject(()=>equip('weapon'),'KUNTA_ITEM_TYPE');
  const worn=equip(0).kunta;
  assert.equal(worn.agility,k.agility+1);assert.equal(worn.loadout.auxiliary[0].instanceId,r.instanceId);
  assert.equal(pencils(worn)[0].equippedSlot,0);
  reject(()=>equip(1),'KUNTA_ITEM_EQUIPPED');
  reject(()=>x.send(x.order()),'KUNTA_RELIC_OWNED');reject(()=>x.craft(),'KUNTA_RELIC_OWNED');
  assert.deepEqual(x.medals(),medals);
  const battle=x.act('startPractice').kunta.practice;
  assert.equal(battle.combat.stats.total.agility,worn.agility);
  assert.deepEqual(x.send(check(q)).pencilPurchase,r);
});

test('买前核报价与明确确认，缺密令、错误字段或旧报价均不生成装备和回单',t=>{
  const {player}=world(t),x=player(),empty=x.order();
  reject(()=>x.send(empty),'KUNTA_SUPPLY_ORDERS');
  assert.equal(x.send(check(empty)).pencilPurchase,null);
  x.train();
  const q=x.order(),start=x.read();
  for(const delta of [{price:1},{price:999999},{balance:0}])
    reject(()=>x.send({...q,...delta}),'KUNTA_PENCIL_QUOTE');
  for(const delta of [{confirmed:false},{confirmed:1},{currency:'coins'},{currency:'crystals'},{name:'铅笔'},
     {itemId:'61020013'},{itemId:'relic:61020014'},{quantity:1},{server:0},{server:121},{price:'2'},{balance:-1}])
    reject(()=>x.send({...q,...delta}),'KUNTA_FIELDS');
  reject(()=>x.send({...q,requestId:'short'}),'KUNTA_REQUEST');
  reject(()=>x.send({...check(q),confirmed:true}),'KUNTA_FIELDS');
  assert.deepEqual(x.read(),start);assert.equal(x.send(check(q)).pencilPurchase,null);
  x.act('exchangeSupply',{scene:q.scene,server:q.server,itemId:'60040002'});
  reject(()=>x.send(q),'KUNTA_REVISION');
  assert.equal(x.k().secretOrders,0);assert.equal(pencils(x.k()).length,0);
  assert.equal(x.send(check(q)).pencilPurchase,null);
});

test('原合成仍消耗两根橡皮筋，不消耗密令。两种途径仅首次成功，回单不可串用',t=>{
  const {player}=world(t),x=player();x.train();
  const q=x.order(),crafted=x.craft(),medals=x.medals();
  assert.deepEqual(crafted.crafted.costs,[['64000001',2]]);
  assert.equal(crafted.kunta.dojo.bands,3);assert.equal(crafted.kunta.secretOrders,2);
  reject(()=>x.send(q),'KUNTA_REVISION');
  reject(()=>x.send(x.order()),'KUNTA_RELIC_OWNED');
  assert.equal(pencils(x.k()).length,1);assert.equal(x.send(check(q)).pencilPurchase,null);
  const y=player('另一位');y.train();
  const request=y.order(),r=y.send(request);
  reject(()=>y.craft(),'KUNTA_RELIC_OWNED');
  assert.equal(y.k().dojo.bands,5);assert.deepEqual(y.medals(),medals);
  reject(()=>y.send({...request,balance:3}),'KUNTA_REQUEST_CONFLICT');
  reject(()=>y.send({...request,requestId:randomUUID()}),'KUNTA_REVISION');
  reject(()=>y.send({...check(request),action:'checkBands'}),'KUNTA_REQUEST_CONFLICT');
  reject(()=>y.act('craftRelic',{scene:request.scene,server:1,itemId:pencil,requestId:request.requestId}),'KUNTA_REQUEST_CONFLICT');
  assert.deepEqual(y.send(request).pencilPurchase,r.pencilPurchase);
});

test('账号、登录会话、同场同站和空闲状态拦截旧请求，离场重登可只读核对原单',t=>{
  const {player,store,live,pause}=world(t),x=player(),y=player('小铅笔伴'),guest=player('未登记',false);
  assert.equal(guest.read().pencilShop,undefined);
  reject(()=>guest.send(guest.order()),'KUNTA_NOT_ENROLLED');
  x.train();y.train();
  const q=x.order(),actor=live.get(x.account);
  reject(()=>y.send(q),'KUNTA_PENCIL_OWNER');
  reject(()=>y.send(check(q)),'KUNTA_PENCIL_OWNER');
  reject(()=>store.kuntaAction(x.account,q,{sessionId:'expired'}),'KUNTA_RELIC_LOCATION');
  for(const delta of [{account:y.account},{teamId:8},{owner:y.account},{scene:'midao'},{server:2}]){
    live.set(x.account,{...actor,...delta});
    reject(()=>x.send(q),'KUNTA_RELIC_LOCATION');
  }
  live.delete(x.account);reject(()=>x.send(q),'KUNTA_RELIC_LOCATION');
  x.enter('farm',1,y.account);reject(()=>x.send(x.order()),'KUNTA_RELIC_LOCATION');
  x.enter(q.scene);
  pause(true);reject(()=>x.send(q),'DEPLOYMENT_DRAIN');
  assert.equal(x.send(check(q)).pencilPurchase,null);pause(false);
  const b=x.act('startPractice').kunta.practice;
  reject(()=>x.send(x.order()),'KUNTA_BUSY');
  x.send({action:'abandon',battleId:b.id,requestId:randomUUID()});
  assert.equal(x.k().secretOrders,2);assert.equal(pencils(x.k()).length,0);
  const fresh=x.order(),paid=x.send(fresh),other={...y.order(),requestId:fresh.requestId};
  assert.equal(y.send(check(other)).pencilPurchase,null);
  assert.notEqual(y.send(other).pencilPurchase.instanceId,paid.pencilPurchase.instanceId);
  x.train();
  store.deleteSession('box_session='+x.ctx.token);Object.assign(x.ctx,store.createSession(x.account));
  x.enter('4',3);reject(()=>x.send(fresh),'KUNTA_RELIC_LOCATION');
  const current=x.read(),r=x.send(check(fresh));
  assert.equal(r.replayed,true);assert.equal(r.pencilPurchase.after,0);assert.equal(r.kunta.secretOrders,2);
  assert.deepEqual(r.pencilPurchase,paid.pencilPurchase);assert.deepEqual(r.kunta,current.kunta);
  x.enter(fresh.scene);const replay=x.send(fresh);
  assert.equal(replay.replayed,true);assert.equal(replay.kunta.secretOrders,2);
  assert.deepEqual(replay.pencilPurchase,paid.pencilPurchase);assert.equal(pencils(replay.kunta).length,1);
});

// Lower-level store fixture exercises previous exhibition grants, capacity
// and rollback without adding any production grant or debug entry point.
function isolated(t){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;
    CREATE TABLE saves(account TEXT,slot TEXT,data TEXT);
    CREATE TABLE yinwei_mission_state(account TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;`);
  const a='7736066',ctx={sessionId:'station'},place={scene:'midao',server:1};
  let time=Date.parse('2026-09-10T12:00:00+08:00');
  const now=()=>time,one=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
  function transaction(fn){
    if(db.isTransaction)return fn();
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}
    catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);
  run('INSERT INTO users VALUES(?,?)',a,JSON.stringify({...defaultProfile(a,'小笔'),...place}));
  run('INSERT INTO yinwei_mission_state VALUES(?,?)',a,JSON.stringify({index:0,progress:{guard:true,guardAt:now()}}));
  const options={db,one,run,transaction,now,requireProfile,persist,getLiveActor:()=>({account:a,...place})};
  let k;
  const open=()=>k=createKuntaStore(options);
  open();
  const send=b=>k.kuntaAction(a,b,ctx),read=()=>k.getKunta(a).kunta;
  const act=(action,fields={})=>send({action,requestId:randomUUID(),expectedRevision:read()?.revision??0,...fields});
  const order=()=>quote(a,place,read());
  function enroll(){
    act('enroll');place.scene='meditationRoom';persist({...requireProfile(a),...place});
    const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
    time+=3600000;act('claimTraining',{trainingId});
  }
  const grant=(round,n)=>transaction(()=>k.grantCutePencils(a,round,n,now()));
  return {db,a,one,run,open,send,read,act,order,enroll,grant};
}

test('格子屋赛前后各批次实物都保留，原同款可装两格，直购不重叠领取',t=>{
  const x=isolated(t);
  x.grant(1,50);x.enroll();
  const old=pencils(x.read());assert.equal(old.length,50);
  reject(()=>x.send(x.order()),'KUNTA_RELIC_OWNED');
  for(const slot of [0,1])x.act('equip',{slot,instanceId:old[slot].instanceId});
  const dressed=x.read();assert.equal(dressed.stats.bonus.agility,2);
  x.grant(2,80);x.open();
  const all=pencils(x.read());
  assert.equal(new Set(all.map(p=>p.instanceId)).size,130);
  assert.deepEqual(all.slice(0,50),pencils(dressed));assert.equal(x.read().secretOrders,2);
  const y=isolated(t);y.enroll();
  const q=y.order(),r=y.send(q).pencilPurchase;
  y.grant(3,50);const after=y.send(check(q));
  assert.deepEqual(after.pencilPurchase,r);assert.equal(pencils(after.kunta).length,51);
  assert.equal(pencils(after.kunta)[0].instanceId,r.instanceId);
  assert.equal(y.one("SELECT count(*) n FROM kunta_events WHERE source_kind IN ('craftWeapon','craftRelic')").n,0);
});

test('仅检查隐卫装备实例容量，满仓旧报价不能扣款或入账',t=>{
  const x=isolated(t);x.enroll();
  const q=x.order(),need=offer.limit-x.read().bag.length;
  x.run(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?)
    INSERT INTO kunta_items SELECT ?,'old-'||i,'local:stamina-charm','old-bag' FROM n`,need,x.a);
  reject(()=>x.send(q),'KUNTA_BAG_FULL');
  assert.equal(x.one('SELECT count(*) n FROM kunta_items').n,offer.limit);
  assert.equal(x.one('SELECT count(*) n FROM kunta_actions WHERE request_id=?',q.requestId).n,0);
  const state=JSON.parse(x.one('SELECT data FROM kunta_state').data);
  assert.equal(state.revision,q.expectedRevision);assert.equal(state.secretOrders,2);
});

test('入包、来源、密令或回单任一步未保存则整笔回滚，重新打开后只读核对',t=>{
  const x=isolated(t);x.enroll();
  const q={...x.order(),requestId:'pencil_1'};
  const rows=()=>['kunta_state','kunta_actions','kunta_events','kunta_items','users']
    .map(k=>x.db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
  const before=rows();
  for(const table of ['kunta_items','kunta_events','kunta_state','kunta_actions']){
    x.db.exec("CREATE TEMP TRIGGER fail_payment BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'not saved'); END;");
    assert.throws(()=>x.send(q),/not saved/);x.db.exec('DROP TRIGGER fail_payment');
    assert.equal(x.send(check(q)).pencilPurchase,null);assert.deepEqual(rows(),before);
  }
  const r=x.send(q).pencilPurchase;
  assert.equal(x.one('SELECT acquired_receipt_id id FROM kunta_items WHERE item_id=?',pencil).id,'pencil:'+q.requestId);
  assert.deepEqual(JSON.parse(x.one("SELECT payload FROM kunta_events WHERE source_kind='buyPencil'").payload),r);
  assert.equal(x.one("SELECT count(*) n FROM kunta_events WHERE source_kind IN ('craftWeapon','craftRelic')").n,0);
  reject(()=>x.send({...check(q),requestId:x.one('SELECT request_id FROM kunta_actions ORDER BY rowid LIMIT 1').request_id}),'KUNTA_REQUEST_CONFLICT');
  x.open();
  const after=rows();
  x.db.exec('BEGIN; PRAGMA query_only=ON');
  assert.deepEqual(x.send(check(q)).pencilPurchase,r);
  assert.equal(x.send({...check(q),requestId:'not_sent'}).pencilPurchase,null);
  assert.deepEqual(rows(),after);
  x.db.exec('COMMIT');
});
