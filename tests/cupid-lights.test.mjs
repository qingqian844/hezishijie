import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function fixture(t,options={}){
 const s=sceneActivity(t,options),{store,actors,tick}=s,p=s.player('星星梨','4'),{account:a,context:ctx,visit}=p;
 const read=()=>store.getCupid(a,ctx).cupid;
 const ask=action=>({action,confirmed:true,ticket:read().ticket,requestId:randomUUID()});
 const post=input=>store.cupidAction(a,typeof input==='string'?ask(input):input,ctx);
 function farmRoom(){
  visit('farm');actors.get(a).owner=a;
  store.savePosition(a,{scene:'farm',server:1,visitOwner:a});
 }
 const farm=b=>store.farmAction(a,b,ctx);
 function plant(){
  farmRoom();
  const cropId='22000002';farm({action:'buy',cropId});
  return {action:'harvest',...farm({action:'sow',cropId,plot:0}).planting};
 }
 const grow=()=>{const b=plant();tick(1800000);return farm(b);};
 const seeds=()=>store.getFarm(a).farm.seeds;
 const kunta=()=>store.getKunta(a).kunta;
 const act=(body,context=ctx)=>store.kuntaAction(a,{requestId:randomUUID(),...body},context);
 function enroll(){
  visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1});
  act({action:'enroll',expectedRevision:0});visit('boxSchool');
 }
 const start=()=>({action:'startLight',confirmed:true,scene:p.profile().scene,server:p.profile().server,
  expectedRevision:kunta().revision,requestId:randomUUID()});
 const move=b=>({action:'expeditionTurn',move:'attack',turn:b.turn,expeditionId:b.id,requestId:randomUUID()});
 function win(b=act(start()).kunta.expedition){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<30);tick(501);last=move(b);b=act(last).kunta.expedition;
  }
  assert.equal(b.status,'won');return {b,last};
 }
 function gather(){
  if(!kunta())enroll();else visit('boxSchool');
  for(let i=0;i<6;i++)win();
  visit('4');assert.equal(read().lights.babies,60);
 }
 return {...s,p,a,ctx,read,ask,post,visit,farmRoom,farm,plant,grow,seeds,kunta,act,enroll,start,move,win,gather};
}

test('放飞 · 城东本人确认，同号只生效一次，换站与旧票作废，余额和瓶色只认服务端',async t=>{
 let pause=false;
 const x=fixture(t,{isDeploymentDraining:()=>pause}),{read,a,p,ask,post,visit,actors}=x;
 const other=x.player('贝壳糖','4'),request=await activityApi(t,x);
 const send=(b,q=p)=>request(q,'cupid/action',b);
 const join=ask('lightStart');
 for(const patch of [{amount:10},{bottle:1},{babies:20},{reward:3},{confirmed:false},{action:'add'}])
  assert.equal((await send({...join,...patch})).status,400);
 assert.equal((await send(join,other)).code,'CUPID_CHANGED');
 visit('1');assert.throws(()=>post('lightStart'),{code:'CUPID_EAST'});
 visit('4',20);assert.throws(()=>post(join),{code:'CUPID_CHANGED'});
 visit('4');actors.get(a).server=20;assert.throws(()=>post(join),{code:'CUPID_ROOM'});
 visit('4');const batch=await Promise.all([send(join),send(join)]);
 assert.equal(batch.filter(data=>data.replayed===false).length,1);assert.equal(batch[0].receipt.id,batch[1].receipt.id);
 assert.throws(()=>post({...join,action:'join'}),{code:'CUPID_CONFLICT'});
 assert.throws(()=>post('join'),{code:'CUPID_ROUTE'});
 assert.throws(()=>post('lightFly'),{code:'CUPID_BABIES'});
 assert.throws(()=>post('lightGift'),{code:'CUPID_DARK'});
 pause=true;assert.equal(post(join).replayed,true);assert.throws(()=>post('lightPause'),{code:'CUPID_PAUSE'});
 assert.equal(read().lights.flights,0);assert.equal(read().lights.active,true);
});

test('农收 · 半途从旧三瓶转入，成熟地块只算一次，失败回滚，两路来回不清账',t=>{
 const {post,read,db,visit,farm,plant,grow,tick}=fixture(t);
 const join=post('join').receipt;assert.equal(grow().cupid.slot,1);const before=read().finds;
 visit('4');post('lightStart');const order=plant();
 assert.throws(()=>farm(order),{code:'CROP_NOT_READY'});tick(1800000);
 db.exec("CREATE TRIGGER break_find BEFORE INSERT ON cupid_light_finds BEGIN SELECT RAISE(ABORT,'stop find');END");
 assert.throws(()=>farm(order),/stop find/);db.exec('DROP TRIGGER break_find');
 const one=farm(order);assert.equal(one.cupid,undefined);assert.equal(one.lights.amount,5);
 assert.match(one.message,/爱心宝宝 \+5/);assert.deepEqual(farm(order).lights,one.lights);
 assert.equal(read().lights.babies,5);assert.deepEqual(read().finds,before);
 visit('4');assert.throws(()=>post('lightFly'),{code:'CUPID_BABIES'});post('lightPause');
 assert.equal(grow().cupid.slot,2);assert.deepEqual(read().join,join);assert.equal(read().lights.babies,5);
 visit('4');post('lightStart');grow();assert.equal(read().lights.babies,10);
 assert.equal(read().finds.length,2);assert.throws(()=>post('lightFly'),{code:'CUPID_EAST'});
 visit('4');assert.equal(post('lightFly').receipt.babies,0);
});

test('战兔 · 六入口实战，需在场、帽子、确切回合；胜利给十颗不串小庄或其他结算',async t=>{
 const x=fixture(t,{legacyQuayGifts:true}),{store,p,a,read,visit,post,kunta,act,start,enroll,win}=x;
 const http=await activityApi(t,x);
 enroll();assert.throws(()=>act(start()),{code:'CUPID_ROUTE'});
 visit('4');post('lightStart');
 visit('5');assert.throws(()=>act(start()),{code:'EXPEDITION_LIGHT'});
 const pasture=act({action:'startRabbit',scene:'5',server:1,confirmed:true,envoy:false,expectedRevision:kunta().revision}).kunta;
 assert.equal(win(pasture.expedition).b.receipt.rabbitEnvoy,false);
 assert.equal(read().lights.babies,0);const before=kunta();
 for(const scene of ['boxSchool','illusionSwamp','gravelDesert','jurassicForest','deepSea','blackHole']){
  visit(scene);
  if(scene==='deepSea'||scene==='blackHole'){
   assert.throws(()=>act(start()),{code:'EXPEDITION_GEAR'});
   const hat=scene==='deepSea'?'shark':'space';visit(hat==='space'?'mall':'matou');
   assert.equal((await http(p,'claims',{claim:hat})).status,200);
   store.updateProfile(a,{outfit:{hat}});visit(scene);
  }
  const begin=start();
  assert.throws(()=>act(begin,{}),{code:'EXPEDITION_PRESENCE'});
  for(const overrides of [{amount:10},{server:20},{gate:1},{confirmed:false},{scene:'5'}])
   assert.throws(()=>act({...begin,...overrides}));
  const b=act(begin).kunta.expedition;assert.ok(act(begin).replayed);
  assert.equal(b.target.key,'event:light');assert.equal(b.rules.energy,0);
  const {last,b:result}=win(b),r=result.receipt;
  assert.equal(r.lights.amount,10);assert.equal(r.lights.source,'rabbit');
  assert.deepEqual(act(last).kunta.expedition.receipt,r);assert.equal(act(last).replayed,true);
  assert.equal(r.xpAdded,0);assert.equal(r.first,false);
  for(const key of ['rabbitEnvoy','summer','nianPoints','mask','fortune','bounty','cardUsed','material','assist','tickets'])
   assert.equal(r[key],undefined);
 }
 assert.equal(read().lights.babies,60);assert.deepEqual(kunta().rabbit.first,before.rabbit.first);
 assert.deepEqual(kunta().explored,before.explored);assert.equal(kunta().totalXp,before.totalXp);
});

test('断线和撤退 · 续打只认原场。切站、超时、主动退出及战败不留宝宝',t=>{
 const {post,enroll,act,start,move,win,read,visit,kunta,tick,now,db,a}=fixture(t);
 post('lightStart');enroll();
 for(const status of ['scope-left','expired','abandoned','lost','won']){
  const b=act(start()).kunta.expedition;
  assert.throws(()=>act(move(b),{}),{code:'EXPEDITION_PRESENCE'});
  if(status==='scope-left')visit('boxSchool',20);
  if(status==='expired')tick(b.expiresAt-now());
  if(status==='abandoned')act({action:'leaveExpedition',expeditionId:b.id});
  if(status==='lost'){
   db.prepare("UPDATE kunta_state SET data=json_set(data,'$.expedition.playerHp',1) WHERE account=?").run(a);
   tick(501);act(move(b));
  }
  if(status==='won')win(b);
  assert.equal(kunta().expedition.status,status);
  assert.equal(read().lights.babies,status==='won'?10:0);
 }
});

test('六签 · 每次扣十得一颗棉花种子，重复不重算亮瓶，礼包与快线互斥，重开可查原单',async t=>{
 const x=fixture(t),{visit,grow,read,post,ask,gather,seeds,p,a,ctx,filename,actors,now,db}=x;
 const request=await activityApi(t,x);
 post('join');for(let i=0;i<3;i++)grow();visit('4');assert.ok(read().available);
 post('lightStart');gather();const base=seeds(),old=read().finds;
 assert.ok(!read().available);
 const failed=ask('lightFly');
 db.exec("CREATE TRIGGER break_flight BEFORE INSERT ON cupid_light_log BEGIN SELECT RAISE(ABORT,'stop flight');END");
 assert.throws(()=>post(failed),/stop flight/);
 assert.deepEqual(seeds(),base);assert.equal(read().lights.babies,60);
 db.exec('DROP TRIGGER break_flight');
 const seen=[0,0,0],hits=[];
 for(let i=1;i<=6;i++){
  const b=ask('lightFly'),flight=post(b),r=flight.receipt;
  assert.equal(r.flight,i);assert.equal(r.babies,60-i*10);assert.equal(r.repeat,seen[r.bottle-1]!==0);
  seen[r.bottle-1]++;assert.deepEqual(seen,read().lights.lit);assert.deepEqual(post(b).receipt,r);
  hits.push(b);assert.equal(seeds()['22000001'],(base['22000001']??0)+i);
  assert.throws(()=>post({...b,requestId:randomUUID()}),{code:'CUPID_CHANGED'});
 }
 assert.deepEqual(seen,[2,2,2]);assert.equal(post(hits[0]).receipt.flight,1);
 const gift=ask('lightGift'),pair=await Promise.all([request(p,'cupid/action',gift),request(p,'cupid/action',gift)]);
 assert.equal(pair.filter(r=>r.replayed===false).length,1);assert.equal(pair[0].receipt.id,pair[1].receipt.id);
 assert.equal(seeds()['22000002'],(base['22000002']??0)+3);assert.equal(seeds()['22000003'],(base['22000003']??0)+3);
 assert.throws(()=>post('lightGift'),{code:'CUPID_TAKEN'});post('lightPause');
 assert.deepEqual(read().finds,old);assert.ok(!read().available);
 assert.throws(()=>post('claim'),{code:'CUPID_TAKEN'});
 const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const again=boot.cupidAction(a,gift,ctx);
  assert.ok(again.replayed);assert.deepEqual(again.receipt,pair[0].receipt);
  assert.deepEqual(boot.getFarm(a).farm.seeds,seeds());
 }finally{boot.close();}
});

test('旧礼已领 · 原帽与凭据原样保留，放飞能继续，不能再领个人礼包',t=>{
 const {post,ask,visit,grow,gather,read,p}=fixture(t);
 post('join');for(let i=0;i<3;i++)grow();visit('4');
 const old=ask('claim'),paid=post(old),before=read();
 post('lightStart');gather();for(let i=0;i<6;i++)post('lightFly');
 const l=read().lights;assert.deepEqual(l.lit,[2,2,2]);
 assert.throws(()=>post('lightGift'),{code:'CUPID_TAKEN'});
 assert.equal(post(old).replayed,true);assert.deepEqual(post(old).receipt,paid.receipt);
 assert.deepEqual(read().finds,before.finds);assert.deepEqual(read().claim,before.claim);
 assert.equal(p.profile().inventory.caps.filter(row=>String(row[0])==='10272').length,1);
 post('lightPause');post('lightStart');gather();
 for(let i=0;i<6;i++)assert.equal(post('lightFly').receipt.repeat,true);
 assert.deepEqual(read().lights.lit,[4,4,4]);
});
