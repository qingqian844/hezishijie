import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 7k7k 166679: choose once at the mermaid, five of one kind in the bag.
// 5068 109083: random locations. The grove and fish valley are represented
// by the trees in 妞妞小庄 and the shell in 土鱼沟 on the current map.
const sites={
  '12041':['nongshe','volcano','treeHouse','baozipu'],
  '12042':['8','ditch','7'],
  '12043':['5','3','matou']
};
const cap=5,fail=(code,message,status=409)=>{throw new ApiError(status,'PEARL_'+code,message);};
const huntActions=['accept','choose','gather'];
export const searching=action=>huntActions.includes(action);

export function searchView(profile,items){
  const {phase='idle',turn=null,id,picked=0,spot}=profile.pearlHunt||{};
  const item=items.find(row=>row.id===id);
  return {phase,turn,cap,...(phase==='search'&&item?{id,picked,
    full:item.quantity>=cap,found:item.quantity<cap&&spot===profile.scene}:{})};
}

export function searchRequest(body){
  const choosing=body.action==='choose';
  const keys=['action','requestId','turn','server','scene','confirmed',...(choosing?['id']:[])];
  if(body.confirmed!==true||!Number.isSafeInteger(body.server)||typeof body.scene!=='string'||
    body.turn!==null&&(typeof body.turn!=='string'||!/^[a-z0-9-]{36}$/.test(body.turn))||
    choosing&&(typeof body.id!=='string'||!Object.hasOwn(sites,body.id))||
    Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))
    fail('FIELDS','请从当前手记确认。',400);
}

export function sameSearch(receipt,body){
  return receipt.turn===body.turn&&receipt.server===body.server&&receipt.scene===body.scene&&receipt.id===body.id;
}

export function requireSearchRoom(p,live,body){
  if(live.owner||live.teamId!=null||p.visitOwner||p.visitTeamId!=null||p.scene!==body.scene||p.server!==body.server)
    fail('ROOM','请在刚才的站台和场景里重新打开委托。');
}

function chooseSpot(id,previous){
  // Keep the current spawn through reloads. Walk to a different place
  // before finding another one, even when a friend reduced the bag count.
  const pool=sites[id].filter(place=>place!==previous);
  return pool[randomInt(pool.length)];
}

export function advanceSearch(profile,body,items,give){
  const {action,turn,id,server,scene}=body,prior=profile.pearlHunt||{phase:'idle',turn:null};
  if(prior.turn!==turn)fail('STALE','寻找进度有变化，请重新打开委托。');
  const after=randomUUID(),receipt={turn,after,server,scene};
  if(action==='accept'){
    if(scene!=='coffee'||!['idle','done'].includes(prior.phase))
      fail('START','请先向咖啡馆的抱抱兔接下委托。');
    profile.pearlHunt={phase:'select',turn:after};
  }else if(action==='choose'){
    if(prior.phase!=='select'||scene!=='ballRoom')fail('SELECT','请先接下委托，再去歌舞城选择一种食材。');
    profile.pearlHunt={phase:'search',turn:after,id,spot:chooseSpot(id),picked:0};
    receipt.id=id;
  }else{
    if(prior.phase!=='search'||prior.spot!==scene||!sites[prior.id]?.includes(scene))
      fail('SPOT','这里没有这次要找的食材，去其他地方看看吧。');
    const item=items.find(row=>row.id===prior.id);
    if(item.quantity>=cap)fail('LIMIT',item.name+'已经有 5 份了，和朋友交换后再来吧。');
    give(profile,item.id);
    profile.pearlHunt={...prior,turn:after,spot:chooseSpot(item.id,scene),picked:prior.picked+1};
    Object.assign(receipt,{prize:item.id,before:item.quantity,quantity:item.quantity+1,picked:prior.picked+1});
  }
  return receipt;
}

export function finishSearch(profile){
  if(['select','search'].includes(profile.pearlHunt?.phase))
    profile.pearlHunt={phase:'done',turn:randomUUID()};
}
