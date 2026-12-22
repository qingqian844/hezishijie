import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Local interpretation of "nearby": the same station, similar farm levels.
// A sign is opt-in and ephemeral. Nothing goes into farm data or a save.
const fiveMinutes=300000;
const changed=()=>{throw new ApiError(409,'FARM_SIGN_CHANGED','邻居的木牌有变化，请刷新后再看。');};
export function createFarmNeighbors({one,now,requireProfile,requireFarmRoom,levelFor,getLiveActor,fields}){
  const signs=new Map();
  const level=account=>levelFor(one("SELECT json_extract(data,'$.xp') xp FROM farms WHERE account=?",account)?.xp??0);
  function board(account,context,body){
    const profile=requireProfile(account);
    requireFarmRoom(profile,context,'查看农场邻居','FARM_NEIGHBORS_ROOM');
    const serverTime=now(),{server}=profile,{sessionId}=context;
    for(const [key,entry] of signs)if(entry.expiresAt<=serverTime)signs.delete(key);
    let mine=signs.get(account);
    const draft=()=>({sessionId,server,sign:randomUUID(),posted:false,expiresAt:serverTime+fiveMinutes});
    if(!mine||mine.sessionId!==sessionId||mine.server!==server)mine=draft();
    if(body!==undefined){
      fields(body,body?.action==='card'?['action','sign','peer']:['action','sign']);
      if(!['post','remove','card'].includes(body.action)||typeof body.sign!=='string'||
          (body.action==='card'&&typeof body.peer!=='string'))
        throw new ApiError(400,'FARM_SIGN_FIELDS','请从邻居木牌选择操作。');
      if(body.sign!==mine.sign)changed();
      if(body.action==='post'&&!mine.posted)mine={...mine,posted:true,expiresAt:serverTime+fiveMinutes};
      if(body.action==='remove')mine=draft(); // discard even a still-pending post
      if(body.action==='card'&&!mine.posted)changed();
    }
    signs.set(account,mine);
    const ownLevel=level(account),own={sign:mine.sign,level:ownLevel,until:mine.posted?mine.expiresAt:0};
    if(!mine.posted||body?.action==='remove')return {serverTime,own,neighbors:[]};
    const choices=[];
    for(const [peer,entry] of signs){
      if(peer===account||entry.server!==server||!entry.posted)continue;
      if(body?.action==='card'&&entry.sign!==body.peer)continue;
      const live=getLiveActor(peer,{sessionId:entry.sessionId});
      if(!live||live.scene!=='farm'||live.server!==server||live.owner!==peer||live.teamId!=null)continue;
      const user=one(`SELECT json_extract(profile,'$.name') name FROM users WHERE account=?
        AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?))
        AND NOT EXISTS (SELECT 1 FROM friendships WHERE account_low=min(?,?) AND account_high=max(?,?))`,
        peer,account,peer,peer,account,account,peer,account,peer);
      if(!user)continue;
      // Return a card address only on an explicit second click on a live sign.
      if(body?.action==='card')return {serverTime,own,card:{sign:entry.sign,account:peer}};
      choices.push({sign:entry.sign,name:user.name,level:level(peer),until:entry.expiresAt});
    }
    if(body?.action==='card')changed();
    choices.sort((a,b)=>Math.abs(a.level-ownLevel)-Math.abs(b.level-ownLevel)||b.until-a.until);
    return {serverTime,own,neighbors:choices.slice(0,6)};
  }
  return {getFarmNeighbors:(account,context)=>board(account,context),
    farmNeighborAction:(account,body,context)=>board(account,context,body)};
}
