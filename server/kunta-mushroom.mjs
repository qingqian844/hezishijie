import {ApiError} from './auth.mjs';
import {expeditionRules} from './expedition-catalog.mjs';

// 7k7k 519305: brave first, then hero. 5068 119298: four guards, passages,
// top-left map. The exact rooms, lamps and battle values are local. Neither
// mode is a collection depth, a paid raid, a sentry or an ordinary fork.
const scene='illusionSwamp';
const names={brave:'勇者',hero:'英雄'};
const fail=(code,message,status=409)=>{throw new ApiError(status,'MUSHROOM_'+code,message);};
const lamps={3:'金灯',4:'蓝灯',7:'紫灯'};
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const common=['action','requestId','mode','room','confirmed','scene','server','expectedRevision'];
export const MUSHROOM_FIELDS={
 startMushroom:[...common,'guard'],walkMushroom:[...common,'to'],
 lightMushroom:common,openMushroom:common
};
const makeMap=hero=>{
 const rooms=hero?[
  ['蘑菇大厅',2,3,1,2],['蕨叶坡',1,2,0,3,5],['水镜潭',3,2,0,4,6],
  ['金蕊洞',0,2,1],['蓝露湾',4,2,2],['月牙桥',1,1,1,6,7],['飞萤渡',3,1,2,5,8],
  ['紫雾丛',1,0,5],['星光台',3,0,6]
 ]:[
  ['蘑菇大厅',2,2,1,2],['蕨叶坡',1,1,0,3,5],['水镜潭',3,1,0,4,5],
  ['金蕊洞',0,1,1],['蓝露湾',4,1,2],['星光台',2,0,1,2]
 ];
 return rooms.map(([name,x,y,...exits],id)=>({name,x,y,exits,lamp:lamps[id]??null}));
};
const atlas={brave:makeMap(false),hero:makeMap(true)};
const needed=mode=>mode==='brave'?[3,4]:[3,4,7];
const cleared=run=>run.wins.every(Boolean);
const ready=(mode,run)=>cleared(run)&&needed(mode).every(id=>run.lit.includes(id));
const blank=()=>({room:0,wins:[null,null,null,null],lit:[],seen:[0],chest:null});
const fresh=()=>({mode:'brave',brave:blank(),hero:blank(),last:null});
const key=(mode,n)=>'maze:'+mode+':'+n;
function guardStats(mode,n){
 const hero=mode==='hero',power=(hero?7:4)+n;
 return {maxHp:(hero?32:21)+n*4,attackDamage:power,strength:power,agility:7+n,guard:hero?1:0,attribute:'木'};
}
function target(mode,n){
 return {id:2,scene,area:names[mode]+'试炼',name:'幻彩蘑菇 · '+n+'号',art:'mushroom',arena:'temple',
  key:key(mode,n),depth:0,grade:null,level:(mode==='brave'?0:4)+n,xp:0,itemId:null,combat:guardStats(mode,n)};
}
export function checkMushroom(b){
 if(b.scene!==scene||!Number.isSafeInteger(b.server)||b.server<1||b.confirmed!==true||
    !Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||typeof b.mode!=='string'||!Object.hasOwn(atlas,b.mode)||
    !Number.isInteger(b.room)||!atlas[b.mode][b.room]||
    b.action==='walkMushroom'&&(!Number.isInteger(b.to)||!atlas[b.mode][b.to])||
    b.action==='startMushroom'&&(!Number.isInteger(b.guard)||b.guard<1||b.guard>4))
  fail('FIELDS','请核对蘑菇迷宫的难度、房间与目标。',400);
}
export function mushroomView(state){
 const m=structuredClone(state.mushroom??fresh());
 for(const mode of Object.keys(names)){
  const run=m[mode];
  run.rooms=structuredClone(atlas[mode]);
  run.guards=[1,2,3,4].map(n=>guardStats(mode,n));
 }
 return m;
}
export function requireMushroomRoom(p,sessionId,server){
 if(!sessionId||p.scene!==scene||p.server!==server||p.visitOwner||p.visitTeamId!=null)
  fail('ROOM','请回到迷幻沼泽，等连接恢复后再进迷宫。');
}
function begin(state,b,time,gear,uuid){
 const {combat,privateLoadout}=gear,foe=target(b.mode,b.guard);
 // Use the same server turn clock and combat snapshot as the expedition.
 // These practice guards do not take energy, supplies or a bounty slot.
 state.expedition={
  id:uuid(),kind:'expedition',status:'active',server:b.server,scene,gate:0,
  target:foe,rules:{...expeditionRules(0),energy:0},combat,ownedLoadout:privateLoadout,
  turn:0,playerHp:combat.maxHp,playerMaxHp:combat.maxHp,enemyHp:foe.combat.maxHp,enemyMaxHp:foe.combat.maxHp,
  attacks:0,defends:0,focusUsed:false,lastMove:null,startedAt:time,nextTurnAt:time,
  expiresAt:time+expeditionRules(0).expiryMs,endedAt:null,receipt:null,log:[],
  mushroom:{mode:b.mode,guard:b.guard}
 };
}
export function finishMushroom(state,b,record,present){
 const {mode,guard}=b.mushroom,run=state.mushroom?.[mode];
 if(!run||state.mushroom.mode!==mode||run.room!==0||!Number.isInteger(guard)||guard<1||guard>4||
    b.scene!==scene||b.target.key!==key(mode,guard)||run.wins[guard-1]!==null)
  fail('BATTLE','本场记录与大厅守卫不符，请重新读取。');
 if(b.status==='won'){
  if(!present||b.attacks<1||b.playerHp<=0||b.enemyHp!==0||b.endedAt>=b.expiresAt)
   fail('BATTLE','需要在现场击败这只蘑菇。');
  run.wins[guard-1]=b.id;
 }
 record.mushroom={mode,guard,cleared:cleared(run)};
}

// A clearance links the four distinct, settled expedition rows of this player.
// The count of 2013 ordinary first wins remains exactly as it was.
function proven(db,account,mode,wins){
 if(!Array.isArray(wins)||wins.length!==4||new Set(wins).size!==4)return false;
 const read=db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?");
 return wins.every((id,i)=>{
  if(typeof id!=='string'||!id)return false;
  const row=read.get(account,id),p=row&&JSON.parse(row.payload);
  return p?.id==='expedition:'+id&&p.kind==='expedition'&&p.outcome==='won'&&p.first===false&&
   p.areaId===2&&p.depth===0&&p.scene===scene&&p.key===key(mode,i+1)&&
   p.mushroom?.mode===mode&&p.mushroom.guard===i+1;
 });
}
export function passedMushroom(db,account){
 const row=db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='mushroomChest' AND source_id='brave'").get(account);
 if(!row)return false;
 const p=JSON.parse(row.payload);
 return p?.mode==='brave'&&p.scene===scene&&p.room===atlas.brave.length-1&&p.action==='openMushroom'&&
  Array.isArray(p.lit)&&eq(p.lit,[3,4])&&proven(db,account,'brave',p.wins);
}

export function doMushroom({db,p,state,body:b,gear,fieldSession,time,uuid,event,write}){
 requireMushroomRoom(p,fieldSession,b.server);
 const m=state.mushroom??=fresh(),{account}=p,{mode,room,action}=b;
 if(mode==='hero'&&(!m.brave.chest||!passedMushroom(db,account)))fail('LOCKED','先通过勇者试炼，打开神秘宝箱。');
 const run=m[mode],map=atlas[mode];
 if(run.room!==room)fail('ROOM','位置已变化，打开迷宫地图看看吧。');
 const receipt={mode,room,scene,server:b.server,action,requestId:b.requestId,at:time};
 let message='';
 if(action==='startMushroom'){
  if(room!==0||run.wins[b.guard-1]!==null)fail('GUARD','请选择大厅里还没打败的蘑菇。');
  begin(state,b,time,gear,uuid);
  receipt.guard=b.guard;
  receipt.battle=state.expedition.id;
  message='迎战'+state.expedition.target.name;
 }else{
  if(!cleared(run))fail('HALL','还要打败大厅里的四只蘑菇。');
  if(action==='walkMushroom'){
   if(!map[room].exits.includes(b.to))fail('PATH','这里只能走相连的通道。');
   run.room=receipt.to=b.to;
   if(!run.seen.includes(b.to))run.seen.push(b.to);
   message='来到'+map[b.to].name;
  }else if(action==='lightMushroom'){
   if(!map[room].lamp||run.lit.includes(room))fail('LAMP','这里没有等待点亮的灯。');
   run.lit.push(room);run.lit.sort((a,b)=>a-b);
   message=map[room].lamp+'亮了！';
  }else if(action==='openMushroom'){
   if(room!==map.length-1||!ready(mode,run))fail('CHEST','点齐迷宫里的灯，再到星光台开箱。');
   if(run.chest)fail('OPENED','这个难度的宝箱已经打开过啦。');
   if(!proven(db,account,mode,run.wins))fail('PROOF','还没查到四位守卫的完整战报。');
   receipt.wins=[...run.wins];receipt.lit=[...run.lit];
   if(!event(account,'mushroomChest',mode,receipt,time))fail('OPENED','本难度已有通关记录，请重新读取。');
   run.chest=receipt;
   message=names[mode]+'试炼通关！';
  }
 }
 m.mode=mode;m.last=receipt;
 state.revision++;
 write(account,state);
 return {mushroom:receipt,message,growth:null};
}
