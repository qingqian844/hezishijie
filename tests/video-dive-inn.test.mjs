import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {serverFixture} from './video-room-fixture.mjs';

const cabin='divingroom';
const scenes=JSON.parse(readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8').match(/const SCENES = (.*);/)[1]);
const checkPosition=(v,from,to)=>{
 const [x,y]=scenes[to].landings[from];
 assert.deepEqual([v.scene,v.x,v.y,v.direction],[to,x-25,y-65,5]);
};
const guest=async api=>{
 const room=await api.connect();
 await room.join('inn');const stay=await room.join(cabin);
 assert.deepEqual(stay.players,[]);assert.equal(stay.self.owner,'');
 checkPosition(stay.self,'inn',cabin);
 return room;
};
async function quit(room){
 const closed=once(room.ws,'close');room.ws.close();await closed;
}

test('two customers can meet at the inn but never share a guest cabin, poses or public chat',async t=>{
 const {create}=await serverFixture(t);
 const a=create('珍珠贝'),b=create('草莓珊瑚'),u=await guest(a),v=await guest(b);
 assert.equal(u.events.some(e=>e.type==='joined'),false);
 assert.equal(v.events.some(e=>e.type==='joined'),false);
 const left=u.events.length,right=v.events.length;
 u.send({type:'chat',text:'我的贝壳床'});
 u.send({type:'action',kind:'sit'});
 const action=await u.wait('action',e=>e.account===a.p.account,left);
 assert.equal(action.pose.kind,'sit');assert.equal((await u.wait('chat',()=>true,left)).text,'我的贝壳床');
 v.send({type:'chat',text:'我的小鱼'});
 await v.wait('chat',e=>e.account===b.p.account,right);
 assert.equal(v.events.slice(right).some(e=>e.account===a.p.account),false);
 assert.equal(u.events.slice(left).some(e=>e.account===b.p.account),false);
 const back=await u.join('inn');checkPosition(back.self,cabin,'inn');
 assert.deepEqual(back.players,[]);assert.equal(back.self.pose,null);
 const second=await v.join('inn');assert.deepEqual(second.players.map(p=>p.account),[a.p.account]);
 assert.equal((await u.wait('joined',()=>true,left)).player.account,b.p.account);
 for(const user of [a,b]){
   checkPosition(user.profile,cabin,'inn');
   assert.equal(user.profile.coins,user.p.coins);assert.equal(user.profile.bankCoins,user.p.bankCoins);
   assert.deepEqual(user.profile.inventory,user.p.inventory);
   assert.equal(user.profile.visitOwner,'');assert.equal(user.profile.pose,undefined);
 }
});

test('check-in requires a matching inn; untrusted owner, arbitrary exit and both live station routes are denied',async t=>{
 const {create}=await serverFixture(t),a=create('小海马'),b=create('小丸子');
 const room=await a.connect();
 assert.equal((await room.join(cabin,'error')).code,'inn');
 assert.equal(a.profile.scene,a.p.scene);
 await room.join('inn');
 room.send({type:'join',server:1,scene:cabin,owner:b.p.account});
 assert.equal((await room.wait('error',e=>e.code==='visit')).code,'visit');
 assert.equal(a.profile.scene,'inn');
 const entered=await room.join(cabin);checkPosition(entered.self,'inn',cabin);
 const before=a.profile;
 const denied=await room.join('home','error');assert.equal(denied.code,'inn');assert.equal(denied.resume,cabin);
 room.send({type:'switch-station',server:2,fromServer:1,fromScene:cabin,requestId:'not_checked_out'});
 const result=await room.wait('error',e=>e.requestId==='not_checked_out');assert.match(result.message,/退房/);
 const http=await a.post({server:2},'/api/station');assert.equal(http.status,409);
 assert.equal(a.profile.server,1);assert.equal(a.profile.scene,cabin);assert.equal(a.profile.coins,before.coins);
});

test('refresh restores only the signed-in guest; offline station selection keeps their room and checkout returns to reception',async t=>{
 const {create,advance}=await serverFixture(t),a=create('暖暖星'),room=await guest(a);
 const pose={x:502,y:359,direction:4};
 room.send({type:'move',...pose,moving:false,requestId:'update_guest_pose'});
 await room.wait('movement-saved',e=>e.requestId==='update_guest_pose');
 await quit(room);
 const before=a.profile;
 assert.equal(before.scene,cabin);
 advance(Date.parse('2026-06-01T13:15:00+08:00'));
 const back=await a.connect();
 const stay=await back.join(cabin);
 assert.deepEqual([stay.self.x,stay.self.y,stay.self.direction],[pose.x,pose.y,pose.direction]);
 assert.equal(stay.self.pose,null);assert.equal(a.profile.coins,a.p.coins);
 assert.deepEqual(a.profile.inventory,before.inventory);assert.equal(a.profile.bankCoins,before.bankCoins);
 await quit(back);
 assert.equal((await a.post({server:20},'/api/station')).status,200);
 const fresh=await a.connect();
 fresh.send({type:'join',scene:'1',server:20});
 assert.equal((await fresh.wait('error',e=>e.code==='inn')).resume,cabin);
 fresh.send({type:'join',scene:cabin,server:20});
 assert.equal((await fresh.wait('presence',e=>e.self.scene===cabin)).self.server,20);
 fresh.send({type:'join',scene:'inn',server:20});
 checkPosition((await fresh.wait('presence',e=>e.self.scene==='inn')).self,cabin,'inn');
 assert.equal(a.profile.server,20);
 assert.equal((await a.post({server:2},'/api/station')).status,200);
});
