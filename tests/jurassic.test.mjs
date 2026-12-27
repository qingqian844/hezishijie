import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createJurassic} from '../server/jurassic.mjs';

const year=2026,signup=Date.UTC(year,5,30,16),start=Date.UTC(year,6,9,16),end=Date.UTC(year,7,10,16);
const places=['2','3','4','5','6','7','matou','square','townHall','treeHouse'];
const cmd=(action,fields={})=>({action,requestId:randomUUID(),...fields});
const check=q=>({action:'check',requestId:q.requestId});
const err=k=>({code:'JURASSIC_'+k});
function order(v,action,school=v.school){
 return cmd(action,{owner:v.account,server:v.server,scene:v.scene,school,year:v.year,ticket:v.ticket??'0'.repeat(32),confirmed:true});
}

// Actual account, battle, fossil and HTTP handlers. All state stays in memory.
function game(t,time=start){
 let serial=7240100,paused=false;
 const actors=new Map(),notices=[],now=()=>time,tick=n=>time+=n;
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
  getLiveActor:(a,o={})=>actors.get(a)?.sessionId===o.sessionId?actors.get(a):null,
  getPresence:a=>({...actors.get(a),online:true,authenticated:true})});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
 function player(name,station=1){
  const {account}=store.createUser({name,passwordHash:'scrypt$jurassic-test'});
  const ctx=store.createSession(account);
  function enter(scene='1',server=station,owner=''){
   store.savePosition(account,{scene,server,visitOwner:owner});
   actors.set(account,{scene,server,owner,sessionId:ctx.sessionId});
  }
  enter();
  const renew=()=>{Object.assign(ctx,store.createSession(account));enter();};
  const read=()=>store.getJurassic(account,ctx).jurassic,map=()=>store.getJurassic(account,ctx,true).mark;
  const send=b=>store.jurassicAction(account,b,ctx);
  const join=(school='fern')=>send(order(read(),'join',school));
  const battle=b=>store.worldBattleAction(account,b,ctx),island=b=>store.islandAction(account,b,ctx);
  const profile=()=>store.getProfile(account);
  async function http(b,status=200,suffix='',during){
   const raw=Buffer.from(JSON.stringify(b??{}));
   async function* bytes(){yield raw.subarray(0,1);during?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(bytes()),{method:b?'POST':'GET',url:'/api/jurassic'+(b?'/action':'')+suffix,
    socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
      'content-type':'application/json','content-length':String(raw.length)}});
   let code,value;
   await api(req,{writeHead(n){code=n;},end(raw){value=JSON.parse(raw);this.writableEnded=true;}});
   if(status)assert.equal(code,status,value.message);return value;
  }
  return {account,ctx,enter,renew,read,map,send,join,battle,island,profile,http};
 }
 function outfit(p,task=false){
  p.enter('stonehenge',1);p.battle(cmd('camp-choose',{camp:'konglong'}));
  const q=task&&cmd('fossil-accept',{camp:'konglong',piece:'12090',server:1});
  if(q)p.island(q);
  p.enter('dinosaur',1);
  for(let i=0;i<2;i++)p.battle(cmd('boss-supply',{weapon:'fireball'}));
  return q;
 }
 function win(team){
  const bossId=team[0].battle(cmd('boss-start')).worldBattles.boss.id;
  tick(5000);
  let p,q,last;
  for(let i=0;i<12;i++){
   if(i)tick(600);
   p=team[i%team.length];q=cmd('boss-hit',{bossId,weapon:'fireball'});last=p.battle(q);
  }
  assert.equal(last.worldBattles.boss.state,'defeated');
  assert.equal(p.battle(q).replayed,true);
  return {bossId,boss:last.worldBattles.boss};
 }
 function revive(p,bossId,task){
  const loot=cmd('boss-loot',{bossId,item:'12110',server:1,scene:'dinosaur'});
  p.battle(loot);assert.equal(p.battle(loot).replayed,true);p.enter('stonehenge',1);
  const q=cmd('revive',{piece:'12090',needs:['12110'],task:task.requestId});
  const paid=p.island(q);
  assert.deepEqual(paid.receipt.rewards,['12090']);assert.equal(p.island(q).replayed,true);
  return q;
 }
 return {store,actors,notices,now,player,tick,set:n=>time=n,pause:v=>paused=v,outfit,win,revive};
}

test('寻找侏罗纪 · 十地跨站分工，真实巨蚊兽与剑龙复活，重新确认三翻六，再胜只加一',async t=>{
 const x=game(t),a=x.player('石头'),b=x.player('白云',12),c=x.player('晚风');
 a.join();b.join();c.join('sun');
 const before=[a.profile().inventory,b.profile().inventory];
 for(const p of [a,b,c])p.enter('2');
 const q=order(a.read(),'pick'),r=order(b.read(),'pick');
 const both=await Promise.all([a.http(q),a.http(q)]);
 assert.deepEqual(both.map(v=>v.replayed).sort(),[false,true]);
 assert.equal((await b.http(r,409)).code,'JURASSIC_FOUND');
 assert.equal(b.map().found,true);assert.equal(c.map().visible,true);
 c.send(order(c.read(),'pick'));
 for(const [i,scene] of places.slice(1).reverse().entries()){
  const p=i%2?a:b;p.enter(scene);assert.equal(p.map().visible,true);
  p.send(order(p.read(),'pick'));assert.equal(p.map().visible,false);
 }
 a.enter();b.enter();
 const blank=a.read();
 assert.equal(blank.ticket,null);assert.deepEqual(blank.team.eggs,places);
 assert.equal(blank.mine.eggs.length,5);assert.equal(b.read().mine.eggs.length,5);
 assert.deepEqual(c.read().team.eggs,['2']);
 assert.deepEqual([a.profile().inventory,b.profile().inventory],before);
 assert.throws(()=>a.send(order(blank,'deliver')),err('ZERO'));
 const task=x.outfit(a,true);x.outfit(b);x.outfit(c);
 const {bossId}=x.win([a,b]);
 assert.equal(c.read().team.base,0);
 b.enter();
 const old=order(b.read(),'deliver');
 assert.equal(b.read().team.won,2);
 x.revive(a,bossId,task);
 assert.throws(()=>b.send(old),err('STALE'));
 a.enter();
 const v=a.read(),others=b.read();
 assert.deepEqual([v.team.won,v.team.revived,v.team.total,v.mine.base,others.mine.base],[2,1,3,2,1]);
 assert.ok(!JSON.stringify(v).includes(b.account));
 const pay=order(v,'deliver'),other=order(others,'deliver'),profile=a.profile();
 const race=await Promise.all([a.http(pay,0),b.http(other,0)]);
 const ok=race.find(z=>z.receipt),winner=race[0].receipt?a:b,loser=winner===a?b:a;
 assert.equal(race.filter(z=>z.code==='JURASSIC_DELIVERED').length,1);
 assert.equal(ok.receipt.bonus,3);assert.equal(ok.jurassic.team.total,6);
 assert.equal(winner.read().mine.delivered,true);assert.equal(loser.read().mine.delivered,false);
 assert.deepEqual(a.profile(),profile);assert.deepEqual(x.notices,[]);
 x.tick(300001);const next=x.outfit(a,true),again=x.win([a]);
 assert.equal(a.read().team.total,7);
 x.revive(a,again.bossId,next);
 assert.equal(a.read().team.total,8);assert.equal(b.read().team.revived,2);
 x.tick(300001);x.outfit(a);
 assert.equal(x.win([a]).boss.myReward,0);
 const done=winner.send(winner===a?pay:other);
 assert.equal(done.replayed,true);assert.deepEqual(done.receipt,ok.receipt);
 assert.deepEqual([done.jurassic.team.base,done.jurassic.team.bonus,done.jurassic.team.total],[6,3,9]);
 assert.equal(a.read().mine.base,5);assert.equal(b.read().mine.base,1);
});

test('寻找侏罗纪 · 北京时间报名、首末毫秒、赛中补报、换届锁校与往期隐私',async t=>{
 const x=game(t,signup-1),a=x.player('远山');
 const before=a.read();
 assert.deepEqual([before.signupAt,before.startsAt,before.endsAt,before.phase,before.ticket],[signup,start,end,'before',null]);
 assert.throws(()=>a.join(),err('TIME'));
 x.tick(1);
 const v=(await a.http()).jurassic,q=order(v,'join','fern');
 assert.equal(v.phase,'signup');const accepted=await a.http(q);
 assert.equal(accepted.jurassic.joinedAt,signup);
 assert.throws(()=>a.send({...q,school:'sun'}),err('CONFLICT'));
 assert.throws(()=>a.send({...q,requestId:q.requestId.replaceAll('-','')}),err('CONFLICT'));
 assert.throws(()=>a.join('sun'),err('JOINED'));
 a.enter('treeHouse');assert.equal(a.map().visible,false);
 assert.throws(()=>a.send(order(a.read(),'pick')),err('TIME'));
 x.set(start-1);assert.throws(a.read,{code:'AUTH_REQUIRED'});
 a.renew();a.enter('treeHouse',120);
 const mark=()=>a.http(null,200,'?map=1').then(v=>v.mark);
 assert.equal((await mark()).visible,false);
 x.tick(1);
 assert.deepEqual(await mark(),{account:a.account,year,now:start,startsAt:start,endsAt:end,scene:'treeHouse',
  server:120,school:'fern',found:false,visible:true});
 const pick=order(a.read(),'pick');assert.equal(a.send(pick).receipt.at,start);
 x.set(end-1);a.renew();
 const b=x.player('麦穗',22);b.join();
 assert.deepEqual(b.read().team.eggs,['treeHouse']);
 b.enter('7');const late=order(b.read(),'pick');assert.ok(b.map().visible);
 x.tick(1);
 assert.equal(b.map().visible,false);assert.equal(b.read().phase,'closed');
 assert.throws(()=>b.send(late),err('TIME'));
 x.set(Date.UTC(year+1,6,10));a.renew();const newcomer=x.player('听雨');
 assert.deepEqual(a.read().history,[year]);assert.equal(a.read().school,null);
 a.join('sun');assert.deepEqual(a.read().team.eggs,[]);
 const past=a.send({action:'read',year}).jurassic;
 assert.deepEqual([past.current,past.year,past.phase,past.school,past.ticket],[year+1,year,'closed','fern',null]);
 assert.deepEqual(past.mine.eggs,['treeHouse']);assert.equal(a.send(check(pick)).jurassic.year,year);
 assert.deepEqual(a.send(q).receipt,accepted.receipt);
 assert.throws(()=>a.send({...q,requestId:randomUUID()}),err('TIME'));
 assert.throws(()=>newcomer.send({action:'read',year}),err('HISTORY'));
 assert.throws(()=>a.send({action:'read',year:year+2}),err('HISTORY'));
 assert.deepEqual(newcomer.send(check(pick)),{jurassic:newcomer.read(),receipt:null,replayed:false});
});

test('寻找侏罗纪 · 胜场按结算，开赛瞬间计分，同一毫秒随后报名不追补，结束时不再加分',t=>{
 const x=game(t,start-11600),a=x.player('绿竹'),b=x.player('小苗');
 a.join();x.outfit(a);x.outfit(b);
 x.win([a,b]);assert.equal(x.now(),start);
 b.enter();b.join();
 assert.equal(a.read().mine.won,1);assert.equal(b.read().mine.won,0);assert.equal(b.read().team.base,1);
 x.set(end-11600);a.renew();
 const task=x.outfit(a,true),final=x.win([a]);
 assert.equal(x.now(),end);
 x.revive(a,final.bossId,task);
 assert.deepEqual([a.read().team.won,a.read().team.revived],[1,0]);
});

test('寻找侏罗纪 · 本人现场、旧票过期、取消与查空、换站断线后核单、暂停和非法字段',async t=>{
 const x=game(t),a=x.player('沉舟'),b=x.player('蝴蝶'),q=order(a.read(),'join','fern');
 await a.http(null,400,'?map=2');await a.http(null,400,'?map=1&map=1');await a.http(q,400,'?map=1');
 for(const patch of [{confirmed:false},{confirmed:undefined},{action:'score'},{year:'2026'},{scene:'bad/'},
  {owner:1},{school:'一班'},{server:0},{server:121},{server:'1'},{bonus:100},{ticket:'bad'},{requestId:'x'}])
  assert.throws(()=>a.send({...q,...patch}),err('FORM'));
 for(const body of [null,[],{...check(q),owner:a.account},{action:'read',year,school:'sun'}])
  assert.throws(()=>a.send(body),err('FORM'));
 assert.throws(()=>b.send(q),err('ROOM'));
 assert.throws(()=>b.send({...q,owner:b.account}),err('STALE'));
 assert.throws(()=>a.send({...q,action:'pick'}),err('PLACE'));
 const live=x.actors.get(a.account);
 for(const change of [{server:2},{scene:'matou'},{owner:b.account},{sessionId:'lost'},{teamId:6}]){
  x.actors.set(a.account,{...live,...change});
  assert.throws(a.read,err('ROOM'));assert.throws(a.map,err('ROOM'));assert.throws(()=>a.send(q),err('ROOM'));
 }
 a.enter('1',1,b.account);assert.throws(a.read,err('ROOM'));
 a.enter();x.pause(true);assert.equal(a.send(check(q)).receipt,null);await a.http(q,503);
 x.pause(false);await a.http(q,401,'',()=>x.store.deleteSession('box_session='+a.ctx.token));
 a.renew();assert.equal(a.read().school,null);assert.throws(()=>a.send(q),err('STALE'));
 a.join();assert.throws(()=>a.send(order(a.read(),'deliver')),err('MISSING'));
 a.enter('2');
 const pick=order(a.read(),'pick');a.enter('3');
 assert.throws(()=>a.send(pick),err('ROOM'));
 assert.throws(()=>a.send({...pick,scene:'3'}),err('STALE'));
 const valid=order(a.read(),'pick');assert.throws(()=>a.send({...valid,school:'sun'}),err('SCHOOL'));
 const paid=await a.http(valid);
 a.renew();a.enter('1',12);x.pause(true);
 assert.deepEqual((await a.http(check(valid))).receipt,paid.receipt);
 assert.deepEqual(await a.http(valid),{jurassic:a.read(),receipt:paid.receipt,replayed:true});
 assert.deepEqual(a.read().mine.eggs,['3']);
});

test('寻找侏罗纪 HTTP · 不同站台同时拾取同校同一枚，仅一位有回单且不限制下个地点',async t=>{
 const x=game(t),a=x.player('星星'),b=x.player('小雨',120);
 a.join();b.join();a.enter('matou');b.enter('matou');
 const picks=[a,b].map(p=>order(p.read(),'pick'));
 const replies=await Promise.all([a.http(picks[0],0),b.http(picks[1],0)]);
 assert.equal(replies.filter(r=>r.receipt).length,1);
 assert.equal(replies.filter(r=>r.code==='JURASSIC_FOUND').length,1);
 for(const [i,p] of [a,b].entries()){
  assert.equal(p.map().found,true);
  assert.equal(p.send(check(picks[i])).replayed,!!replies[i].receipt);
  assert.deepEqual(p.read().mine.eggs,replies[i].receipt?['matou']:[]);
 }
 a.enter('townHall');b.enter('5');
 const other=order(b.read(),'pick');
 a.send(order(a.read(),'pick'));
 assert.deepEqual(b.send(other).jurassic.team.eggs,['5','matou','townHall']);
});

test('寻找侏罗纪 · 只认完整来源、同笔事务回滚、直接复活可重复、交付失败重试和重建',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const account='7164555',ctx={sessionId:'jurassic-memory'},p={account,scene:'1',server:1};
 db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY);
  CREATE TABLE sessions(account TEXT,token_hash TEXT,expires_at INTEGER);
  CREATE TABLE island_spoils(account TEXT,event_id TEXT,won_at INTEGER,PRIMARY KEY(account,event_id));
  CREATE TABLE world_battle_awards(account TEXT,event_id TEXT,kind TEXT);
  CREATE TABLE island_receipts(account TEXT,request_id TEXT,receipt TEXT,PRIMARY KEY(account,request_id));`);
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 run('INSERT INTO users VALUES(?)',account);run('INSERT INTO sessions VALUES(?,?,?)',account,ctx.sessionId,end);
 const transaction=fn=>{
  db.exec('BEGIN IMMEDIATE');
  try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
 };
 const open=()=>createJurassic({db,transaction,now:()=>start,requireProfile:()=>p,getLiveActor:()=>p});
 let app=open();
 const read=()=>app.getJurassic(account,ctx).jurassic,send=b=>app.jurassicAction(account,b,ctx);
 const revive=(patch={})=>{
  const requestId=randomUUID();
  run('INSERT INTO island_receipts VALUES(?,?,?)',account,requestId,JSON.stringify({
   requestId,at:start,action:'revive',piece:'12092',changed:true,rewards:['12092'],...patch
  }));
 };
 revive();send(order(read(),'join','sun'));
 run('INSERT INTO world_battle_awards VALUES(?,?,?)',account,'legacy','boss');
 run('INSERT INTO island_spoils VALUES(?,?,?)',account,'unmatched',start);
 run('INSERT INTO world_battle_awards VALUES(?,?,?)',account,'other','saolei');
 run('INSERT INTO island_spoils VALUES(?,?,?)',account,'other',start);
 for(const patch of [{action:'trade'},{changed:false},{piece:'12091'},{rewards:[]},{at:start-1},{at:end},
  {piece:'12114',rewards:['12114']},{requestId:'other-order'}])revive(patch);
 assert.equal(read().team.base,0);
 assert.throws(()=>transaction(()=>{revive();throw Error('source rollback');}),/source rollback/);
 assert.equal(read().team.base,0);
 revive();revive();assert.equal(read().team.revived,2);
 for(const scene of places){p.scene=scene;send(order(read(),'pick'));}
 p.scene='1';const q=order(read(),'deliver');
 db.exec("CREATE TRIGGER stop_delivery AFTER INSERT ON jurassic_orders WHEN NEW.action='deliver' BEGIN SELECT RAISE(ABORT,'rollback'); END");
 assert.throws(()=>send(q),/rollback/);
 db.exec('DROP TRIGGER stop_delivery');
 assert.equal(send(check(q)).receipt,null);assert.equal(read().team.total,2);
 const success=send(q);app=open();
 assert.equal(read().team.total,4);
 assert.deepEqual(send(q),{...success,replayed:true});assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
