import {randomInt,createHash} from 'node:crypto';
import {talentSeed} from './farm-talent-seeds.mjs';
import {createBattleBottles} from './spirit-battle-bottles.mjs';
import {createSummerTreasure} from './summer-treasure.mjs';
import {ApiError} from './auth.mjs';

// Summer 2013. The original event names and amounts are documented. Local
// replay has no closing date. One Beijing day lights at most one star.
const dayAt=t=>Math.floor((t+28800000)/86400000);
const prize='10371',goal=30;
const seal=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,32);
function fail(code,message,status=409){throw new ApiError(status,'SUMMER_STARS_'+code,message);}
function form(body){
 const fields=['action','server','scene','requestId','ticket','confirmed'];
 if(!body||Array.isArray(body)||Object.keys(body).length!==fields.length||fields.some(k=>!Object.hasOwn(body,k))||
    body.action!=='collect'||body.confirmed!==true||!Number.isSafeInteger(body.server)||body.server<1||
    typeof body.scene!=='string'||!body.scene||body.scene.length>60||
    typeof body.requestId!=='string'||!/^[\w-]{12,80}$/.test(body.requestId)||
    typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket))
  fail('FORM','请从点亮的星星旁确认领取。',400);
}
export function createSummerStars({db,summerTray,grantSummerEgg,requireProfile,getLiveActor,transaction,persist,reserved,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS summer_marks(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   kind TEXT NOT NULL,source TEXT NOT NULL,day INTEGER NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),
   PRIMARY KEY(account,kind,source)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS summer_calendar ON summer_marks(account,day);
 CREATE TABLE IF NOT EXISTS summer_rewards(
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   receipt TEXT NOT NULL CHECK(json_valid(receipt))
 ) STRICT;`);
 const add=db.prepare('INSERT INTO summer_marks VALUES(?,?,?,?,?)');
 const tally=db.prepare('SELECT kind,SUM(amount) AS amount FROM summer_marks WHERE account=? GROUP BY kind');
 const days=db.prepare('SELECT DISTINCT day FROM summer_marks WHERE account=? ORDER BY day LIMIT 30');
 const prior=db.prepare('SELECT receipt FROM summer_rewards WHERE account=?');
 const put=db.prepare('INSERT INTO summer_rewards VALUES(?,?)');
 const owner=(account,ctx)=>{
  const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!actor||actor.scene!==p.scene||actor.server!==p.server||actor.teamId||p.visitTeamId||
   (actor.owner||'')!==(p.visitOwner||'')||(p.visitOwner&&p.visitOwner!==account))
   fail('ROOM','请先回到自己的场景并等站台同步。');
  return p;
 };
 function calendar(account){
  return days.all(account).map(r=>r.day).reverse();
 }
 // Internal calls only, inside the original game's settlement transaction.
 // A second attempt at an already settled source must not pay either ledger.
 function mark(account,kind,source,time,amount){
  const day=dayAt(time);
  const before=calendar(account);
  add.run(account,kind,source,day,amount);
  const lit=before.length<goal&&!before.includes(day);
  return {kind,day,amount,lit,stars:before.length+Number(lit)};
 }
 function race(account,id,time,first,friend=false){
  return mark(account,'goggles',(friend?'friend:':'race:')+id,time,first?randomInt(5,11):3);
 }
 function practice(account,id,time,amount){
  const source='paradise:'+id;
  return {...mark(account,'bottles',source,time,amount),source};
 }
 function battle(account,battleId,time){
  const source='duoduo:'+battleId;
  return {...mark(account,'canes',source,time,16),source};
 }
 function harvest(account,receiptId,time,plot){
  const {id,plantedAt}=plot;
  return {...mark(account,'ties',receiptId,time,talentSeed(plot.cropId)?.ties??2),source:receiptId,plot:id,plantedAt};
 }
 function view(p){
  const {account,server,scene,revision}=p,today=dayAt(now()),history=calendar(account);
  const counts=Object.fromEntries(tally.all(account).map(r=>[r.kind,r.amount]));
  const stars=history.length,row=prior.get(account);
  const receipt=row?JSON.parse(row.receipt):null;
  const owned=p.inventory.caps.some(r=>String(r[0])===prize),listed=reserved(account,prize);
  const ready=stars===goal&&!owned&&!listed&&!receipt;
  return {account,server,scene,revision,today,history,stars,goal,lit:history.includes(today),
   goggles:counts.goggles??0,ties:counts.ties??0,bottles:counts.bottles??0,canes:counts.canes??0,prize,owned,listed,ready,receipt,
   ...(ready&&{ticket:seal('summer',account,server,scene,prize,goal)})};
 }
 function getSummerStars(account,ctx){
  const profile=owner(account,ctx);
  return {profile,summerStars:view(profile)};
 }
 function summerStarsAction(account,body,ctx){
  form(body);
  return transaction(()=>{
   const profile=owner(account,ctx);
   if(profile.server!==body.server||profile.scene!==body.scene)fail('PLACE','请在原站台和场景重新核对。');
   const before=view(profile);
   if(before.receipt){
    const receipt=before.receipt;
    if(Object.keys(body).some(k=>body[k]!==receipt[k]))fail('CLAIMED','已领取过活跃星套装。');
    return {profile,summerStars:before,receipt,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSED','请稍后再试。',503);
   if(before.owned||before.listed)fail('HAT','已拥有或正在寄售同款盒帽。');
   if(!before.ready||before.ticket!==body.ticket)fail('STARS','请先点亮三十颗星，再重新核对。');
   if(profile.inventory.caps.length>=10000)fail('BAG','盒帽栏已满，请先整理。');
   const receipt={...body,hat:prize,stars:goal,at:now()};
   profile.inventory.caps.push([prize,'活跃星套装',0,'Infinity','summer-stars-v1']);
   put.run(account,JSON.stringify(receipt));persist(profile);
   return {profile,summerStars:view(profile),receipt,replayed:false};
  });
 }
 const treasure=createSummerTreasure({db,transaction,persist,owner,now,isDeploymentDraining,summerTray,grantSummerEgg});
 return {talent:{race,harvest,practice,battle,...createBattleBottles({db,mark})},getSummerStars,summerStarsAction,...treasure};
}
