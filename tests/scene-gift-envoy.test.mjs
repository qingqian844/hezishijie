import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const dayMs=86400000;
const seed='22000022';
function farm(t){
 const x=sceneActivity(t),{store}=x,a=x.player('花花园丁','farm');
 const state=()=>store.getSceneGifts(a.account,'farm').sceneGifts;
 const claim=(body,ctx=a.context)=>store.claimSceneGift(a.account,'farm',body,ctx);
 const gift=(patch={})=>({tier:'envoy',server:1,requestId:randomUUID(),day:state().day,...patch});
 const stock=()=>store.getFarm(a.account).farm.seeds;
 function trial(){
  a.visit('4');
  const {day,slot,ticket}=store.getDreamTrial(a.account,a.context).trial;
  const {receipt}=store.dreamTrialAction(a.account,{day,slot,ticket,confirmed:true,action:'claim',requestId:randomUUID()},a.context);
  a.visit('farm');return receipt;
 }
 return {...x,a,state,stock,trial,claim,gift};
}

test('本人农场两档独立，先领普通再去城东开通也不漏领，不混用请求号',async t=>{
 const x=farm(t),{a,stock,state,trial,gift,store}=x,send=await activityApi(t,x);
 const path='farm/gifts/claim',start=stock(),first=state(),req=gift();
 assert.equal(first.envoy.expiresAt,null);assert.equal(first.envoy.canClaim,false);
 assert.equal((await send(a,path,req)).status,409);
 for(const patch of [{tier:'star'},{tier:'ordinary'},{server:0},{quantity:5},{server:undefined},{owner:a.account}])
  assert.equal((await send(a,path,gift(patch))).status,400);
 const plain={day:req.day,requestId:randomUUID()};
 const normal=await send(a,path,plain);
 assert.equal(normal.status,200);assert.equal(normal.sceneGifts.claimed,true);assert.equal(normal.receipt.tier,undefined);
 const {expiresAt}=trial(),ready=(await send(a,'farm/gifts')).sceneGifts;
 assert.equal(ready.envoy.expiresAt,expiresAt);assert.ok(ready.claimed&&ready.envoy.canClaim);
 assert.deepEqual(ready.envoy.today,[{id:seed,quantity:1}]);assert.deepEqual(ready.envoy.tomorrow,[{id:seed,quantity:2}]);
 assert.equal((await send(a,path,gift({requestId:plain.requestId}))).status,409);
 const [one,two]=await Promise.all([send(a,path,req),send(a,path,req)]);
 assert.deepEqual([one.replayed,two.replayed].sort(),[false,true]);assert.deepEqual(one.receipt,two.receipt);
 assert.equal(one.receipt.tier,'envoy');assert.equal(one.receipt.server,1);assert.deepEqual(one.receipt.items,ready.envoy.today);
 assert.equal(one.sceneGifts.envoy.claimId,one.receipt.id);assert.equal(one.sceneGifts.claimId,normal.receipt.id);
 assert.equal((await send(a,path,gift())).status,409);
 assert.equal((await send(a,path,{day:req.day,requestId:req.requestId})).status,409);
 assert.deepEqual(stock(),{...start,'22000001':(start['22000001']??0)+2,[seed]:(start[seed]??0)+1});
 a.visit('garage');assert.equal(store.getSceneGifts(a.account,'garage').sceneGifts.envoy.canClaim,true);
 assert.equal((await send(a,'garage/gifts/claim',req)).status,409);
 assert.equal((await send(a,'garage/gifts/claim',gift())).status,200);
});

test('跨北京零点、开着面板到期和补领，是否连续只看本人当天实际进入',t=>{
 const {trial,state,a,tick,claim,stock,gift,now}=farm(t);
 const {expiresAt}=trial(),old=gift(),p=claim(old);
 assert.equal(state().claimed,false);
 tick(13*3600000);assert.equal(state().streakDays,0);
 assert.throws(()=>claim(gift()),{code:'SCENE_GIFT_ENTRY'});
 a.visit('farm');assert.equal(state().streakDays,2);assert.deepEqual(state().envoy.today,p.sceneGifts.envoy.tomorrow);
 assert.equal(claim(old).replayed,true);assert.equal(state().envoy.claimed,false);
 assert.throws(()=>claim({...old,requestId:randomUUID()}),{code:'SCENE_GIFT_NEW_DAY'});
 const second=gift();tick(expiresAt-now());
 assert.throws(()=>claim(second),{code:'SCENE_GIFT_ENVOY'});assert.equal(stock()[seed],1);
 trial();assert.equal(claim(second).receipt.items[0].quantity,2);
 tick(dayMs);a.visit('farm');trial();assert.equal(state().streakDays,3);
 const third=gift();assert.equal(claim(third).receipt.items[0].quantity,3);assert.equal(stock()[seed],6);
 tick(dayMs);a.visit('farm');assert.equal(state().streakDays,4);
 assert.equal(claim(gift()).receipt.items[0].quantity,3);
 tick(dayMs*2);a.visit('farm');assert.equal(state().streakDays,1);
 assert.equal(state().envoy.today[0].quantity,1);assert.equal(claim(gift()).receipt.items[0].quantity,1);
 assert.equal(stock()[seed],10);
});

test('访客、换站、离线和并发请求不能越过本人资格或增发，未结算仍能领取',async t=>{
 const x=farm(t),{trial,state,a,claim,db,actors,gift,stock,store}=x;
 const b=x.player('悠悠','farm');trial();const req=gift(),before=stock(),revision=a.profile().revision;
 assert.throws(()=>claim(req,b.context),{code:'SCENE_GIFT_ENTRY'});
 assert.throws(()=>claim({...req,server:2}),{code:'SCENE_GIFT_ENTRY'});
 actors.get(a.account).owner=b.account;
 assert.throws(()=>claim(req),{code:'SCENE_GIFT_ENTRY'});
 store.savePosition(a.account,{scene:'farm',server:1,visitOwner:b.account});
 assert.equal(state().envoy.canClaim,false);assert.throws(()=>claim(req),{code:'SCENE_GIFT_ENTRY'});
 assert.deepEqual(stock(),before);a.visit('farm');const profile=a.profile();
 db.exec("CREATE TRIGGER gift_block BEFORE INSERT ON scene_envoy_gifts BEGIN SELECT RAISE(ABORT,'gift-failed'); END");
 assert.throws(()=>claim(req),/gift-failed/);assert.equal(state().envoy.canClaim,true);
 assert.equal(a.profile().revision,profile.revision);assert.deepEqual(stock(),before);assert.ok(profile.revision>=revision);
 db.exec('DROP TRIGGER gift_block');
 const send=await activityApi(t,x);
 const replies=await Promise.all([req,gift()].map(body=>send(a,'farm/gifts/claim',body)));
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
 assert.equal(stock()[seed],(before[seed]??0)+1);assert.equal(state().canClaim,true);
 assert.equal(store.getSceneGifts(b.account,'farm').sceneGifts.envoy.claimed,false);
});

test('爱心泡泡仓满不盖章，普通种子仍可独立领取',t=>{
 const {trial,state,claim,stock,gift,db,a}=farm(t);trial();const req=gift();
 claim({requestId:randomUUID(),day:state().day});
 const quantity=db.prepare(`UPDATE farms SET data=json_set(data,'$.seeds."22000022"',?) WHERE account=?`);
 quantity.run(9999,a.account);
 assert.throws(()=>claim(req),{code:'SEED_CAPACITY'});assert.equal(stock()[seed],9999);
 assert.equal(state().envoy.canClaim,true);assert.equal(state().claimed,true);
 quantity.run(9998,a.account);claim(req);assert.equal(stock()[seed],9999);
});
