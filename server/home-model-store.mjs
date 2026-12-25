import {craftRibbons} from './sports-season.mjs';
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {MODEL_MATERIALS,PATTERN_ROOMS,ROOM_TOURS,PATTERN_FORGING} from './home-model-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const dayKey=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const pieces=PATTERN_ROOMS.flatMap(model=>model.pieces);
// Only personal grid rooms support building plans and paid-in-materials sets.
export function modelRoom(profile,context,getLiveActor){
  if(!LIFE_RULES.homeRooms.includes(profile.scene)||profile.visitOwner!==profile.account||profile.visitTeamId!=null||!context?.sessionId)return null;
  const a=getLiveActor?.(profile.account,{sessionId:context.sessionId});
  return a?.scene===profile.scene&&a.owner===profile.account&&a.server===profile.server&&a.teamId==null?profile.scene:null;
}

const materialById=new Map(MODEL_MATERIALS.map(item=>[item.id,item]));

// Compact owner-only data in the existing homes row. Never carry forward
// client-provided item IDs, quantities, times or placements.
export function workshopView(data,time){
  const state=data.workshop,day=dayKey(time);
  return {
    day,
    quantities:Object.fromEntries(MODEL_MATERIALS.map(({id})=>[id,state?.quantities?.[id]??0])),
    explored:pieces.filter(p=>state?.explored?.includes(p.id)).map(p=>p.id),
    collected:state?.day===day?{...state.collected}:{}
  };
}

function modelPiece(body){
  const room=PATTERN_ROOMS.find(r=>r.id===body.modelId);
  const piece=room?.pieces.find(p=>p.id===body.pieceId);
  if(!piece)fail(404,'MODEL_ITEM_NOT_FOUND','请选择这间样板房里的家具');
  return piece;
}

function collectModel(data,body,time){
  const piece=modelPiece(body),state=workshopView(data,time);
  if(body.day!==state.day)fail(409,'MODEL_DAY_CHANGED','新的一天到了，请重新查看样板房');
  if(state.collected[piece.id]){
    const material=materialById.get(state.collected[piece.id]);
    return {replayed:true,materialId:material.id,message:'今天已从这里获得了'+material.name+'。'};
  }
  // Local collection rule: one of the two documented materials per piece
  // per Beijing day. Favour the less plentiful one to avoid random dry runs.
  const [a,b]=MODEL_MATERIALS.filter(m=>m.group===piece.group);
  const material=piece.rewardId?materialById.get(piece.rewardId):
    state.quantities[a.id]<=state.quantities[b.id]?a:b;
  state.quantities[material.id]++;
  state.collected[piece.id]=material.id;
  if(!state.explored.includes(piece.id))state.explored.push(piece.id);
  data.workshop=state;
  return {materialId:material.id,message:'找到了'+material.name+' × 1，已放入材料仓库！'};
}

export function createModelHouse({advanceSprintFive,season,getLiveActor,db,one,run,transaction,fields,now,requireProfile,persist,readHome,saveHome,homeView,
  available,coordinates,placeableById}){
  db.exec(`CREATE TABLE IF NOT EXISTS home_pattern_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
    piece_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id), UNIQUE(account,piece_id)) STRICT;`);

  // The public crafting board may be used outside the home. In someone
  // else's home, never read their workshop or pretend to act as its owner.
  function forge(account,body,context){
    fields(body,['action','version','modelId','pieceId','requestId']);
    if(typeof body.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.requestId))
      fail(400,'INVALID_REQUEST_ID','请重新确认家具打造');
    const requestId=body.requestId.toLowerCase();
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(profile.visitOwner&&profile.visitOwner!==account)
        fail(403,'MODEL_OWNER_REQUIRED','请先离开好友的小家再打造。');
      const data=readHome(account);
      const reply=(receipt,replayed)=>({profile,home:homeView(profile,data,time),serverTime:time,
        receipt,receiptId:receipt.id,replayed,message:receipt.name+'已放入家具仓库。'});
      const previous=one('SELECT receipt FROM home_pattern_receipts WHERE account=? AND request_id=?',account,requestId);
      if(previous){
        const saved=JSON.parse(previous.receipt);
        if(saved.kind==='craftSet'||body.pieceId!==saved.pieceId||body.modelId!==saved.modelId||body.version!==saved.version)
          fail(409,'PATTERN_REQUEST_CONFLICT','本次确认已用于其他配方，请重新选择。');
        return reply(saved,true);
      }
      const {version,costs}=PATTERN_FORGING;
      if(body.version!==version)fail(409,'PATTERN_RULE_CHANGED','配方已更新，请重新查看。');
      const piece=modelPiece(body);
      const stock=profile.inventory.furniture;
      if(stock.some(row=>row?.[0]===piece.id)||
          one('SELECT 1 FROM home_pattern_receipts WHERE account=? AND piece_id IN (?,?)',account,piece.id,'set:'+body.modelId))
        fail(409,'PATTERN_OWNED','这件家具已经打造过了，请到家具仓库查看。');
      if(stock.length>=LIFE_RULES.maxFurniture)fail(409,'FURNITURE_CAPACITY','家具仓库已满，请先整理仓库。');
      const state=workshopView(data,time),materials=costs[piece.group];
      for(const {id,quantity} of materials){
        const held=state.quantities[id];
        if(!Number.isSafeInteger(held)||held<quantity)
          fail(409,'PATTERN_MATERIAL_SHORT',materialById.get(id).name+'不足，去样板房找找吧。');
      }
      for(const {id,quantity} of materials)state.quantities[id]-=quantity;
      data.workshop=state;
      stock.push([piece.id,piece.name,0,'Infinity']);
      const receipt={id:randomUUID(),account,requestId,version,modelId:body.modelId,pieceId:piece.id,
        name:piece.name,materials,createdAt:time};
      // The normal pattern desk is portable. Only a real owner in their
      // grid house during the competition can also score for the team.
      const week=season?.slot(account,'craft',time);
      if(week!=null&&context?.sessionId&&LIFE_RULES.homeRooms.includes(profile.scene)){
        const actor=getLiveActor?.(account,{sessionId:context.sessionId});
        if(actor?.owner===account&&actor.server===profile.server&&actor.scene===profile.scene){
          receipt.sports=season.award(account,'craft',time,time,week,craftRibbons(piece));
        }
      }
      run('INSERT INTO home_pattern_receipts VALUES(?,?,?,?)',account,requestId,piece.id,JSON.stringify(receipt));
      saveHome(account,data,time);
      persist(profile);
      return reply(receipt,false);
    });
  }

  // 7k7k 595280: use the preview, then open toolboxes to make the furniture.
  // A plan is private. Changing it never grants items or modifies placements.
  function plan(account,body,context){
    const placing=body.action==='applyModel';
    fields(body,['action','room','server','modelId','planVersion','requestId',...(placing?['slots']:[])]);
    const {modelId,room,requestId,planVersion}=body,design=PATTERN_ROOMS.find(r=>r.id===modelId);
    if(((placing||modelId!==null)&&!design)||
       (placing&&(!Array.isArray(body.slots)||!body.slots.length||body.slots.length>design.pieces.length||
        body.slots.some((n,i)=>!Number.isInteger(n)||!design.pieces[n]||(i>0&&body.slots[i-1]>=n))))||
       !Number.isSafeInteger(planVersion)||planVersion<0||!Number.isSafeInteger(planVersion+1)||
       typeof requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId))
      fail(400,'MODEL_PLAN_INPUT','请重新选择样板房。');
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(!room||room!==modelRoom(profile,context,getLiveActor)||profile.server!==body.server)
        fail(403,'MODEL_PLAN_ROOM','请回到自己的格子屋再使用样板房。');
      const data=readHome(account),prior=data.modelPlans?.[room];
      const replayed=prior?.requestId===requestId;
      const selected=(prior?.modelId??null)===modelId;
      if(replayed?(prior.version!==planVersion+1||!selected||!!prior.layout!==placing):
          ((prior?.version??0)!==planVersion||(placing?!selected:selected)))
        fail(409,'MODEL_PLAN_CHANGED','样板房已更改，请查看当前图纸。');
      if(placing&&replayed){
        // Never re-place from a delayed request after a piece has been moved or put away.
        const nowPlaced=data.placements.filter(p=>p.room===room);
        if(prior.layout.length!==body.slots.length||nowPlaced.length!==prior.layout.length||prior.layout.some(({slot,id},i)=>{
          const piece=design.pieces[slot],row=nowPlaced[i];
          return slot!==body.slots[i]||id!==row.id||row.itemId!==piece.id||row.x!==piece.x||row.y!==piece.y||row.rotation!==piece.rotation;
        }))fail(409,'TOUR_STOCK_CHANGED','房间布置有变化，请重新查看。');
      }
      if(!replayed){
        const next={modelId,version:planVersion+1,requestId};
        if(placing){
          const rows=arrange(profile,data,body,design);
          next.layout=rows.map(({id},i)=>({id,slot:body.slots[i]}));
        }
        // A clear or placement consumes this version even after the room becomes empty.
        data.modelPlans??={};
        data.modelPlans[room]=next;
        saveHome(account,data,time);persist(profile);
      }
      return {profile,home:homeView(profile,data,time),room,serverTime:time,replayed,
        ...(placing?placedDesign(design,body.slots.length):{
          message:modelId?'已使用样板房。点工具箱查看配方。':'已停用样板房，家具和摆放都保留。'})};
    });
  }

  function arrange(profile,data,body,tour){
    if(data.placements.some(row=>row.room===body.room))
      fail(409,'TOUR_ROOM_OCCUPIED','请先收回房间里的家具，原有布置不会被覆盖。');
    const additions=[],slots=[],remaining=new Map();
    for(const [index,piece] of tour.pieces.entries()){
      const item=placeableById(tour.video?piece.itemId:piece.id);
      const left=remaining.get(item.id)??available(profile,data,item.id);
      if(left<1)continue;
      remaining.set(item.id,left-1);
      slots.push(index);
      additions.push({id:randomUUID(),itemId:item.id,...coordinates(piece,item,body.room)});
    }
    if(!slots.length)fail(409,'TOUR_NO_STOCK','仓库中还没有这套布置可用的家具');
    if(!Array.isArray(body.slots)||body.slots.length!==slots.length||slots.some((n,i)=>n!==body.slots[i]))
      fail(409,'TOUR_STOCK_CHANGED','仓库有变化，请再确认一次可用的家具。');
    if(slots.length>LIFE_RULES.maxRoomPlacements)fail(409,'ROOM_CAPACITY','这个房间放不下这么多家具');
    data.placements.push(...additions);
    return additions;
  }
  function placedDesign(tour,placed){
    return {modelId:tour.id,placed,message:'已摆好 '+placed+' 件已有家具，没有更换墙面或购买物品。'};
  }
  function applyTour(profile,data,body){
    const tour=ROOM_TOURS.find(r=>r.id===body.modelId);
    if(!tour)fail(404,'TOUR_NOT_FOUND','请选择可布置的房间');
    return placedDesign(tour,arrange(profile,data,body,tour).length);
  }
  return function modelAction(account,body,context){
    if(body.action==='useModel'||body.action==='applyModel')return plan(account,body,context);
    if(body.action==='craftModel')return forge(account,body,context);
    const touring=body.action==='applyTour';
    fields(body,['action','modelId','room',...(touring?['slots']:['pieceId','day'])]);
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(!LIFE_RULES.homeRooms.includes(profile.scene)||profile.scene!==body.room||
          (profile.visitOwner&&profile.visitOwner!==account))
        fail(403,'MODEL_OWNER_REQUIRED','请回到自己的房间再操作。');
      const data=readHome(account);
      const result=touring?applyTour(profile,data,body):collectModel(data,body,time);
      if(!result.replayed){
        if(!touring&&result.materialId==='31000006'){
          const fifth=advanceSprintFive?.(profile,context,'brush',body.day+'/'+body.pieceId,time);
          if(fifth)result.message+=' 急速⑤ '+fifth.count+' / 51';
        }
        saveHome(account,data,time);persist(profile);
      }
      return {profile,home:homeView(profile,data,time),serverTime:time,...result};
    });
  };
}
