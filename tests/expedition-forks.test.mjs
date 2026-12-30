import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createStore} from '../server/store.mjs';
import {expeditionTarget} from '../server/expedition-catalog.mjs';
import {createExpeditionForks} from '../server/expedition-forks.mjs';

const requestId=()=>randomUUID().replaceAll('-','');
const opposite=s=>s==='left'?'right':'left';
const denied=(fn,code)=>assert.throws(fn,{code});
const blank={left:null,right:null,chest:null};

function world(t){
 let time=Date.parse('2013-07-04T02:00:00Z'),serial=7823000,paused=false;
 const actors=new Map();
 const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++serial),
  getLiveActor:a=>actors.get(a),isDeploymentDraining:()=>paused});
 t.after(()=>store.close());
 function player(name='山风'){
  const {account}=store.createUser({name,passwordHash:'scrypt$expedition-check-only'});
  const ctx=store.createSession(account);
  const profile=()=>store.getProfile(account),read=()=>store.getKunta(account,ctx).kunta;
  const visit=(scene,server=1)=>{
   store.savePosition(account,{scene,server,visitOwner:''});
   actors.set(account,{account,scene,server,sessionId:ctx.sessionId});
  };
  const send=(body,context=ctx)=>store.kuntaAction(account,body,context);
  visit('midao');
  store.yinweiMissionAction(account,{action:'guard',missionId:1},ctx);
  send({action:'enroll',expectedRevision:0,requestId:requestId()});
  visit('jurassicForest');
  const start=(areaId=8,depth=1)=>send({action:'startExpedition',areaId,depth,gate:1,requestId:requestId(),expectedRevision:read().revision}).kunta.expedition;
  function win(areaId=8,depth=1){
   let b=start(areaId,depth),last;
   while(b.status==='active'){
    assert.ok(b.turn<60);time+=401;
    last={action:'expeditionTurn',expeditionId:b.id,move:b.turn===4?'focus':'attack',turn:b.turn,requestId:requestId()};
    b=send(last).kunta.expedition;
   }
   assert.equal(b.status,'won');return last;
  }
  function body(side='left',areaId=8,action='exploreFork'){
   const {scene,server}=profile();
   return {action,side,areaId,scene,server,expectedRevision:read().revision,requestId:requestId(),confirmed:true};
  }
  const open=(side,id)=>body(side,id,'openForkChest');
  function explore(id=8,side='left'){
   const a=send(body(side,id)).fork,b=send(body(opposite(side),id)).fork;
   assert.deepEqual([a.kind,b.kind].sort(),['chest','trail']);
   return a.kind==='chest'?a.side:b.side;
  }
  return {account,ctx,read,profile,send,visit,start,win,body,open,explore};
 }
 return {store,actors,player,now:()=>time,tick:ms=>time+=ms,pause:value=>paused=value};
}

test('岔路 · 只有普通指定路线的真实首胜能开，左右可折返，另点才开箱，不越过旧六站',t=>{
 const {player,store}=world(t),a=player();
 assert.deepEqual(a.read().forks,{});
 denied(()=>a.send(a.body()),'EXPEDITION_FORK_LOCKED');
 const abandoned=a.start();
 a.send({action:'leaveExpedition',expeditionId:abandoned.id,requestId:requestId()});
 assert.deepEqual(a.read().forks,{});
 const victory=a.win(),prior=a.read(),wallet=a.profile();
 assert.deepEqual(prior.forks,{8:blank});
 assert.equal(store.getPublicKunta(a.account).forks,undefined);
 assert.equal(a.send(victory).replayed,true);
 denied(()=>a.send(a.open('left')),'EXPEDITION_FORK_CHEST');
 const left=a.body(),stale=a.body('right'),first=a.send(left);
 assert.equal(first.growth,null);assert.equal(first.replayed,false);
 assert.equal(first.kunta.revision,prior.revision+1);
 assert.equal(first.fork.requestId,left.requestId);assert.equal(first.fork.side,'left');
 assert.deepEqual(first.kunta.forks[8],{left:first.fork,right:null,chest:null});
 assert.deepEqual(a.send(left).fork,first.fork);
 denied(()=>a.send(stale),'KUNTA_REVISION');
 denied(()=>a.send({...left,side:'right'}),'KUNTA_REQUEST_CONFLICT');
 denied(()=>a.send(a.body('left')),'EXPEDITION_FORK_VISITED');
 const second=a.send(a.body('right')),both=a.read().forks[8];
 assert.deepEqual(both,{left:first.fork,right:second.fork,chest:null});
 assert.deepEqual([both.left.kind,both.right.kind].sort(),['chest','trail']);
 assert.deepEqual(a.profile(),wallet);
 const side=first.fork.kind==='chest'?'left':'right';
 denied(()=>a.send(a.open(opposite(side))),'EXPEDITION_FORK_CHEST');
 const open=a.open(side),result=a.send(open),r=result.fork;
 assert.equal(result.replayed,false);assert.equal(result.growth,null);
 assert.ok([0,1].includes(r.coins));assert.equal(r.before,wallet.coins);assert.equal(r.after,wallet.coins+r.coins);
 assert.equal(r.side,side);assert.equal(r.requestId,open.requestId);
 assert.equal(result.profile.coins,r.after);assert.deepEqual(result.profile,a.profile());
 assert.equal(result.kunta.dojo.coins,wallet.coins+r.coins);
 assert.deepEqual(result.profile.inventory,wallet.inventory);
 assert.deepEqual(result.kunta.forks[8].chest,r);
 const after=a.read();
 assert.deepEqual(after,{...prior,dojo:{...prior.dojo,coins:r.after},revision:prior.revision+3,combat:{...prior.combat,kuntaRevision:prior.revision+3},forks:{8:{...both,chest:r}}});
 assert.equal(a.send(open).replayed,true);
 denied(()=>a.send(a.open(side)),'EXPEDITION_FORK_OPENED');
 denied(()=>a.start(8,3),'EXPEDITION_LOCKED');
 a.win(8,2);
 assert.deepEqual(a.read().forks,after.forks);assert.equal(Object.keys(a.read().explored).length,2);
 assert.equal(store.getPublicKunta(a.account).forks,undefined);
});

test('岔路 · 不取途中箱也可走原路，三图各自记账，旧单跨周换站回查且不更改现有余额',t=>{
 const {player,store,tick}=world(t),a=player(),b=player('松果');
 a.win();a.win(8,2);a.win(14,1);
 assert.deepEqual(a.read().forks,{8:blank,14:blank});
 assert.deepEqual(b.read().forks,{});
 const side=a.explore(14,'right'),order=a.open(side,14);
 const first=a.send(order);
 assert.equal(first.fork.areaId,14);assert.equal(first.fork.side,side);
 assert.deepEqual(first.kunta.forks[8],blank);
 denied(()=>b.send({...order,expectedRevision:b.read().revision}),'EXPEDITION_FORK_LOCKED');
 const forest=a.explore(8);
 a.send(a.open(forest));
 const after=a.read().forks;
 assert.equal(after[8].chest.areaId,8);
 assert.deepEqual(after[14].chest,first.fork);
 tick(8*86400000);a.visit('1',3);
 const current=store.bank(a.account,'deposit',1);
 const replay=a.send(order);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.fork,first.fork);
 assert.deepEqual(replay.profile,current);assert.deepEqual(replay.kunta.forks,after);
 assert.deepEqual(a.profile(),current);
 a.visit('jurassicForest',3);
 denied(()=>a.send(a.open(side,14)),'EXPEDITION_FORK_OPENED');
 assert.deepEqual(a.read().forks,after);
 assert.deepEqual(b.read().forks,{});
});

test('岔路 · 发条星球查验太空头盔，换帽后不可开箱，重穿后可以继续',t=>{
 const {store,player}=world(t),a=player(),wear=hat=>store.updateProfile(a.account,{outfit:{hat}});
 a.visit('6');store.claimGift(a.account,'guard',a.ctx);
 a.visit('mall');store.claimGift(a.account,'space',a.ctx);
 wear('space');a.visit('blackHole');a.win(9);
 assert.deepEqual(a.read().forks,{9:blank});
 wear('guard');
 denied(()=>a.send(a.body('left',9)),'EXPEDITION_GEAR');
 wear('space');const side=a.explore(9),open=a.open(side,9);
 wear('guard');
 denied(()=>a.send(open),'EXPEDITION_GEAR');
 assert.equal(a.read().forks[9].chest,null);
 wear('space');
 const result=a.send(open);
 assert.equal(result.fork.scene,'blackHole');
 assert.equal(result.kunta.forks[9].chest.requestId,open.requestId);
 wear('guard');assert.equal(a.send(open).replayed,true);
});

test('岔路 · 发起和开箱都要在场，不接伪造字段、错误版本、路过副本或战斗中的动作',t=>{
 const {actors,player,pause}=world(t),a=player();
 a.win();
 const cmd=a.body();
 for(const override of [{areaId:'8'},{areaId:1},{areaId:2302},{areaId:9},{scene:'1'},{confirmed:false},
  {server:0},{side:'chest'},{side:'toString'}])
  denied(()=>a.send({...cmd,...override}),'EXPEDITION_FORK_FIELDS');
 denied(()=>a.send({...cmd,coins:1}),'KUNTA_FIELDS');
 denied(()=>a.send({...cmd,kind:'chest'}),'KUNTA_FIELDS');
 const gone=b=>{
  const live=actors.get(a.account);
  actors.delete(a.account);
  denied(()=>a.send(b),'EXPEDITION_PRESENCE');
  for(const change of [{server:2},{account:'1234567'},{sessionId:'other'},{scene:'1'},{owner:a.account},{teamId:99}]){
   actors.set(a.account,{...live,...change});
   denied(()=>a.send(b),'EXPEDITION_PRESENCE');
  }
  actors.set(a.account,live);
  denied(()=>a.send(b,{}),'EXPEDITION_PRESENCE');
  pause(true);denied(()=>a.send(b),'DEPLOYMENT_DRAIN');pause(false);
 };
 gone(cmd);assert.deepEqual(a.read().forks[8],blank);
 const battle=a.start(8,2);
 denied(()=>a.send(a.body()),'KUNTA_BUSY');
 a.send({action:'leaveExpedition',expeditionId:battle.id,requestId:requestId()});
 denied(()=>a.send(cmd),'KUNTA_REVISION');
 const side=a.explore(),open=a.open(side);
 gone(open);
 a.visit('jurassicForest',2);denied(()=>a.send(open),'EXPEDITION_PRESENCE');
 assert.equal(a.read().forks[8].chest,null);
 const fresh=a.open(side),r=a.send(fresh);
 assert.equal(r.fork.server,2);assert.equal(a.send(fresh).replayed,true);
 denied(()=>a.send({...fresh,side:opposite(side)}),'KUNTA_REQUEST_CONFLICT');
});

test('岔路 · 老首胜凭证须同人同地对得上，失败不记账，满余额不开，空箱与到账都可重读',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE kunta_events(account TEXT,source_kind TEXT,source_id TEXT,created_at INTEGER,payload TEXT,PRIMARY KEY(account,source_kind,source_id))');
 const one=(sql,...args)=>db.prepare(sql).get(...args),all=(sql,...args)=>db.prepare(sql).all(...args);
 const event=(a,k,id,item,at)=>db.prepare('INSERT INTO kunta_events VALUES(?,?,?,?,?)').run(a,k,id,at,JSON.stringify(item)).changes>0;
 const target=expeditionTarget(8,1),at=Date.parse('2013-07-03T00:00:00+08:00');
 for(const value of [0,1]){
  const account='782333'+value,scene=target.scene,server=1,sessionId='offline-fixture-'+value;
  const p={account,server,scene,coins:1_000_000_000},live={...p,sessionId},draws=[1,value];
  const original={kind:'expedition',id:'expedition:past',areaId:8,scene,first:true,depth:1,outcome:'won',key:target.key,itemId:target.itemId};
  const s={revision:1,explored:{[target.key]:{receiptId:original.id,itemId:target.itemId,at}}};
  let paid=0,writes=0;
  const init=()=>createExpeditionForks({one,all,event,now:()=>at+3600000,
   getLiveActor:()=>live,write:()=>writes++,persist:()=>paid++,draw:n=>{
    assert.equal(n,2);assert.ok(draws.length);return draws.shift();
   }});
  const view=()=>init().view(account,s);
  const send=(action,side='left')=>init().act(p,s,{action,requestId:requestId(),side,areaId:8,scene,server},{sessionId}).fork;
  assert.deepEqual(view(),{});
  denied(()=>send('exploreFork'),'EXPEDITION_FORK_LOCKED');
  event(account,'expedition','past',{...original,first:false},at);
  assert.deepEqual(view(),{});
  for(const patch of [{areaId:14},{scene:'1'},{depth:2},{key:'sentry:8'},{outcome:'lost'},{itemId:null},{id:'expedition:other'},{}]){
   db.prepare('UPDATE kunta_events SET payload=? WHERE account=? AND source_id=?').run(JSON.stringify({...original,...patch}),account,'past');
   assert.deepEqual(view(),Object.keys(patch).length?{}:{8:blank});
  }
  const left=send('exploreFork');
  assert.equal(left.kind,'chest');
  denied(()=>send('openForkChest'),'EXPEDITION_FORK_FULL');
  assert.deepEqual(draws,[value]);assert.equal(writes,1);assert.equal(view()[8].chest,null);
  p.coins--;
  const opened=send('openForkChest');
  assert.equal(opened.coins,value);assert.equal(opened.before,999999999);assert.equal(opened.after,999999999+value);
  assert.equal(p.coins,opened.after);assert.equal(paid,value);
  const right=send('exploreFork','right');assert.equal(right.kind,'trail');
  assert.deepEqual(view(),{8:{left,right,chest:opened}});
  denied(()=>send('openForkChest'),'EXPEDITION_FORK_OPENED');
  assert.equal(writes,3);assert.equal(s.revision,4);assert.equal(paid,value);assert.deepEqual(draws,[]);
 }
});

test('岔路 · 原行动接口可查丢单，六站走完后仍能手动取箱，成就只计六次正式战果',async t=>{
 const {store,player,now}=world(t),a=player(),api=createApi({store,now,rateLimits:false});
 async function call(body,status=200){
  const data=body?Buffer.from(JSON.stringify(body)):null,host='local.invalid';
  const req=Object.assign(Readable.from(data?[data]:[]),{
   url:'/api/kunta'+(data?'/action':''),method:data?'POST':'GET',socket:{remoteAddress:'127.0.0.1'},
   headers:{host,origin:'http://'+host,cookie:'box_session='+a.ctx.token,
    ...(data?{'content-type':'application/json','content-length':data.length}:{})}});
  let code,result;
  await api(req,{writeHead(n){code=n;},end(s){result=JSON.parse(s);this.writableEnded=true;}});
  assert.equal(code,status,result.message);return result;
 }
 for(let d=1;d<=6;d++)a.win(8,d);
 const old=a.read(),medal=()=>store.getAchievements(a.account,a.ctx).achievements.groups.flatMap(g=>g.needs).find(m=>m.id==='trial-area-8');
 const achievement=medal();
 assert.equal(achievement.count,6);assert.equal(achievement.eligible,true);assert.equal(achievement.owned,false);
 assert.deepEqual((await call()).kunta.forks,{8:blank});
 assert.equal((await call({...a.body(),coins:1},400)).code,'KUNTA_FIELDS');
 const left=a.body();
 await call(left);
 const check=(await call()).kunta.forks[8];
 assert.equal(check.left.requestId,left.requestId);
 assert.equal((await call(left)).replayed,true);
 const side=check.left.kind==='chest'?'left':'right';
 if(side==='right')await call(a.body('right'));
 const open=a.open(side);
 await call(open);
 const saved=(await call()).kunta,receipt=saved.forks[8].chest;
 assert.equal(receipt.requestId,open.requestId);
 assert.equal(receipt.after,a.profile().coins);
 const replay=await call(open);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.fork,receipt);
 assert.equal(saved.dojo.coins,receipt.after);assert.equal(replay.kunta.dojo.coins,receipt.after);
 assert.deepEqual(replay.profile,a.profile());assert.deepEqual(saved.explored,old.explored);
 assert.deepEqual(medal(),achievement);assert.equal(saved.totalXp,old.totalXp);
 assert.equal(saved.dojo.energy,old.dojo.energy);assert.deepEqual(saved.bag,old.bag);assert.equal(saved.secretOrders,old.secretOrders);
});
