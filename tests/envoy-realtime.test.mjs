import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';

async function fixture(t){
  let time=Date.parse('2026-07-07T08:01:00Z');
  const game=await createGameServer({dataFile:':memory:',now:()=>time,gameAi:false,moderation:false});
  const users=[];
  t.after(async()=>{for(const u of users)u.ws.terminate();await game.close();});
  const {port}=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+port;
  const {store}=game;
  async function actor(name,scene){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated-presence-test'});
    const cookie='box_session='+store.createSession(account).token;
    store.savePosition(account,{scene,server:1,visitOwner:''});
    async function request(path,body){
      const r=await fetch(origin+'/api/'+path,{method:path==='profile'?'PATCH':body?'POST':'GET',
        headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
        ...(body?{body:JSON.stringify(body)}:{})});
      assert.equal(r.status,200);return r.json();
    }
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:cookie}});
    const log=[];
    ws.on('message',m=>log.push(JSON.parse(m)));
    async function wait(type,filter=()=>true,from=0){
      const until=Date.now()+6000;
      while(Date.now()<until){
        const packet=log.slice(from).find(p=>p.type===type&&filter(p));
        if(packet)return packet;
        await delay(12);
      }
      assert.fail('未收到同场消息 '+type);
    }
    const user={account,log,wait,ws,request,send:p=>ws.send(JSON.stringify(p))};
    users.push(user);
    await wait('ready');
    user.send({type:'join',server:1,scene});
    user.arrival=await wait('presence',p=>p.self.scene===scene);
    return user;
  }
  return {actor,setTime:t=>{time=t;},now:()=>time,store};
}

function appearance(player,active){
  assert.equal(player.redName,active?true:undefined);
  for(const field of ['envoy','activeTrial','expiresAt','redNameUntil','growth','inventory','coins','trialPeriods','wage'])
    assert.equal(Object.hasOwn(player,field),false,field);
}

test('密使红名 · 车站领取后只在本房间改变盒名，原单重发不广播，到期静止也会复原',async t=>{
  const {actor,setTime,store}=await fixture(t);
  const a=await actor('红色纸伞','1'),b=await actor('月季','1'),c=await actor('蓝天','4');
  appearance(a.arrival.self,false);appearance(b.arrival.players[0],false);
  const mine=p=>p.player?.account===a.account;
  b.send({type:'profile',redName:true});
  appearance((await a.wait('profile',p=>p.player?.account===b.account)).player,false);
  const {station}=await a.request('station-trial');
  const body={action:'claim',ticket:station.ticket,windowStart:station.windowStart,confirmed:true,requestId:randomUUID()};
  const result=await a.request('station-trial/action',body);
  assert.equal(result.replayed,false);
  for(const u of [a,b])appearance((await u.wait('profile',mine)).player,true);
  const mark=b.log.length;
  assert.equal((await a.request('station-trial/action',body)).replayed,true);
  const d=await actor('落日','1');
  appearance(d.arrival.players.find(p=>p.account===a.account),true);
  appearance(d.arrival.players.find(p=>p.account===b.account),false);
  a.send({type:'action',kind:'sit',direction:3});
  await b.wait('action',p=>p.account===a.account,mark);
  assert.equal(b.log.slice(mark).filter(p=>p.type==='profile'&&mine(p)).length,0);
  setTime(result.receipt.expiresAt);
  for(const u of [a,b,d]){
    const {player}=await u.wait('profile',p=>mine(p)&&p.player.redName===undefined);
    appearance(player,false);assert.equal(player.pose.kind,'sit');
  }
  assert.equal(c.log.some(mine),false);
  const profile=store.getProfile(a.account);
  assert.equal(Object.hasOwn(profile,'redName'),false);
  assert.equal(Object.hasOwn(profile,'redNameUntil'),false);
});

test('密使红名 · 城东续领延长外观，第一次到期时不回黑，站台隔离并能重读',async t=>{
  const {actor,setTime}=await fixture(t);
  const a=await actor('青青河草','4'),b=await actor('葡萄树','4');
  async function claim(){
    const {trial:{day,slot,ticket}}=await a.request('dream-trial');
    const body={action:'claim',ticket,day,slot,requestId:randomUUID(),confirmed:true};
    const from=b.log.length;
    const r=await a.request('dream-trial/action',body);
    appearance((await b.wait('profile',p=>p.player.account===a.account,from)).player,true);
    return r.receipt;
  }
  const one=await claim();setTime(one.expiresAt-1);
  const two=await claim();
  assert.equal(two.from,one.expiresAt);
  setTime(one.expiresAt);
  const mark=a.log.length;
  a.send({type:'join',scene:'4',server:1});
  appearance((await a.wait('presence',()=>true,mark)).self,true);
  b.send({type:'join',scene:'4',server:2});
  const other=await b.wait('presence',p=>p.self.server===2);
  assert.equal(other.players.length,0);
  const away=b.log.length;
  setTime(two.expiresAt);
  appearance((await a.wait('profile',p=>p.player.account===a.account&&!p.player.redName)).player,false);
  assert.equal(b.log.slice(away).some(p=>p.type==='profile'&&p.player.account===a.account),false);
});

test('密使灵哨 · 同场能看到佩戴和到期收回，收据和租期只给本人',async t=>{
  const {actor,setTime}=await fixture(t);
  const a=await actor('灵哨骑手','1'),b=await actor('白纸船','1');
  const {station}=await a.request('station-trial');
  const {receipt}=await a.request('station-trial/action',{
    action:'claim',ticket:station.ticket,windowStart:station.windowStart,confirmed:true,requestId:randomUUID()
  });
  for(const u of [a,b]){
    u.send({type:'join',server:1,scene:'mouth'});
    await u.wait('presence',p=>p.self.scene==='mouth');
  }
  const {envoy:{ticket,week}}=await a.request('envoy');
  await a.request('envoy/action',{action:'whistle',ticket,week,confirmed:true,requestId:randomUUID()});
  await a.request('profile',{outfit:{hat:'10190'}});
  const mine=p=>p.player?.account===a.account;
  const {player}=await b.wait('profile',p=>mine(p)&&p.player.hat==='10190');
  appearance(player,true);
  for(const field of ['receipt','whistle','heldUntil'])assert.equal(Object.hasOwn(player,field),false);
  const mark=b.log.length;
  setTime(receipt.expiresAt);
  appearance((await b.wait('profile',p=>mine(p)&&p.player.hat==='default',mark)).player,false);
});
