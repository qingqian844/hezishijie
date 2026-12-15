import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {serverFixture} from './video-room-fixture.mjs';

const request={type:'switch-station',server:2,fromServer:1,fromScene:'coffee',requestId:'trip_101'};
const trip=(a,req=request)=>{
  const from=a.events.length;
  a.send(req);
  return a.wait('presence',p=>p.stationTransfer?.requestId===req.requestId,from);
};

test('episode 1 40:19: one confirmed transfer, different audiences, and a durable central-station arrival',async t=>{
  const g=await serverFixture(t),owner=g.create('小晴');
  const a=await owner.connect(),b=await g.create('雨点').connect(),c=await g.create('云朵').connect();
  await a.join('coffee');await b.join('coffee');
  c.send({type:'join',server:2,scene:'1'});const {self:target}=await c.wait('presence');
  a.send({type:'move',x:516,y:400,direction:2,moving:true});await b.wait('move',m=>m.x===516);
  const old=b.events.length,next=c.events.length,rev=owner.profile.revision;
  const {self,players,stationTransfer}=await trip(a),p=stationTransfer.profile;
  await b.wait('left',m=>m.account===owner.p.account,old);
  const arrival=await c.wait('joined',m=>m.player.account===owner.p.account,next);
  assert.deepEqual(players.map(p=>p.account),[target.account]);
  assert.equal(self.account,owner.p.account);
  assert.deepEqual([self.scene,self.server,self.x,self.y,self.direction,self.moving,self.owner],['1',2,512,400,5,false,'']);
  assert.ok(!self.pose);assert.ok(p.revision>rev);
  assert.deepEqual([p.server,p.scene,p.x,p.y,p.direction,p.visitOwner],[2,'1',512,400,5,'']);
  assert.equal(p.account,owner.p.account);assert.deepEqual(p,owner.profile);
  assert.equal(arrival.player.scene,'1');
  for(const event of [...b.events.slice(old),...c.events.slice(next)]){
    assert.doesNotMatch(JSON.stringify(event),/stationTransfer|inventory|bankCoins|trip_101/);
  }
  a.send(request);
  assert.match((await a.wait('error',m=>m.requestId===request.requestId)).message,/场景/);
  assert.equal(owner.profile.revision,p.revision);
  a.send({type:'move',x:522,y:400,direction:5,moving:false});
  await c.wait('move',m=>m.x===522,next);
  assert.ok(!b.events.slice(old).some(e=>e.type==='move'||e.type==='joined'));
  const closed=once(a.ws,'close');a.ws.close(1000);await closed;
  const resumed=await owner.connect();resumed.send({type:'join',scene:'1',server:2});
  const again=await resumed.wait('presence');assert.equal(again.self.x,522);
  assert.equal(owner.profile.server,2);assert.equal(owner.profile.scene,'1');
  assert.deepEqual(again.players.map(p=>p.account),[target.account]);
});

test('private farm to 120 clears its owner, rejects forged travel parameters and stale requests without leaving',async t=>{
  const g=await serverFixture(t),u=g.create('飞雪'),a=await u.connect();
  const req={...request,fromScene:'farm',server:120};
  async function denied(fields){
    const n=a.events.length;
    a.send({...req,...fields});const error=await a.wait('error',m=>m.code==='station',n);
    assert.ok(!error.stationTransfer);assert.equal(a.events.slice(n).some(e=>e.type==='presence'),false);
  }
  await denied({});await a.join('farm');const saved=u.profile;assert.equal(saved.visitOwner,u.p.account);
  for(const server of [0,1,121,2.3,'3',null])await denied({server});
  for(const fields of [{x:21},{owner:u.p.account},{scene:'farm'},{requestId:'a'},{fromServer:3},{fromScene:'1'}])await denied(fields);
  assert.deepEqual(u.profile,saved);
  const {self,stationTransfer:{profile}}=await trip(a,req);
  assert.equal(profile.scene,'1');assert.equal(profile.server,120);
  assert.ok(!self.owner&&!self.teamId&&!profile.visitOwner&&!profile.visitTeamId);
  assert.deepEqual(profile,u.profile);
  const back=await trip(a,{...req,requestId:'trip_102',fromScene:'1',fromServer:120,server:1});
  assert.equal(back.self.server,1);assert.equal(u.profile.server,1);
});
