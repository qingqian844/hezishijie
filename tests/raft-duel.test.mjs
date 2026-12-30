import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {give,take} from '../server/island-inventory.mjs';
import {ANGLES,RACE,tile,role,exitStage} from '../public/legacy/canvas/rafts/course.mjs';

const error=k=>({code:'RAFT_DUEL_'+k});
const crab='12098',ice='12099',powder='12100',dual='raft-duel';
const ask=(p,action,fields={})=>({owner:p.account,station:p.station,action,requestId:randomUUID(),...fields});
function sea(t){
  const root=resolve('work/test-databases');
  mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'raft-duel-')),filename=join(dir,'pilot.sqlite');
  let time=Date.UTC(2026,11,30,5,0),serial=7861000,paused=false,store;
  const actors=new Map(),now=()=>time,tick=ms=>time+=ms;
  function restart(){
    store?.close();
    store=createStore({filename,now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
      getLiveActor:(account,{sessionId}={})=>{
        const who=actors.get(account);
        return sessionId&&sessionId!==who?.sessionId?null:who;
      },getPresence:account=>({...actors.get(account),online:actors.has(account),authenticated:actors.has(account)})});
  }
  restart();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(dir,{force:true,recursive:true});});
  function player(name,camp='konglong',equipment=[crab]){
    const {account}=store.createUser({name,passwordHash:'scrypt$test-only-raft-duel'});
    const context=store.createSession(account),profile=()=>store.getProfile(account);
    const p={account,context,camp,profile,station:1};
    p.live=(scene='beach',server=p.station)=>actors.set(account,{account,scene,server,sessionId:p.context.sessionId});
    p.go=(scene,server=1)=>{
      p.station=server;p.live(scene,server);
      store.savePosition(account,{scene,server,visitOwner:''});
    };
    p.equip=(item,remove=false)=>{
      const state=profile();(remove?take:give)(state.inventory.items,item);
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(state),account);
    };
    if(camp){p.go('stonehenge');store.worldBattleAction(account,{action:'camp-choose',camp,requestId:randomUUID()});}
    p.go('beach');
    for(const item of equipment)p.equip(item);
    p.read=()=>store.getRaftDuel(account,p.context).duel;
    p.room=()=>p.read().room;
    p.make=(action,extra={})=>{
      if(action==='create'||action==='join')return ask(p,action,{camp,...extra});
      const r=p.room();
      return ask(p,action,{roomId:r.id,...action==='ready'?{lineup:r.lineup}:
        action==='leave'?{stage:exitStage(r.phase)}:{round:r.round},...extra});
    };
    p.send=b=>store.raftDuelAction(account,b,p.context);
    p.act=(action,extra)=>p.send(p.make(action,extra));
    p.row=(step=0)=>p.act('row',{step});
    p.aim=(angle=26,item=crab)=>p.act('aim',{angle,item});
    return p;
  }
  const crew=[player('蓝风'),player('芦苇'),player('橙叶','tuzhu'),player('小浪','tuzhu')];
  const board=()=>{
    const roomId=crew[0].act('create').duel.room.id;
    for(const p of crew.slice(1))p.act('join',{roomId});
    return roomId;
  };
  const start=()=>{board();for(const p of crew)p.act('ready');};
  const order=(a=26,b=10)=>{
    const n=crew[0].room().round;
    for(const [i,p] of crew.entries())role(i,n)==='row'?p.row():p.aim(i<2?a:b);
  };
  const unchanged=()=>crew.map(p=>{const {coins,inventory,citizen}=p.profile();return {coins,inventory,citizen};});
  return {now,tick,actors,db,get store(){return store;},crew,player,board,start,order,unchanged,restart,pause:v=>paused=v};
}

test('四人木筏 · 两族小队、本人同站、最后一席竞争和换人后的重新确认',async t=>{
  const x=sea(t),[a,b,c,d]=x.crew,late=x.player('赶海','tuzhu');
  const get=await activityApi(t,x),post=(p,b)=>get(p,dual+'/action',b);
  const create=a.make('create'),room=(await post(a,create)).duel.room;
  assert.equal(room.seat,0);assert.match(room.code,/^[1-9]\d{4}$/);
  assert.equal((await post(a,create)).replayed,true);
  c.go('beach',2);assert.equal((await get(c,dual)).duel.waiting.length,0);
  assert.equal((await post(c,c.make('join',{roomId:room.id}))).code,'RAFT_DUEL_ROOM');
  c.go('beach');const join=p=>p.make('join',{roomId:room.id});
  b.send(join(b));assert.throws(()=>x.player('红帆').act('join',{roomId:room.id}),error('FULL'));
  c.send(join(c));assert.throws(()=>a.act('ready'),error('LINEUP'));
  const contenders=[d,late],claims=await Promise.all(contenders.map(p=>post(p,join(p))));
  assert.deepEqual(claims.map(q=>q.status).sort(),[200,409]);
  const first=contenders.find(p=>p.room()),next=contenders.find(p=>!p.room());
  const before=b.make('ready');
  a.act('ready');assert.equal(a.room().crew[0].ready,true);
  assert.equal(first.act('leave').receipt.seat,3);
  assert.equal(a.room().crew[0].ready,false);
  next.send(join(next));assert.throws(()=>b.send(before),error('LINEUP'));
  assert.deepEqual(a.room().crew.map(p=>p.ready),[false,false,false,false]);
  assert.equal(a.room().phase,'board');assert.ok(!JSON.stringify(a.room()).includes(b.account));
});

test('四人木筏 · 巨石阵选营、带蟹、旧章鱼的两路房间互斥，旧补给照常',t=>{
  const x=sea(t),[a]=x.crew,b=x.player('小舟','tuzhu',[]),c=x.player('白贝','');
  assert.throws(()=>b.act('create'),error('CRAB'));
  assert.throws(()=>c.act('create',{camp:'konglong'}),error('CAMP'));
  assert.throws(()=>a.act('create',{camp:'tuzhu'}),error('CAMP'));
  const old=()=>x.store.raftAction(a.account,{action:'create',solo:true,requestId:randomUUID()},a.context);
  const solo=old().room;
  assert.ok(a.read().oldBoat);assert.throws(()=>a.act('create'),error('OLD'));
  x.store.raftAction(a.account,{action:'leave',id:solo.id,revision:1,requestId:randomUUID()},a.context);
  a.act('create');assert.throws(old,{code:'RAFT_MEMBER'});
  const supply=x.store.raftAction(a.account,{action:'buy',quantity:1,requestId:randomUUID()},a.context);
  assert.equal(supply.items[powder],1);
  a.act('leave');assert.equal(a.room(),null);assert.ok(old().room.solo);
});

test('四人木筏 · 只有各自能交本职，投弹前隐藏对手角度，倒数到点同时结算，两轮换手见胜负',t=>{
  const x=sea(t),[a,b,c,d]=x.crew,before=x.unchanged();
  x.start();
  assert.equal(a.room().round,1);
  assert.throws(()=>a.aim(),error('ROLE'));assert.throws(()=>b.row(),error('ROLE'));
  assert.throws(()=>b.aim(26,ice),error('ITEM'));
  const aim=b.make('aim',{angle:21,item:crab});b.send(aim);
  assert.throws(()=>b.send({...aim,angle:26}),error('REUSE'));
  assert.throws(()=>b.aim(),error('TURN'));
  assert.equal(a.room().orders[1].angle,21);assert.equal(c.room().orders[1],null);
  assert.ok(c.room().crew[1].locked);assert.equal(b.room().phase,'orders');
  a.row(1);c.row();assert.equal(a.room().boats[0],2);
  d.aim(10);assert.equal(a.room().phase,'countdown');assert.equal(a.room().due-x.now(),RACE.countdown);
  x.tick(RACE.countdown-1);assert.deepEqual(a.room().hp,[4,4]);
  x.tick(1);
  assert.deepEqual(a.room().hp,[4,2]);assert.deepEqual(c.room().last.shots[0],{angle:21,item:crab,hit:true,power:2});
  assert.equal(b.send(aim).replayed,true);
  assert.throws(()=>b.send({...aim,requestId:randomUUID()}),error('TURN'));
  assert.throws(()=>a.row(),error('ROLE'));assert.throws(()=>c.row(),error('ROLE'));
  b.row(-1);d.row();a.aim();c.aim(13);x.tick(RACE.countdown);
  assert.equal(d.room().winner,0);assert.equal(b.room().reason,'empty');
  assert.deepEqual(a.room().hp,[4,0]);assert.deepEqual(c.room().last,a.room().last);
  const leave=a.make('leave');a.send(leave);
  assert.equal(a.room(),null);assert.equal(d.room().winner,0);
  assert.equal(a.send(leave).replayed,true);assert.deepEqual(x.unchanged(),before);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('四人木筏 · 冰冻、膨胀、边界、齐发同沉和回合上限',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  assert.deepEqual(ANGLES.map(tile),[3,4,5,6,7,8,9]);
  b.equip(ice);d.equip(powder);const before=x.unchanged();
  x.start();a.row();b.aim(26,ice);c.row();d.aim(26,powder);x.tick(RACE.countdown);
  assert.deepEqual(c.room().ice,[false,true]);assert.deepEqual(c.room().large,[true,false]);
  assert.throws(()=>d.row(1),error('WATER'));d.row();b.row(-1);a.aim(10);c.aim(26);
  x.tick(RACE.countdown);assert.deepEqual(b.room().hp,[1,3]);
  assert.throws(()=>a.row(-1),error('WATER'));
  for(let n=3;n<=6;n++){x.order(10,10);x.tick(RACE.countdown);}
  assert.equal(a.room().winner,1);assert.equal(c.room().reason,'limit');
  for(const p of x.crew)p.act('leave');
  x.start();for(let n=1;n<=2;n++){x.order(26,26);x.tick(RACE.countdown);}
  assert.equal(a.room().winner,null);assert.equal(b.room().reason,'empty');
  assert.deepEqual(d.room().hp,[0,0]);assert.deepEqual(x.unchanged(),before);
});

test('四人木筏 · 断线暂停、持原单换连接、重启读档、换站退场不判负',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  x.start();const body=b.make('aim',{angle:26,item:crab});b.send(body);a.row();d.aim();c.row();
  x.tick(1200);x.actors.delete(b.account);
  assert.equal(a.room().paused,true);
  x.tick(5200);assert.equal(c.room().last,null);
  const previous=b.context;b.context=x.store.createSession(b.account);b.live();
  assert.throws(()=>x.store.getRaftDuel(b.account,previous),error('HERE'));
  assert.equal(b.send(body).replayed,true);assert.equal(a.room().due-x.now(),RACE.countdown);
  x.restart();assert.equal(d.room().phase,'countdown');
  x.tick(RACE.countdown);assert.deepEqual(b.room().hp,[2,2]);
  c.go('beach',2);assert.equal(c.room(),null);
  assert.equal(a.room().reason,'left');assert.equal(b.room().winner,null);
  assert.equal(d.room().last.round,1);
});

test('四人木筏 · 回到海滩仍然等人，离线的每一席都回到木筏后才重新倒数',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  x.start();x.order(26,26);
  x.tick(350);x.actors.delete(b.account);
  assert.equal(a.room().paused,true);
  x.actors.delete(d.account);x.tick(200);
  assert.equal(c.room().paused,true);
  b.live();d.live();
  // Both are on the beach, neither has reopened the game.
  assert.equal(c.room().paused,true);
  x.tick(RACE.countdown+10);
  assert.equal(b.room().paused,true);
  assert.deepEqual(a.room().hp,[4,4]);
  x.restart();
  assert.equal(c.room().paused,true);
  const resumed=d.room();
  assert.equal(resumed.paused,false);
  assert.equal(resumed.due-x.now(),RACE.countdown);
  assert.ok(resumed.crew.every(m=>m.online&&m.locked));
  x.tick(RACE.countdown-1);
  assert.equal(b.room().round,1);
  x.tick(1);
  assert.equal(c.room().round,2);
  assert.deepEqual(a.room().hp,[2,2]);
});

test('四人木筏 · 最后一手锁定前掉线，回到海滩不会提前放行',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  x.start();a.row();b.aim();c.row();x.actors.delete(c.account);
  d.aim();
  assert.equal(a.room().paused,true);
  c.live();x.tick(800);
  assert.equal(a.room().paused,true);
  assert.equal(c.room().due-x.now(),RACE.countdown);
  x.tick(RACE.countdown);
  assert.equal(d.room().round,2);
});

test('四人木筏 · 中途退出、离场和超过重连时限均无胜负',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  x.start();x.order();const leave=a.make('leave');
  a.send(leave);assert.equal(a.room(),null);
  x.tick(RACE.countdown);assert.equal(d.room().reason,'left');assert.equal(b.room().last,null);
  for(const p of [b,c,d])p.act('leave');
  const id=x.board();c.go('stonehenge');assert.equal(b.room().crew[2],null);
  c.go('beach');c.act('join',{roomId:id});for(const p of x.crew)p.act('ready');
  x.order();x.actors.delete(a.account);
  x.tick(RACE.grace);assert.equal(b.room().reason,'timeout');assert.equal(c.room().winner,null);
  assert.equal(d.room().last,null);x.tick(RACE.history);assert.equal(d.room(),null);
});

test('四人木筏 · 切换身份、额外字段、库存变化和未落账原子回滚',async t=>{
  const x=sea(t),[a,b,c,d]=x.crew,api=await activityApi(t,x);
  const create=a.make('create'),act=body=>api(a,dual+'/action',body);
  assert.equal((await api(a,dual+'?owner='+a.account)).status,400);
  assert.equal((await act({...create,owner:b.account})).code,'RAFT_DUEL_OWNER');
  assert.equal((await act({...create,damage:4})).status,400);
  assert.equal((await act({...create,station:2})).code,'RAFT_DUEL_OWNER');
  assert.equal((await api(a,dual+'/action',create,'https://invalid.test')).status,403);
  x.pause(true);assert.throws(()=>a.send(create),error('PAUSE'));x.pause(false);
  x.db.exec("CREATE TRIGGER block_raft BEFORE INSERT ON raft_duel_receipts BEGIN SELECT RAISE(IGNORE); END;");
  assert.throws(()=>a.send(create),error('SAVE'));assert.equal(a.room(),null);
  x.db.exec("DROP TRIGGER block_raft");x.start();x.order();
  d.equip(crab,true);x.tick(RACE.countdown);
  assert.equal(c.room().reason,'kit');assert.equal(c.room().last,null);
  b.go('3');assert.throws(()=>b.read(),error('HERE'));
});

test('四人木筏 · 等席离开不能误中止刚开局的比赛，停战确认也不能跳过新战报',t=>{
  const x=sea(t),[a,b,c,d]=x.crew;
  x.board();a.act('ready');b.act('ready');c.act('ready');
  const boardLeave=a.make('leave');
  d.act('ready');
  assert.throws(()=>a.send(boardLeave),error('STAGE'));assert.equal(a.room().phase,'orders');
  const stop=a.make('leave');
  for(let n=0;n<2;n++){x.order();x.tick(RACE.countdown);b.read();}
  assert.throws(()=>a.send(stop),error('STAGE'));
  assert.equal(a.room().winner,0);assert.equal(a.room().phase,'result');
  assert.equal(a.act('leave').duel.room,null);
});
