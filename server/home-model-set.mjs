import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {CROPS,LIFE_RULES} from './life-catalog.mjs';
import {MODEL_MATERIALS,PATTERN_ROOMS} from './home-model-catalog.mjs';
import {craftRibbons} from './sports-season.mjs';

// 7k7k 575969 (2013-04-24) specifies ONE total for the bathroom.
// There is no source for dividing any of these costs among the five items.
const room=PATTERN_ROOMS.find(r=>r.id==='32000011');
const version='mushroom-bath-20130424-v1',marker='set:'+room.id;
const crops=[[22000016,50],[22000018,150],[22000012,120],[22000014,50],[22000013,50]];
const materials=[[31000004,13],[31000008,4],[31000006,4],[31000001,7]];
const items=room.pieces.map(p=>p.id);
const ribbons=room.pieces.reduce((sum,piece)=>sum+craftRibbons(piece),0);
const bill=[...crops,...materials].map(([id,quantity])=>({id:String(id),quantity}));
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};

export function createModelSet({one,run,now,transaction,fields,requireProfile,getLiveActor,readFarm,saveFarm,
 readHome,saveHome,homeView,persist,season}){
 const entry=(account,key)=>one('SELECT receipt FROM home_pattern_receipts WHERE account=? AND piece_id=?',account,key);
 function currentRoom(p,context){
  if(!LIFE_RULES.homeRooms.includes(p.scene)||p.visitOwner!==p.account||p.visitTeamId!=null||!context?.sessionId)return null;
  const a=getLiveActor?.(p.account,{sessionId:context.sessionId});
  return a?.scene===p.scene&&a.owner===p.account&&a.server===p.server&&a.teamId==null?p.scene:null;
 }
 function read(account,context){
  const profile=requireProfile(account),time=now(),home=readHome(account),farm=readFarm(account,time);
  const view=homeView(profile,home,time),where=currentRoom(profile,context);
  const week=where?season?.slot(account,'craft',time)??null:null;
  const costs=bill.map(({id,quantity})=>{
   const crop=CROPS.find(v=>v.id===id),item=crop||MODEL_MATERIALS.find(v=>v.id===id);
   const held=(crop?farm.produce[id]:view.workshop.quantities[id])??0;
   if(!Number.isSafeInteger(held)||held<0||crop&&held>LIFE_RULES.maxCropInventory)
    fail(409,'SET_STOCK_INVALID',item.name+'数量暂时无法核对');
   return {id,name:item.name,quantity,held,group:crop?'农场':item.group,...(crop?{artIndex:crop.artIndex}:{})};
  });
  const stock=profile.inventory.furniture,old=entry(account,marker);
  const known=items.filter(id=>stock.some(r=>r[0]===id)||!!entry(account,id));
  const plan={modelId:room.id,version,where,week,ribbons:week===null?0:ribbons,costs,known,
   space:Math.max(0,LIFE_RULES.maxFurniture-stock.length),order:old?JSON.parse(old.receipt):null};
  return {profile,home,farm,view,time,plan};
 }
 function preview(account,context){
  const {profile,view,time,plan}=read(account,context);
  return {profile,home:view,serverTime:time,plan};
 }
 function craft(account,body,context){
  fields(body,['action','modelId','version','room','server','week','confirmed','requestId']);
  if(body.modelId!==room.id||body.version!==version||body.confirmed!==true||
     !(body.week===null||Number.isSafeInteger(body.week))||
     typeof body.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId))
   fail(400,'SET_CONFIRM','请先核对整套配方和九种用量。');
  return transaction(()=>{
   const {profile,home,farm,view,time,plan}=read(account,context),requestId=body.requestId.toLowerCase();
   if(!plan.where||body.room!==plan.where||body.server!==profile.server)
    fail(403,'SET_ROOM','请在自己的格子屋重新核对整套配方。');
   function reply(receipt,replayed){
    return {profile,home:replayed?view:homeView(profile,home,time),serverTime:time,receipt,receiptId:receipt.id,
     replayed,message:'蘑菇洗手间五件家具已入库。'};
   }
   const previous=one('SELECT receipt FROM home_pattern_receipts WHERE account=? AND request_id=?',account,requestId);
   if(previous){
    const r=JSON.parse(previous.receipt);
    if(r.kind!=='craftSet'||r.modelId!==room.id||r.version!==version||r.room!==body.room||r.server!==body.server||r.week!==body.week)
     fail(409,'PATTERN_REQUEST_CONFLICT','本次确认已用于其他配方，请重新选择。');
    return reply(r,true);
   }
   if(plan.order||plan.known.length)fail(409,'SET_OWNED','已有其中的家具，请按单件补齐。');
   if(plan.space<items.length)fail(409,'FURNITURE_CAPACITY','请先腾出五个家具仓位。');
   if(plan.week!==body.week)fail(409,'SET_WEEK_CHANGED','争霸赛时段已变，请重新核对。');
   const lack=plan.costs.find(c=>c.held<c.quantity);
   if(lack)fail(409,'SET_MATERIAL_SHORT',lack.name+'不足，还差 '+(lack.quantity-lack.held)+' 份。');
   for(const c of plan.costs){
    if(c.group==='农场')farm.produce[c.id]=c.held-c.quantity;
    else view.workshop.quantities[c.id]=c.held-c.quantity;
   }
   home.workshop=view.workshop;
   const receipt={kind:'craftSet',id:randomUUID(),account,requestId,version,modelId:room.id,
    server:profile.server,room:plan.where,week:plan.week,pieces:[...items],costs:bill.map(c=>({...c})),createdAt:time};
   for(const piece of room.pieces){
    profile.inventory.furniture.push([piece.id,piece.name,0,'Infinity']);
    if(plan.week!==null){
     const score=season.award(account,'craft',time,time,plan.week,craftRibbons(piece));
     if(!score)fail(409,'SET_WEEK_CHANGED','请重新核对活力丝带。');
     receipt.sports={...score,amount:(receipt.sports?.amount??0)+score.amount};
    }
   }
   run('INSERT INTO home_pattern_receipts VALUES(?,?,?,?)',account,requestId,marker,JSON.stringify(receipt));
   saveFarm(account,farm,time);saveHome(account,home,time);persist(profile);
   return reply(receipt,false);
  });
 }
 return {preview,craft};
}
