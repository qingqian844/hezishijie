import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {standings} from './summer-standings.mjs';

const kinds=['goggles','bottles','ties','canes'];
const dayAt=t=>Math.floor((t+28800000)/86400000);
const eggs=['frostDrop','fireflyTorch'];
const natural=n=>Number.isSafeInteger(n)&&n>=0;
function fail(code,msg,status=409){throw new ApiError(status,'SUMMER_GOLD_'+code,msg);}
function intent(body){
 const fields=['action','requestId','scene','server','day','confirmed'];
 const claim=body?.action==='claimKey';
 if(claim)fields.push('kind');
 else fields.push('expectedBalance','expectedSpent');
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==fields.length||
    !fields.every(k=>Object.hasOwn(body,k))||body.confirmed!==true||
    !natural(body.day)||!natural(body.server)||!body.server||typeof body.scene!=='string'||!body.scene||body.scene.length>60||
    typeof body.requestId!=='string'||!/^[\w-]{12,80}$/.test(body.requestId)||
    (claim?!kinds.includes(body.kind):body.action!=='openGold'||!natural(body.expectedBalance)||!natural(body.expectedSpent)))
  fail('FORM','请在达人的宝藏中确认操作。',400);
}
// The original guide names the top ten, the gold key and two possible
// eggs. One key per qualifying event on the following Beijing day, a
// single key per chest and equal chances for the known eggs are local.
export function createSummerTreasure({db,transaction,persist,owner,now,isDeploymentDraining,summerTray,grantSummerEgg}){
 const boards=kinds.map(k=>standings(db,k));
 db.exec(`CREATE INDEX IF NOT EXISTS summer_board_points ON summer_marks(kind,day,account);
  CREATE TABLE IF NOT EXISTS summer_gold_orders(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request TEXT NOT NULL,kind TEXT NOT NULL,award_day INTEGER,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request),UNIQUE(account,kind,award_day),
    CHECK((kind='chest' AND award_day IS NULL) OR
          (kind IN ('goggles','bottles','ties','canes') AND award_day IS NOT NULL))
  ) STRICT;`);
 const count=db.prepare(`SELECT COUNT(*) FILTER(WHERE kind<>'chest') AS earned,
   COUNT(*) FILTER(WHERE kind='chest') AS spent FROM summer_gold_orders WHERE account=?`);
 const saved=db.prepare('SELECT receipt FROM summer_gold_orders WHERE account=? AND request=?');
 const awards=db.prepare('SELECT kind,receipt FROM summer_gold_orders WHERE account=? AND award_day=?');
 const latest=db.prepare("SELECT receipt FROM summer_gold_orders WHERE account=? AND kind='chest' ORDER BY rowid DESC LIMIT 1");
 const pending=db.prepare(`SELECT receipt FROM summer_gold_orders WHERE account=? AND kind='chest'
   AND json_extract(receipt,'$.eggId') IN (SELECT value FROM json_each(?)) ORDER BY rowid DESC LIMIT 1`);
 const put=db.prepare('INSERT INTO summer_gold_orders(account,request,kind,award_day,receipt) VALUES(?,?,?,?,?)');
 function wallet(a){
  const {earned,spent}=count.get(a);
  if(!natural(earned)||!natural(spent)||spent>earned)throw Error('Invalid summer key balance');
  return {earned,spent,balance:earned-spent};
 }
 function view(p,time){
  const {account,server,scene,revision}=p,day=dayAt(time),funds=wallet(account);
  const prizes=new Map(awards.all(account,day-1).map(o=>[o.kind,JSON.parse(o.receipt)]));
  const scores=Object.fromEntries(kinds.map((kind,i)=>{
   const {today,yesterday}=boards[i](account,day);
   const receipt=prizes.get(kind)??null;
   const ready=!receipt&&!!yesterday.mine&&yesterday.mine.place<=10;
   return [kind,{today,yesterday,receipt,ready}];
  }));
  const {needsStarter,space,eggs:tray}=summerTray(p);
  const last=latest.get(account);
  const waiting=last&&tray.length&&pending.get(account,JSON.stringify(tray));
  const egg=waiting?JSON.parse(waiting.receipt):null;
  return {account,server,scene,revision,day,scores,...funds,needsStarter,space,ready:funds.balance>0&&space&&!needsStarter,
   last:last?JSON.parse(last.receipt):null,waiting:egg?{id:egg.id,eggId:egg.eggId,serial:egg.serial}:null};
 }
 function getSummerTreasure(a,ctx){
  const profile=owner(a,ctx);
  return {profile,summerTreasure:view(profile,now())};
 }
 function summerTreasureAction(a,body,ctx){
  intent(body);
  return transaction(()=>{
   const p=owner(a,ctx),time=now(),day=dayAt(time);
   if(p.scene!==body.scene||p.server!==body.server)fail('ROOM','请回到原来的场景和站台核对。');
   const prior=saved.get(a,body.requestId);
   const result=(receipt,replayed)=>({profile:p,summerTreasure:view(p,time),receipt,replayed});
   if(prior){
    const receipt=JSON.parse(prior.receipt);
    if(Object.keys(body).some(k=>receipt[k]!==body[k]))fail('USED','请核对原先的领取或开箱记录。');
    return result(receipt,true);
   }
   if(isDeploymentDraining?.())fail('PAUSED','更新期间暂缓领取或开箱。',503);
   const {balance:before,spent}=wallet(a);
   const receipt={...body,at:time,before};
   if(body.action==='claimKey'){
    if(body.day!==day-1)fail('DAY','只可领取昨天的前十名奖励。');
    if(awards.all(a,day-1).some(r=>r.kind===body.kind))fail('CLAIMED','昨天这一项的金钥匙已经领过了。');
    const {mine}=boards[kinds.indexOf(body.kind)](a,day).yesterday;
    if(!mine||mine.place>10)fail('RANK','昨天这一项未进入前十名。');
    Object.assign(receipt,{...mine,after:before+1});
   }else{
    if(body.day!==day||body.expectedBalance!==before||body.expectedSpent!==spent)
     fail('STALE','日期或钥匙记录有变化，请重新确认。');
    if(!before)fail('KEY','请先领取一把达人金钥匙。');
    const id=eggs[randomInt(eggs.length)];
    const {eggId}=grantSummerEgg(p,id);
    Object.assign(receipt,{id,eggId,after:before-1,serial:spent+1});
    persist(p);
   }
   put.run(a,body.requestId,body.kind??'chest',body.kind?body.day:null,JSON.stringify(receipt));
   return result(receipt,false);
  });
 }
 return {getSummerTreasure,summerTreasureAction};
}
