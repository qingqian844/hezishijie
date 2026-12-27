import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createCoffeeRally} from '../server/coffee-rally.mjs';

const start=Date.UTC(2011,8,9,11,30),right=[1,0,2,1,0];
const no=(fn,code)=>assert.throws(fn,{code:'COFFEE_RALLY_'+code});
const check=b=>({action:'check',requestId:b.requestId});
const order=(v,action,extra={})=>({action,owner:v.account,scene:'coffee',server:v.server,game:v.game,ticket:v.ticket,
 requestId:randomUUID(),confirmed:true,...extra});
const choose=(v,choice)=>order(v,'answer',{turn:v.turn,choice});
function setup(t){
 let serial=7350700,time=start,paused=false;
 const actors=new Map(),notices=[],now=()=>time;
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
  getLiveActor:(a,ctx)=>actors.get(a)?.sessionId===ctx?.sessionId?actors.get(a):null});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
 function player(name,station=100){
  const {account}=store.createUser({name,passwordHash:'scrypt$in-memory-coffee-rally'});
  const ctx=store.createSession(account);
  function enter(server=station,scene='coffee'){
   store.savePosition(account,{scene,server});
   actors.set(account,{scene,server,sessionId:ctx.sessionId});
  }
  enter();
  const get=options=>store.getCoffeeRally(account,ctx,options);
  const read=()=>get().rally;
  const send=q=>store.coffeeRallyAction(account,q,ctx);
  const act=(action,fields)=>send(order(read(),action,fields));
  const side=team=>act('side',{team});
  const answer=choice=>send(choose(read(),choice));
  const relog=()=>{store.deleteSession('box_session='+ctx.token);Object.assign(ctx,store.createSession(account));enter();};
  async function http(body=null,status=200,suffix='',between){
   const raw=Buffer.from(JSON.stringify(body||{}));
   async function* parts(){yield raw.subarray(0,1);between?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(parts()),{method:body?'POST':'GET',url:'/api/coffee-rally'+(body?'/action':'')+suffix,
    socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
     'content-type':'application/json','content-length':String(raw.length)}});
   let code,result;
   await api(req,{writeHead(n){code=n;},end(v){result=JSON.parse(v);this.writableEnded=true;}});
   assert.equal(code,status,result?.message);return result;
  }
  return {account,ctx,enter,get,read,act,send,side,answer,relog,http,profile:()=>store.getProfile(account)};
 }
 return {store,actors,notices,player,now,tick:n=>time+=n,pause:p=>paused=p};
}

test('美人计 · 原站开局，五题首答与匿名站牌，胜方离线队友也留一张卡，不动珊珊答卷与背包',async t=>{
 const x=setup(t),a=x.player('晴风'),b=x.player('小鱼'),c=x.player('花卷'),d=x.player('蓝鲸');
 const profile=[a,b,c,d].map(p=>p.profile()),before=x.store.getCoffeeQuiz(a.account,a.ctx);
 const {practice}=await a.http(null,200,'?practice=1');
 assert.equal(practice.length,5);
 assert.deepEqual(practice.map((q,i)=>q.choices[right[i]]),['孙尚香','魏、蜀、吴','罗贯中','张角、张梁、张宝','吕布']);
 assert.deepEqual(practice.map(q=>q.answer),right);
 const v=(await a.http()).rally;
 assert.deepEqual([v.now,v.server,v.scene,v.phase,v.last,v.cardCount],[start,100,'coffee','lobby',null,0]);
 assert.deepEqual(v.counts,{diao:0,sun:0});
 const side=order(v,'side',{team:'diao'}),picked=await a.http(side);
 assert.deepEqual(picked.receipt,{...side,turn:null,choice:null,correct:null,at:start});
 assert.equal(picked.rally.until,start+120000);assert.equal(picked.rally.canStart,false);
 no(()=>a.act('start'),'START');b.side('sun');c.side('diao');
 assert.deepEqual(a.read().counts,{diao:2,sun:1});
 assert.equal(d.read().canStart,false);no(()=>d.act('start'),'START');
 const leave=order(c.read(),'leave'),begin=order(a.read(),'start'),{rally:g,receipt}=await a.http(begin);
 assert.equal(receipt.game,g.game);assert.equal(receipt.team,'diao');assert.equal(g.turn,0);
 assert.equal(g.until,start+20000);assert.deepEqual(g.rounds,[]);assert.equal(g.question.answer,undefined);
 assert.deepEqual((await a.http(begin)).receipt,receipt);
 assert.equal(d.read().team,null);no(()=>d.answer(1),'LOCKED');
 no(()=>c.send(leave),'LOCKED');no(()=>d.get({practice:true}),'LOCKED');
 x.actors.delete(c.account);
 for(const [i,n] of right.entries()){
  const p=i===2?b:a,other=p===a?b:a,old=choose(other.read(),n),q=choose(p.read(),n);
  x.tick(1234);
  const r=await p.http(q);
  assert.equal(r.receipt.correct,true);assert.equal(r.rally.phase,'reveal');assert.equal(r.rally.until,x.now()+4000);
  assert.deepEqual(r.rally.rounds[i],{turn:i,...practice[i],choice:n,first:i===2?'sun':'diao'});
  assert.equal(other.read().rounds[i].choice,null);
  no(()=>other.send(old),'TURN');
  const replay=p.send(q);assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,r.receipt);
  x.tick(3999);assert.equal(a.read().phase,'reveal');assert.equal(a.read().cardCount,0);
  x.tick(1);
 }
 const last=a.read().last;
 assert.equal(last.game,g.game);assert.equal(last.endsAt,x.now());assert.equal(last.winner,'diao');
 assert.deepEqual(last.score,{diao:4,sun:1});assert.equal(last.rounds.length,5);
 assert.equal(a.read().phase,'lobby');assert.equal(a.read().team,null);assert.equal(a.read().cardCount,1);
 assert.equal(b.read().cardCount,0);assert.equal(d.read().last,null);
 assert.deepEqual([a,b,c,d].map(p=>p.profile()),profile);
 c.enter(3);assert.equal(c.read().cardCount,1);assert.equal(c.read().last.server,100);
 assert.ok(c.read().last.rounds.every(r=>r.choice===null));
 const cards=(await c.http(null,200,'?cards=1&page=1')).cards;
 assert.deepEqual(cards,{account:c.account,total:1,page:1,pages:1,rows:[{game:g.game,server:100,startedAt:start,endsAt:x.now(),
  team:'diao',score:{diao:4,sun:1}}]});
 const publicText=JSON.stringify([a.read(),g,last]);
 for(const p of [b,c,d])assert.ok(!publicText.includes(JSON.stringify(p.account))&&!publicText.includes(p.profile().name));
 c.enter();
 assert.deepEqual(x.store.getCoffeeQuiz(a.account,a.ctx),before);assert.deepEqual(x.notices,[]);
});

test('美人计 · 错答锁本人，异步先到的正确项独占一分，到点拒绝、平局和跨过多题均无卡',async t=>{
 const x=setup(t),a=x.player('小圆'),b=x.player('小蓝'),c=x.player('小风');
 a.side('sun');b.side('diao');c.side('sun');const v=a.act('start').rally;
 const wrong=choose(v,0),r=a.send(wrong);
 assert.equal(r.receipt.correct,false);assert.equal(r.rally.choice,0);assert.deepEqual(r.rally.rounds,[]);
 assert.equal(b.read().choice,null);no(()=>a.answer(1),'USED');
 const q=choose(b.read(),1),other=choose(c.read(),1);
 let first;
 await c.http(other,409,'',()=>{first=b.send(q);});
 assert.equal(first.receipt.correct,true);assert.deepEqual(c.read().score,{diao:1,sun:0});
 assert.equal(c.send(check(other)).receipt,null);
 assert.equal(a.read().rounds[0].choice,0);
 x.tick(4000);const next=a.answer(0);
 assert.deepEqual(next.rally.score,{diao:1,sun:1});
 x.tick(4000);
 const late=choose(a.read(),right[2]);
 x.tick(20000);no(()=>a.send(late),'TURN');
 assert.equal(a.read().rounds[2].first,null);
 x.tick(4000+2*24000);
 const done=a.read();
 assert.equal(done.phase,'lobby');assert.equal(done.cardCount,0);
 assert.equal(done.last.winner,null);assert.equal(done.last.rounds.length,5);
 assert.deepEqual(done.last.rounds.map(q=>q.first),['diao','sun',null,null,null]);
 assert.deepEqual(b.get({cards:true,page:1}).cards,{account:b.account,total:0,page:1,pages:1,rows:[]});
 assert.deepEqual(a.send(check(wrong)).receipt,r.receipt);
});

test('美人计 · 个人两分钟换边与退场，按开局时同站实到人数锁队，重登须重新选边',t=>{
 const x=setup(t),a=x.player('白云'),b=x.player('小燕'),c=x.player('明月',2);
 const initial=a.side('diao');
 x.tick(60000);b.side('sun');c.side('sun');
 assert.equal(a.read().canStart,true);assert.equal(c.read().canStart,false);
 no(()=>a.side('diao'),'SIDE');assert.equal(a.read().until,initial.rally.until);
 const old=order(a.read(),'start');
 b.enter(100,'coffee2');assert.equal(a.read().canStart,false);
 no(()=>a.send(old),'START');no(()=>b.read(),'ROOM');
 b.enter();assert.equal(a.read().canStart,true);
 x.tick(59999);assert.equal(b.read().counts.diao,1);
 x.tick(1);assert.equal(a.read().team,null);assert.equal(b.read().team,'sun');
 assert.equal(a.send(check(initial.receipt)).replayed,true);assert.equal(a.read().team,null);
 no(()=>a.send(old),'STALE');
 const again=a.side('diao');assert.equal(again.rally.canStart,true);
 b.relog();assert.equal(b.read().team,null);no(()=>a.act('start'),'START');
 b.side('sun');
 const pre=order(a.read(),'leave');a.side('sun');
 assert.equal(a.read().canStart,false);no(()=>a.send(pre),'STALE');
 const leave=a.act('leave');assert.equal(leave.receipt.team,null);assert.equal(leave.rally.team,null);
 assert.equal(leave.rally.until,null);no(()=>a.act('leave'),'SIDE');
 a.side('diao');c.enter(100);assert.equal(c.read().team,null);
 c.side('sun');x.actors.delete(c.account);
 const g=b.act('start').rally;
 assert.deepEqual(g.counts,{diao:1,sun:1});c.enter(100);assert.equal(c.read().team,null);
 x.tick(120000);assert.equal(a.read().last.winner,null);assert.equal(a.read().team,null);
 assert.equal(c.read().last,null);
});

test('美人计 · 同时两站不串局，选手跨站只能旁观，跨会话同站续答和原单核对分开',async t=>{
 const x=setup(t),a=x.player('晨星'),b=x.player('晴月'),c=x.player('晓荷',3),d=x.player('晚露',3);
 a.side('sun');b.side('diao');
 const g=a.act('start').rally,early=choose(g,1);
 a.enter(3);assert.equal(a.read().otherServer,100);no(()=>a.send(early),'ROOM');
 no(()=>a.side('diao'),'LOCKED');no(()=>a.get({practice:true}),'LOCKED');
 c.side('diao');d.side('sun');const second=c.act('start').rally;
 assert.notEqual(g.game,second.game);assert.equal(a.read().game,second.game);
 assert.equal(a.read().otherServer,100);no(()=>a.answer(1),'LOCKED');
 a.relog();no(()=>a.send(early),'STALE');
 const first=choose(a.read(),1),r=await a.http(first);assert.equal(r.receipt.correct,true);
 assert.deepEqual(c.read().score,{diao:0,sun:0});const local=c.answer(1);
 assert.equal(local.receipt.team,'diao');assert.equal(b.read().score.sun,1);
 a.enter(3);x.pause(true);
 assert.deepEqual(a.send(check(first)).receipt,r.receipt);
 assert.equal(a.send(first).rally.server,3);
 assert.equal(c.send(check(first)).receipt,null);
 x.pause(false);
 x.tick(100000);
 assert.equal(a.read().otherServer,null);assert.equal(a.read().last.server,100);
 assert.equal(c.read().last.server,3);assert.equal(a.read().cardCount,1);assert.equal(c.read().cardCount,1);
 assert.equal(a.side('sun').rally.team,'sun');
});

test('美人计 HTTP · 严格限定请求字段、提交中换号、换站、暂停和旧单，未成单只查不补',async t=>{
 const x=setup(t),a=x.player('山桃'),b=x.player('青梅');
 const q=order(a.read(),'side',{team:'sun'});
 for(const patch of [{owner:1234567},{scene:'coffee2'},{server:121},{team:'shang'},{game:randomUUID()},{confirmed:1},
  {ticket:1},{requestId:'bad'},{turn:1},{action:'leave'},{correct:true},{gift:1},{action:'toString'}])
  no(()=>a.send({...q,...patch}),'FORM');
 for(const suffix of ['?cards=1','?practice=2','?cards=1&page=0','?practice=1&practice=1','?practice=1&page=1','?cards=1&page=1&owner='+b.account])
  await a.http(null,400,suffix);
 await a.http(q,400,'?practice=1');await a.http(q,401,'',()=>a.relog());
 assert.equal(a.send(check(q)).receipt,null);no(()=>a.send(q),'STALE');
 const fresh=order(a.read(),'side',{team:'sun'});
 x.pause(true);await a.http(fresh,503);x.pause(false);assert.equal(a.read().team,null);
 const receipt=(await a.http(fresh)).receipt;
 assert.equal((await a.http(fresh)).replayed,true);
 no(()=>a.send({...fresh,team:'diao'}),'CONFLICT');
 no(()=>a.send({...check(fresh),requestId:fresh.requestId.replaceAll('-','')}),'CONFLICT');
 no(()=>a.send({...check(fresh),team:'sun'}),'FORM');
 no(()=>b.send(fresh),'ROOM');
 for(const key of [{server:6},{scene:'coffee2'},{owner:'home'},{teamId:1},{online:false},{authenticated:false}]){
  const live=x.actors.get(a.account);
  x.actors.set(a.account,{...live,...key});no(()=>a.send(check(fresh)),'ROOM');
  x.actors.set(a.account,live);
 }
 assert.deepEqual(a.send(check(fresh)).receipt,receipt);
 b.side('diao');const start=a.act('start');
 const answer=choose(start.rally,1);
 for(const patch of [{game:null},{turn:5},{choice:3},{choice:'1'},{other:1},{correct:true},{team:'sun'}])
  no(()=>a.send({...answer,...patch}),'FORM');
 await a.http(answer,409,'',()=>x.tick(20000));
 assert.equal(a.send(check(answer)).receipt,null);assert.deepEqual(a.read().score,{diao:0,sun:0});
});

test('美人计 · 多局卡片按本人完赛倒序分页，旧单核查不影响新局',t=>{
 const x=setup(t),a=x.player('寒霜'),b=x.player('小溪'),games=[];
 let first;
 for(let i=0;i<5;i++){
  a.side('sun');b.side('diao');const q=order(a.read(),'start');
  const g=a.send(q).rally;games.unshift(g.game);first??=q;
  assert.equal(a.send(first).rally.game,g.game);assert.equal(a.send(first).receipt.game,games.at(-1));
  a.answer(right[0]);x.tick(100000);
 }
 const page=n=>a.get({cards:true,page:n}).cards;
 assert.equal(page(1).pages,2);assert.equal(page(1).total,5);
 assert.deepEqual(page(1).rows.concat(page(2).rows).map(r=>r.game),games);
 assert.deepEqual(page(50),page(2));assert.equal(b.read().cardCount,0);
 assert.equal(a.read().last.game,games[0]);assert.equal(a.send(first).rally.phase,'lobby');
});

test('美人计 · 房间与答案同单回滚，断线后重建不丢首答，练习、揭晓和胜方卡片全程只读',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);');
 const a='7120301',b='7120302',sessions=new Map();
 const profile=account=>({account,scene:'coffee',server:1});
 for(const id of [a,b]){
  sessions.set(id,{sessionId:randomUUID()});
  db.prepare('INSERT INTO users VALUES(?,?)').run(id,JSON.stringify(profile(id)));
 }
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}
 }
 let time=start;
 const open=()=>createCoffeeRally({db,transaction,now:()=>time,requireProfile:profile,
  getLiveActor:(id,ctx)=>sessions.get(id)?.sessionId===ctx.sessionId?profile(id):null});
 let cafe=open();
 const view=(id,opt)=>cafe.getCoffeeRally(id,sessions.get(id),opt);
 const send=(id,b)=>cafe.coffeeRallyAction(id,b,sessions.get(id));
 const changes=()=>db.prepare('SELECT total_changes() AS n').get().n;
 const fault=()=>db.exec("CREATE TRIGGER stop BEFORE INSERT ON coffee_rally_orders BEGIN SELECT RAISE(ABORT,'test failure'); END");
 const resume=()=>db.exec('DROP TRIGGER stop');
 const n=changes();view(a,{practice:true});view(b);assert.equal(changes(),n);
 send(a,order(view(a).rally,'side',{team:'sun'}));send(b,order(view(b).rally,'side',{team:'diao'}));
 const begin=order(view(a).rally,'start');
 fault();assert.throws(()=>send(a,begin),/test failure/);resume();
 assert.equal(view(a).rally.canStart,true);assert.equal(send(a,check(begin)).receipt,null);
 const live=send(a,begin).rally,q=choose(live,1);
 time+=5123;
 fault();assert.throws(()=>send(a,q),/test failure/);resume();
 assert.deepEqual(view(a).rally,{...live,now:time});assert.equal(send(a,check(q)).receipt,null);
 const original=send(a,q).receipt;
 const common=JSON.parse(db.prepare('SELECT firsts FROM coffee_rally_games').get().firsts);
 assert.deepEqual(common,[{turn:0,team:'sun',at:time}]);
 sessions.set(a,{sessionId:randomUUID()});cafe=open();
 const settled=changes();
 assert.deepEqual(send(a,q).receipt,original);assert.deepEqual(send(a,check(q)).receipt,original);
 assert.deepEqual(view(a).rally.score,{diao:0,sun:1});
 time+=99999;assert.equal(view(a).rally.phase,'reveal');
 time++;assert.equal(view(a).rally.last.endsAt,time);assert.equal(view(a).rally.cardCount,1);
 assert.equal(view(a,{cards:true,page:1}).cards.total,1);
 assert.equal(view(b).rally.cardCount,0);assert.equal(changes(),settled);
});
