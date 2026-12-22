import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {attachRealtime} from '../server/realtime.mjs';

async function fixture(t){
  const store=createStore({filename:':memory:',getLiveActor:(a,c)=>realtime.getLiveActor(a,c)}),server=http.createServer(),sockets=[];
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const realtime=attachRealtime({server,store,sceneIds:['2','1','treeHouse'],origin});
  t.after(async()=>{
    for(const ws of sockets)ws.terminate();
    await realtime.close();await new Promise(r=>server.close(r));store.close();
  });
  async function connect(name,species,scene='2'){
    const {account}=store.createUser({name,passwordHash:'scrypt$in-memory-test-only'});
    const {egg}=store.chooseStarterEgg(account,species);
    const {hatched:{instanceId}}=store.spiritAction(account,{action:'instantHatch',eggId:egg.eggId});
    store.spiritAction(account,{action:'follow',instanceId});
    const {token,sessionId}=store.createSession(account);
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:'box_session='+token}});
    sockets.push(ws);const out=[],waiters=new Set();
    ws.on('message',bytes=>{
      const packet=JSON.parse(bytes);out.push(packet);
      for(const w of waiters)if(w.test(packet)){waiters.delete(w);clearTimeout(w.timer);w.resolve(packet);}
    });
    function wait(test,from=0){
      const item=out.slice(from).find(test);if(item)return Promise.resolve(item);
      return new Promise((resolve,reject)=>{
        const w={test,resolve,timer:setTimeout(()=>{waiters.delete(w);reject(Error('No matching event for '+name+': '+out.slice(-5).map(p=>p.phase||p.type)));},6500)};
        waiters.add(w);
      });
    }
    const send=p=>ws.send(JSON.stringify(p));
    async function join(scene){
      const from=out.length;send({type:'join',server:1,scene});await wait(p=>p.type==='presence'&&p.self.scene===scene,from);
    }
    await wait(p=>p.type==='ready');await join(scene);
    const pair=(phase,from=0)=>wait(p=>p.type==='spirit-pair'&&p.phase===phase,from);
    const invite=(other,mode='duel')=>send({type:'spirit-pair',op:'invite',target:other.account,senderInstance:instanceId,targetInstance:other.instanceId,mode});
    const act=(op,id,extra)=>send({type:'spirit-pair',op,id,...extra});
    const snapshot=()=>{const p=store.getProfile(account);return {coins:p.coins,spirits:p.inventory.spirits};};
    return {account,instanceId,act,pair,snapshot,invite,join,ws,out,wait,context:{sessionId}};
  }
  const a=await connect('溪水','dropBaby'),b=await connect('树苗','seedBaby');
  return {store,realtime,a,b,connect};
}
test('real sockets: an acknowledged duel is private; identical turns and stale room messages cannot do damage',async t=>{
  const {a,b,connect}=await fixture(t),observer=await connect('围观','numbMonkey');
  const before=[a.snapshot(),b.snapshot()];a.invite(b);
  const req=await b.pair('request');assert.equal(req.self,1);assert.equal((await a.pair('request')).id,req.id);
  b.act('accept',req.id);
  const first=await a.pair('play');assert.equal(first.actor,1);assert.equal(first.turn,1);
  const index=a.out.length;
  b.act('play',req.id,{move:'element',turn:1});b.act('play',req.id,{move:'element',turn:1});
  const turn=await a.pair('play',index);assert.equal(turn.actor,0);assert.equal(turn.turn,2);
  assert.ok(turn.fighters[0].hp<first.fighters[0].hp);assert.equal(turn.fighters[1].mp,first.fighters[1].mp-12);
  await b.pair('error');
  await b.join('1');assert.equal((await a.pair('cancelled')).id,req.id);
  a.act('play',req.id,{move:'element',turn:2});await a.pair('error');
  assert.deepEqual([a.snapshot(),b.snapshot()],before);
  assert.ok(!observer.out.some(p=>p.type==='spirit-pair'));
});
test('real sockets: same scene only, mutual greetings and disconnect release the pair',async t=>{
  const {a,b,connect}=await fixture(t),c=await connect('海风','numbMonkey','1');
  c.invite(a,'meet');await c.pair('error');
  const before=[a.snapshot(),b.snapshot()];
  a.invite(b,'meet');const {id}=await b.pair('request');b.act('accept',id);
  await a.pair('play');a.act('play',id,{move:'spin',turn:1});b.act('play',id,{move:'spin',turn:1});
  assert.deepEqual((await a.pair('finished')).choices,['spin','spin']);await b.pair('finished');
  assert.deepEqual([a.snapshot(),b.snapshot()],before);
  const n=a.out.length;b.invite(a);const next=await a.pair('request',n);
  a.act('accept',next.id);await a.pair('play',n);b.ws.close();
  assert.equal((await a.pair('cancelled',n)).id,next.id);
});
test('the store rejects training spirits and cancels a pending invitation on a real follow change',async t=>{
  const {a,b,store,realtime}=await fixture(t);
  b.invite(a);await a.pair('request');
  store.spiritAction(b.account,{action:'follow',instanceId:b.instanceId});
  realtime.updateProfile(store.getProfile(b.account));
  await a.pair('cancelled');
  store.spiritAction(b.account,{action:'follow',instanceId:b.instanceId});
  store.spiritAction(b.account,{action:'train',instanceId:b.instanceId});
  a.invite(b);await a.pair('error');
  assert.equal(b.out.filter(p=>p.type==='spirit-pair'&&p.phase==='request').length,1);
});

test('同场景个性精灵只同步跟随图；未选中的伙伴、信物和私有信息不广播',async t=>{
  const {a,b,store,realtime}=await fixture(t);
  await a.join('treeHouse');await b.join('treeHouse');
  function change(action,companion){
    const p=store.getProfile(a.account);
    const body={action,expectedRevision:p.revision,requestId:'test-follow-'+p.revision,...(companion?{companion}:{})};
    const r=store.crystalBallAction(a.account,body,a.context);
    realtime.updateProfile(r.profile);
  }
  const received=(key,from)=>b.wait(pkt=>pkt.type==='profile'&&pkt.player.account===a.account&&pkt.player.spirit===key,from);
  let next=b.out.length;change('choose','llk');
  const {player}=await received('llk',next);
  for(const k of ['personalSpirit','instanceId','spiritInstance','inventory','ball','coins'])assert.equal(k in player,false);
  next=b.out.length;change('recall');
  assert.doesNotMatch(JSON.stringify((await received(null,next)).player),/llk/);
  next=b.out.length;
  store.spiritAction(a.account,{action:'follow',instanceId:a.instanceId});
  realtime.updateProfile(store.getProfile(a.account));
  assert.doesNotMatch(JSON.stringify((await received('dropBaby',next)).player),/llk/);
});

test('双端实时对战只给胜方所带的精灵一次 50 经验，升级不回满，旁观者无收据',async t=>{
  const {a,b,connect,store}=await fixture(t),observer=await connect('旁观','numbMonkey');
  const players=[a,b],before=players.map(p=>p.snapshot()),revisions=players.map(p=>store.getProfile(p.account).revision);
  a.invite(b);const {id}=await b.pair('request');b.act('accept',id);
  let move=await a.pair('play'),last;
  while(move.phase==='play'){
    const {turn,actor,fighters}=move,from=a.out.length;
    last={move:fighters[actor].mp>=12?'element':'attack',turn};
    // Stay within the same rate limits as two browser clients.
    await new Promise(r=>setTimeout(r,190));
    players[actor].act('play',id,last);
    move=await a.wait(p=>p.type==='spirit-pair',from);
    assert.ok(['play','finished'].includes(move.phase),JSON.stringify(move));
  }
  assert.ok([0,1].includes(move.winner));
  const win=move.winner,lose=1-win,winner=players[win],loser=players[lose];
  const receipt=await winner.pair('finished'),other=await loser.pair('finished');
  assert.deepEqual(receipt.reward,{xp:50,fromLevel:1,level:2});
  assert.equal(other.reward,undefined);assert.equal(receipt.fighters[lose].hp,0);
  assert.doesNotMatch(JSON.stringify([receipt,other]),/instanceId|inventory|coins/);
  const {profile}=await winner.wait(p=>p.type==='account-profile'&&p.profile.revision>revisions[win]);
  assert.equal(profile.revision,revisions[win]+1);
  assert.equal(profile.spiritInstance,winner.instanceId);
  const old=before[win].spirits[0],row=profile.inventory.spirits[0];
  assert.equal(row.xp,old.xp+50);assert.equal(row.level,2);
  assert.equal(row.hp,old.hp);assert.equal(row.mp,old.mp);assert.ok(row.hp<row.stats.maxHp);
  assert.equal(profile.coins,before[win].coins);assert.deepEqual(loser.snapshot(),before[lose]);
  assert.equal(store.getProfile(loser.account).revision,revisions[lose]);
  const start=winner.out.length;
  await new Promise(r=>setTimeout(r,350));
  winner.act('play',id,last);await winner.pair('error',start);
  assert.throws(()=>store.settleSpiritDuel(winner.account,winner.instanceId,id),{code:'DUEL_ALREADY_SETTLED'});
  assert.throws(()=>store.settleSpiritDuel(loser.account,loser.instanceId,id),{code:'DUEL_ALREADY_SETTLED'});
  assert.throws(()=>store.settleSpiritDuel(winner.account,loser.instanceId,'wrong-instance'),{code:'SPIRIT_CHANGED'});
  assert.deepEqual(store.getSpirits(winner.account).profile.inventory.spirits[0],row);
  assert.equal(store.getProfile(winner.account).revision,revisions[win]+1);
  assert.deepEqual(loser.snapshot(),before[lose]);
  assert.ok(!observer.out.some(p=>p.type==='spirit-pair'||p.reward||p.profile?.account===winner.account));
});

test('联谊 · 真实连接的不同动作同样得经验，先出招保密，反向邀请只有问候',async t=>{
 const {store,a,b,connect}=await fixture(t),guest=await connect('松鼠','numbMonkey');
 store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
 const before=[a.snapshot(),b.snapshot()];
 a.invite(b,'meet');const {id,meetXp}=await b.pair('request');assert.equal(meetXp,10);
 b.act('accept',id);await a.pair('play');
 const from=b.out.length;
 a.act('play',id,{turn:1,move:'hug'});
 const next=await b.pair('play',from);
 assert.equal(next.choices,undefined);assert.doesNotMatch(JSON.stringify(next),/hug/);
 assert.deepEqual([a.snapshot(),b.snapshot()],before);
 b.act('play',id,{turn:1,move:'spin'});
 for(const c of [a,b]){
  const end=await c.pair('finished');
  assert.deepEqual(end.choices,['hug','spin']);assert.deepEqual(end.reward,{xp:10,fromLevel:1,level:1});
  assert.equal(end.winner,null);
  assert.doesNotMatch(JSON.stringify(end),/instanceId|instance_id|sessionId|inventory|coins/);
  assert.equal(c.snapshot().spirits[0].xp,10);
 }
 const na=a.out.length,nb=b.out.length;
 b.invite(a,'meet');const follow=await a.pair('request',na);assert.equal(follow.meetXp,0);
 a.act('accept',follow.id);await b.pair('play',nb);
 for(const c of [a,b])c.act('play',follow.id,{turn:1,move:'clap'});
 for(const [c,index] of [[a,na],[b,nb]]){
  const next=await c.pair('finished',index);assert.equal(next.reward,undefined);assert.equal(c.snapshot().spirits[0].xp,10);
 }
 assert.ok(!guest.out.some(p=>p.type==='spirit-pair'||p.reward));
});

test('联谊 · 好友已选动作后解除关系，第二人提交不结算',async t=>{
 const {store,a,b}=await fixture(t);
 store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
 a.invite(b,'meet');const {id}=await b.pair('request');b.act('accept',id);await b.pair('play');
 const before=[a.snapshot(),b.snapshot()],index=a.out.length;
 a.act('play',id,{turn:1,move:'clap'});await a.wait(p=>p.choice==='clap',index);
 store.removeFriend(a.account,b.account);b.act('play',id,{turn:1,move:'hug'});
 for(const c of [a,b])assert.equal((await c.pair('cancelled')).reward,undefined);
 assert.deepEqual([a.snapshot(),b.snapshot()],before);
});
