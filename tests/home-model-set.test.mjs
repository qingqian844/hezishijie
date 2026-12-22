import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const room='mushroom1',modelId='32000011',version='mushroom-bath-20130424-v1';
const pieces=['30010123','30010121','30010126','30010119','30010129'];
const crops={'22000016':50,'22000018':150,'22000012':120,'22000014':50,'22000013':50};
const supplies={'31000004':13,'31000008':4,'31000006':4,'31000001':7};
const stock=values=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v+1]));
const day=86400000;
function fixture(t,{entered=true,join=false}={}){
 const g=sceneActivity(t),{store,db,player,actors,now}=g;
 const p=player('小杏仁','1'),other=player('蓝兰花','1'),{account,context}=p;
 const scores=()=>store.getSports(account,context).sports;
 if(join)store.sportsAction(account,{action:'join',answers:[3,2,1],ticket:scores().ticket,requestId:randomUUID()},context);
 const enter=(owner=account)=>{p.visit(room);actors.get(account).owner=owner;
  return store.savePosition(account,{scene:room,server:1,visitOwner:owner});
 };
 if(entered)enter();
 const inspect=()=>store.getModelSet(account,context);
 const cmd=()=>({action:'craftSet',requestId:randomUUID(),modelId,room,server:1,version,confirmed:true,week:inspect().plan.week});
 const act=body=>store.homeAction(account,body,context);
 const single=(id=pieces[0])=>({action:'craftModel',version:'local-pattern-v1',pieceId:id,modelId,requestId:randomUUID()});
 const raw=table=>JSON.parse(db.prepare('SELECT data FROM '+table+' WHERE account=?').get(account).data);
 const update=(table,fn)=>{
  const data=raw(table);fn(data);
  db.prepare('UPDATE '+table+' SET data=? WHERE account=?').run(JSON.stringify(data),account);
 };
 const seed=()=>{
  store.getFarm(account);
  update('farms',data=>{data.produce={...stock(crops),'22000001':3};});
  const workshop=store.getHome(account).home.workshop;
  Object.assign(workshop.quantities,stock(supplies),{'31000002':11});
  db.prepare('INSERT INTO homes VALUES(?,?,?)').run(account,JSON.stringify({placements:[],workshop}),now());
 };
 const snapshot=()=>['users','homes','farms','home_pattern_receipts','sports_scores','sports_wings'].map(name=>
  db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all());
 return {...g,p,other,account,context,enter,inspect,cmd,act,single,raw,seed,snapshot,update,scores};
}

test('蘑菇洗手间 · 原文九种用量，空仓查看无写入，不开放查看他人材料',async t=>{
 const g=fixture(t,{entered:false}),api=await activityApi(t,g),before=g.snapshot();
 const url='home/model-set';
 assert.equal((await api(null,url)).status,401);
 assert.equal((await api(g.p,url+'?owner='+g.other.account)).status,400);
 const data=await api(g.p,url);
 assert.equal(data.status,200);assert.equal(data.profile.account,g.account);
 assert.equal(data.plan.where,null);assert.equal(data.plan.week,null);
 assert.equal(data.plan.version,version);assert.equal(data.plan.modelId,modelId);
 assert.deepEqual(data.plan.costs.map(v=>[v.name,v.quantity,v.group,v.held]),[
  ['点子草',50,'农场',0],['蘑菇伞',150,'农场',0],['竹材',120,'农场',0],['松木',50,'农场',0],['桂木',50,'农场',0],
  ['棉布',13,'卫生',0],['小铁锤',4,'柜架',0],['小木刷',4,'柜架',0],['纸板',7,'卫生',0]]);
 assert.deepEqual(Object.fromEntries(data.plan.costs.map(c=>[c.id,c.quantity])),{...crops,...supplies});
 assert.deepEqual(g.snapshot(),before);
 assert.throws(()=>g.act(g.cmd()),{code:'SET_ROOM'});
 g.enter();assert.equal(g.inspect().plan.where,room);
 assert.throws(()=>g.act(g.cmd()),{code:'SET_MATERIAL_SHORT'});
 g.seed();const command=g.cmd();
 for(const patch of [{confirmed:false},{dots:0},{costs:[]},{modelId:'32000018'},{version:'local-pattern-v1'},{quantity:2},{week:undefined},{requestId:'x'}])
  assert.throws(()=>g.act({...command,...patch}),e=>e.status===400);
 for(const patch of [{server:2},{room:'garden1'}])assert.throws(()=>g.act({...command,...patch}),{code:'SET_ROOM'});
 const actor=g.actors.get(g.account);
 for(const patch of [{owner:g.other.account},{server:2},{scene:'farm'},{teamId:1},{sessionId:'new'}]){
  g.actors.set(g.account,{...actor,...patch});assert.throws(()=>g.act(command),{code:'SET_ROOM'});
 }
 g.actors.set(g.account,actor);g.enter(g.other.account);
 assert.equal(g.inspect().plan.where,null);assert.throws(()=>g.act(command),{code:'SET_ROOM'});
 assert.equal(g.store.getFarm(g.other.account).farm.produce['22000018'],undefined);
});

test('蘑菇洗手间 · 补齐整套一次，真实 HTTP 并发重试只扣九种材料，五件入库后仍能摆放与收起',async t=>{
 const g=fixture(t,{join:true}),{account,p,db}=g,post=await activityApi(t,g);
 g.seed();const body=g.cmd(),before=p.profile(),plan=g.inspect().plan;
 assert.equal(plan.ribbons,66);assert.equal(plan.week,g.scores().season.now.week);
 const run=b=>post(p,'home/action',b);
 const [first,second]=(await Promise.all([run(body),run(body)])).sort((a,b)=>a.replayed-b.replayed);
 assert.equal(first.status,200);assert.equal(second.status,200);assert.ok(!first.replayed&&second.replayed);
 assert.deepEqual(first.receipt,second.receipt);
 const r=first.receipt;
 assert.equal(r.kind,'craftSet');assert.equal(first.receiptId,r.id);
 assert.deepEqual(r.pieces,pieces);assert.deepEqual(Object.fromEntries(r.costs.map(c=>[c.id,c.quantity])),{...crops,...supplies});
 assert.deepEqual(r.sports,{kind:'craft',itemId:'60011',amount:66,total:66,week:body.week,plays:5});
 assert.equal(g.scores().season.now.matches[0].me.points,66);
 assert.ok(g.scores().wings.now.matches.every(m=>m.me.points===0));
 assert.equal(p.profile().coins,before.coins);assert.equal(p.profile().inventory.furniture.length,before.inventory.furniture.length+5);
 assert.equal(g.raw('farms').produce['22000001'],3);
 for(const id of Object.keys(crops))assert.equal(g.raw('farms').produce[id],1);
 for(const id of Object.keys(supplies))assert.equal(first.home.workshop.quantities[id],1);
 assert.equal(first.home.workshop.quantities['31000002'],11);
 for(const id of pieces)assert.equal(first.home.inventory.find(i=>i.itemId===id).available,1);
 assert.equal(db.prepare('SELECT count(*) AS n FROM home_pattern_receipts').get().n,1);
 assert.equal((await run({...body,requestId:randomUUID()})).status,409);
 assert.throws(()=>g.act({...g.single(),requestId:body.requestId}),{code:'PATTERN_REQUEST_CONFLICT'});
 for(const id of pieces)assert.throws(()=>g.act(g.single(id)),{code:'PATTERN_OWNED'});
 const placed=g.act({action:'place',itemId:pieces[2],room,x:390,y:420});
 assert.equal(placed.home.placements.length,1);
 assert.equal(g.act({action:'store',placementId:placed.home.placements[0].id}).home.placements.length,0);
 const after=g.snapshot();g.tick(7*day);
 const copy=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
 try{
  assert.deepEqual(copy.getModelSet(account,g.context).plan.order,r);
  assert.deepEqual(copy.homeAction(account,body,g.context).receipt,r);
  assert.equal(copy.getSports(account,g.context).sports.season.now.matches[0].me.points,0);
 }finally{copy.close();}
 assert.deepEqual(g.snapshot(),after);
});

test('蘑菇洗手间 · 少一份、容量不足、配方切换、积分切周、错误库存均不扣料',t=>{
 const g=fixture(t,{join:true});g.seed();
 const body=g.cmd();
 function rejects(code,b=body){
  const old=g.snapshot();assert.throws(()=>g.act(b),{code});assert.deepEqual(g.snapshot(),old);
 }
 for(const [source,values] of [['farms',crops],['homes',supplies]]){
  for(const [id,n] of Object.entries(values)){
   const set=v=>g.update(source,d=>{(source==='homes'?d.workshop.quantities:d.produce)[id]=v;});
   set(n-1);rejects('SET_MATERIAL_SHORT');set(-1);rejects('SET_STOCK_INVALID');set(n);
  }
 }
 rejects('SET_WEEK_CHANGED',{...body,week:null});
 const profile=g.p.profile(),save=p=>g.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),g.account);
 const full=structuredClone(profile);
 while(full.inventory.furniture.length<196)full.inventory.furniture.push(['14092','单人沙发',0,'Infinity']);
 save(full);rejects('FURNITURE_CAPACITY');save(profile);
 g.tick(2*day);rejects('SET_WEEK_CHANGED');
 const single=g.single();
 const result=g.act(single);assert.equal(result.receipt.pieceId,pieces[0]);
 assert.deepEqual(g.inspect().plan.known,[pieces[0]]);
 rejects('PATTERN_REQUEST_CONFLICT',{...g.cmd(),requestId:single.requestId});
 rejects('SET_OWNED',g.cmd());
});

test('蘑菇洗手间 · 发奖、收据、农场、小家和个人存档的任何一次写入故障都回滚',t=>{
 const g=fixture(t,{join:true});g.seed();const body=g.cmd(),before=g.snapshot();
 for(const spec of ['INSERT ON sports_scores','INSERT ON home_pattern_receipts','UPDATE ON farms','UPDATE ON homes','UPDATE ON users']){
  g.db.exec("CREATE TRIGGER stop_set BEFORE "+spec+" BEGIN SELECT RAISE(ABORT,'stop set'); END");
  assert.throws(()=>g.act(body),/stop set/);g.db.exec('DROP TRIGGER stop_set');
  assert.deepEqual(g.snapshot(),before);
 }
 assert.ok(!g.act(body).replayed);assert.ok(g.act(body).replayed);
 // Even if a later operation removes a piece from inventory the original receipt remains binding.
 const p=g.p.profile();p.inventory.furniture=p.inventory.furniture.filter(r=>!pieces.includes(r[0]));
 g.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),g.account);
 for(const id of pieces)assert.throws(()=>g.act(g.single(id)),{code:'PATTERN_OWNED'});
 assert.throws(()=>g.act(g.cmd()),{code:'SET_OWNED'});
});

test('蘑菇洗手间 · 未报名仍可打造，不记活动分数，不重复使用售出农产品的旧确认',t=>{
 const g=fixture(t);g.seed();
 g.p.visit('farm');g.actors.get(g.account).owner=g.account;
 g.store.savePosition(g.account,{scene:'farm',server:1,visitOwner:g.account});
 const bill=g.store.getFarm(g.account).farm.saleAllQuote;
 assert.equal(bill.canSellAll,true);g.enter();
 const made=g.act(g.cmd());assert.equal(made.receipt.sports,undefined);
 const after=g.store.getFarm(g.account).farm.saleAllQuote;
 assert.ok(after.totalQuantity<bill.totalQuantity);assert.notEqual(after.quoteHash,bill.quoteHash);
 g.p.visit('farm');g.actors.get(g.account).owner=g.account;
 g.store.savePosition(g.account,{scene:'farm',server:1,visitOwner:g.account});
 assert.throws(()=>g.store.farmAction(g.account,{action:'sellAll',requestId:randomUUID(),quoteHash:bill.quoteHash},g.context),
  {code:'FARM_SALE_CHANGED'});
 assert.equal(g.db.prepare('SELECT count(*) AS n FROM sports_scores').get().n,0);
});
