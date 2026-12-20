import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './updated-site-http-integration-fixture.mjs';
import {WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

const ok=async promise=>{
 const {status,data}=await promise;
 assert.equal(status,200,JSON.stringify({code:data?.code,message:data?.message}));
 return data;
};
const teams=(x,actor,action,data={})=>ok(x.api('/api/teams/action',{actor,method:'POST',body:{action,...data}}));
const battle=(x,u,action,fields={})=>ok(x.action(u,'world-battles',{action,...fields}));
const read=async(x,u)=>(await ok(x.read(u,'world-battles'))).worldBattles;
const tick=x=>x.game.store.sweepWorldBattles({worldBattleAudience:x.game.realtime.worldBattleAudience});
const room=(team,server=1)=>({server,teamId:team.id,owner:team.owner.account});
const scope=(team,station=1)=>({den:'hmos',teamId:team.id,station});
const hit=(team,id)=>({...scope(team),bossId:id,weapon:'fireball'});
async function member(x,u,leader,team){
 const r=await teams(x,u,'apply',{teamId:team.id});
 await teams(x,leader,'respond',{requestId:r.request.id,decision:'accept'});
}
async function player(x,name,server=1){
 const u=await x.user(name);
 await x.connect(u,'stonehenge',server);
 await battle(x,u,'camp-choose',{camp:'tuzhu'});
 await u.channel.join('volcano',server);
 await battle(x,u,'boss-supply',{weapon:'fireball'});
 return u;
}
async function enter(u,scene,info,denied=false){
 const ws=u.channel,n=ws.packets.length;
 ws.send({type:'join',scene,...info});
 const event=await ws.wait(denied?'error':'presence',()=>true,n);
 if(denied){
  assert.equal(event.code,'visit');assert.deepEqual(event.requested,{scene,...info});
 }else{
  for(const [key,v] of Object.entries(info))assert.equal(event.self[key],v,key);
  assert.equal(event.self.scene,scene);
 }
 return event;
}
async function inside(u,team,server=1){
 const r=room(team,server);
 await enter(u,'tang',r);return enter(u,'hmos',r);
}

test('堂洞要求本堂驻地入场，拒绝跨站、访客与已经失效的堂号，离堂后不可继续出手',async t=>{
 const x=await fixture(t),a=await player(x,'洞主'),b=await player(x,'洞客');
 const {team}=await teams(x,a,'create',{name:'春风小堂'}),info=room(team);
 await enter(a,'hmos',info,true);
 await enter(a,'tang',info);
 await enter(a,'hmos',room(team,2),true);
 await enter(b,'tang',info);await enter(b,'hmos',info,true);
 assert.equal(x.profile(b).scene,'tang');
 await member(x,b,a,team);await enter(b,'hmos',info);
 const w=await read(x,b);
 assert.equal(w.scope.online,true);assert.equal(w.scope.teamId,team.id);
 assert.equal(w.scope.owner,a.account);assert.equal(w.boss,null);
 const before=x.profile(b);
 for(const data of [{den:'hmos',station:1},{...scope(team),teamId:team.id+1},scope(team,2),{...scope(team),den:'mos01'}]){
  const res=await x.action(b,'world-battles',{...data,action:'boss-supply',weapon:'fireball'});
  assert.equal(res.data.code,'WORLD_BATTLE_SCOPE');
 }
 assert.deepEqual(x.profile(b),before);
 const start=await battle(x,b,'boss-start',scope(team));
 assert.equal(start.worldBattles.boss.state,'warning');
 const from=b.channel.packets.length;
 await teams(x,b,'leave');await b.channel.wait('visit-revoked',()=>true,from);
 assert.equal(x.profile(b).scene,'home');assert.equal(x.profile(b).visitTeamId,undefined);
 const res=await x.action(b,'world-battles',{action:'boss-hit',...hit(team,start.worldBattles.boss.id)});
 assert.equal(res.data.code,'WORLD_BATTLE_SCOPE');assert.equal((await read(x,b)).boss,null);
 assert.equal((await read(x,b)).ammo.fireball,10);
});

test('同站两堂与同堂不同站各有战局，只有本洞出力且还在场的成员获得结算',async t=>{
 const x=await fixture(t),a=await player(x,'赤堂主'),b=await player(x,'赤堂乙'),
  c=await player(x,'青堂主'),d=await player(x,'赤堂丙',2);
 const red=(await teams(x,a,'create',{name:'赤云堂'})).team;
 const blue=(await teams(x,c,'create',{name:'青云堂'})).team;
 for(const m of [b,d])await member(x,m,a,red);
 assert.equal((await inside(a,red)).players.length,0);
 assert.equal((await inside(c,blue)).players.length,0);
 assert.equal((await inside(d,red,2)).players.length,0);
 const entered=await inside(b,red);
 assert.deepEqual(entered.players.map(v=>v.account),[a.account]);
 assert.equal(entered.players[0].teamId,red.id);assert.notEqual(entered.self.x,entered.players[0].x);
 const base=x.profile(a).coins,n=b.channel.packets.length;
 const first=(await battle(x,a,'boss-start',scope(red))).worldBattles.boss;
 await b.channel.wait('world-battle-updated',()=>true,n);
 assert.equal((await read(x,b)).boss.id,first.id);
 for(const peer of [c,d])assert.equal((await read(x,peer)).boss,null);
 const second=(await battle(x,c,'boss-start',scope(blue))).worldBattles.boss;
 const third=(await battle(x,d,'boss-start',scope(red,2))).worldBattles.boss;
 assert.equal(new Set([first.id,second.id,third.id]).size,3);
 x.advance(R.boss.warnMs);tick(x);
 assert.equal((await x.action(b,'world-battles',{...hit(red,second.id),action:'boss-hit'})).status,409);
 for(let i=0;i<12;i++){
  await battle(x,i%2?b:a,'boss-hit',hit(red,first.id));
  x.advance(R.boss.hitMs);
 }
 for(const u of [a,b]){
  const v=await read(x,u);
  assert.equal(v.boss.myDamage,90);assert.equal(v.boss.myReward,15);
  assert.equal(v.ammo.fireball,4);assert.equal(x.profile(u).coins,base+15);
 }
 for(const u of [c,d]){
  const v=await read(x,u);
  assert.equal(v.boss.hp,180);assert.equal(v.boss.myReward,null);
  assert.equal(x.profile(u).coins,base);
 }
 const report=await (await fetch(x.origin+'/hezi/wb.php')).json();
 assert.equal(report.current.length,0);assert.doesNotMatch(JSON.stringify(report),/hmos|赤云堂|青云堂/);
 const old=b.channel.packets.length;
 await teams(x,a,'kick',{target:b.account});await b.channel.wait('visit-revoked',()=>true,old);
 assert.equal(x.profile(b).scene,'home');
 await enter(a,'tang',room(red));assert.equal(x.profile(a).visitTeamId,red.id);
 assert.equal((await read(x,a)).boss,null);
 assert.equal((await read(x,d)).boss.id,third.id);
});

test('堂解散会清退洞里的堂主；同一人重建堂也不能接管旧战斗',async t=>{
 const x=await fixture(t),a=await player(x,'老堂主');
 const old=(await teams(x,a,'create',{name:'落日堂'})).team;
 await inside(a,old);await battle(x,a,'boss-start',scope(old));
 await teams(x,a,'buyDisbandToken');
 const n=a.channel.packets.length;
 await teams(x,a,'disband',{confirmed:true});await a.channel.wait('visit-revoked',()=>true,n);
 assert.equal(x.profile(a).scene,'home');assert.equal(x.profile(a).visitTeamId,undefined);
 const closed=new Promise(resolve=>a.channel.socket.once('close',resolve));
 a.channel.socket.close();await closed;
 const next=(await teams(x,a,'create',{name:'朝阳堂'})).team;
 assert.notEqual(next.id,old.id);await x.connect(a,'9');
 await enter(a,'tang',room(old),true);
 await inside(a,next);assert.equal((await read(x,a)).boss,null);
 assert.equal((await x.action(a,'world-battles',{action:'boss-start',...scope(old)})).data.code,'WORLD_BATTLE_SCOPE');
 await battle(x,a,'boss-start',scope(next));
 assert.equal(x.db.prepare("SELECT count(*) n FROM world_battle_rooms WHERE scene LIKE 'hmos:%'").get().n,2);
});

test('入场和回驻地错开站位，成员退洞不分奖励，切场时在途补给不扣钱',async t=>{
 const x=await fixture(t),a=await player(x,'赤云甲'),b=await player(x,'赤云乙');
 const team=(await teams(x,a,'create',{name:'风铃堂'})).team;
 await member(x,b,a,team);await inside(a,team);await inside(b,team);
 const den=scope(team),base=x.profile(b).coins;
 const boss=(await battle(x,a,'boss-start',den)).worldBattles.boss;
 x.advance(R.boss.warnMs);tick(x);
 await battle(x,b,'boss-hit',hit(team,boss.id));
 const delayed=x.hold(b,'/api/world-battles/action',{action:'boss-supply',requestId:x.id(),weapon:'fireball',...den});
 const before=await enter(b,'tang',room(team));delayed.finish();
 assert.equal((await delayed.result).data.code,'WORLD_BATTLE_SCOPE');
 await battle(x,a,'boss-supply',{...den,weapon:'fireball'});
 for(let i=0;i<11;i++){
  await battle(x,a,'boss-hit',hit(team,boss.id));x.advance(R.boss.hitMs);
 }
 assert.equal(x.profile(b).coins,base);assert.equal((await read(x,b)).ammo.fireball,9);
 assert.equal((await read(x,a)).boss.myReward,15);
 const after=await enter(a,'tang',room(team));
 assert.ok(Math.abs(after.self.x-before.self.x)>=100);
 assert.equal(after.self.teamId,team.id);assert.equal(after.players.length,1);
});
