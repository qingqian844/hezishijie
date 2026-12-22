import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const dayMs=86400000,room='spiritRoom';
function setup(t){
 const x=sceneActivity(t),{store,player,actors}=x,a=player('晨光','home'),b=player('暖风','home');
 function enter(owner=a.account,server=1){
  actors.set(a.account,{account:a.account,sessionId:a.context.sessionId,scene:room,owner,server});
  store.savePosition(a.account,{scene:room,server,visitOwner:owner});
 }
 const view=()=>store.getSceneGifts(a.account,room).sceneGifts;
 const spirit=()=>store.getSpirits(a.account).spirits;
 const act=body=>store.spiritAction(a.account,body,a.context);
 const gift=(tier,patch)=>({requestId:randomUUID(),server:1,day:view().day,...(tier?{tier}:{}),...patch});
 const claim=(body,ctx=a.context)=>store.claimSceneGift(a.account,room,body,ctx);
 function trial(){
  a.visit('4');const {day,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
  const {receipt}=store.dreamTrialAction(a.account,{day,slot,ticket,confirmed:true,action:'claim',requestId:randomUUID()},a.context);
  enter();return receipt;
 }
 const stock=()=>Object.fromEntries(spirit().medicines.map(({id,count})=>[id,count]));
 return {...x,a,b,enter,view,spirit,act,gift,claim,trial,stock};
}

test('小屋普通礼包按本人连续进入计算，未领也累计，与农场、在线奖励和初始精灵各自独立',t=>{
 const {store,a,enter,view,stock,tick,claim,gift,spirit}=setup(t);
 const first=view();assert.equal(first.streakDays,0);assert.equal(first.canClaim,false);
 assert.equal(first.envoy.canClaim,false);assert.deepEqual(first.today,[{id:'spring',quantity:1}]);
 assert.deepEqual(stock(),{});enter();enter();assert.equal(view().streakDays,1);const preview=view().tomorrow;
 assert.equal(store.getSceneGifts(a.account,'farm').sceneGifts.streakDays,0);
 tick(dayMs);assert.equal(view().streakDays,0);assert.throws(()=>claim(gift()),{code:'SCENE_GIFT_ENTRY'});
 enter();assert.equal(view().streakDays,2);assert.deepEqual(view().today,preview);
 const second=claim(gift());assert.deepEqual(stock(),{spring:1,leaf:1});
 assert.equal(spirit().canChooseStarter,true);assert.equal(spirit().owned.length,0);
 assert.equal(store.getSceneGifts(a.account,'garage').sceneGifts.streakDays,0);
 tick(dayMs);enter();assert.deepEqual(view().today,second.sceneGifts.tomorrow);claim(gift());
 assert.deepEqual(stock(),{spring:3,leaf:2});
 tick(2*dayMs);enter();assert.equal(view().streakDays,1);claim(gift());
 assert.deepEqual(stock(),{spring:4,leaf:2});
});

test('小屋两档真实 HTTP，拒绝跨档套取与过期资格，已消费药品重发或重启均不能补回',async t=>{
 const x=setup(t),{a,b,trial,store,gift,stock,spirit,act,view,filename,now,tick,claim}=x,api=await activityApi(t,x);
 const path='spirits/gifts',send=body=>api(a,path+'/claim',body);
 const {expiresAt}=trial();const {egg}=store.chooseStarterEgg(a.account,'numbMonkey');act({action:'instantHatch',eggId:egg.eggId});
 const pre=stock(),money=a.profile().coins;
 assert.equal((await api(null,path)).status,401);assert.equal((await api(a,path+'?owner='+b.account)).status,400);
 const read=await api(a,path);assert.ok(read.sceneGifts.canClaim&&read.sceneGifts.envoy.canClaim);
 const premium=gift('envoy'),normal=gift();
 for(const change of [{tier:'bad'},{items:[]},{amount:12},{server:undefined},{owner:b.account}]){
  assert.equal((await send({...normal,...change})).status,400);
 }
 const pair=await Promise.all([send(premium),send(premium)]);assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
 assert.equal(view().claimed,false);assert.deepEqual(stock(),{...pre,berry:pre.berry+1});
 assert.equal((await send({...normal,requestId:premium.requestId})).status,409);
 const got=await send(normal);assert.equal(got.status,200);assert.equal(got.receipt.server,1);
 assert.equal(got.receipt.scene,room);assert.equal(got.receipt.id,view().claimId);
 assert.deepEqual(stock(),{...pre,berry:pre.berry+1,spring:1});assert.equal(a.profile().coins,money);
 assert.equal((await send(gift())).status,409);assert.equal((await send(gift('envoy'))).status,409);
 const s=spirit(),instanceId=s.owned[0].instanceId;
 let f=act({action:'startFight',mode:'course',stage:1,instanceId,day:s.course.day,entries:0}).spirits.fight;
 while(f.status==='active')f=act({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
 const mp=spirit().owned[0].mp;
 act({action:'useMedicine',medicineId:'spring',instanceId,expectedRevision:a.profile().revision});
 assert.equal(spirit().owned[0].mp,mp+15);assert.equal(stock().spring,undefined);
 assert.equal((await send(normal)).replayed,true);assert.equal(stock().spring,undefined);
 const boot=createStore({filename,now});
 try{
  assert.equal(boot.getSceneGifts(a.account,room).sceneGifts.claimId,got.receipt.id);
  assert.equal(boot.getSpirits(a.account).spirits.medicines.some(m=>m.id==='spring'),false);
 }finally{boot.close();}
 tick(expiresAt-now());x.enter();assert.equal(view().envoy.expiresAt,null);
 assert.equal(claim(premium).replayed,true);assert.equal(view().envoy.claimed,false);
 assert.throws(()=>claim(gift('envoy')),{code:'SCENE_GIFT_ENVOY'});
 assert.equal(stock().berry,pre.berry+1);
});

test('访客、其他房主、另一站台和失联会话都不计作自己的小屋领奖，跨场景请求号冲突',t=>{
 const {a,b,enter,claim,gift,view,stock,actors,store}=setup(t);
 enter(b.account);assert.equal(view().inScene,false);assert.equal(view().streakDays,0);
 assert.equal(store.getSceneGifts(b.account,room).sceneGifts.streakDays,0);
 assert.throws(()=>claim(gift()),{code:'SCENE_GIFT_ENTRY'});
 enter();const body=gift();assert.throws(()=>claim(body,b.context),{code:'SCENE_GIFT_ENTRY'});
 actors.get(a.account).owner=b.account;
 assert.throws(()=>claim(body),{code:'SCENE_GIFT_ENTRY'});
 enter(a.account,2);assert.throws(()=>claim(body),{code:'SCENE_GIFT_ENTRY'});
 assert.deepEqual(stock(),{});enter();claim(body);
 a.visit('farm');const {day,requestId}=body;
 assert.throws(()=>store.claimSceneGift(a.account,'farm',{day,requestId}),{code:'SCENE_GIFT_CONFLICT'});
 assert.equal(store.getSceneGifts(a.account,'farm').sceneGifts.canClaim,true);
});

test('药品与收据一起回滚，开战中领药不重置回合或提前结算',t=>{
 const {a,trial,store,db,spirit,act,stock,gift,claim,view}=setup(t);
 trial();store.chooseStarterSpirit(a.account,'numbMonkey');
 const row=spirit(),instanceId=row.owned[0].instanceId;
 act({action:'startFight',mode:'course',stage:1,instanceId,day:row.course.day,entries:0});
 const fight=spirit().fight,prior=stock(),before=a.profile(),body=gift('envoy');
 db.exec("CREATE TRIGGER stop_gift BEFORE INSERT ON scene_envoy_gifts BEGIN SELECT RAISE(ABORT,'no-receipt'); END");
 assert.throws(()=>claim(body),/no-receipt/);assert.deepEqual(stock(),prior);assert.deepEqual(a.profile(),before);
 assert.ok(view().envoy.canClaim);db.exec('DROP TRIGGER stop_gift');
 claim(body);assert.deepEqual(spirit().fight,fight);assert.equal(spirit().course.entries,1);assert.equal(spirit().course.compass.count,0);
 const normal=gift();db.exec("CREATE TRIGGER no_stamp BEFORE UPDATE ON spirit_gift_days BEGIN SELECT RAISE(ABORT,'no-stamp'); END");
 assert.throws(()=>claim(normal),/no-stamp/);assert.equal(stock().spring,prior.spring);assert.equal(view().canClaim,true);
 db.exec('DROP TRIGGER no_stamp');claim(normal);assert.equal(stock().spring,(prior.spring??0)+1);
 assert.deepEqual(spirit().fight,fight);
});
