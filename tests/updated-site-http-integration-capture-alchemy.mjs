import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fixture,pause} from './updated-site-http-integration-fixture.mjs';
import {BHCATCH_RULES as B} from '../server/bhcatch-catalog.mjs';
import {ALCHEMY_RULES as A,ALCHEMY_GEMS,alchemyRecipe} from '../server/alchemy-catalog.mjs';
import {GALAXY_PARTS,GALAXY_RULES} from '../server/galaxy-parts-catalog.mjs';
const units=(profile,id)=>profile.inventory.items.reduce((n,row)=>n+(row[1]===id?(Number(row[3])||1):0),0);
const check=reply=>{assert.equal(reply.status,200,JSON.stringify(reply.data));return reply.data;};
async function bc(x,actor,action,view,extra={}){return x.action(actor,'bhcatch',{action,version:B.version,contextToken:view.contextToken,...(['lock','start','fire','leave','kick'].includes(action)?{roomId:view.room.id}:{}),...(['start','fire'].includes(action)?{roundId:view.room.roundId||null}:{}),...extra});}
async function earnAlchemyGem(x,actor){
 // Only position setup uses the existing legitimate store function. The actual
 // six pickups, no7 issuance, wear, digs and gem receipts all use authenticated
 // HTTP and no material, gem, outcome or player object is seeded.
 const closed=once(actor.channel.socket,'close');actor.channel.socket.close();await closed;
 for(let i=0;i<100&&x.game.realtime.getPresence(actor.account).online;i++)await pause(10);assert.equal(x.game.realtime.getPresence(actor.account).online,false,'server-side close completed before offline position setup');
 for(const part of GALAXY_PARTS){x.game.store.savePosition(actor.account,{scene:part.scene,x:part.x,y:part.y,server:1,direction:5,visitOwner:''});check(await x.api('/api/galaxy/pick',{actor,method:'POST',body:{partId:part.id,requestId:x.id()}}));}
 const assembly=GALAXY_RULES.assembly;x.game.store.savePosition(actor.account,{scene:assembly.scene,x:assembly.x,y:assembly.y,server:1,direction:5,visitOwner:''});const ticket=check(await x.api('/api/rewards/start',{actor,method:'POST',body:{gameId:'assemble_no7'}}));x.advance(ticket.minDurationMs);check(await x.api('/api/rewards/claim',{actor,method:'POST',body:{ticket:ticket.ticket,score:6}}));check(await x.api('/api/profile',{actor,method:'PATCH',body:{outfit:{hat:'no7'}}}));x.game.store.savePosition(actor.account,{scene:'peanutmine',x:512,y:400,server:1,direction:5,visitOwner:''});await x.connect(actor,'peanutmine');
 const mine=body=>x.api('/api/mining/action',{actor,method:'POST',body});
 for(let attempt=0;attempt<20;attempt++){
  let state=check(await mine({action:'start'})),session=state.mining.active;if(session.status!=='active')continue;
  state=check(await mine({action:'move',sessionId:session.id,x:session.probe.x,y:session.probe.y}));x.advance(state.mining.active.position.arrivalAt-state.serverTime);session=state.mining.active;state=check(await mine({action:'dig',sessionId:session.id,probeId:session.probe.id}));const digId=state.mining.active.dig.id;x.advance(4500);const got=check(await mine({action:'finish',sessionId:session.id,digId})),gem=ALCHEMY_GEMS.find(row=>row.id===got.outcome.item.id&&row.allowed);if(gem)return gem;
 }
 throw Error('20 legitimate digs did not produce a supported alchemy gem');
}
test('two real Cookie/WS players capture server entities into inventory and use actual captured materials plus a mined gem in alchemy',async t=>{
 const x=await fixture(t),a=await x.user('真实捕捉甲'),b=await x.user('真实捕捉乙'),outsider=await x.user('捕捉旁观');for(const actor of [a,b,outsider])await x.connect(actor,'blackHole');
 let av=check(await x.read(a,'bhcatch')).bhcatch,bv=check(await x.read(b,'bhcatch')).bhcatch;av=check(await bc(x,a,'create',av)).bhcatch;const room=av.room.number;assert.match(room,/^\d{4}$/);
 av=check(await bc(x,a,'lock',av,{locked:true})).bhcatch;assert.equal((await bc(x,b,'join',bv,{room})).data.code,'BHCATCH_ROOM_UNAVAILABLE');av=check(await bc(x,a,'lock',av,{locked:false})).bhcatch;
 const aFrom=a.channel.packets.length,observerFrom=outsider.channel.packets.length;bv=check(await bc(x,b,'join',bv,{room})).bhcatch;const hint=await a.channel.wait('bhcatch-updated',p=>p.account===a.account,aFrom);assert.deepEqual(Object.keys(hint).sort(),['account','type']);assert.equal(outsider.channel.packets.slice(observerFrom).some(p=>p.type==='bhcatch-updated'),false);
 av=check(await x.read(a,'bhcatch')).bhcatch;assert.equal(av.room.players.length,2);assert.equal((await bc(x,b,'start',bv)).data.code,'BHCATCH_HOST');av=check(await bc(x,a,'start',av)).bhcatch;assert.equal(av.room.phase,'play');assert.equal(av.room.seed,undefined);
 const forged=await x.action(a,'bhcatch',{action:'fire',version:B.version,contextToken:av.contextToken,roomId:av.room.id,roundId:av.room.roundId,hit:true,score:1000});assert.equal(forged.status,400);
 for(let step=0;step<900;step++){
  const states=await Promise.all([x.read(a,'bhcatch'),x.read(b,'bhcatch')]);av=check(states[0]).bhcatch;bv=check(states[1]).bhcatch;if(av.room?.phase!=='play')break;
  const actions=[];for(const [actor,v]of [[a,av],[b,bv]]){const player=v.room?.players.find(row=>row.account===actor.account);if(player&&!player.down&&player.rope.state==='idle')actions.push(bc(x,actor,'fire',v));}for(const reply of await Promise.all(actions))check(reply);x.advance(100);
 }
 x.advance(100);const ended=await Promise.all([x.read(a,'bhcatch'),x.read(b,'bhcatch')]);for(const reply of ended)check(reply);
 const totals=[a,b].map(actor=>({actor,profile:x.profile(actor),materials:['tudou','shuicong','fengmi','huoji'].filter(id=>units(x.profile(actor),id)>0)}));assert.ok(totals.reduce((n,row)=>n+row.profile.inventory.items.length,0)>0,'actual fire inputs captured materials');for(const [index,row]of totals.entries()){assert.equal(row.profile.coins,3000);assert.equal(row.profile.bankCoins,0);assert.ok(row.materials.length>0,'both real participants captured elements');for(const id of ['tudou','shuicong','fengmi','huoji'])assert.equal(units(row.profile,id),ended[index].data.bhcatch.result.gain[id]||0,'inventory equals the actual server capture receipt');}
 const chosen=totals.find(row=>row.materials.length>=2&&alchemyRecipe(row.materials.slice(0,2)));assert.ok(chosen,'one real player naturally captured a supported pair');const actor=chosen.actor,pair=chosen.materials.slice(0,2),beforeCapture=x.profile(actor);await x.read(actor,'bhcatch');assert.deepEqual(x.profile(actor),beforeCapture,'GET settlement cannot duplicate material');
 const gem=await earnAlchemyGem(x,actor);await actor.channel.join(A.scene);let state=check(await x.read(actor,'alchemy')),profileBefore=x.profile(actor);const start={action:'start',version:A.version,requestId:x.id(),contextToken:state.alchemy.contextToken,materials:pair,gems:[{id:gem.legacyId,n:1}]};const brew=check(await x.action(actor,'alchemy',start));assert.equal(brew.alchemy.brew.won,undefined);assert.equal(brew.alchemy.brew.rainbow,undefined);for(const id of pair)assert.equal(units(x.profile(actor),id),units(profileBefore,id)-1);assert.equal(x.profile(actor).inventory.gems.length,profileBefore.inventory.gems.length-1);assert.equal(check(await x.action(actor,'alchemy',start)).replayed,true);
 const claim={action:'claim',version:A.version,requestId:x.id(),contextToken:state.alchemy.contextToken,brewId:brew.alchemy.brew.id};assert.equal((await x.action(actor,'alchemy',claim)).data.code,'ALCHEMY_NOT_READY');x.advance(A.durationMs);const result=check(await x.action(actor,'alchemy',claim));assert.equal(typeof result.receipt.won,'boolean');assert.equal(result.profile.coins,profileBefore.coins);assert.equal(result.profile.bankCoins,profileBefore.bankCoins);if(result.receipt.won)assert.equal(units(result.profile,alchemyRecipe(pair).id),1);else for(const id of pair)assert.equal(units(result.profile,id),units(profileBefore,id));const final=x.profile(actor);assert.equal(check(await x.action(actor,'alchemy',claim)).replayed,true);assert.deepEqual(x.profile(actor),final);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM alchemy_brews WHERE account=? AND claimed_at IS NOT NULL').get(actor.account).n,1);
});
