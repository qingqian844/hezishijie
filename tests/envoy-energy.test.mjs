import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';

const step=180000,day=86400000,itemId='60040005';
function setup(t,enrolled=true){
 const x=sceneActivity(t),{store,db,now}=x,p=x.player('芦苇','midao'),a=p.account;
 const k=()=>store.getKunta(a).kunta,read=()=>k().dojo;
 const snapshot=()=>db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data;
 const send=body=>store.kuntaAction(a,body,p.context);
 const order=(action,data={})=>({action,requestId:randomUUID(),expectedRevision:k()?.revision??0,...data});
 const doIt=(action,data)=>send(order(action,data));
 const seed=energy=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.dojo',json(?)) WHERE account=?")
  .run(JSON.stringify({energy,energyAt:now()}),a);
 function enroll(){
  p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1});doIt('enroll');
 }
 function claim(){
  p.visit('4');
  const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
  store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  p.visit('meditationRoom');
 }
 function supply(){
  const profile=p.profile();profile.inventory.items.push(['人参叶',itemId,3]);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
 }
 if(enrolled)enroll();
 return {...x,read,doIt,seed,claim,supply,k,send,order,enroll,snapshot};
}

test('an idle full bar starts at the actual claim, reads do not write and old accounts earn no retroactive ticks',t=>{
 const {tick,read,claim,snapshot,k,now}=setup(t);
 tick(23*3600000);const saved=snapshot();claim();
 const initial=read();
 assert.deepEqual([initial.energy,initial.maxEnergy,initial.energyPerTick,initial.nextEnergyAt],[100,200,2,now()+step]);
 tick(step-1);assert.equal(read().energy,100);
 tick(1);assert.equal(read().energy,102);
 assert.equal(snapshot(),saved);assert.ok(!JSON.stringify(k()).includes('energyHistory'));
 tick(49*step);assert.equal(read().energy,200);assert.equal(read().nextEnergyAt,null);
});
test('a trial before enrollment cannot award energy for time before the starter was granted',t=>{
 const {tick,read,claim,enroll,now}=setup(t,false);
 claim();tick(3600000);enroll();assert.equal(read().energy,100);assert.equal(read().nextEnergyAt,now()+step);
 tick(step);assert.equal(read().energy,102);
});
test('partial progress survives activation, with one rate for each completed interval',t=>{
 const {tick,read,claim,seed}=setup(t);
 seed(12);tick(6*step-1000);claim();
 assert.equal(read().energy,17);tick(999);assert.equal(read().energy,17);tick(1);assert.equal(read().energy,19);
 tick(step);assert.equal(read().energy,21);
});
test('a tick on the start counts double and a tick on the end is ordinary',t=>{
 const {tick,read,claim,seed}=setup(t);
 seed(7);tick(step);claim();assert.equal(read().energy,9);
 tick(day-2*step);seed(1);tick(2*step-1);assert.equal(read().energy,3);
 tick(1);const d=read();assert.equal(d.energy,4);assert.equal(d.energyPerTick,1);assert.equal(d.maxEnergy,100);
 assert.equal(d.envoyUntil,undefined);
});
test('continuous renewal keeps fractional ticks and skips no interval across the old end',t=>{
 const {tick,read,claim,seed}=setup(t);
 claim();tick(day-step-1000);seed(30);tick(2000);claim();
 tick(step-2000);assert.equal(read().energy,32);tick(step);assert.equal(read().energy,34);
});
test('an offline gap between two claims earns ordinary ticks, then the new rate',t=>{
 const {tick,read,claim,seed}=setup(t);
 claim();tick(day-step-1);seed(5);
 tick(3*step+1);claim();assert.equal(read().energy,9);
 tick(step-1);assert.equal(read().energy,11);
});
test('tonics and training use the live limit, repeated receipts cannot spend twice',t=>{
 const {tick,read,claim,seed,send,order,doIt,supply,snapshot}=setup(t);
 claim();supply();seed(195);
 const use=order('useTonic',{itemId});
 assert.equal(send(use).trainingReceipt.energyAdded,5);assert.equal(send(use).replayed,true);
 assert.equal(read().energy,200);assert.deepEqual(read().tonics,[]);
 assert.equal(JSON.parse(snapshot()).energyHistory,undefined);
 seed(75);const {trainingId}=doIt('startTraining',{courseId:1}).trainingReceipt;
 tick(3600000);assert.equal(read().energy,115);assert.equal(doIt('claimTraining',{trainingId}).trainingReceipt.energyAdded,3);
 assert.equal(read().energy,118);
});
test('expiry preserves earned surplus and invalidates a stale tonic decision without spending anything',t=>{
 const {tick,read,claim,supply,order,send,snapshot,doIt}=setup(t);
 claim();supply();tick(30*step);
 const pending=order('useTonic',{itemId});assert.equal(read().energy,160);
 tick(day-30*step);const saved=snapshot();assert.equal(read().nextEnergyAt,null);
 assert.throws(()=>send(pending),{code:'KUNTA_ENERGY_FULL'});
 assert.equal(read().tonics[0].quantity,1);assert.equal(snapshot(),saved);
 const {energy}=doIt('startPractice').kunta.dojo;assert.equal(energy,195);
 tick(2*step);assert.equal(read().energy,195);assert.equal(read().maxEnergy,100);
});
test('invalid old values cannot pass the ordinary limit without a recorded claim',t=>{
 const {read,seed}=setup(t);seed(101);assert.throws(read,{code:'KUNTA_TRAINING_STATE'});
});
