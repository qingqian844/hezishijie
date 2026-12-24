import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';
import {ALL_SPECIES,CLASSICS,SPIRIT_RULES} from '../server/spirit-catalog.mjs';

const id='frostDrop',scene='spiritRoom';
function nursery(t,hasStarter=true){
 const x=sceneActivity(t),{store,actors}=x,a=x.player('小冰湖',scene),{account,context}=a;
 const visit=(server=20,owner=account)=>{
  a.visit(scene,server);actors.get(account).owner=owner;
  store.savePosition(account,{scene,server,visitOwner:owner});
 };
 visit();
 if(hasStarter)store.chooseStarterSpirit(account,'seedBaby');
 const read=()=>store.getSpirits(account).spirits,act=b=>store.spiritAction(account,b,context);
 const body=()=>({action:'claimSummerEgg',server:a.profile().server,expectedRevision:a.profile().revision,
   confirmed:true,requestId:randomUUID()});
 return {...x,a,account,visit,read,act,body};
}
test('暑期精灵蛋 · 先选初始蛋，未孵也能领，两个独立蛋位，不能购买或加入首领轮换',t=>{
 const {store,account,act,read,body}=nursery(t,false);
 assert.equal(ALL_SPECIES.find(s=>s.id===id).name,'冰冰小不点');
 assert.deepEqual(CLASSICS.map(s=>s.id),['teddyBear','luckyCat','iceCone']);
 assert.throws(()=>store.chooseStarterEgg(account,id,'manual'),{code:'INVALID_SPIRIT'});
 assert.equal(read().summerEgg.starter,true);assert.throws(()=>act(body()),{code:'SUMMER_EGG_STARTER'});
 store.chooseStarterEgg(account,'numbMonkey','manual');
 assert.equal(read().summerEgg.starter,false);assert.throws(()=>act({action:'buyEgg',id}),{code:'INVALID_SPIRIT'});
 assert.throws(()=>act({action:'claimLevelEgg',id,confirmed:true,expectedRevision:body().expectedRevision,server:20}),{code:'INVALID_SPIRIT'});
 const r=act(body());assert.equal(r.claimed.id,id);assert.equal(r.spirits.levelGift.claimed,null);
 assert.deepEqual(read().eggs.map(e=>[e.id,e.manual,e.startedAt,e.starter]),[['numbMonkey',true,null,true],[id,true,null,false]]);
 assert.ok(!read().discovered.includes(id));
});

test('暑期精灵蛋 · 两端同时领只有一枚，孵化取回、放生与跨站重开保留原记录',async t=>{
 const x=nursery(t),{a,account,body,read,tick,act,visit,filename,actors,now}=x;
 const api=await activityApi(t,x),claim=body(),before=a.profile();
 const pair=await Promise.all([api(a,'spirits/action',claim),api(a,'spirits/action',claim)]);
 assert.deepEqual(pair.map(r=>r.status),[200,200]);
 const {claimed}=pair[0],{eggId}=claimed;assert.equal(claimed.id,id);assert.equal(claimed.requestId,claim.requestId);
 assert.deepEqual(pair[1].claimed,claimed);assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
 assert.equal((await api(a,'spirits')).spirits.eggs.length,1);
 assert.throws(()=>act(body()),{code:'SUMMER_EGG_TAKEN'});
 assert.throws(()=>act({action:'hatch',eggId}),{code:'EGG_NOT_STARTED'});
 act({action:'startHatch',eggId});tick(SPIRIT_RULES.hatchMs-1);
 assert.throws(()=>act({action:'hatch',eggId}),{code:'EGG_NOT_READY'});tick(1);
 const {hatched,spirits}=act({action:'hatch',eggId});assert.equal(hatched.id,id);
 assert.equal(hatched.location,'storage');assert.ok(spirits.discovered.includes(id));
 assert.equal(spirits.owned.find(s=>s.id===id).level,1);
 assert.equal(before.coins,a.profile().coins);assert.equal(before.spirit,a.profile().spirit);
 const instanceId=hatched.instanceId;
 act({action:'release',instanceId});assert.ok(read().discovered.includes(id));
 const after=a.profile();assert.equal(act(claim).replayed,true);assert.deepEqual(a.profile(),after);
 assert.equal(read().eggs.length,0);
 visit(1);assert.equal(read().summerEgg.claimed.eggId,eggId);
 assert.throws(()=>act(claim),{code:'BOSS_LOCATION'});
 assert.throws(()=>act(body()),{code:'SUMMER_EGG_TAKEN'});visit();
 const second=createStore({filename,now,getLiveActor:k=>actors.get(k)});t.after(()=>second.close());
 const old=second.spiritAction(account,claim,a.context);assert.equal(old.replayed,true);
 assert.deepEqual(old.claimed,claimed);assert.equal(old.spirits.eggs.length,0);
});

test('暑期精灵蛋 · 拒绝非本人房间、迟到的确认、交互中领取与指定蛋、数量、价格和时间',t=>{
 const {actors,read,act,a,account,body,visit,player}=nursery(t);
 const self=actors.get(account),other=player('河对岸',scene),cmd=body();
 for(const change of [{sessionId:'lost'},{scene:'1'},{owner:other.account},{server:1}]){
  actors.set(account,{...self,...change});assert.throws(()=>act(cmd),{code:'BOSS_LOCATION'});
 }
 actors.set(account,{...self,spiritInteraction:true});assert.throws(()=>act(cmd),{code:'SPIRIT_BUSY'});
 actors.set(account,{...self,teamId:3});assert.throws(()=>act(cmd),{code:'SUMMER_EGG_ROOM'});
 visit(20,other.account);assert.equal(read().summerEgg,undefined);assert.throws(()=>act(cmd),{code:'BOSS_LOCATION'});
 visit();a.visit('1');assert.equal(read().summerEgg,undefined);visit();
 for(const patch of [{id},{eggId:'custom'},{claimedAt:0},{amount:10},{starter:true},{price:0},{owner:other.account}])
  assert.throws(()=>act({...body(),...patch}),{code:'SPIRIT_FIELDS'});
 for(const patch of [{requestId:''},{requestId:'bad/ticket00000000'},{confirmed:1},{expectedRevision:-1},{server:'20'}])
  assert.throws(()=>act({...body(),...patch}),{code:'SUMMER_EGG_FORM'});
 assert.throws(()=>act({...body(),expectedRevision:a.profile().revision+1}),{code:'SPIRIT_CHANGED'});
 assert.equal(read().eggs.length,0);assert.equal(read().summerEgg.claimed,null);
 assert.equal(act(body()).claimed.id,id);
});

test('暑期精灵蛋 · 写入失败撤回，满仓不占名额，整理后可以正常领',t=>{
 const {account,a,db,read,act,body}=nursery(t),before=a.profile(),cmd=body();
 db.exec("CREATE TRIGGER stop_ice BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'save failed'); END");
 assert.throws(()=>act(cmd),/save failed/);db.exec('DROP TRIGGER stop_ice');
 assert.deepEqual(a.profile(),before);assert.equal(read().eggs.length,0);assert.equal(read().summerEgg.claimed,null);
 act({action:'buyEgg',id:'dropBaby',incubation:'manual'});const current=body();
 const set=db.prepare("UPDATE spirit_state SET data=json_set(data,'$.eggs',json(?)) WHERE account=?");
 const eggs=Array.from({length:SPIRIT_RULES.maxOwned-1},()=>({eggId:randomUUID(),id:'dropBaby',manual:true,starter:false,startedAt:null,readyAt:null}));
 assert.equal(set.run(JSON.stringify(eggs),account).changes,1);assert.equal(read().summerEgg.space,false);
 assert.throws(()=>act(current),{code:'SPIRIT_CAPACITY'});assert.equal(read().summerEgg.claimed,null);
 set.run(JSON.stringify(eggs.slice(1)),account);assert.equal(read().summerEgg.space,true);
 assert.equal(act(current).claimed.id,id);assert.equal(read().eggs.length,eggs.length);
});

test('暑期精灵蛋 · 孵出后可进背包、出战与点亮图鉴，普通战斗不再领蛋',t=>{
 const {read,act,body,tick,account,a,store}=nursery(t),{eggId}=act(body()).claimed;
 act({action:'startHatch',eggId});tick(SPIRIT_RULES.hatchMs);
 const {instanceId}=act({action:'hatch',eggId}).hatched;
 act({action:'carry',instanceId});const owned=()=>read().owned.find(e=>e.instanceId===instanceId);
 assert.equal(owned().location,'bag');assert.equal(owned().id,id);
 assert.equal(store.getSummerStars(account,a.context).summerStars.stars,0);
 let fight=act({action:'startFight',instanceId,mode:'trial'}).fight;
 assert.equal(fight.player.id,id);assert.equal(fight.player.name,'冰冰小不点');
 while(fight.status==='active'){
  assert.ok(fight.turn<60);
  fight=act({action:'fightTurn',fightId:fight.fightId,expectedTurn:fight.turn,move:'element'}).spirits.fight;
 }
 assert.equal(fight.status,'won');assert.ok(owned().xp>0);
 assert.deepEqual(read().eggs,[]);assert.equal(read().summerEgg.claimed.eggId,eggId);
 assert.equal(read().owned.filter(s=>s.id===id).length,1);
 assert.ok(!read().evolutions.some(e=>e.instanceId===instanceId));assert.equal(read().levelGift.claimed,null);
});
