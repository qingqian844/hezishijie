import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpiritPairs} from '../server/spirit-pairs.mjs';

function match({writeFails=false}={}){
  let time=1234,serial=0,blocked=false,locked=false,visits=true,limited=false;
  const accounts=new Map(),profiles=new Map(),sessions=new Map(),rooms=new Map([['park',new Set()]]);
  const [a,b,c]=['1000001','1000002','1000003'].map((account,i)=>{
    const pet={id:['dropBaby','numbMonkey','seedBaby'][i],instanceId:'creature-'+i,level:i+5,evolution:i===1?1:0,
      location:'bag',hp:100,mp:30,stats:{maxHp:100,maxMp:30,attack:38,defense:10,speed:15+i},
      skills:[{id:'element',name:'技能'+i,mp:12}],notes:'not public'};
    const user={account,cookie:'key-'+i,sessionId:'session-'+i,room:'park',server:1,scene:'2',ws:{readyState:1},out:[]};
    sessions.set(user.cookie,{account,sessionId:user.sessionId});
    profiles.set(account,{account,name:'玩家'+i,coins:138,server:1,scene:'2',spirit:pet.id,spiritInstance:pet.instanceId,inventory:{spirits:[pet]}});
    accounts.set(account,user);rooms.get(user.room).add(user);return user;
  });
  const payouts=[],updates=[];
  const store={settleSpiritDuel(account,instanceId,pairId){
    if(writeFails)throw Error('storage unavailable');
    payouts.push({account,instanceId,pairId});
    const profile=profiles.get(account),row=profile.inventory.spirits[0];
    row.xp=(row.xp||0)+50;
    return {profile,reward:{xp:50,fromLevel:row.level,level:row.level}};
  },getProfile:key=>profiles.get(key),readSessionValidity:key=>sessions.get(key),
    spiritAvailable:()=>!locked,isSocialBlocked:()=>blocked};
  const api=createSpiritPairs({store,rooms,accounts,updateProfile:p=>{updates.push(p.account);api.changed(b);},scope:c=>({scene:c.scene,server:c.server,owner:''}),
    send:(c,data)=>c.out.push(structuredClone(data)),allowed:()=>!limited,visitAllowed:()=>visits,now:()=>time,uuid:()=>String(++serial)});
  const prof=c=>profiles.get(c.account),last=c=>c.out.at(-1);
  function send(c,op,extra={}){api.receive(c,{type:'spirit-pair',op,id:'1',...extra});return last(c);}
  function request(mode='duel',extra={},sender=a){
    api.receive(sender,{type:'spirit-pair',op:'invite',mode,senderInstance:prof(sender).spiritInstance,target:b.account,
      targetInstance:prof(b).spiritInstance,...extra});
    return last(sender);
  }
  return {api,a,b,c,payouts,updates,profiles,accounts,rooms,sessions,prof,send,last,request,tick:ms=>{time+=ms;api.tick();},
    lock:()=>locked=true,block:()=>blocked=true,revoke:()=>visits=false,limit:()=>limited=true};
}

test('consent, exact instances, actor and turn are mandatory; only the victor gets 50 XP, HP and MP stay unchanged',()=>{
  const {a,b,c,send,request,profiles,last,payouts,updates}=match(),before=structuredClone(profiles);
  for(const extra of [{target:a.account},{targetInstance:'other'},{senderInstance:'stale'},{account:c.account},{winner:0}]){
    assert.equal(request('duel',extra).phase,'error');
  }
  assert.equal(b.out.length,0);
  assert.equal(request().phase,'request');assert.equal(last(b).self,1);assert.equal(last(b).fighters[1].name,'酷酷猴');
  assert.equal(request('meet',{},c).phase,'error');
  assert.equal(send(a,'accept').phase,'error');
  assert.equal(send(b,'accept',{id:'stale'}).phase,'error');
  assert.equal(send(c,'accept').phase,'error');
  assert.equal(send(b,'play',{turn:1,move:'attack'}).phase,'error');
  const duel=send(b,'accept');
  assert.equal(duel.phase,'play');assert.equal(duel.actor,1);
  assert.equal(send(b,'accept').phase,'error');
  assert.equal(send(a,'play',{move:'attack',turn:1}).phase,'error');
  assert.equal(send(b,'play',{move:'heal',turn:1}).phase,'error');
  assert.equal(send(b,'play',{move:'attack',turn:1,hp:0}).phase,'error');
  const first=send(b,'play',{move:'element',turn:1});
  assert.equal(first.fighters[0].hp,48);assert.equal(first.fighters[1].mp,18);assert.equal(first.actor,0);
  assert.equal(send(b,'play',{move:'element',turn:1}).phase,'error');
  assert.equal(send(a,'play',{move:'heal',turn:2}).fighters[0].hp,78);
  send(b,'play',{move:'element',turn:3});send(a,'play',{move:'attack',turn:4});
  assert.equal(send(b,'play',{move:'element',turn:5}).phase,'error');
  const end=send(b,'play',{move:'attack',turn:5});
  assert.equal(end.phase,'finished');assert.equal(end.winner,1);assert.equal(last(a).winner,1);
  assert.equal(end.fighters[0].hp,0);assert.equal(end.log.length,3);
  assert.equal(send(a,'play',{move:'heal',turn:6}).phase,'error');
  assert.ok(c.out.every(x=>x.phase==='error'));
  assert.doesNotMatch(JSON.stringify([...a.out,...b.out]),/not public|session-|coins|creature-|inventory/);
  assert.deepEqual(end.reward,{xp:50,fromLevel:6,level:6});
  assert.equal(last(a).reward,undefined);
  assert.deepEqual(payouts,[{account:b.account,instanceId:'creature-1',pairId:'1'}]);
  assert.deepEqual(updates,[b.account]);
  before.get(b.account).inventory.spirits[0].xp=50;
  assert.deepEqual(profiles,before);
});

test('greetings stay secret until both players have chosen and can only be locked once',()=>{
  const {a,b,send,request,last,profiles}=match(),before=structuredClone(profiles);
  request('meet');send(b,'accept');
  assert.equal(send(a,'play',{move:'attack',turn:1}).phase,'error');
  const first=send(a,'play',{move:'clap',turn:1});
  assert.equal(first.choice,'clap');assert.equal(last(b).choice,null);assert.equal(last(b).choices,undefined);
  assert.doesNotMatch(JSON.stringify(last(b)),/clap/);
  assert.equal(send(a,'play',{move:'hug',turn:1}).phase,'error');
  const end=send(b,'play',{move:'spin',turn:1});
  assert.equal(end.phase,'finished');assert.deepEqual(end.choices,['clap','spin']);
  assert.deepEqual(last(a).choices,end.choices);assert.deepEqual(profiles,before);
});

test('declines cool down the sender; expired requests, timed out choices and abandoned turns release both seats',()=>{
  const {a,b,send,request,tick,last,limit}=match();
  request();assert.equal(send(b,'cancel').phase,'cancelled');const n=b.out.length;
  assert.equal(request().phase,'error');assert.equal(b.out.length,n);
  tick(60000);const wait=request();assert.equal(wait.phase,'request');
  tick(20000);assert.equal(last(a).phase,'cancelled');assert.equal(last(b).phase,'cancelled');
  const again=request('meet');assert.equal(send(b,'accept',{id:again.id}).phase,'play');
  tick(15000);assert.equal(last(a).phase,'cancelled');
  const duel=request();send(b,'accept',{id:duel.id});tick(30000);assert.equal(last(a).phase,'cancelled');
  limit();assert.equal(request().phase,'error');
});

test('thirty non-lethal turns yield a draw rather than an open-ended lock',()=>{
  const {a,b,prof,send,request,last,payouts}=match();
  for(const c of [a,b])prof(c).inventory.spirits[0].stats.attack=1;
  request();send(b,'accept');
  for(let turn=1;turn<=30;turn++)send(turn%2?b:a,'play',{move:'attack',turn});
  assert.equal(last(a).phase,'finished');assert.equal(last(b).winner,null);assert.deepEqual(payouts,[]);
  assert.equal(request().phase,'request');
});

for(const [name,change]of Object.entries({
  leave:f=>f.api.leave(f.b),
  disconnect:f=>f.b.ws.readyState=3,
  revoked:f=>f.sessions.delete(f.b.cookie),
  takeover:f=>f.accounts.set(f.b.account,{...f.b}),
  training:f=>f.lock(),block:f=>f.block(),visit:f=>f.revoke(),
  room:f=>f.b.room='other',station:f=>f.prof(f.b).server=2,
  unfollow:f=>f.prof(f.b).spiritInstance=null,
  swapped:f=>{const p=f.prof(f.b);p.spiritInstance=p.inventory.spirits[0].instanceId='new';},
  inventory:f=>f.prof(f.b).inventory.spirits[0].location='storage',
  injured:f=>f.prof(f.b).inventory.spirits[0].hp=1
})){
  test('invalid peer ends the match without advancing: '+name,()=>{
    const f=match();f.request();f.send(f.b,'accept');change(f);f.api.changed(f.b);f.tick(5001);
    assert.equal(f.last(f.a).phase,'cancelled');assert.equal(f.last(f.a).fighters,undefined);
    assert.equal(f.send(f.a,'play',{move:'attack',turn:1}).phase,'error');
  });
}

test('切磋落库失败不向任何一方宣布胜利或奖励，双方可重新邀请',()=>{
  const {a,b,prof,send,request,last,payouts,updates}=match({writeFails:true});
  prof(a).inventory.spirits[0].hp=1;
  request();send(b,'accept');
  assert.equal(send(b,'play',{move:'attack',turn:1,reward:50}).phase,'error');
  send(b,'play',{move:'attack',turn:1});
  for(const c of [a,b]){
    assert.equal(last(c).phase,'cancelled');assert.match(last(c).message,/未能结算/);
    assert.equal(last(c).reward,undefined);assert.equal(last(c).winner,undefined);
  }
  assert.deepEqual(payouts,[]);assert.deepEqual(updates,[]);
  assert.equal(request().phase,'request');
});
