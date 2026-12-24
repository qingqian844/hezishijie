import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {SPIRIT_RULES} from '../server/spirit-catalog.mjs';
import {school} from './helpers/spirit-retreat.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const duration=600000;

test('吉祥仙境 · 小屋普通精灵吸收整十分钟才可手动接回。中断、提前一毫秒、重复收取不多发',async t=>{
 const s=school(t),{a,account,context,read,request,starter,tick,stars,store,pets,pet,receipts}=s;
 const call=await activityApi(t,s),route='spirits/retreat',post=q=>call(a,route+'/action',q);
 assert.equal((await call(null,route)).status,401);
 assert.equal((await call(a,route+'?owner='+account)).status,400);
 assert.equal((await call(a,route)).retreat.pets[0].instanceId,starter);
 assert.equal(read().balance,0);assert.equal(read().duration,duration);
 const start=request(),startAt=s.now(),entered=await post(start);
 assert.equal(entered.status,200);
 const run=entered.receipt.run;
 assert.deepEqual([run.startedAt,run.readyAt,run.id,run.bottles],[startAt,startAt+duration,'dropBaby',0]);
 assert.equal(pets().meditating,starter);assert.ok(read().pets[0].busy);
 assert.equal(store.spiritAvailable(account,starter),false);
 for(const action of ['train','release','store'])assert.throws(()=>pet({action,instanceId:starter}),{code:'SPIRIT_BUSY'});
 assert.ok((await post(start)).replayed);
 const take=request('take'),cancel=request('cancel');
 tick(duration-1);
 assert.throws(()=>s.post(take),{code:'RETREAT_EARLY'});assert.equal(read().balance,0);
 tick(1);
 assert.throws(()=>s.post(cancel),{code:'RETREAT_READY'});
 const replies=await Promise.all([post(take),post(take)]);
 assert.equal(replies.filter(r=>r.replayed).length,1);
 const {retreat,receipt}=replies[0];
 assert.deepEqual(replies[1].receipt,receipt);
 assert.deepEqual([receipt.xp,receipt.levels,receipt.levelAfter,receipt.earned,receipt.balance],[40,1,2,100,100]);
 assert.equal(retreat.active,null);assert.equal(pets().meditating,undefined);
 assert.equal(retreat.pets[0].xp,40);assert.equal(receipt.summer,undefined);
 assert.equal(stars().stars,0);assert.equal(stars().bottles,0);assert.equal(receipts(),2);
 assert.equal(store.spiritAvailable(account,starter),true);
 assert.equal((await post({...take,requestId:randomUUID()})).status,409);
 assert.ok((await post(start)).replayed);assert.equal(read().active,null);
 assert.equal(a.profile().coins,3000);
});

test('吉祥仙境 · 同一轮不能在院子和小屋同时开始，普通仙境十分钟实收 300，合并奶瓶榜不重复点星',t=>{
 const {store,account,context,a,read,post,request,ice,visit,tick,stars}=school(t);
 const id=ice(),home=()=>store.getSpiritParadise(account,context).paradise;
 const short=body=>store.spiritParadiseAction(account,body,context);
 const quick=()=>({action:'start',version:1,server:1,mode:'ordinary',instanceId:id,confirmed:true,
  requestId:randomUUID(),expectedRevision:a.profile().revision});
 const run=post(request('enter',id)).receipt.run;
 assert.equal(run.bottles,300);
 const take=request('take');
 visit('home');assert.equal(home().retreat,true);
 assert.throws(()=>short(quick()),{code:'PARADISE_ACTIVE'});
 assert.throws(()=>post(take),{code:'PARADISE_HOME'});
 tick(duration);visit();
 const paid=post(take).receipt;
 assert.equal(paid.summer.amount,300);assert.equal(paid.summer.lit,true);
 assert.equal(post(take).replayed,true);assert.equal(read().balance,100);
 visit('home');assert.equal(home().board.today.mine.amount,300);
 const entered=short(quick()).receipt.run;
 visit();assert.equal(read().short,true);
 assert.throws(()=>post(request()),{code:'RETREAT_ACTIVE'});
 tick(60000);visit('home');
 const finished=short({action:'collect',version:1,server:1,runId:entered.runId,confirmed:true,requestId:randomUUID()});
 assert.equal(finished.receipt.summer.lit,false);
 assert.equal(home().board.today.mine.amount,330);assert.equal(stars().bottles,330);assert.equal(stars().stars,1);
 visit();assert.equal(read().balance,100);
});

test('吉祥仙境 · 体验覆盖整十分钟才可选密使房，过期后按进房资格接回，换站和重开不补发',t=>{
 const {account,context,ice,visit,trial,post,request,tick,now,read,filename,actors,stars}=school(t);
 const id=ice();
 assert.throws(()=>post(request('enter',id,'envoy')),{code:'RETREAT_ENVOY'});
 const until=trial();tick(until-duration-now());
 const entered=post(request('enter',id,'envoy')).receipt.run;assert.equal(entered.readyAt,until);
 const old=request('take');
 visit('spiritRoom',20);
 assert.throws(()=>post(old),{code:'PARADISE_HOME'});
 const next=request('take');tick(duration+1);
 const reopened=createStore({filename,now,getLiveActor:id=>actors.get(id)});
 try{
  const {retreat}=reopened.getSpiritRetreat(account,context);
  assert.deepEqual(retreat.active,entered);assert.equal(retreat.until,null);
  const result=reopened.spiritRetreatAction(account,next,context);
  assert.equal(result.receipt.summer.amount,600);
 }finally{reopened.close();}
 assert.equal(post(next).replayed,true);assert.equal(read().balance,100);
 assert.equal(stars().bottles,600);assert.equal(stars().stars,1);
});

test('吉祥仙境 · 逐项校验站台、本人房间、背包、操作编号和版本，取消旧单不能动下一轮',t=>{
 const {read,a,request,db,post,visit,other,actors,starter,account,receipts,pet,ice,pause}=school(t);
 const start=request(),before=a.profile();
 for(const extra of [{server:0},{expectedRevision:-1},{instanceId:0},{confirmed:false},{mode:'crystals'},
  {startedAt:0},{bottles:600},{until:1},{aura:100},{xp:99},{owner:account},{requestId:'x'},{action:'__proto__'}])
  assert.throws(()=>post({...start,...extra}),{code:'RETREAT_FIELDS'});
 assert.deepEqual(a.profile(),before);assert.equal(receipts(),0);
 assert.throws(()=>post({...start,instanceId:'missing'}),{code:'RETREAT_PET'});
 assert.throws(()=>post({...start,server:20}),{code:'PARADISE_HOME'});
 const actor=actors.get(account);
 for(const patch of [{owner:other.account},{scene:'home'},{server:2},{sessionId:'elsewhere'},{teamId:'a'}]){
  actors.set(account,{...actor,...patch});assert.throws(()=>post(start),{code:'PARADISE_HOME'});
 }
 actors.set(account,{...actor,spiritInteraction:true});assert.throws(read,{code:'PARADISE_BUSY'});
 visit('spiritRoom',1,other.account);assert.throws(read,{code:'PARADISE_HOME'});visit();
 const frost=ice();pet({action:'store',instanceId:frost});
 assert.throws(()=>post(request('enter',frost)),{code:'RETREAT_PET'});
 assert.throws(()=>post(start),{code:'RETREAT_CHANGED'});
 pause(true);assert.throws(()=>post(request()),{code:'RETREAT_DRAIN'});pause(false);
 const enter=request();post(enter);
 assert.throws(()=>post({...enter,mode:'envoy'}),{code:'RETREAT_REUSED'});
 const cancel=request('cancel'),old=request('take');
 assert.throws(()=>post(request()),{code:'RETREAT_ACTIVE'});
 pause(true);post(cancel);pause(false);
 assert.equal(read().balance,0);assert.equal(read().pets.find(p=>p.instanceId===starter).xp,0);
 const {run}=post(request()).receipt;
 assert.ok(post(cancel).replayed);
 assert.throws(()=>post(old),{code:'RETREAT_RUN'});assert.deepEqual(read().active,run);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('吉祥仙境 · 满百抽一次，命中后只入一颗待孵化的萤火虫手电蛋，未中也按原单找回结果',async t=>{
 const s=school(t),{a,roll,read,post,request,tick,calls,pets,pet}=s;
 const call=await activityApi(t,s),send=q=>call(a,'spirits/retreat/action',q);
 assert.throws(()=>post(request('draw')),{code:'RETREAT_AURA'});
 function earn(){post(request());tick(duration);post(request('take'));}
 earn();earn();
 assert.equal(read().balance,200);assert.equal(calls(),0);
 const first=request('draw'),old=request('draw');
 for(const patch of [{cost:0},{expectedAura:1000},{id:'fireflyTorch'},{expectedDraws:9},{won:true},{expectedRevision:0}])
  assert.ok((await send({...first,...patch})).status>=400);
 assert.equal(calls(),0);assert.equal(read().balance,200);
 roll(3);
 const miss=post(first);assert.equal(miss.receipt.won,false);
 assert.equal(read().balance,100);assert.equal(read().draws,1);assert.equal(calls(),1);
 assert.throws(()=>post(old),{code:'RETREAT_CHANGED'});
 roll(0);
 const q=request('draw'),both=await Promise.all([send(q),send(q)]);
 assert.equal(both.filter(p=>p.replayed).length,1);
 const {receipt,retreat:r}=both[0];assert.deepEqual(both[1].receipt,receipt);
 assert.equal(receipt.won,true);assert.equal(receipt.id,'fireflyTorch');
 assert.equal(r.draws,2);assert.equal(r.balance,0);assert.equal(r.eggId,receipt.eggId);
 assert.equal(calls(),2);assert.deepEqual(post(first).receipt,miss.receipt);
 assert.equal(read().lastDraw.eggId,receipt.eggId);
 const [egg]=pets().eggs.filter(e=>e.id==='fireflyTorch');
 assert.equal(egg.startedAt,null);assert.equal(egg.eggId,receipt.eggId);
 pet({action:'startHatch',eggId:egg.eggId});tick(5000);pet({action:'hatch',eggId:egg.eggId});
 assert.equal(post(q).replayed,true);assert.equal(read().eggId,null);
 assert.equal(pets().eggs.filter(e=>e.id==='fireflyTorch').length,0);
 assert.equal(pets().owned.filter(v=>v.id==='fireflyTorch').length,1);assert.equal(calls(),2);
});

test('吉祥仙境 · 收取和抽奖最后一步失败会归还位置和原灵气，不发多余经验、奶瓶或奖品',t=>{
 const {request,read,post,db,ice,pets,tick,stars,receipts,calls,pause}=school(t);
 const id=ice(),run=post(request('enter',id)).receipt.run;
 tick(duration);
 const stop=()=>db.exec("CREATE TRIGGER block_aura BEFORE INSERT ON spirit_paradise_orders BEGIN SELECT RAISE(ABORT,'blocked'); END");
 const allow=()=>db.exec('DROP TRIGGER block_aura');
 const take=request('take');stop();
 assert.throws(()=>post(take),/blocked/);allow();
 assert.deepEqual(read().active,run);assert.equal(read().balance,0);
 assert.equal(stars().bottles,0);assert.equal(receipts(),1);
 assert.equal(read().pets.find(p=>p.instanceId===id).xp,run.xpBefore);
 pause(true);post(take);
 const draw=request('draw');
 assert.throws(()=>post(draw),{code:'RETREAT_DRAIN'});assert.equal(calls(),0);pause(false);
 stop();assert.throws(()=>post(draw),/blocked/);allow();
 assert.equal(read().balance,100);assert.equal(read().draws,0);assert.equal(receipts(),2);
 assert.equal(pets().eggs.length,0);assert.equal(stars().bottles,300);
 assert.equal(post(draw).receipt.won,true);assert.equal(post(draw).replayed,true);
 assert.equal(pets().eggs.length,1);assert.equal(read().balance,0);assert.equal(receipts(),3);
});

test('吉祥仙境 · 仓库满时不抽不扣。释放一个位置后可用原余额，九个孵化槽未空也能先收蛋',t=>{
 const {post,read,tick,account,request,calls,db}=school(t);
 post(request());tick(duration);post(request('take'));
 const fill=db.prepare("UPDATE spirit_state SET data=json_set(data,'$.eggs',json(?)) WHERE account=?");
 const eggs=Array.from({length:SPIRIT_RULES.maxOwned-1},(_,i)=>({
  eggId:randomUUID(),id:'dropBaby',manual:true,starter:false,startedAt:i<9?1:null,readyAt:i<9?5001:null
 }));
 fill.run(JSON.stringify(eggs),account);assert.equal(read().space,false);
 assert.throws(()=>post(request('draw')),{code:'RETREAT_SPACE'});
 assert.equal(calls(),0);assert.equal(read().balance,100);
 fill.run(JSON.stringify(eggs.slice(0,-1)),account);assert.equal(read().space,true);
 const prize=post(request('draw'));
 assert.equal(prize.receipt.won,true);assert.equal(prize.retreat.space,false);
 assert.equal(prize.retreat.balance,0);assert.equal(calls(),1);
});

test('吉祥仙境 · 连续抽奖保留尚未取出的获奖蛋。后续未中、不按顺序孵化和旧单重放都不会串蛋',t=>{
 const {post,roll,read,request,tick,pet,receipts,calls}=school(t);
 function draw(value){
  post(request());tick(duration);post(request('take'));roll(value);
  const q=request('draw');
  return {q,...post(q)};
 }
 const one=draw(0),two=draw(0),third=draw(2);
 const a=one.receipt.eggId,b=two.receipt.eggId;
 assert.notEqual(a,b);assert.equal(third.receipt.won,false);
 assert.deepEqual(read().prize,two.receipt);assert.equal(read().eggId,b);
 assert.equal(post(one.q).retreat.eggId,b);
 pet({action:'startHatch',eggId:b});assert.equal(read().eggId,b);
 tick(5000);pet({action:'hatch',eggId:b});
 assert.deepEqual(read().prize,one.receipt);assert.equal(post(two.q).retreat.eggId,a);
 assert.equal(draw(3).retreat.eggId,a);
 pet({action:'startHatch',eggId:a});tick(5000);pet({action:'hatch',eggId:a});
 assert.equal(read().eggId,null);assert.equal(read().prize,null);
 assert.equal(read().draws,4);assert.equal(calls(),4);assert.equal(receipts(),12);
});
