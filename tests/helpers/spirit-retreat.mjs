import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export function school(t){
 let draining=false,roll=0,calls=0;
 const x=sceneActivity(t,{isDeploymentDraining:()=>draining,drawSpiritAura(lo,hi){
  assert.deepEqual([lo,hi],[0,4]);calls++;return roll;
 }});
 const {store,actors,db}=x,a=x.player('青露','spiritRoom'),other=x.player('柳叶','1'),{account,context}=a;
 function visit(scene='spiritRoom',server=1,owner=account){
  a.visit(scene,server);actors.get(account).owner=owner;
  store.savePosition(account,{scene,server,visitOwner:owner});
 }
 const pet=b=>store.spiritAction(account,b,context),pets=()=>store.getSpirits(account).spirits;
 visit();store.chooseStarterSpirit(account,'dropBaby');
 const starter=pets().owned[0].instanceId;
 function ice(){
  const {eggId}=pet({action:'claimSummerEgg',expectedRevision:a.profile().revision,server:1,confirmed:true,requestId:randomUUID()}).claimed;
  pet({action:'startHatch',eggId});x.tick(5000);
  const id=pet({action:'hatch',eggId}).hatched.instanceId;
  pet({action:'carry',instanceId:id});return id;
 }
 const read=()=>store.getSpiritRetreat(account,context).retreat;
 const post=q=>store.spiritRetreatAction(account,q,context);
 function request(action='enter',instanceId=starter,mode='ordinary'){
  const {active,server,version,revision:expectedRevision,balance,draws}=read();
  return {action,version,server,confirmed:true,requestId:randomUUID(),
   ...action==='enter'?{mode,instanceId,expectedRevision}:action==='draw'?
    {expectedRevision,cost:100,expectedAura:balance,expectedDraws:draws}:{runId:active.runId}};
 }
 function trial(){
  a.visit('4');const {trial:{ticket,slot,day}}=store.getDreamTrial(account,context);
  const {expiresAt}=store.dreamTrialAction(account,{action:'claim',day,ticket,slot,confirmed:true,requestId:randomUUID()},context).receipt;
  visit();return expiresAt;
 }
 const stars=()=>store.getSummerStars(account,context).summerStars;
 const receipts=()=>db.prepare('SELECT count(*) n FROM spirit_paradise_orders WHERE account=?').get(account).n;
 return {...x,a,other,account,context,starter,ice,pet,pets,visit,post,read,request,trial,stars,receipts,
  calls:()=>calls,roll:n=>roll=n,pause:v=>draining=v};
}
