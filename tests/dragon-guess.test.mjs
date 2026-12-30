import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {createLiveGifts} from '../server/live-gifts.mjs';
import {createYardStore} from '../server/yard-store.mjs';
import {yardDay} from '../server/home-growth.mjs';

const base=Date.parse('2012-11-14T15:00:00+08:00');
const last=c=>c.log.at(-1);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function game(t,start=base){
  let serial=7512406,time=start,paused=false;
  const accounts=new Map(),now=()=>time,advance=ms=>time+=ms;
  const scope=c=>({scene:c.scene,server:c.server,owner:c.owner});
  const store=createStore({filename:':memory:',accountNumber:()=>String(++serial),now,
    isDeploymentDraining:()=>paused,getLiveActor(account,ctx){
      const c=accounts.get(account);
      return c?.room&&!c.removed&&!c.stale&&(!ctx||c.sessionId===ctx.sessionId)?{...scope(c),teamId:c.teamId}:null;
    }});
  t.after(()=>store.close());
  function move(c,scene,server=1){
    const owner=scene==='home'?c.account:'';
    Object.assign(c,{scene,server,owner,room:[server,scene,owner||'public'].join(':')});
    store.savePosition(c.account,{scene,server,visitOwner:''});
  }
  function rally(c,action){
    const {rally:{ticket}}=store.getRally(c.account,c);
    return store.rallyAction(c.account,{action,ticket,requestId:randomUUID()},c);
  }
  function member(name,side){
    const {account}=store.createUser({name,passwordHash:'scrypt$test-dragon-guess'});
    const c={name,account,sessionId:store.createSession(account).sessionId,log:[],teamId:null};
    accounts.set(account,c);
    move(c,'1');rally(c,side);
    move(c,side+'Tent');rally(c,'claim');
    move(c,'square');
    return c;
  }
  const a=member('小石','dragon'),b=member('小云','dragon'),other=member('小虎','tiger');
  const gifts=createLiveGifts({store,accounts,scope,now,allowed:c=>!c.limited,visitAllowed:c=>!c.revoked,
    busy:c=>!!c.busy,send:(c,v)=>c.log.push(structuredClone(v)),updateProfile:()=>assert.fail('猜拳不应写入资料')});
  function send(c,op,body,phase='error'){
    const n=c.log.length;
    gifts.receive(c,{type:'gift-pair',op,...body});
    assert.equal(c.log.length,n+1,op);
    const v=last(c);
    assert.equal(v.phase,phase,v.message);
    return v;
  }
  const ask=()=>send(a,'dragon',{target:b.account},'invite');
  const play=(offer=ask())=>send(b,'accept',{id:offer.id},'play');
  const pick=(c,id,hand,phase)=>send(c,'dragonPick',{id,hand},phase);
  const wear=(c,hat)=>store.updateProfile(c.account,{outfit:{hat}});
  const before=()=>[a,b].map(c=>store.getRally(c.account,c));
  return {a,b,other,store,accounts,gifts,now,advance,pause:x=>paused=x,send,ask,play,pick,before,wear,move,rally};
}

test('神龙争霸 · 车站入队、帐篷领帽后同场暗选，九种组合只向双方揭拳，不写物资或奖励',t=>{
  const {a,b,other,now,advance,move,rally,ask,play,pick,gifts,before}=game(t);
  move(a,'snowMount');rally(a,'gather');move(a,'square');
  const snapshots=before();
  assert.equal(snapshots[0].rally.carry,true);
  const beats={paper:'rock',rock:'scissors',scissors:'paper'};
  let first=a,previous;
  for(const left of Object.keys(beats))for(const right of Object.keys(beats)){
    const inv=ask();
    assert.match(inv.id,uuid);assert.notEqual(inv.id,previous);previous=inv.id;
    const common=c=>({type:'gift-pair',game:'dragon',id:inv.id,account:c.account,scene:'square',server:1,owner:'',
      role:c===a?'host':'guest',name:c===a?b.name:a.name});
    for(const c of [a,b])assert.deepEqual(last(c),{...common(c),phase:'invite',serverTime:now(),expiresAt:now()+20000});
    advance(12);
    const p=play(inv),end=now()+30000;
    for(const c of [a,b])assert.deepEqual(last(c),{...common(c),phase:'play',serverTime:now(),expiresAt:end});
    const peer=first===a?b:a,old=peer.log.length,hand=c=>c===a?left:right;
    const ack=pick(first,p.id,hand(first),'locked');
    assert.deepEqual(ack,{...common(first),phase:'locked',serverTime:now(),expiresAt:end,hand:hand(first)});
    assert.equal(peer.log.length,old);assert.ok(gifts.busy(a)&&gifts.busy(b));
    pick(peer,p.id,hand(peer),'done');
    for(const c of [a,b]){
      const myHand=hand(c),peerHand=hand(c===a?b:a);
      const outcome=myHand===peerHand?'draw':beats[myHand]===peerHand?'won':'lost';
      const {message,...done}=last(c);
      assert.ok(message);
      assert.deepEqual(done,{...common(c),phase:'done',hand:myHand,peerHand,outcome});
      assert.equal(gifts.busy(c),false);
    }
    first=peer;
  }
  assert.deepEqual(other.log,[]);assert.deepEqual(before(),snapshots);
  move(a,'dragonTent');assert.equal(rally(a,'deliver').rally.delivered,1);
});

test('神龙争霸 · 首拳不可改选，不收额外字段，平局后重邀换局号，旧包不能揭拳或取消新局',t=>{
  const {a,b,other,send,ask,play,pick,gifts,advance,now}=game(t);
  const offer=ask(),{id}=offer;
  send(a,'accept',{id});send(a,'decline',{id});send(b,'accept',{id,hand:'paper'});
  pick(b,id,'rock');send(other,'accept',{id});pick(other,id,'rock');
  assert.equal(a.log[0].phase,'invite');
  const {expiresAt}=play(offer);
  send(b,'accept',{id});send(b,'decline',{id});
  for(const hand of [null,0,'Rock','__proto__',['rock'],{},'rock '])pick(b,id,hand);
  send(a,'dragonPick',{id,hand:'scissors',role:'guest'});
  send(a,'dragonPick',{id,hand:'paper',outcome:'won'});
  pick(a,randomUUID(),'rock');
  const n=a.log.length;
  pick(b,id,'rock','locked');advance(300);
  assert.equal(pick(b,id,'paper').id,id);
  const again=pick(b,id,'rock','locked');
  assert.equal(again.hand,'rock');assert.equal(again.serverTime,now());assert.equal(again.expiresAt,expiresAt);
  assert.equal(a.log.length,n);
  assert.equal(pick(a,id,'rock','done').outcome,'draw');
  assert.ok(!gifts.busy(a)&&!gifts.busy(b));
  const guestCount=b.log.length;
  assert.equal(pick(a,id,'rock').id,id);assert.equal(b.log.length,guestCount);
  const next=ask();assert.notEqual(next.id,id);
  send(b,'accept',{id});send(a,'cancel',{id});
  pick(b,next.id,'rock');
  play(next);pick(b,next.id,'scissors','locked');
  assert.equal(pick(a,id,'rock').id,id);
  assert.equal(pick(a,next.id,'paper','done').outcome,'lost');
});

function ended(c,id){
  const v=last(c);
  assert.deepEqual([v.id,v.game,v.phase],[id,'dragon','end']);
  assert.ok(!('hand' in v||'peerHand' in v||'reward' in v||'outcome' in v));
}

test('神龙争霸 · 邀请限同场双人，两边互屏蔽、生效帽子、站台与实际会话逐次核对',t=>{
  const {a,b,other,send,move,wear,store,ask,play,gifts,pick,pause}=game(t);
  const deny=()=>{
    const n=b.log.length;
    const v=send(a,'dragon',{target:b.account});
    assert.equal(v.game,'dragon');assert.equal(v.id,undefined);
    assert.equal(n,b.log.length);assert.ok(!gifts.busy(a)&&!gifts.busy(b));
  };
  for(const target of [other.account,a.account,Number(b.account),'','0000000000'])send(a,'dragon',{target});
  send(a,'dragon',{target:b.account,hat:'10074'});
  for(const c of [a,b]){
    wear(c,'default');deny();wear(c,'10074');
    for(const key of ['busy','revoked','stale']){c[key]=true;deny();c[key]=false;}
  }
  move(b,'square',2);deny();move(b,'1');deny();move(b,'square');
  store.savePosition(b.account,{server:2});deny();move(b,'square');
  pause(true);deny();pause(false);
  for(const [x,y] of [[a,b],[b,a]]){
    const {id}=play();
    pick(a,id,'paper','locked');
    store.blockFriend(x.account,y.account);
    pick(b,id,'rock','end');ended(a,id);ended(b,id);
    deny();store.unblockFriend(x.account,y.account);
  }
  const {id}=ask();wear(b,'default');
  send(b,'accept',{id},'end');ended(a,id);
  wear(b,'10074');const next=play();
  pick(b,next.id,'scissors','locked');
  wear(a,'default');gifts.changed(a);
  ended(b,next.id);ended(a,next.id);
  assert.equal(last(other),undefined);
});

test('神龙争霸 · 拒绝冷却、主动取消、断线、换号重连、离场与忙碌都释放双人位置',t=>{
  const {a,b,send,now,advance,ask,play,gifts,pick,accounts,move}=game(t);
  let {id}=ask();
  send(b,'decline',{id},'end');ended(a,id);
  advance(59999);send(a,'dragon',{target:b.account});advance(1);
  id=ask().id;
  send(a,'cancel',{id},'end');ended(b,id);
  for(const peer of [a,b]){
    id=play().id;
    pick(a,id,'rock','locked');
    send(peer,'cancel',{id},'end');ended(a,id);ended(b,id);
    assert.ok(!gifts.busy(a)&&!gifts.busy(b));
  }
  for(const key of ['busy','revoked','stale','removed']){
    id=play().id;pick(b,id,'paper','locked');
    b[key]=true;advance(3000);gifts.tick(now());
    ended(a,id);assert.ok(!gifts.busy(a)&&!gifts.busy(b));
    b[key]=false;
  }
  id=play().id;gifts.leave(b);ended(a,id);
  id=play().id;move(b,'square',2);gifts.changed(b);ended(a,id);move(b,'square');
  id=play().id;
  const old=b.sessionId;b.sessionId=randomUUID();gifts.changed(b);ended(a,id);
  b.sessionId=old;
  id=play().id;
  const replacement={...b,log:[]};accounts.set(b.account,replacement);
  gifts.changed(a);ended(a,id);
  assert.deepEqual(replacement.log,[]);
  assert.ok(!gifts.busy(a)&&!gifts.busy(b));
});

test('神龙争霸 · 邀请与出拳均按服务器右开区间，未轮询时的迟包也不揭拳',t=>{
  const {a,b,now,advance,ask,play,pick,send,gifts}=game(t);
  const expired=ask();advance(20000);
  send(b,'accept',{id:expired.id},'end');ended(a,expired.id);
  const offer=ask();advance(19999);
  const first=play(offer);
  assert.equal(first.expiresAt,now()+30000);
  pick(a,first.id,'paper','locked');advance(29999);
  pick(b,first.id,'rock','done');
  const second=play();
  pick(a,second.id,'paper','locked');advance(30000);
  pick(b,second.id,'rock','end');ended(a,second.id);ended(b,second.id);
  const third=play();
  advance(30000);gifts.tick(now());ended(a,third.id);ended(b,third.id);
  const fourth=ask();
  advance(20000);gifts.tick(now());ended(a,fourth.id);ended(b,fourth.id);
});

test('神龙争霸 · 北京跨日暗选作废，下一天可以手动重新邀请',t=>{
  const {a,b,play,pick,advance,gifts}=game(t,Date.parse('2012-11-14T23:59:58+08:00'));
  const {id}=play();
  pick(a,id,'paper','locked');advance(2000);
  pick(b,id,'scissors','end');ended(a,id);assert.ok(!gifts.busy(a));
  const next=play();assert.notEqual(next.id,id);
  pick(b,next.id,'paper','locked');pick(a,next.id,'scissors','done');
});

test('神龙争霸 · 同一人不能串进送礼、足球或新年互动，结束后分享使者仍可正常交换',t=>{
  const {a,b,send,play,pick,move,store,wear,now}=game(t);
  const state=c=>store.getYard(c.account,c.account).yard.garden.self;
  const old=[state(a),state(b)];
  const {id}=play();
  send(a,'invite',{target:b.account});
  send(a,'football',{target:b.account,hat:'10315',peerHat:'10316'});
  send(b,'spring',{target:a.account,game:'10360',hat:'10360'});
  send(a,'footballStep',{id,turn:0,slot:2});
  send(b,'springStep',{id,turn:0,slot:1});
  pick(a,id,'rock','locked');pick(b,id,'paper','done');
  assert.deepEqual([state(a),state(b)],old);
  for(const c of [a,b]){
    move(c,'home');
    store.yardAction(c.account,{owner:c.account,day:yardDay(now()),action:'claimShare'},c);
    wear(c,'share');move(c,'square');
  }
  const inv=send(a,'invite',{target:b.account},'invite');
  assert.equal(inv.game,undefined);
  send(a,'dragon',{target:b.account});
  pick(b,inv.id,'rock');
  send(b,'accept',{id:inv.id},'done');
  send(b,'accept',{id:inv.id});send(a,'invite',{target:b.account});
  for(const c of [a,b]){
    const g=state(c);
    assert.deepEqual([g.seeds,g.presents,g.giftsLeft],[1,1,9]);
  }
});

test('神龙争霸 · 10074 帽行兼容旧数字，排除龙族之帽、缺行、失配访客和错误场地，核对不落库',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);
    CREATE TABLE community_home_visits(id INTEGER PRIMARY KEY,owner TEXT,visitor TEXT);
    CREATE TABLE friendships(account_low TEXT,account_high TEXT);
    CREATE TABLE social_blocks(actor TEXT,target TEXT);`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const a={account:'7512407',sessionId:'first'},b={account:'7512408',sessionId:'second'};
  const profiles=new Map([a,b].map(({account},i)=>[account,{account,name:i?'乙':'甲',scene:'square',server:1,visitOwner:'',
    outfit:{hat:'10074'},inventory:{caps:[[i?10074:'10074','幼龙帽',0,'Infinity']]}}]));
  const room={scene:'square',server:1,owner:'',teamId:null};
  const {liveGift}=createYardStore({db,now:()=>base,one,run,transaction:fn=>fn(),
    requireProfile:key=>profiles.get(key),getLiveActor:()=>room,persist:()=>assert.fail('猜拳不应保存角色')});
  const changes=()=>one('SELECT total_changes() AS n').n;
  const prior=changes();
  const read=(settle=false,greetingId=null,expiresAt=base+1)=>liveGift(a,b,yardDay(base),settle,greetingId,{game:'dragon',expiresAt});
  assert.deepEqual(read(),['甲','乙']);
  assert.equal(read(true),null);assert.equal(read(false,randomUUID()),null);assert.equal(read(false,null,base),null);
  const p=profiles.get(b.account),caps=p.inventory.caps;
  for(const invalid of [null,[],[null],[['10225','龙族之帽·幼龙']],[['010074']]]){
    p.inventory.caps=invalid;
    assert.equal(read(),null);
  }
  p.inventory.caps=[...caps,['10225','龙族之帽·幼龙']];p.outfit.hat='10225';
  assert.equal(read(),null);p.outfit.hat='10074';
  function enter(scene,owner='',teamId=null){
    Object.assign(room,{scene,owner,teamId});
    for(const u of profiles.values())Object.assign(u,{scene,visitOwner:owner,visitTeamId:teamId});
  }
  for(const scene of ['dada','story1act1','divingroom']){enter(scene);assert.equal(read(),null);}
  enter('home',a.account);assert.deepEqual(read(),['甲','乙']);
  p.visitOwner=b.account;assert.equal(read(),null);
  enter('tang',a.account,7);assert.deepEqual(read(),['甲','乙']);
  p.visitTeamId=8;assert.equal(read(),null);
  enter('square');p.visitOwner=a.account;assert.equal(read(),null);
  assert.equal(changes(),prior);
});
