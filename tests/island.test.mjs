import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {WIDTH,issue,play,outing,replayOuting} from '../public/legacy/canvas/island/board.mjs';
import {islandItem,activities,islandItems} from '../server/island-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const id=()=>randomUUID();
function serve(t,scene='forest'){
  const x=sceneActivity(t,{getPresence:account=>({...x.actors.get(account),online:true,authenticated:true})}),p=x.player('侏罗探险员',scene);
  const act=body=>x.store.islandAction(p.account,{requestId:id(),...body},p.context);
  const read=()=>x.store.getIsland(p.account,p.context).island;
  const quantity=item=>read().items.find(row=>row.id===item).quantity;
  const set=fn=>{
    const profile=p.profile();fn(profile);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  };
  return {x,p,act,read,quantity,set};
}
const solve=(board,moves=[])=>{
  const state=play(board,moves);
  if(!state||state.over)return state?.won?moves:null;
  if(board.game==='bird'){
    const [a,b=a]=state.left;return solve(board,[...moves,a-a%WIDTH+b%WIDTH]);
  }
  if(board.game==='glue'){
    const [a,d]=state.next;return solve(board,[...moves,a-a%WIDTH+(a%WIDTH+d+WIDTH)%WIDTH]);
  }
  const prev=moves.at(-1),next=board.game==='nest'?[6,8,16,18]:
    moves.length?[prev-1,prev+1,prev-WIDTH,prev+WIDTH]:board.marks;
  if(state.left.length>state.max-moves.length&&board.game==='fruit')return null;
  for(const step of next){
    if(moves.includes(step))continue;
    const result=solve(board,[...moves,step]);if(result)return result;
  }
  return null;
};
const theRound=(island,game)=>island.games.find(a=>a.key===game).saved;
const start=(act,game='bird',boost=false)=>theRound(act({action:'start',game,boost}).island,game);
function packet(saved){
  return {action:'finish',requestId:id(),game:saved.board.game,round:saved.id,moves:solve(saved.board)};
}
test('四个岛上游戏：普通局和道具局每个布局都有可行解，不能多走一步或斜走',()=>{
  let seed=12;
  const random=n=>((seed=seed*16807%2147483647)%n);
  for(const game of ['bird','nest','glue','fruit']){
    for(const boost of [false,true])for(let k=0;k<100;k++){
      const b=issue(game,boost,random),solution=solve(b);
      assert.ok(solution,JSON.stringify(b));assert.ok(play(b,solution).won);
      assert.equal(play(b,solution.concat(0)),null);
      assert.equal(play(b,['1']),null);
      assert.equal(play(b,[20]),null);
      if(game==='fruit')for(const moves of [[0,6],[4,5],[8,8],[10,16]])assert.equal(play(b,moves),null);
    }
  }
  const lost=play({game:'glue',jumps:Array(5).fill([0,-1]),boost:false},[0,0,0,0,0]);
  assert.equal(lost.won,false);assert.equal(lost.over,true);assert.equal(lost.last.target,4);
  assert.equal(play({game:'glue',jumps:Array(5).fill([0,-1]),boost:true},[0,0,0,0]).won,true);
});
test('原道具目录、背包、摊位图标与地点一致',()=>{
  for(const i of islandItems){
    assert.ok(existsSync('public'+i.icon),i.icon);
    const info=fleaItemDescriptor('items',[i.name,i.id,3,5]);
    if(i.bound){assert.equal(info,null);continue;}
    assert.equal(info.name,i.name);assert.equal(info.icon,i.icon);
    assert.ok(readFileSync('public/legacy/local-inventory.js','utf8').includes("['"+i.id+"',"));
  }
  for(const a of activities){
    assert.equal(islandItem(a.tool).price,200);assert.ok(islandItem(a.token));
    assert.ok(readFileSync('public/legacy/local-scenes.js','utf8').includes('"island":"'+a.key+'"'));
  }
});
test('蚂蚁商城 → 四款游戏存局、同局重试 → 银行，真实物品和余额逐笔结算',t=>{
  const {p,set,act,read,quantity}=serve(t,'termitarium');
  set(p=>p.coins=1000);
  for(const a of activities){
    const order={action:'buy',item:a.tool,quantity:1,requestId:id()};
    const bought=act(order);assert.equal(bought.receipt.coins,-200);assert.equal(quantity(a.tool),1);
    assert.ok(act(order).replayed);
    assert.throws(()=>act({...order,quantity:2}),{code:'ISLAND_CONFLICT'});
    assert.throws(()=>start(act,a.key,true),{code:'ISLAND_ROOM'});
    p.visit(a.room);const saved=start(act,a.key,true);
    assert.equal(quantity(a.tool),0);
    assert.throws(()=>start(act,a.key),{code:'ISLAND_BUSY'});
    assert.deepEqual(theRound(read(),a.key),saved);
    const done=packet(saved);
    assert.throws(()=>act({...done,moves:[]}),{code:'ISLAND_STEPS'});
    assert.throws(()=>act({...done,won:true}),{code:'ISLAND_INPUT'});
    assert.throws(()=>act({...done,round:id()}),{code:'ISLAND_ROUND'});
    const receipt=act(done).receipt;
    assert.equal(receipt.won,true);assert.ok(act(done).replayed);
    if(a.extra)assert.equal(quantity(a.extra),1);
    assert.equal(theRound(read(),a.key),null);
    assert.throws(()=>act({...done,requestId:id()}),{code:'ISLAND_ROUND'});
    assert.equal(read().games.find(row=>row.key===a.key).wins,1);
    assert.throws(()=>start(act,a.key,true),{code:'ISLAND_LACK'});
    p.visit('termitarium');
  }
  assert.equal(p.profile().coins,200);
  assert.equal(quantity('12079'),1);assert.equal(quantity('12080'),3);
  assert.ok(read().camps.every(c=>c.points===0));
  assert.throws(()=>act({action:'buy',item:'12073',quantity:2}),{code:'ISLAND_COINS'});
  const exchange={action:'exchange',item:'12080',quantity:3,requestId:id()};
  assert.throws(()=>act(exchange),{code:'ISLAND_ROOM'});p.visit('bank');
  assert.equal(act(exchange).receipt.coins,90);assert.equal(p.profile().coins,290);
  assert.ok(act(exchange).replayed);assert.equal(quantity('12080'),0);
  assert.throws(()=>act({...exchange,requestId:id()}),{code:'ISLAND_LACK'});
  assert.equal(p.profile().coins,290);
});
test('龙牙 VS 土贝：按开局阵营和区服记分；不读斜杠式自报积分，未完成和输局不发奖',t=>{
  const {p,x,act,quantity,read}=serve(t,'dinosaur');
  x.db.prepare("INSERT INTO world_battle_camps VALUES(?,'tuzhu',0)").run(p.account);
  const first=start(act,'glue');
  x.db.prepare("UPDATE world_battle_camps SET camp='konglong' WHERE account=?").run(p.account);
  const miss=first.board.jumps.map(([i])=>(i+5)%20);
  const lost=act({...packet(first),moves:miss});assert.equal(lost.receipt.won,false);
  assert.equal(quantity('12079'),0);assert.equal(quantity('12080'),0);
  const r=start(act,'glue');p.visit('dinosaur',2);
  const result=act(packet(r));assert.equal(result.receipt.rewards[0],'12080');
  assert.equal(quantity('12080'),1);assert.ok(read().camps.every(c=>c.points===0));
  p.visit('forest');const rival=x.player('巨石阵朋友','stonehenge');
  const scores=x.store.getIsland(rival.account,rival.context).island.camps;
  assert.equal(scores.find(c=>c.id==='konglong').points,1);
  assert.equal(scores.find(c=>c.id==='tuzhu').points,0);
  assert.equal(read().camp,'konglong');
});
test('道具库存跨行扣除，损坏行不作数，背包容量或钱包超限时回滚物品、题目和积分',t=>{
  const {p,read,set,act,quantity}=serve(t,'bank');
  set(p=>{p.inventory.items.push(['龙牙',12080,3,2],['龙牙','12080',3,0],['龙牙','12080',3,4]);p.coins=999999999;});
  const sale={action:'exchange',quantity:5,item:'12080'};
  assert.throws(()=>act(sale));assert.equal(quantity('12080'),6);
  set(p=>p.coins=50);assert.equal(act(sale).profile.coins,200);assert.equal(quantity('12080'),1);
  p.visit('forest');const saved=start(act);const body=packet(saved);
  set(p=>p.inventory.items.push(['咯吱鸟','12082',3,1_000_000]));
  assert.throws(()=>act(body),{code:'ISLAND_FULL'});assert.equal(quantity('12080'),1);
  assert.equal(theRound(read(),'bird').id,saved.id);assert.equal(read().games.find(g=>g.key==='bird').wins,0);
  set(p=>p.inventory.items.pop());assert.equal(act(body).receipt.won,true);
});
test('API 验证当事人、房间、种类、幂等请求和实际走法，不收客户端奖品或终局成绩',async t=>{
  const {x,p}=serve(t),q=x.player('同服客人','forest'),request=await activityApi(t,x);
  const run=(body,u=p)=>request(u,'island/action',body);
  const body={action:'start',game:'bird',boost:false,requestId:id()};
  assert.equal((await request(null,'island')).status,401);
  assert.equal((await request(p,'island')).status,200);
  assert.equal((await request(p,'island?server=1')).status,400);
  for(const input of [{boost:0},{account:q.account},{game:'__proto__'},{action:'toString'},{requestId:'short'},
    {action:'start',round:id()},{score:10},{award:'12114'}]){
    assert.equal((await run({...body,...input})).status,400);
  }
  for(const quantity of [0,'1',0.9,-1,100,1e7])assert.equal((await run({action:'buy',requestId:id(),quantity,item:'12073'})).status,400);
  for(const item of ['12079','12114',12073])assert.equal((await run({action:'buy',requestId:id(),quantity:1,item})).status,400);
  const [a,b]=await Promise.all([run(body),run(body)]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(a.replayed,b.replayed);
  const end=packet(theRound(a.island,'bird'));
  assert.equal((await run(end,q)).status,409);
  const both=await Promise.all([run(end),run(end)]);
  assert.ok(both.every(v=>v.receipt.won));assert.notEqual(both[0].replayed,both[1].replayed);
  assert.equal((await run({...end,moves:[]})).status,409);
  x.actors.delete(p.account);assert.equal((await request(p,'island')).status,409);
});

function seaSolve(board){
  if(board.game==='tide'){
    const order=[];
    for(let i=0;i<5;i++)order.push(board.cards.indexOf(i),board.cards.lastIndexOf(i));
    return order;
  }
  function climb(moves){
    const step=replayOuting(board,moves);
    if(step.won)return moves;
    for(const at of step.next){
      const path=climb([...moves,at]);
      if(path)return path;
    }
  }
  return climb([]);
}
test('潮池配对、逐层灯塔：保证可通关，拒绝同格配对、翻开已收集贝壳和跳层',()=>{
  let n=345;
  for(const key of ['tide','light'])for(let j=0;j<300;j++){
    const board=outing(key,x=>(n=n*16807%2147483647)%x);
    const moves=seaSolve(board);
    assert.ok(moves);assert.equal(replayOuting(board,moves).won,true);
    assert.equal(replayOuting(board,[0,0]),null);
    assert.equal(replayOuting(board,[...moves,moves[0]]),null);
    if(key==='tide'){
      assert.equal(replayOuting(board,moves.slice(0,2).concat(moves[0])),null);
      const wrong=Array(10).fill([moves[0],moves[2]]).flat();
      assert.equal(replayOuting(board,wrong).over,true);assert.equal(replayOuting(board,wrong).won,false);
    }else assert.equal(replayOuting(board,moves.slice(1)),null);
  }
});
test('孤岛实线：入阵营、护蛋、捕鸟、赶海、灯塔、换材料、巨蚊兽胜场，在巨石阵复活十种动物，再去海滩领唯一盒帽',async t=>{
  const {p,x,act,quantity,set,read}=serve(t,'termitarium');
  set(p=>p.coins=3500);
  const trade=post=>act({action:'trade',post});
  const combat=body=>x.store.worldBattleAction(p.account,{requestId:id(),...body});
  for(const item of ['12103','12104'])act({action:'buy',item,quantity:1});
  assert.throws(()=>act({action:'buy',item:'12077',quantity:1}),{code:'ISLAND_INPUT'});
  p.visit('stonehenge');
  assert.throws(()=>act({action:'revive',piece:'12084'}),{code:'ISLAND_CAMP'});
  assert.throws(()=>trade('stones'),{code:'ISLAND_VICTORY'});
  combat({action:'camp-choose',camp:'tuzhu'});
  for(const item of ['12077','12078'])act({action:'potion',item});
  assert.equal(p.profile().coins,2100);
  p.visit('tribe');trade('child');assert.equal(quantity('12104'),0);assert.equal(quantity('12106'),1);
  p.visit('forest');trade('plant');assert.equal(quantity('12103'),0);assert.equal(quantity('12105'),1);
  assert.throws(()=>trade('plant'),{code:'ISLAND_LACK'});
  for(const key of ['bird','nest'])act(packet(start(act,key)));
  p.visit('mouth');trade('fungus');assert.equal(quantity('12107'),1);
  assert.throws(()=>trade('fungus'),{code:'ISLAND_MUSHROOM'});
  for(let i=0;i<2;i++){x.tick(600000);trade('fungus');}
  assert.equal(quantity('12107'),3);
  p.visit('beach');
  for(const game of ['light','tide','tide']){
    assert.throws(()=>act({action:'start',game,boost:true}),{code:'ISLAND_INPUT'});
    const {id:round,board}=act({action:'start',game,boost:false}).island.journal.trips.find(a=>a.key===game).saved;
    const body={action:'finish',requestId:id(),game,round,moves:seaSolve(board)};
    const result=act(body);assert.equal(result.receipt.won,true);
    assert.ok(act(body).replayed);assert.throws(()=>act({...body,requestId:id()}),{code:'ISLAND_ROUND'});
  }
  assert.equal(quantity('12081'),2);assert.equal(quantity('12096'),2);
  assert.equal(quantity('12079'),2);assert.equal(read().camps.find(c=>c.id==='tuzhu').points,2);
  p.visit('stonehenge');
  for(const [camp,piece,item] of [['tuzhu','12091','12111'],['konglong','12090','12110']]){
    if(camp==='konglong'){x.tick(86400000);combat({action:'camp-choose',camp});}
    const task=id();act({action:'fossil-accept',piece,camp,server:1,requestId:task});
    p.visit('dinosaur');
    for(let i=0;i<2;i++)combat({action:'boss-supply',weapon:'fireball'});
    const bossId=combat({action:'boss-start'}).worldBattles.boss.id;x.tick(5001);
    for(let i=0;i<12;i++){combat({action:'boss-hit',bossId,weapon:'fireball'});x.tick(605);}
    p.visit('stonehenge');
    const j=read().journal;assert.equal(j.victory,true);
    assert.equal(j.spoils.item,item);assert.equal(j.spoils.eventId,bossId);
    const coins=p.profile().coins;
    assert.throws(()=>trade('stones'),{code:'ISLAND_SPOIL'});
    const pickup={action:'spoils',server:1,item,eventId:bossId,requestId:id()};
    act(pickup);assert.ok(act(pickup).replayed);assert.equal(quantity(item),1);assert.equal(p.profile().coins,coins);
    assert.throws(()=>trade('stones'),{code:'ISLAND_VICTORY'});
    const revived=act({action:'revive',task,piece,needs:[item]});
    assert.equal(revived.receipt.finished,true);assert.equal(quantity(piece),1);
  }
  const {fossils}=read().journal;assert.equal(fossils.length,10);
  assert.equal(fossils.filter(f=>f.times===1).length,2);
  for(const f of fossils.filter(f=>!f.awakened)){
    const body={action:'revive',requestId:id(),piece:f.piece,needs:f.needs};
    const got=act(body);assert.deepEqual(got.receipt.rewards,[f.piece]);
    assert.equal(quantity(f.piece),1);
    assert.ok(act(body).replayed);
  }
  assert.equal(quantity('12107'),0);
  assert.equal(read().journal.fossils.filter(f=>f.awakened).length,10);
  const key={action:'open',requestId:id()};
  assert.throws(()=>act(key),{code:'ISLAND_ROOM'});
  p.visit('beach');assert.equal(act(key).receipt.hat,'10001');assert.ok(act(key).replayed);
  assert.equal(read().journal.opened,true);assert.throws(()=>act({action:'open'}),{code:'ISLAND_OPENED'});
  for(const f of fossils)assert.equal(quantity(f.piece),0);
  const hat=p.profile().inventory.caps.find(a=>a[0]==='10001');
  assert.equal(hat[1],'龙骨神王');assert.equal(fleaItemDescriptor('caps',hat),null);
  assert.equal(p.profile().outfit.hat,'konglong');
  x.store.updateProfile(p.account,{outfit:{hat:'10001'}});
  assert.equal(p.profile().outfit.hat,'10001');
});
test('海滩宝箱缺末片、道具满、异地和重发都不吞材料，仙菇按十分钟开窗',t=>{
  const {p,act,set,read,quantity,x}=serve(t,'beach');
  const {fossils}=read().journal;
  set(p=>p.inventory.items.push(...fossils.slice(0,-1).map(f=>[islandItem(f.piece).name,f.piece,3,1])));
  assert.throws(()=>act({action:'open'}),{code:'ISLAND_LACK'});
  for(const f of fossils.slice(0,-1))assert.equal(quantity(f.piece),1);
  assert.throws(()=>act({action:'trade',post:'__proto__'}),{code:'ISLAND_INPUT'});
  assert.throws(()=>act({action:'revive',piece:'12097'}),{code:'ISLAND_INPUT'});
  assert.throws(()=>act({action:'open',hat:'10001'}),{code:'ISLAND_INPUT'});
  assert.throws(()=>act({action:'potion',item:'12080'}),{code:'ISLAND_INPUT'});
  assert.throws(()=>act({action:'trade',post:'fungus'}),{code:'ISLAND_ROOM'});
  p.visit('mouth');x.tick(300000);assert.equal(read().journal.mushroom.ready,false);
  assert.throws(()=>act({action:'trade',post:'fungus'}),{code:'ISLAND_MUSHROOM'});
  x.tick(300000);const body={action:'trade',requestId:id(),post:'fungus'};
  set(p=>p.inventory.items.push(['仙菇','12107',3,1000000]));
  assert.throws(()=>act(body),{code:'ISLAND_FULL'});assert.equal(read().journal.mushroom.ready,true);
  set(p=>p.inventory.items.pop());act(body);x.tick(600000);
  assert.ok(act(body).replayed);assert.equal(quantity('12107'),1);
  assert.equal(read().journal.mushroom.ready,true);act({...body,requestId:id()});assert.equal(quantity('12107'),2);
});

test('路易88补给 · 两岸六件货与蚂蚁商城共价共库存，重发不重复扣款，不能串场或把配方材料当商品',async t=>{
  const {x,p,act,set,read,quantity}=serve(t,'matou'),http=await activityApi(t,x);
  set(q=>q.coins=1400);
  const order=(item='12074',fields={})=>({action:'resupply',item,unitPrice:200,scene:'matou',server:1,quantity:1,requestId:id(),...fields});
  const buy=body=>http(p,'island/action',body);
  const goods=read().supplies;
  assert.deepEqual(goods.slice().sort(),['12073','12074','12075','12076','12103','12104']);
  for(const fields of [{unitPrice:1},{scene:'3'},{quantity:2},{quantity:0},{item:'12100'},{item:'12079'},{item:'12105'},{coins:0}]){
    assert.equal((await buy(order(undefined,fields))).code,'ISLAND_INPUT');
  }
  for(const fields of [{server:2},{scene:'beach'}])assert.equal((await buy(order(undefined,fields))).code,'ISLAND_ROOM');
  assert.equal(p.profile().coins,1400);
  const one=order(),pair=await Promise.all([buy(one),buy(one)]);
  assert.equal(pair.filter(r=>r.replayed).length,1);
  assert.equal(quantity('12074'),1);assert.equal(p.profile().coins,1200);
  assert.throws(()=>act({...one,item:'12073'}),{code:'ISLAND_CONFLICT'});
  assert.throws(()=>act({action:'buy',item:'12074',quantity:1}),{code:'ISLAND_ROOM'});
  p.visit('beach');assert.equal((await buy(one)).code,'ISLAND_ROOM');
  for(const item of goods)assert.equal(act(order(item,{scene:'beach'})).receipt.coins,-200);
  assert.equal(p.profile().coins,0);
  assert.throws(()=>act(order('12074',{scene:'beach'})),{code:'ISLAND_COINS'});
  p.visit('forest');assert.equal((await buy(order())).code,'ISLAND_ROOM');
  assert.equal(quantity('12074'),2);start(act,'bird',true);assert.equal(quantity('12074'),1);
  p.visit('termitarium');assert.equal(quantity('12103'),1);assert.equal(quantity('12104'),1);
});

test('梁龙和雕齿兽各需要一朵不可转让的仙菇，旧页面、缺料或错误配方均不扣物品',t=>{
  const {x,p,set,act,read,quantity}=serve(t,'stonehenge');
  const choose=camp=>x.store.worldBattleAction(p.account,{requestId:id(),action:'camp-choose',camp});
  choose('konglong');
  set(profile=>profile.inventory.items.push(['麻瓜','12106',3,2],['食人花果','12105',3,1]));
  const order={action:'revive',requestId:id(),piece:'12088',needs:['12106','12107']};
  const second={action:'revive',requestId:id(),piece:'12089',needs:['12105','12107']};
  const old={action:order.action,requestId:order.requestId,piece:order.piece};
  const before=p.profile();
  for(const b of [order,second]){
    assert.deepEqual(read().journal.fossils.find(f=>f.piece===b.piece).needs,b.needs);
    assert.throws(()=>act(b),{code:'ISLAND_LACK',message:/仙菇/});
    for(const needs of [[b.needs[0]],b.needs.slice().reverse(),['12107','12107'],[]])
      assert.throws(()=>act({...b,needs}),{code:'ISLAND_RECIPE'});
    for(const needs of [null,'12107',[12107],['12105','12106','12107']])
      assert.throws(()=>act({...b,needs}),{code:'ISLAND_INPUT'});
    assert.throws(()=>act({...old,piece:b.piece}),{code:'ISLAND_RECIPE'});
  }
  assert.deepEqual(p.profile(),before);
  assert.equal(read().journal.fossils.some(f=>f.awakened),false);
  p.visit('mouth');act({action:'trade',post:'fungus'});
  assert.throws(()=>act(order),{code:'ISLAND_ROOM'});
  p.visit('stonehenge');
  assert.throws(()=>act(old),{code:'ISLAND_RECIPE'});
  const first=act(order);
  assert.deepEqual(first.receipt.rewards,['12088']);
  assert.deepEqual(first.receipt.needs,order.needs);
  assert.equal(act(order).replayed,true);
  for(const b of [old,{...second,requestId:order.requestId},{...order,needs:second.needs}])
    assert.throws(()=>act(b),{code:'ISLAND_CONFLICT'});
  assert.throws(()=>act(second),{code:'ISLAND_LACK'});
  assert.equal(quantity('12106'),1);assert.equal(quantity('12088'),1);
  assert.equal(quantity('12105'),1);assert.equal(quantity('12107'),0);
  x.tick(86400000);choose('tuzhu');
  p.visit('mouth');act({action:'trade',post:'fungus'});p.visit('stonehenge');
  assert.equal(act(order).replayed,true);assert.equal(quantity('12107'),1);
  assert.deepEqual(act(second).receipt.rewards,['12089']);assert.equal(act(second).replayed,true);
  assert.equal(quantity('12105'),0);assert.equal(quantity('12107'),0);
  assert.deepEqual(read().journal.fossils.filter(f=>f.awakened).map(f=>f.piece),['12088','12089']);
});
test('复活旧单只重读，旧唤醒记录和已转走的碎片都不会重算',t=>{
  const {x,p,act,read,quantity}=serve(t,'stonehenge');
  const old={action:'revive',requestId:id(),piece:'12089'};
  const receipt={...old,at:1460000000000,changed:true,rewards:['12089']};
  x.db.prepare('INSERT INTO island_receipts VALUES (?,?,?)').run(p.account,old.requestId,JSON.stringify(receipt));
  x.db.prepare('INSERT INTO island_awakening VALUES (?,?,?)').run(p.account,old.piece,receipt.at);
  assert.deepEqual(act(old).receipt,receipt);assert.ok(act(old).replayed);
  assert.equal(read().journal.fossils.find(f=>f.piece===old.piece).awakened,true);
  assert.throws(()=>act({...old,needs:['12105','12107']}),{code:'ISLAND_CONFLICT'});
  assert.equal(quantity('12089'),0);assert.equal(quantity('12107'),0);
});
test('复活落库中断，材料、唤醒、碎片与回执一并回滚，可重试原确认',t=>{
  const {x,p,set,act,read}=serve(t,'stonehenge');
  x.store.worldBattleAction(p.account,{requestId:id(),action:'camp-choose',camp:'tuzhu'});
  set(profile=>profile.inventory.items.push(['食人花果','12105',3,1],['仙菇','12107',3,1]));
  const body={action:'revive',requestId:id(),piece:'12089',needs:['12105','12107']};
  const before=p.profile();
  x.db.exec("CREATE TRIGGER stop_revive BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'receipt stopped'); END");
  assert.throws(()=>act(body),/receipt stopped/);
  assert.deepEqual(p.profile(),before);assert.ok(!read().journal.fossils.some(f=>f.awakened));
  x.db.exec('DROP TRIGGER stop_revive');
  assert.equal(act(body).replayed,false);assert.equal(act(body).replayed,true);
});

test('蚂蚁商城 · 五盒币一发，合并原编号，同单并发只扣一次，满包、错价、异站拒绝',async t=>{
 const {x,p,set,read,act}=serve(t,'termitarium'),http=await activityApi(t,x);
 set(q=>{q.coins=60;q.inventory.items=[['火球','12112',3,2],['冰弹',12113,3,1],['火球','fireball',3,4]];});
 assert.deepEqual(read().ammo.map(r=>[r.id,r.quantity,r.unitPrice]),[['12112',6,5],['12113',1,5]]);
 const buy=fields=>({action:'ant-ammo',item:'12112',unitPrice:5,scene:'termitarium',server:1,quantity:10,requestId:id(),...fields});
 for(const fields of [{item:'fireball'},{item:'12080'},{unitPrice:0},{unitPrice:'5'},{quantity:0},{quantity:-1},
   {quantity:11},{quantity:'1'},{scene:'beach'},{coins:0},{cost:0},{item:12113}]){
  assert.throws(()=>act(buy(fields)),{code:'ISLAND_INPUT'});
 }
 assert.throws(()=>act(buy({server:2})),{code:'ISLAND_ROOM'});
 const send=body=>http(p,'island/action',body),order=buy();
 const both=await Promise.all([send(order),send(order)]);
 assert.equal(both.filter(v=>v.replayed).length,1);
 for(const r of both){assert.equal(r.receipt.coins,-50);assert.equal(r.receipt.weapon,'fireball');}
 assert.equal(p.profile().coins,10);assert.equal(read().ammo[0].quantity,16);
 assert.throws(()=>act({...order,item:'12113'}),{code:'ISLAND_CONFLICT'});
 const ice=act(buy({item:'12113',quantity:1}));
 assert.equal(ice.profile.coins,5);assert.equal(ice.receipt.coins,-5);assert.equal(ice.island.ammo[1].quantity,2);
 assert.deepEqual(x.store.getWorldBattles(p.account,p.context).worldBattles.ammo,{fireball:16,icebomb:2});
 assert.throws(()=>act(buy()),{code:'ISLAND_COINS'});assert.equal(p.profile().coins,5);
 set(q=>{q.inventory.items.push(['火球','12112',3,9984]);});
 assert.throws(()=>act(buy({quantity:1})),{code:'ISLAND_FULL'});assert.equal(p.profile().coins,5);
 for(const scene of ['matou','beach','volcano']){
  p.visit(scene);assert.equal(read().ammo,undefined);
  assert.equal((await send(order)).code,'ISLAND_ROOM');
 }
});

test('蚂蚁商城 · 收据写入中断时同时撤销扣款和旧弹药合堆，原单可核对',t=>{
 const {x,p,act,set,read}=serve(t,'termitarium');
 set(q=>{q.coins=50;q.inventory.items=[['冰弹',12113,3,4],['冰弹','icebomb',3,7]];});
 const before=p.profile(),order={action:'ant-ammo',requestId:id(),item:'12113',quantity:10,unitPrice:5,scene:'termitarium',server:1};
 x.db.exec("CREATE TRIGGER stop_ant BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'receipt stopped'); END");
 assert.throws(()=>act(order),/receipt stopped/);assert.deepEqual(p.profile(),before);
 assert.equal(read().ammo[1].quantity,11);
 x.db.exec('DROP TRIGGER stop_ant');
 const next=act(order);
 assert.equal(next.replayed,false);assert.equal(next.profile.coins,0);
 assert.deepEqual(next.profile.inventory.items,[['冰弹','icebomb',3,21]]);
 assert.equal(act(order).replayed,true);assert.equal(read().ammo[1].quantity,21);
});
