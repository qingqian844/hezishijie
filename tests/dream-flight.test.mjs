import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {PATTERN_ROOMS} from '../server/home-model-catalog.mjs';

const ids=['31000001','31000003','31000004'];
function garden(t,draw=0){
  let draws=0;
  const g=sceneActivity(t,{drawDreamFlight:()=>{draws++;return draw;}});
  const {store:s,player,db,actors}=g;
  const a=player('造梦师','1'),b=player('木头人','1');
  const read=(p=a,host=p)=>s.getDream(p.account,host.account,p.context).dream.viewer;
  function enter(p,host=p,room='home'){
    p.visit(room);actors.get(p.account).owner=host.account;
    s.savePosition(p.account,{scene:room,server:1,visitOwner:host.account});
  }
  function credit(n){
    const row=db.prepare('SELECT data FROM dream_gardens WHERE account=?').get(a.account);
    db.prepare('UPDATE dream_gardens SET data=? WHERE account=?').run(JSON.stringify({...JSON.parse(row.data),dreamValue:n}),a.account);
  }
  const order=()=>({action:'fly',id:'craftsman',day:read().flight.day,chance:90,cost:300,confirmed:true,requestId:randomUUID()});
  const send=(cmd,p=a)=>s.dreamAction(p.account,cmd,p.context);
  enter(a);enter(b);
  send({action:'plant',text:'亲手布置我的小屋',confirmed:true});credit(320);
  const state=()=>['users','dream_gardens','homes','dream_receipts','dream_flights','dream_exchanges','sports_diamonds']
    .map(name=>db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all());
  const stock=()=>s.getHome(a.account).home.workshop.quantities;
  return {...g,a,b,read,order,send,enter,credit,stock,state,draws:()=>draws};
}

test('家具打造师 · 本人院子确认、三个实际材料、并发只发一包，耗材制作后重开不补发',async t=>{
  const g=garden(t,89),{store:s,a,read,send,state,stock,draws}=g;
  const api=await activityApi(t,g),cmd=g.order(),post=body=>api(a,'dream/action',body);
  const {flight}=await api(a,'dream/catalog');
  assert.equal(flight.currency,'60020');assert.equal(flight.cost,300);assert.equal(flight.chance,90);
  assert.deepEqual(flight.materials.map(x=>[x.id,x.name,x.quantity]),ids.map((id,i)=>[id,['纸板','麻布','棉布'][i],10]));
  // Actual realtime returns the resolved pose, not a duplicate account field.
  delete g.actors.get(a.account).account;
  const original=a.profile(),responses=await Promise.all(Array.from({length:4},()=>post(cmd)));
  assert.ok(responses.every(r=>r.status===200));assert.equal(draws(),1);
  assert.equal(responses.filter(r=>r.replayed===false).length,1);
  const receipt=responses[0].flight;
  for(const r of responses){assert.deepEqual(r.flight,receipt);assert.equal(r.receiptId,receipt.receiptId);}
  assert.deepEqual(receipt.materials,ids.map(id=>({id,quantity:10,before:0,after:10})));
  assert.deepEqual([receipt.won,receipt.spent,receipt.before,receipt.balance],[true,300,320,20]);
  assert.deepEqual(read().flight.last,receipt);assert.equal(read().dreamValue,20);
  assert.deepEqual(read().exchanged,[]);assert.equal(a.profile().coins,original.coins);
  assert.deepEqual(a.profile().inventory,original.inventory);assert.deepEqual(ids.map(id=>stock()[id]),[10,10,10]);
  assert.equal((await post(g.order())).code,'DREAM_FLIGHT_DONE');assert.equal(draws(),1);
  const room=PATTERN_ROOMS.find(r=>r.pieces.some(p=>p.group==='卫生')),piece=room.pieces.find(p=>p.group==='卫生');
  const result=s.homeAction(a.account,{action:'craftModel',modelId:room.id,pieceId:piece.id,version:'local-pattern-v1',requestId:randomUUID()},a.context);
  assert.equal(result.receipt.pieceId,piece.id);assert.deepEqual(ids.map(id=>stock()[id]),[9,10,9]);
  const snap=state();
  const other=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id),drawDreamFlight:()=>assert.fail('重复抽取')});
  try{
    const retry=other.dreamAction(a.account,cmd,a.context);
    assert.equal(retry.replayed,true);assert.deepEqual(retry.flight,receipt);
    assert.deepEqual(other.getHome(a.account).home.workshop.quantities,stock());
  }finally{other.close();}
  assert.deepEqual(state(),snap);
});

test('家具打造师 · 未成功不扣值，跨北京时间零点可再放飞，旧确认不能借给新的一天',t=>{
  const g=garden(t,90),{send,read,tick,draws,stock}=g;
  const cmd=g.order(),first=send(cmd);
  assert.equal(first.flight.won,false);assert.equal(first.flight.spent,0);
  assert.deepEqual(first.flight.materials,[]);assert.equal(read().dreamValue,320);
  assert.deepEqual(ids.map(id=>stock()[id]),[0,0,0]);
  tick(read().flight.nextDay-g.now()-1);
  assert.throws(()=>send(g.order()),{code:'DREAM_FLIGHT_DONE'});
  tick(1);
  assert.throws(()=>send({...cmd,requestId:randomUUID()}),{code:'DREAM_FLIGHT_DAY'});
  assert.throws(()=>send({...g.order(),requestId:cmd.requestId}),{code:'DREAM_FLIGHT_CONFLICT'});
  const second=send(g.order());assert.notEqual(second.receiptId,first.receiptId);
  assert.deepEqual(send(cmd).flight,first.flight);assert.deepEqual(read().flight.last,second.flight);
  assert.equal(draws(),2);
});

test('家具打造师 · 报价、身份、好友院子与同站房间，外人不会看到收据',async t=>{
  const g=garden(t),{a,b,store:s,enter,read,send,actors,draws,state}=g;
  const api=await activityApi(t,g),cmd=g.order(),post=body=>api(a,'dream/action',body);
  const snap=state();
  for(const extra of [{day:'1'},{confirmed:false},{id:'60015'},{chance:100},{cost:0},{requestId:'bad'},{owner:b.account},{won:true},{materials:[]},{dreamValue:500}])
    assert.ok([400,409].includes((await post({...cmd,...extra})).status));
  assert.deepEqual(state(),snap);
  g.credit(299);assert.throws(()=>send(cmd),{code:'DREAM_POINTS_REQUIRED'});g.credit(300);
  s.respondFriend(b.account,s.requestFriend(a.account,b.account).request.id,'accept');
  enter(a,b);assert.throws(()=>send(cmd),{code:'DREAM_FLIGHT_ROOM'});assert.equal(read(a,b).flight,undefined);
  enter(a,a,'garage');assert.throws(()=>send(cmd),{code:'DREAM_FLIGHT_ROOM'});
  for(const change of [{owner:b.account},{server:2},{sessionId:'离线'},{teamId:'team'}]){
    enter(a);Object.assign(actors.get(a.account),change);assert.throws(()=>send(cmd),{code:'DREAM_FLIGHT_ROOM'});
  }
  assert.equal(draws(),0);
  enter(a,a,'homeEarly');assert.equal(send(cmd).flight.balance,0);
  enter(b,a);assert.equal(read(b,a).flight,undefined);assert.equal(read(b,a).dreamValue,0);
  assert.equal(s.getHome(b.account,a.account).home.workshop,undefined);
});

test('家具打造师 · 入库、记录和存档任何一步失败均回滚，重试保持原样板房进度',t=>{
  const g=garden(t),{db,store:s,a,send,stock,state}=g;
  const room=PATTERN_ROOMS.find(r=>r.pieces.some(p=>p.group==='卫生')),piece=room.pieces.find(p=>p.group==='卫生');
  g.enter(a,a,'mushroom1');
  const day=s.getHome(a.account).home.workshop.day;
  s.homeAction(a.account,{action:'collectModel',modelId:room.id,pieceId:piece.id,room:'mushroom1',day},a.context);
  g.enter(a);
  const cmd=g.order(),before=state(),old=s.getHome(a.account).home.workshop;
  for(const [op,table] of [['UPDATE','homes'],['INSERT','dream_receipts'],['INSERT','dream_flights'],['UPDATE','dream_gardens'],['UPDATE','users']]){
    db.exec(`CREATE TRIGGER cancel AFTER ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'停写'); END;`);
    assert.throws(()=>send(cmd),/停写/);db.exec('DROP TRIGGER cancel');assert.deepEqual(state(),before);
  }
  send(cmd);
  const after=s.getHome(a.account).home.workshop;
  assert.deepEqual(after.explored,old.explored);assert.deepEqual(after.collected,old.collected);
  for(const id of Object.keys(stock()))assert.equal(stock()[id],old.quantities[id]+(ids.includes(id)?10:0));
});

test('家具打造师 · 材料数量无效或溢出时不扣点，也不消耗当日名额',t=>{
  const g=garden(t),{db,a,send,order,state}=g;
  for(const n of [-1,0.5,'5',Number.MAX_SAFE_INTEGER]){
    db.prepare('INSERT OR REPLACE INTO homes VALUES(?,?,?)').run(a.account,JSON.stringify({placements:[],workshop:{quantities:{'31000003':n}}}),g.now());
    const cmd=order(),old=state();assert.throws(()=>send(cmd),{code:'DREAM_MATERIAL_LIMIT'});assert.deepEqual(state(),old);
  }
});
