import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {useMedicine} from '../server/spirit-medicines.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const request=(id='mousse')=>({version:1,server:1,id,requestId:randomUUID(),confirmed:true,action:'claim'});
function park(t){
 const x=sceneActivity(t),{store}=x;
 const a=x.player('花筒','2'),{context,account}=a;
 const view=()=>store.getSpiritSundaes(account,context).sundaes.items;
 const take=(body,ctx=context)=>store.spiritSundaeAction(account,body,ctx);
 const bag=()=>store.getBackpack(account).book.stock.medicine;
 const spirit=b=>store.spiritAction(account,b,context);
 return {...x,a,view,take,bag,spirit};
}
test('BOX 乐园免费雪糕进已有药品栏，入账后再孵化也能使用，空血蓝差额按各自上限计算',t=>{
 const {a,store,view,take,bag,spirit}=park(t);
 assert.deepEqual(view().map(v=>[v.id,v.name,v.hp,v.mp,v.stock,v.claimed]),[
  ['mousse','又一喜慕丝',70,70,0,false],['kaleidoscope','又一喜万花筒',80,80,0,false]]);
 assert.deepEqual(bag(),[]);
 const before=a.profile(),orders=[request(),request('kaleidoscope')];
 for(const b of orders){
  const {receipt:r,replayed}=take(b);
  assert.deepEqual([r.id,r.requestId,r.cost,r.quantity,r.before,r.after,replayed],[b.id,b.requestId,0,1,0,1,false]);
 }
 assert.deepEqual(a.profile().inventory,before.inventory);assert.equal(a.profile().coins,before.coins);
 for(const m of bag()){
  const svg=readFileSync(new URL('../public'+m.image,import.meta.url),'utf8');
  assert.ok(svg.includes(m.name));assert.doesNotMatch(svg,/<script|<image|data:/);
  const target={stats:{maxHp:123,maxMp:134},hp:4,mp:5};
  const got=useMedicine({medicines:{[m.id]:1}},target,m.id);
  assert.deepEqual([got.hp,got.mp,got.remaining],[m.hp,m.mp,0]);
 }
 a.visit('spiritRoom');
 const {egg}=store.chooseStarterEgg(a.account,'numbMonkey');
 const {hatched:{instanceId}}=spirit({action:'instantHatch',eggId:egg.eggId});
 const use=medicineId=>spirit({action:'useMedicine',instanceId,medicineId,expectedRevision:a.profile().revision});
 assert.throws(()=>use('mousse'),{code:'MEDICINE_FULL'});
 const f=spirit({action:'startFight',mode:'trial',instanceId}).fight;
 const turn=(move,expectedTurn,extra={})=>spirit({action:'fightTurn',fightId:f.fightId,move,expectedTurn,...extra});
 const player=turn('element',0).spirits.fight.player;
 assert.throws(()=>use('mousse'),{code:'SPIRIT_BUSY'});
 const healed=turn('medicine',1,{medicineId:'kaleidoscope'}).spirits.fight;
 assert.equal(healed.player.mp,80);assert.ok(healed.player.hp<100);assert.equal(healed.turn,2);
 assert.ok(player.mp<80);assert.equal(bag().some(m=>m.id==='kaleidoscope'),false);
 spirit({action:'abandonFight',fightId:f.fightId});
 const result=use('mousse').medicineUsed;
 assert.deepEqual([result.hp,result.mp,result.remaining],[100-healed.player.hp,0,0]);
 assert.deepEqual(bag().map(m=>m.id),['lemon','berry']);
 a.visit('2');
 for(const b of orders){
  assert.equal(take(b).replayed,true);
  assert.throws(()=>take(request(b.id)),{code:'SUNDAE_TAKEN'});
 }
 assert.deepEqual(view().map(v=>[v.stock,v.claimed]),[[0,true],[0,true]]);
});
test('同一份同时点领取，重登跨日只认原记录，不同玩家各领各的',async t=>{
 const x=park(t),{store,actors,view,a,tick}=x;
 const path='spirits/sundaes',call=await activityApi(t,x);
 const post=b=>call(a,path+'/action',b);
 assert.equal((await call(null,path)).status,401);
 assert.deepEqual((await call(a,path)).sundaes.items,view());
 const b=request(),pair=await Promise.all([post(b),post(b)]);
 assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(pair[0].receipt,pair[1].receipt);
 const two=await Promise.all([post(request('kaleidoscope')),post(request('kaleidoscope'))]);
 assert.deepEqual(two.map(r=>r.status).sort(),[200,409]);
 const other=x.player('蓝梅冰','2');
 assert.ok(store.getSpiritSundaes(other.account,other.context).sundaes.items.every(r=>!r.claimed));
 assert.equal(store.spiritSundaeAction(other.account,b,other.context).replayed,false);
 tick(86400000);
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:k=>actors.get(k)});
 try{
  const earlier=fresh.spiritSundaeAction(a.account,b,a.context);
  assert.equal(earlier.replayed,true);assert.deepEqual(earlier.receipt,pair[0].receipt);
  assert.deepEqual(earlier.sundaes.items,view());assert.deepEqual(view().map(v=>v.stock),[1,1]);
  assert.throws(()=>fresh.spiritSundaeAction(a.account,request(),a.context),{code:'SUNDAE_TAKEN'});
 }finally{fresh.close();}
});
test('必须本人在线处在 BOX 乐园，不能指定恢复量、数量、其他道具或改用原编号',t=>{
 const x=park(t),{view,a,actors,take}=x,b=request(),empty=view();
 for(const patch of [{id:'16047'},{id:'spring'},{id:'__proto__'},{quantity:2},{hp:999},{coins:0},
    {confirmed:false},{requestId:1},{version:2},{action:'take'}]){
  assert.throws(()=>take({...b,...patch}),{code:'SUNDAE_FIELDS'});
 }
 const live=actors.get(a.account);
 for(const patch of [{scene:'1'},{owner:a.account},{teamId:'party'},{server:2}]){
  actors.set(a.account,{...live,...patch});assert.throws(()=>take(b),{code:'SUNDAE_ROOM'});
 }
 actors.set(a.account,live);
 assert.throws(()=>take(b,{}),{code:'SUNDAE_ROOM'});
 a.visit('mirrorPark');assert.throws(view,{code:'SUNDAE_ROOM'});
 a.visit('2',2);assert.throws(()=>take(b),{code:'SUNDAE_ROOM'});
 a.visit('2');assert.deepEqual(view(),empty);
 take(b);
 assert.throws(()=>take({...b,id:'kaleidoscope'}),{code:'SUNDAE_CONFLICT'});
 a.visit('2',2);
 assert.throws(()=>take({...b,server:2}),{code:'SUNDAE_CONFLICT'});
 assert.equal(view()[0].receipt.server,1);assert.equal(view()[1].claimed,false);
});
test('库存溢出与角色保存中断均撤销领取记录，恢复后沿用原单号',t=>{
 const {a,view,take,db,bag}=park(t),b=request();
 const before=a.profile();
 const stock=n=>db.prepare("INSERT OR REPLACE INTO spirit_state VALUES(?,?,0)").run(a.account,
  JSON.stringify({medicines:{mousse:n},eggs:[],training:[],released:[]}));
 stock(Number.MAX_SAFE_INTEGER);
 assert.throws(()=>take(b),{code:'MEDICINE_LIMIT'});assert.equal(view()[0].claimed,false);
 stock(2);
 db.exec("CREATE TRIGGER stop_ice BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'hold ice'); END");
 assert.throws(()=>take(b),/hold ice/);db.exec('DROP TRIGGER stop_ice');
 assert.equal(view()[0].claimed,false);assert.equal(bag()[0].count,2);assert.deepEqual(a.profile(),before);
 assert.equal(take(b).receipt.after,3);assert.equal(take(b).replayed,true);assert.equal(bag()[0].count,3);
});
