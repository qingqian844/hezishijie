import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createOasisStore,OASIS_PRICES,OASIS_RULES} from '../server/oasis-store.mjs';

const reset=Date.UTC(2026,8,19),day=86400000;
const no=(fn,err)=>assert.throws(fn,{code:'OASIS_FIND_'+err});
const order=({account:owner,scene,server,day,ticket,rows},i=0)=>({
 action:'pickup',owner,scene,server,day,id:rows[i].id,ticket,confirmed:true,requestId:randomUUID()
});
const check=({requestId})=>({action:'check',requestId});
const sell=items=>({action:'sell',items,requestId:randomUUID()});
function game(t,start=reset-60000){
 let time=start,serial=7831041,drain=false;
 const actors=new Map(),notices=[],now=()=>time;
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>drain,
  getLiveActor(a,c){
   const live=actors.get(a);
   if(!live||c?.sessionId&&c.sessionId!==live.sessionId)return null;
   const {feet,oasisVisit,...room}=live;
   return {...room,...(c?.feet&&{feet}),...(c?.oasis&&{oasisVisit})};
  }});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onProfile:p=>notices.push(p)});
 function player(name){
  const {account}=store.createUser({name,passwordHash:'scrypt$in-memory-oasis'});
  const ctx=store.createSession(account);
  const live=()=>actors.get(account),profile=()=>store.getProfile(account);
  function enter(scene='oasis',server=1){
   const p=store.savePosition(account,{scene,server,visitOwner:''});
   actors.set(account,{account,sessionId:ctx.sessionId,server,scene,oasisVisit:randomUUID(),feet:{x:p.x+25,y:p.y+65}});
  }
  function move({x,y}){
   store.savePosition(account,{x:x-25,y:y-65});
   live().feet={x,y};
  }
  function login(){store.deleteSession('box_session='+ctx.token);Object.assign(ctx,store.createSession(account));enter();}
  enter();
  const read=()=>store.getOasisFinds(account,ctx).finds;
  const send=b=>store.oasisFindAction(account,b,ctx);
  const old=()=>store.getOasis(account,ctx),act=b=>store.oasisAction(account,b,ctx);
  async function http(body=null,status=200,suffix='',between){
   const raw=Buffer.from(JSON.stringify(body||{}));
   async function* parts(){yield raw.subarray(0,1);between?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(parts()),{method:body?'POST':'GET',url:'/api/oasis/finds'+(body?'/action':'')+suffix,
    socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
     'content-type':'application/json','content-length':String(raw.length)}});
   let code,result;
   await api(req,{writeHead(n){code=n;},end(v){result=JSON.parse(v);this.writableEnded=true;}});
   assert.equal(code,status,result?.message);return result;
  }
  return {account,ctx,live,enter,move,login,profile,read,send,old,act,http};
 }
 return {store,actors,notices,player,now,tick:n=>time+=n,pause:b=>drain=b};
}

test('绿洲 · 本人七个点可连续拾取，无需着装，不共享地面进度，不记入好友院子清扫',t=>{
 const x=game(t),a=x.player('小沙'),b=x.player('星光');
 const sweep=()=>x.store.getYardStories(a.account,a.ctx).stories.sweep;
 a.enter('square');
 for(const action of ['enroll','agree']){
  const {ticket,step}=sweep();
  x.store.yardStoriesAction(a.account,{task:'sweep',action,ticket,step,confirmed:true,requestId:randomUUID()},a.ctx);
 }
 a.enter();
 const v=a.read(),other=b.read(),before=a.profile();
 assert.equal(a.old().wearing,false);assert.equal(v.radius,48);
 assert.equal(v.resetAt,reset);assert.equal(v.day,reset/day-1);
 assert.equal(v.rows.length,7);assert.equal(new Set(v.rows.map(r=>r.x+','+r.y)).size,7);
 assert.deepEqual(v.rows.map(({id,name,price})=>({id,name,price})),OASIS_PRICES.slice(0,7));
 assert.ok(v.rows.every(r=>!r.held&&r.picked===null&&r.price===12));
 assert.equal(sweep().progress,0);
 for(const [i,row] of v.rows.entries()){
  a.move(row);
  const q=order(v,i),res=a.send(q);
  assert.equal(res.replayed,false);
  assert.deepEqual(res.receipt,{...q,at:x.now(),name:row.name,quantity:1,before:0,after:1});
  assert.equal(res.finds.ticket,v.ticket);
  assert.equal(res.finds.rows[i].held,1);
  assert.deepEqual(res.finds.rows[i].picked,res.receipt);
  assert.equal(res.finds.rows.filter(r=>r.picked).length,i+1);
  assert.equal(res.profile.coins,before.coins);
  assert.deepEqual(res.profile.inventory.items.at(-1),[row.name,row.id,3]);
  no(()=>a.send(order(v,i)),'TAKEN');
 }
 assert.deepEqual(a.profile().inventory.items,[...before.inventory.items,...v.rows.map(r=>[r.name,r.id,3])]);
 assert.deepEqual(b.read(),other);
 b.move(v.rows[0]);assert.equal(b.send(order(other)).receipt.after,1);
 assert.equal(sweep().progress,0);assert.equal(sweep().step,2);
 a.enter('volcano');
 const stock=a.old().stock.slice(0,7);assert.ok(stock.every(r=>r.count===1&&r.price===12));
 const sale=sell(stock.map(({id,count})=>({id,count})));
 assert.deepEqual(a.act(sale).sale,{count:7,coins:84});
 assert.equal(a.act(sale).replayed,true);assert.equal(a.profile().coins,before.coins+84);
 assert.deepEqual(a.profile().inventory.items,before.inventory.items);
 a.enter();assert.ok(a.read().rows.every(r=>r.held===0&&r.picked));
});

test('绿洲 HTTP · 只捡一件即可回收，原单跨日查账不复发，08:00 整点刷新，不重复通知背包',async t=>{
 const x=game(t,reset-1),a=x.player('晨曦');
 const v=(await a.http()).finds,row=v.rows[0],q=order(v);
 a.move(row);
 const before=a.profile(),unused=await a.http(check(q));
 assert.equal(unused.receipt,null);assert.equal(unused.replayed,false);assert.deepEqual(unused.profile,before);
 const [first,retry]=await Promise.all([a.http(q),a.http(q)]);
 assert.equal(first.replayed,false);assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,first.receipt);
 assert.deepEqual(x.notices,[first.profile]);assert.equal(first.profile.revision,before.revision+1);
 a.enter('volcano');assert.deepEqual(a.act(sell([{id:row.id,count:1}])).sale,{count:1,coins:12});
 no(()=>a.send(check(q)),'ROOM');a.enter('oasis',2);a.move(row);
 const second=a.read();assert.equal(second.rows[0].held,0);assert.deepEqual(second.rows[0].picked,first.receipt);
 no(()=>a.send(order(second)),'TAKEN');
 const unclaimed=order(second,1);
 x.tick(1);assert.equal(a.read().day,v.day+1);assert.equal(a.read().resetAt,reset+day);
 assert.ok(a.read().rows.every(r=>!r.picked));no(()=>a.send(unclaimed),'STALE');
 const sold=a.profile();
 for(const body of [q,check(q)]){
  const reply=await a.http(body);
  assert.equal(reply.replayed,true);assert.deepEqual(reply.receipt,first.receipt);
  assert.deepEqual(reply.profile,sold);assert.equal(reply.finds.rows[0].picked,null);
 }
 assert.equal(x.notices.length,1);
 const fresh=await a.http(order(a.read()));assert.equal(fresh.receipt.before,0);assert.equal(fresh.receipt.at,reset);
 assert.equal(x.notices.length,2);
});

test('绿洲 · 距离单看任一位置都不够，精确边界可捡；离场、重连、跨站、换号和非法输入不可代领',async t=>{
 const x=game(t),a=x.player('流沙'),b=x.player('甘泉');
 const v=a.read(),row=v.rows[0],q=order(v);
 for(const changes of [{owner:7831041},{id:12045},{id:'12126'},{day:'8'},{scene:'volcano'},{server:121},
  {quantity:2},{price:12},{ticket:1},{requestId:'x'},{x:row.x},{confirmed:false},{action:'sell'}])
  no(()=>a.send({...q,...changes}),'FORM');
 no(()=>a.send({...check(q),id:'12045'}),'FORM');
 await a.http(null,400,'?owner='+b.account);await a.http(q,400,'?confirmed=1');
 no(()=>b.send(q),'ROOM');no(()=>b.send({...q,owner:b.account}),'STALE');
 const far={x:row.x+49,y:row.y};
 a.move(far);a.live().feet=row;no(()=>a.send(q),'FAR');
 a.move(row);a.live().feet=far;no(()=>a.send(q),'FAR');
 a.move(row);
 for(const patch of [{scene:'6'},{server:2},{teamId:1},{owner:a.account},{online:false},{authenticated:false},{oasisVisit:null}]){
  const live=a.live();x.actors.set(a.account,{...live,...patch});
  no(()=>a.send(q),'ROOM');x.actors.set(a.account,live);
 }
 a.enter('6');no(()=>a.read(),'ROOM');a.enter();a.move(row);no(()=>a.send(q),'STALE');
 const old=order(a.read());a.enter('oasis',2);no(()=>a.send(old),'ROOM');
 a.enter();const pending=order(a.read());await a.http(pending,401,'',a.login);
 no(()=>a.send(pending),'STALE');
 assert.equal(a.send(check(pending)).receipt,null);
 a.move({x:row.x+48,y:row.y});const fresh=order(a.read());
 x.pause(true);await a.http(fresh,503);x.pause(false);
 const r=a.send(fresh);assert.equal(r.receipt.after,1);
 no(()=>a.send({...fresh,id:'12046'}),'CONFLICT');
 no(()=>a.send(check({requestId:fresh.requestId.replaceAll('-','')})),'CONFLICT');
 a.login();a.move(far);x.pause(true);
 assert.deepEqual(a.send(check(fresh)).receipt,r.receipt);
 assert.equal(a.send(fresh).replayed,true);assert.equal(a.profile().inventory.items.length,1);
});

test('绿洲 · 旧六坑、算术、回天石及三个北京时间边界保持原样，拾取不加命中、不消耗次数',t=>{
 const x=game(t,Date.UTC(2026,8,18,9)-1),a=x.player('仙人掌');
 a.enter('6');x.store.claimGift(a.account,'guard');
 x.store.updateProfile(a.account,{outfit:{hat:'guard'}});a.enter();
 const window=()=>[a.old().wind.open,a.old().wind.saga,a.old().wind.stoneLeft];
 assert.deepEqual(window(),[false,false,3]);x.tick(1);assert.deepEqual(window(),[true,false,3]);
 x.tick(3600000);assert.deepEqual(window(),[true,true,3]);
 a.act({action:'start',requestId:randomUUID()});a.act({action:'startWind',requestId:randomUUID()});
 const v=a.read();a.move(v.rows[0]);const {wind,round}=a.old();
 assert.equal(wind.round.official,true);
 const first=a.send(order(v));assert.deepEqual(a.old().wind,wind);assert.deepEqual(a.old().round,round);
 const calculate={'+':(a,b)=>a+b,'−':(a,b)=>a-b,'×':(a,b)=>a*b,'÷':(a,b)=>a/b};
 for(let i=0;i<wind.monster;i++){
  const r=a.old().wind.round,[left,op,right]=r.expression.split(' ');
  a.act({action:'windAnswer',roundId:r.id,step:r.step,answer:calculate[op](Number(left),Number(right))});
 }
 assert.equal(a.old().wind.round.result.stone,'received');assert.equal(a.old().wind.stoneLeft,2);
 assert.equal(a.profile().inventory.items.filter(r=>String(r[1])==='12126').length,1);
 assert.deepEqual(a.read().rows[0].picked,first.receipt);
 const {delayMs,hits,prizes}=OASIS_RULES;
 for(let i=0;i<hits;i++){
  const {id,step,cell}=a.old().round;
  x.tick(delayMs);a.act({action:'hit',roundId:id,step,cell});
 }
 const awards=a.old().round.result.awards;
 assert.equal(awards.length,prizes);assert.equal(a.read().rows.filter(r=>r.picked).length,1);
 assert.equal(a.read().rows.reduce((n,r)=>n+r.held,0),1+prizes);
 x.tick(3600000-hits*delayMs);assert.deepEqual(window(),[false,false,2]);
 a.move(v.rows[1]);a.send(order(v,1));
 assert.deepEqual(a.old().round.result.awards,awards);assert.equal(a.old().wind.stoneLeft,2);
});

test('绿洲 · 旧行与堆叠区别计数，最后一格可入，满包不占机会，失败整单回滚，重建后核原单只读',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);');
 const account='7367051',ctx={sessionId:randomUUID()},time=reset+100;let visit=randomUUID();
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const state=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
 const persist=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);
 const items=Array(9999).fill(['其他','na']);
 items[0]=['旧铝罐',12045];items[1]=['铝罐','12045',3];items[2]=['堆叠','12045',3,8];
 run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({account,scene:'oasis',server:1,x:0,y:0,coins:100,
  inventory:{items,caps:[]},outfit:{hat:'default'}}));
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const getLiveActor=()=>{
  const {scene,server,x,y}=state();return {scene,server,feet:{x:x+25,y:y+65},oasisVisit:visit};
 };
 const open=()=>createOasisStore({db,one,run,transaction,now:()=>time,requireProfile:state,persist,getLiveActor});
 let shop=open();
 const view=()=>shop.getOasisFinds(account,ctx).finds;
 const send=b=>shop.oasisFindAction(account,b,ctx);
 const move=row=>persist({...state(),scene:'oasis',x:row.x-25,y:row.y-65});
 const v=view(),q={...order(v),requestId:randomUUID().replaceAll('-','')};
 assert.equal(v.rows[0].held,2);assert.equal(v.full,false);
 move(v.rows[0]);
 db.exec("CREATE TRIGGER stop BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'test rollback'); END");
 assert.throws(()=>send(q),/test rollback/);db.exec('DROP TRIGGER stop');
 assert.equal(send(check(q)).receipt,null);assert.equal(view().rows[0].picked,null);
 assert.equal(state().inventory.items.length,9999);
 const r=send(q);assert.deepEqual([r.receipt.before,r.receipt.after],[2,3]);
 assert.equal(r.finds.full,true);assert.equal(r.profile.inventory.items.length,10000);
 move(v.rows[1]);const spare=order(v,1);no(()=>send(spare),'FULL');assert.equal(send(check(spare)).receipt,null);
 shop=open();
 const changes=()=>one('SELECT total_changes() AS n').n,total=changes();
 assert.deepEqual(view().rows[0].picked,r.receipt);assert.deepEqual(send(q).receipt,r.receipt);
 assert.deepEqual(send(check(q)).receipt,r.receipt);assert.equal(total,changes());
 persist({...state(),scene:'volcano'});
 assert.equal(shop.getOasis(account,ctx).stock[0].count,3);
 const sale=shop.oasisAction(account,sell([{id:'12045',count:3}]),ctx);
 assert.deepEqual(sale.sale,{coins:36,count:3});assert.deepEqual(sale.profile.inventory.items[0],items[2]);
 visit=randomUUID();move(v.rows[1]);no(()=>send(spare),'STALE');
 assert.equal(send(order(view(),1)).receipt.quantity,1);
});
