import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {expeditionTarget} from './expedition-catalog.mjs';
import {expeditionHatNeeded} from './kunta-expeditions.mjs';

// Guide 590662 names these three routes and lets the player choose an exit.
// Box News 197 allows coins in a chest. Placement after the first win, two
// paths, one chest per map and the 0/1 draw are local replay rules.
const starts=new Map([8,14,9].map(id=>[id,expeditionTarget(id,1)]));
const fields=['action','requestId','areaId','side','scene','server','expectedRevision','confirmed'];
export const FORK_FIELDS={exploreFork:fields,openForkChest:fields};
function fail(code,message,status=409){throw new ApiError(status,'EXPEDITION_'+code,message);}
export function validateFork(b){
 if(!starts.has(b.areaId)||starts.get(b.areaId).scene!==b.scene||!['left','right'].includes(b.side)||
    !Number.isSafeInteger(b.server)||b.server<1||b.confirmed!==true)
  fail('FORK_FIELDS','请重新选择探险路口。',400);
}

export function createExpeditionForks({one,all,event,now,write,persist,getLiveActor,draw=randomInt}){
 // Gate on the original, personal first-win receipt. Never turn a boss
 // medal, a raid, a visitor's map or a client-supplied depth into a key.
 function unlocked(account,state,t){
  const mark=state.explored?.[t.key];
  if(mark?.itemId!==t.itemId||typeof mark.receiptId!=='string'||!mark.receiptId.startsWith('expedition:'))return false;
  const row=one("SELECT created_at,payload FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?",
   account,mark.receiptId.slice('expedition:'.length));
  if(!row||row.created_at!==mark.at)return false;
  const p=JSON.parse(row.payload);
  return p?.kind==='expedition'&&p.id===mark.receiptId&&p.first===true&&p.outcome==='won'&&
   p.areaId===t.id&&p.depth===1&&p.scene===t.scene&&p.key===t.key&&p.itemId===t.itemId;
 }
 function view(account,state){
  const routes={};
  for(const [id,t] of starts)if(unlocked(account,state,t))routes[id]={left:null,right:null,chest:null};
  if(Object.keys(routes).length){
   for(const row of all("SELECT payload FROM kunta_events WHERE account=? AND source_kind='expeditionFork'",account)){
    const r=JSON.parse(row.payload);
    if(starts.has(r.areaId)&&routes[r.areaId])routes[r.areaId][r.action==='exploreFork'?r.side:'chest']=r;
   }
  }
  return routes;
 }
 function act(p,state,b,context){
  const {account}=p,{action,requestId,areaId,side,scene,server}=b,at=now();
  const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!live||live.scene!==scene||live.server!==server||live.owner||live.teamId!=null||
     live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==context.sessionId||
     p.scene!==scene||p.server!==server||p.visitOwner||p.visitTeamId)
   fail('PRESENCE','请回到这条副本路线的入口，等场景连接后再试。');
  const hat=expeditionHatNeeded(p,at);
  if(hat)fail('GEAR','请戴好'+hat+'再探索。');
  const route=view(account,state)[areaId];
  if(!route)fail('FORK_LOCKED','先打赢这处副本的第一站。');
  const fork={action,requestId,areaId,side,scene,server,at};
  const explore=action==='exploreFork';
  let message;
  if(explore){
   if(route[side])fail('FORK_VISITED','这条路已探过，请重看地图。');
   const other=route[side==='left'?'right':'left'];
   const chest=other?other.kind==='trail':draw(2)===1;
   fork.kind=chest?'chest':'trail';
   message=chest?'发现途中宝箱，点一下宝箱打开吧。':'这里通往主路，可以回地图继续挑战。';
  }else{
   if(route[side]?.kind!=='chest')fail('FORK_CHEST','先在路口找到宝箱。');
   if(route.chest)fail('FORK_OPENED','这只宝箱已经打开，请查看记录。');
   if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>=1_000_000_000)
    fail('FORK_FULL','请先为宝箱留出 1 盒币的余额空间。');
   fork.coins=draw(2);
   fork.before=p.coins;
   fork.after=p.coins+fork.coins;
   message=fork.coins?'宝箱里有 1 盒币，已放入口袋。':'这次打开的是一只空箱。';
  }
  if(!event(account,'expeditionFork',areaId+':'+(explore?side:'chest'),fork,at))throw Error('Expedition fork receipt collision');
  if(fork.coins){p.coins=fork.after;persist(p);}
  state.revision++;
  write(account,state);
  return {fork,message,growth:null};
 }
 return {view,act};
}
