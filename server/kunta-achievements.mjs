import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {trialProgress,kuntaMedals,friendMedals,friendChallengeCount,challengeSize} from './kunta-medals.mjs';
import {deriveKuntaCombat} from './kunta-combat.mjs';
import {KUNTA_ITEM_BY_ID} from './kunta-catalog.mjs';
import {tonics} from './kunta-supplies.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

// 7k7k 590657, with the last route names checked against 590662 and the
// original maps. Original medal consumption and replay limits are unknown.
// Keep all medals. Each historical combination is paid once per account.
const seal=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'ACHIEVEMENT_'+code,message);};
const medals=new Map(kuntaMedals.map(row=>[row.id,row.name]));
// 590657 只记了名称和数量。原物品号、图样和效果待核，不注册为可装备法宝。
const palm={itemId:'local:big-palm',name:'大手巴掌'};
function pack(itemId,tonicId,orders=100,quantity=3){
 const item=itemId===palm.itemId?palm:KUNTA_ITEM_BY_ID.get(itemId),tonic=tonics.find(r=>r.itemId===tonicId);
 return {itemId,name:item.name,amount:10,orders,tonicId,tonic:tonic.name,quantity,...(item===palm?{souvenir:true}:{})};
}
function trial(id,areas,reward){
 return {id,medals:areas.map(n=>'trial-area-'+n),reward};
}
const recipes=[
 trial('school',[1,5],pack('relic:61020043','60040005')),
 trial('swamp',[2,11,3],pack('local:rabbit-tooth','60040007')),
 trial('desert',[4,12,7],pack('relic:61020036','60040011')),
 trial('sea',[6,13,10],pack('relic:61020033','60040012')),
 trial('hero',[8,14,9],{hat:'10372',name:'英雄套装',amount:1})
];
// Keep the original four IDs and reward in the first group's ticket.
const challenges=[
 ['friends',pack('relic:61020038','60040006',150,5)],
 ['friends2',pack('relic:61020037','60040011',150,5)],
 ['friends3',pack(palm.itemId,'60040010',150,5)],
 ['friends4',{hat:'10373',name:'隐卫战甲',amount:1}]
].map(([id,reward],index)=>{
 const cap=(index+1)*challengeSize,rows=friendMedals.slice(cap-challengeSize,cap);
 if(rows.length!==challengeSize)throw Error('Incomplete challenge medal group');
 return {id,reward,friends:rows,cap,medals:rows.map(m=>m.id)};
});
const combinations=[...recipes,...challenges];
function parse(body){
 const fields=['action','id','ticket','requestId','confirmed','server','scene'];
 if(!body||Array.isArray(body)||Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k))||
    body.action!=='collect'||body.confirmed!==true||!combinations.some(r=>r.id===body.id)||
    typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
    typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
    typeof body.scene!=='string'||!body.scene||body.scene.length>60||!Number.isSafeInteger(body.server)||body.server<1)
   fail('FORM','请重新选择一组勋章。',400);
}
export function createAchievements({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,
 read,write,items,idle,grant,persist,reserved}){
 db.exec('CREATE TABLE IF NOT EXISTS kunta_achievements('+
   'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,id TEXT NOT NULL,'+
   'request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),'+
   'PRIMARY KEY(account,id),UNIQUE(account,request_id)) STRICT;');
 const receipts=db.prepare('SELECT detail FROM kunta_achievements WHERE account=?');
 const prior=db.prepare('SELECT detail FROM kunta_achievements WHERE account=? AND request_id=?');
 const insert=db.prepare('INSERT INTO kunta_achievements VALUES(?,?,?,?)');
 function current(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||p.server!==live.server||p.scene!==live.scene||live.owner||live.teamId||p.visitOwner||p.visitTeamId)
   fail('ROOM','请回到自己的公共场景再打开成就达人。');
  return p;
 }
 function view(p){
  const {account,scene,server}=p,state=read(account),orders=state?.secretOrders??0;
  const collected=new Set((Array.isArray(p.inventory.medals)?p.inventory.medals:[]).map(v=>String(Array.isArray(v)?v[0]:v)));
  const received=receipts.all(account).map(r=>JSON.parse(r.detail)),progress=trialProgress(db,account);
  const fights=friendChallengeCount(db,account);
  function group(row){
   const count=row.friends?Math.min(fights,row.cap):0;
   const {id,reward}=row,receipt=received.find(r=>r.id===id);
   const needs=row.friends?row.friends.map(({id,name,required})=>({
    id,name,required,count,eligible:count>=required,owned:collected.has(id)
   })):row.medals.map(m=>({
    id:m,name:medals.get(m),owned:collected.has(m),eligible:progress.earned.has(m),count:progress.counts.get(m)??0,
    ...(m==='trial-area-2'&&progress.mushroom?{mushroom:true}:m==='trial-area-5'&&progress.lab?{lab:true}:{})
   }));
   const owned=!!reward.hat&&p.inventory.caps.some(r=>String(r[0])===reward.hat);
   const listed=!!reward.hat&&reserved(account,reward.hat);
   const ready=!!state&&!receipt&&!owned&&!listed&&needs.every(r=>r.owned&&r.eligible);
   return {id,needs,reward:{...reward},receipt,owned,listed,ready,...(ready&&{
    ticket:seal('achievements',account,server,scene,id,row.medals,reward,state.revision,orders)
   })};
  }
  const [challenge,...challengeMore]=challenges.map(group);
  return {account,scene,server,revision:p.revision,enrolled:!!state,orders,groups:recipes.map(group),challenge,challengeMore};
 }
 function getAchievements(account,ctx){
  const profile=current(account,ctx);
  return {profile,achievements:view(profile)};
 }
 function collect(p,state,group,requestId){
  const {account}=p,r=group.reward;
  if(r.hat){
   if(p.inventory.caps.length>=10000)fail('HATS','请先整理盒帽栏。');
   p.inventory.caps.push([r.hat,r.name,0,'Infinity','achievement-v1']);
   return {hat:r.hat};
  }
  const before=state.secretOrders??0,after=before+r.orders;
  if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(after)||state.revision>=Number.MAX_SAFE_INTEGER)
   fail('ORDERS','请先核对隐卫的密令记录。');
  const space=r.quantity+(r.souvenir?r.amount:0);
  if(p.inventory.items.length+space>ONLINE_GIFT_RULES.maxItems)
   fail('BAG',(r.souvenir?'请给纪念物和精力道具留出 ':'请给精力道具留出 ')+space+' 个空位。');
  deriveKuntaCombat(state,items(account));
  for(let j=0;j<r.amount;j++){
   if(r.souvenir)p.inventory.items.push([r.name,r.itemId,3]);
   else grant(account,state,r.itemId,'achievement:'+requestId);
  }
  for(let j=0;j<r.quantity;j++)p.inventory.items.push([r.tonic,r.tonicId,3]);
  state.secretOrders=after;state.revision++;write(account,state);
  return {before,after};
 }
 function achievementAction(account,body,ctx){
  parse(body);
  return transaction(()=>{
   const p=current(account,ctx),{scene,server,id,requestId}=body;
   if(p.scene!==scene||p.server!==server)fail('PLACE','请在原站台和场景核对。');
   const saved=prior.get(account,requestId);
   if(saved){
    const receipt=JSON.parse(saved.detail);
    if(Object.keys(body).some(k=>body[k]!==receipt[k]))fail('REUSED','这个领取号已用于另一组。');
    return {profile:p,achievements:view(p),receipt,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
   const before=view(p),group=[...before.groups,before.challenge,...before.challengeMore].find(row=>row.id===id);
   if(group.receipt||group.owned||group.listed)fail('TAKEN','已领过这组奖励，或同款盒帽已拥有或寄售。');
   if(!group.ready)fail('MEDALS',challenges.some(row=>row.id===id)?'请先主动与好友切磋并领取这四枚挑战勋章。':'需要本人完成试炼并领取组合里的每一枚勋章。');
   if(group.ticket!==body.ticket)fail('STALE','隐卫资料有更新，请重新核对奖励。');
   idle(account);
   const result=collect(p,read(account),group,requestId);
   const receipt={...body,at:now(),reward:group.reward,...result};
   insert.run(account,id,requestId,JSON.stringify(receipt));
   persist(p);
   return {profile:p,achievements:view(p),receipt,replayed:false};
  });
 }
 return {getAchievements,achievementAction};
}
