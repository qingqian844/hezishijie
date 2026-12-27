import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createGarageNeighbors} from '../server/garage-neighbors.mjs';
import {GARAGE_TASKS,GARAGE_TIRE,garageXpForLevel} from '../server/garage-catalog.mjs';

const changed={code:'GARAGE_SIGN_CHANGED'},room={code:'GARAGE_NEIGHBORS_ROOM'};
const keys=(v,names)=>assert.deepEqual(Object.keys(v).sort(),names.split(' ').sort());
function game(t){
  let number=7531100,time=Date.UTC(2026,5,11,2);
  const live=new Map(),now=()=>time,events=[];
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++number),
    getLiveActor:(a,{sessionId})=>live.get(a)?.sessionId===sessionId?live.get(a):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false,onProfile:p=>events.push(p)});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$garage-board-test'});
    const ctx=store.createSession(account);
    function enter(server=1,owner=account,scene='garage'){
      store.savePosition(account,{scene,server,visitOwner:owner,visitTeamId:null});
      live.set(account,{scene,server,owner,teamId:null,sessionId:ctx.sessionId});
    }
    enter();
    const read=()=>store.getGarageNeighbors(account,ctx);
    const send=body=>store.garageNeighborAction(account,body,ctx);
    const post=(sign=read().own.sign)=>send({action:'post',sign});
    const card=(peer,sign=read().own.sign)=>send({action:'card',sign,peer});
    // Drive the API in memory, including a body split across a session change.
    async function http(body,status=200,suffix='',during){
      const bytes=Buffer.from(JSON.stringify(body??{}));
      async function* parts(){yield bytes.subarray(0,1);during?.();yield bytes.subarray(1);}
      const req=Readable.from(parts());
      Object.assign(req,{method:body?'POST':'GET',url:'/api/garage/neighbors'+suffix,
        socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
          cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(bytes.length)}});
      let code,result;
      await api(req,{writeHead(n){code=n;},end(raw){result=JSON.parse(raw);this.writableEnded=true;}});
      assert.equal(code,status,result?.message);return result;
    }
    return {account,ctx,read,send,post,card,http,enter};
  }
  return {store,player,live,events,now,tick(ms){time+=ms;}};
}

test('车库好友 · 双方主动挂牌，名单隐藏盒号，点名片才复核，不改变好友、车库或访问权',async t=>{
  const {store,player,events,now}=game(t),a=player('葵花'),b=player('雪球');
  const snapshot=()=>[a,b].map(p=>[store.getProfile(p.account),store.getGarage(p.account).garage,store.getFriends(p.account)]);
  const before=snapshot();
  const start=await a.http();keys(start,'serverTime own neighbors');keys(start.own,'sign level until');
  assert.equal(start.own.until,0);assert.deepEqual(start.neighbors,[]);
  const sign=start.own.sign,posted=await a.http({action:'post',sign});
  assert.equal(posted.own.until,now()+300000);assert.equal(posted.own.sign,sign);
  assert.deepEqual(posted.neighbors,[]);assert.deepEqual(b.read().neighbors,[]);
  const buddy=b.post();assert.equal(buddy.neighbors[0].name,'葵花');
  const peer=buddy.own.sign;
  assert.throws(()=>a.card(peer,sign),changed); // sign not offered to A yet
  const board=await a.http();
  assert.deepEqual(board.neighbors,[{sign:peer,name:'雪球',level:1,until:buddy.own.until}]);
  const result=await a.http({action:'card',sign,peer});keys(result,'serverTime own card');
  assert.deepEqual(result.card,{account:b.account,sign:peer});
  assert.throws(()=>store.getGarage(a.account,b.account),{code:'VISIT_FORBIDDEN'});
  assert.deepEqual(snapshot(),before);assert.deepEqual(events,[]);
  const request=store.requestFriend(a.account,b.account).request;
  assert.throws(()=>store.getGarage(a.account,b.account),{code:'VISIT_FORBIDDEN'});
  store.respondFriend(b.account,request.id,'accept');
  assert.throws(()=>a.card(peer,sign),changed);
  assert.deepEqual(b.read().neighbors,[]);assert.deepEqual(a.read().neighbors,[]);
  assert.equal(store.getGarage(a.account,b.account).readOnly,true);
});

test('车库好友 · 双向屏蔽，撤牌换号，重复请求不延长，五分钟边界，两边旧名片均失效',t=>{
  const {store,player,tick}=game(t),a=player('晴空'),b=player('清泉');
  const {sign,until}=a.post().own;let peer=b.post().own.sign;
  a.read();
  for(const [x,y] of [[a,b],[b,a]]){
    store.blockFriend(x.account,y.account);
    assert.throws(()=>a.card(peer,sign),changed);assert.throws(()=>b.card(sign,peer),changed);
    assert.deepEqual(a.read().neighbors,[]);assert.deepEqual(b.read().neighbors,[]);
    store.unblockFriend(x.account,y.account);a.read();b.read();
  }
  tick(20000);assert.equal(a.post(sign).own.until,until);
  const off=b.send({action:'remove',sign:peer});assert.equal(off.own.until,0);assert.notEqual(off.own.sign,peer);
  assert.throws(()=>a.card(peer,sign),changed);assert.throws(()=>b.post(peer),changed);
  const next=b.post().own;assert.notEqual(next.sign,peer);assert.throws(()=>a.card(peer,sign),changed);
  peer=next.sign;tick(279999);assert.equal(a.read().neighbors[0].sign,peer);
  assert.equal(a.card(peer,sign).card.account,b.account);
  tick(1);assert.throws(()=>b.card(sign,peer),changed);assert.throws(()=>a.card(peer,sign),changed);
  assert.equal(a.read().own.until,0);assert.throws(()=>a.post(sign),changed);
  assert.deepEqual(b.read().neighbors,[]);
});

test('车库好友 · 禁止作客、跨站、队伍及未同步房间，断线或同站重新入场必须主动再挂牌',t=>{
  const {store,player,live}=game(t),a=player('风车'),b=player('蓝天');
  const sign=a.post().own.sign;
  b.enter(2);assert.deepEqual(b.post().neighbors,[]);assert.deepEqual(a.read().neighbors,[]);
  b.enter();assert.equal(b.read().own.until,0);
  b.enter(1,a.account);assert.throws(b.read,room);
  b.enter();const peer=b.post().own.sign;a.read();
  for(const change of [{scene:'farm'},{teamId:9},{owner:a.account},{server:2},{sessionId:'old'}]){
    const p=live.get(b.account);live.set(b.account,{...p,...change});
    assert.throws(b.read,room);assert.throws(()=>a.card(peer,sign),changed);live.set(b.account,p);
  }
  // No listing request during the trip. Returning still invalidates the old sign.
  b.enter(1,b.account,'farm');b.enter();
  assert.throws(()=>a.card(peer,sign),changed);assert.equal(b.read().own.until,0);
  const again=b.post().own.sign;a.read();
  store.garageNeighborLeft(b.account,b.ctx.sessionId);
  assert.throws(()=>b.post(again),changed);assert.throws(()=>a.card(again,sign),changed);
  const old=b.post().own.sign,prior=b.ctx.sessionId;
  Object.assign(b.ctx,store.createSession(b.account));b.enter();
  assert.equal(b.read().own.until,0);assert.throws(()=>b.post(old),changed);
  b.post();store.garageNeighborLeft(b.account,prior);
  assert.ok(b.read().own.until>0);
  live.delete(a.account);assert.throws(a.read,room);assert.deepEqual(b.read().neighbors,[]);
});

test('车库好友 · 拒绝越权字段、查询参数和读请求体期间注销的原会话',async t=>{
  const {player,store}=game(t),a=player('泉水');
  const sign=a.read().own.sign;
  for(const bad of [{action:'post',sign,level:1},{action:'post',sign,server:1},{action:'card',sign,peer:'7531101'},
    {action:'remove',sign,peer:sign},{action:'card',sign},{action:'peek',sign},{action:'post',sign:'x'}]){
    assert.equal((await a.http(bad,400)).code,'GARAGE_SIGN_FIELDS');
  }
  assert.equal((await a.http(null,400,'?server=1')).code,'UNKNOWN_FIELD');
  assert.equal((await a.http({action:'post',sign},400,'?peer=me')).code,'UNKNOWN_FIELD');
  const result=await a.http({action:'post',sign},401,'',()=>store.deleteSession('box_session='+a.ctx.token));
  assert.equal(result.code,'AUTH_REQUIRED');assert.equal(a.read().own.until,0);
});

test('车库好友 · 按车库等级接近选六人，沿用首任务等级，未展示的木牌不能换名片',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT); CREATE TABLE garage_state(account TEXT PRIMARY KEY,data TEXT); CREATE TABLE friendships(account_low TEXT,account_high TEXT)');
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  let time=1000,n=7543000;
  const deps={one,now:()=>time,blocked:()=>false,getLiveActor:account=>({owner:account,scene:'garage',server:1})};
  const board=createGarageNeighbors(deps),ctx={sessionId:'test'};
  function join(level,first=false){
    const account=String(++n),xp=garageXpForLevel(level);time++;
    db.prepare('INSERT INTO users VALUES (?,?)').run(account,JSON.stringify({name:'木牌'+n,scene:'garage',visitOwner:account,server:1}));
    db.prepare('INSERT INTO garage_state VALUES (?,?)').run(account,JSON.stringify({xp,tasks:{claims:first?[{taskId:GARAGE_TASKS[0].id}]:[]}}));
    const {sign}=board.getGarageNeighbors(account,ctx).own;
    const {own}=board.garageNeighborAction(account,{action:'post',sign},ctx);
    return {account,sign,own};
  }
  const a=join(5),far=join(50),first=join(1,true);
  assert.equal(first.own.level,GARAGE_TIRE.level);
  const peers=[3,6,7,4,5,5].map(level=>join(level));
  const changes=()=>one('SELECT total_changes() n').n,before=changes();
  const list=board.getGarageNeighbors(a.account,ctx).neighbors;
  assert.deepEqual(list.map(p=>p.level),[5,5,4,6,7,3]);
  assert.equal(list[0].sign,peers.at(-1).sign);
  assert.throws(()=>board.garageNeighborAction(a.account,{action:'card',sign:a.sign,peer:far.sign},ctx),changed);
  assert.equal(createGarageNeighbors(deps).getGarageNeighbors(a.account,ctx).own.until,0);
  assert.equal(changes(),before);
});
