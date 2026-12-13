import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {MODEL_MATERIALS,PATTERN_ROOMS,ROOM_TOURS} from './home-model-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const dayKey=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const pieces=PATTERN_ROOMS.flatMap(model=>model.pieces);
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

function collectModel(data,body,time){
  const room=PATTERN_ROOMS.find(r=>r.id===body.modelId);
  const piece=room?.pieces.find(p=>p.id===body.pieceId);
  if(!piece)fail(404,'MODEL_ITEM_NOT_FOUND','请选择这间样板房里的家具');
  const state=workshopView(data,time);
  if(body.day!==state.day)fail(409,'MODEL_DAY_CHANGED','新的一天到了，请重新查看样板房');
  if(state.collected[piece.id]){
    const material=materialById.get(state.collected[piece.id]);
    return {replayed:true,materialId:material.id,message:'今天已从这里获得了'+material.name+'。'};
  }
  // Local collection rule: one of the two documented materials per piece
  // per Beijing day. Favour the less plentiful one to avoid random dry runs.
  const [a,b]=MODEL_MATERIALS.filter(m=>m.group===piece.group);
  const material=state.quantities[a.id]<=state.quantities[b.id]?a:b;
  state.quantities[material.id]++;
  state.collected[piece.id]=material.id;
  if(!state.explored.includes(piece.id))state.explored.push(piece.id);
  data.workshop=state;
  return {materialId:material.id,message:'找到了'+material.name+' × 1，已放入材料仓库！'};
}

export function createModelHouse({transaction,fields,now,requireProfile,persist,readHome,saveHome,homeView,
  available,coordinates,furnitureById}){
  function applyTour(profile,data,body){
    const tour=ROOM_TOURS.find(r=>r.id===body.modelId);
    if(!tour)fail(404,'TOUR_NOT_FOUND','请选择可布置的房间');
    if(data.placements.some(row=>row.room===body.room))
      fail(409,'TOUR_ROOM_OCCUPIED','请先收回房间里的家具，原有布置不会被覆盖。');
    const additions=[],slots=[],remaining=new Map();
    for(const [index,piece] of tour.pieces.entries()){
      const item=furnitureById(piece.itemId);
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
    return {modelId:tour.id,placed:slots.length,message:'已摆好 '+slots.length+' 件已有家具，没有更换墙面或购买物品。'};
  }
  return function modelAction(account,body){
    const touring=body.action==='applyTour';
    fields(body,['action','modelId','room',...(touring?['slots']:['pieceId','day'])]);
    return transaction(()=>{
      const profile=requireProfile(account),time=now();
      if(!LIFE_RULES.homeRooms.includes(profile.scene)||profile.scene!==body.room||
          (profile.visitOwner&&profile.visitOwner!==account))
        fail(403,'MODEL_OWNER_REQUIRED','请回到自己的房间再操作。');
      const data=readHome(account);
      const result=touring?applyTour(profile,data,body):collectModel(data,body,time);
      if(!result.replayed){saveHome(account,data,time);persist(profile);}
      return {profile,home:homeView(profile,data,time),serverTime:time,...result};
    });
  };
}
