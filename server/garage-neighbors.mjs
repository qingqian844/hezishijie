import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {garageBuildingLevel} from './garage-catalog.mjs';

// 7k7k 176650 lists 唛唛好友 and 就近邻居. As on the farm, opt-in duration,
// display limit and ordering are local. This board never grants a visit.
const fiveMinutes=300000;
const changed=()=>{throw new ApiError(409,'GARAGE_SIGN_CHANGED','车库木牌有变化，请重新查看。');};
const signId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
export function createGarageNeighbors({one,now,getLiveActor,blocked}){
  const signs=new Map();

  function garageNeighborLeft(account,sessionId){
    if(sessionId===undefined||signs.get(account)?.sessionId===sessionId)signs.delete(account);
  }

  // Check both the authenticated connection and the saved room. Do not open
  // the garage or advance training/resource clocks while reading a sign.
  function here(account,sessionId){
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!=='garage'||live.owner!==account||live.teamId!=null)return;
    const row=one(`SELECT json_extract(u.profile,'$.name') name,json_extract(g.data,'$.xp') xp,
        json_extract(g.data,'$.tasks.claims') claims
      FROM users u LEFT JOIN garage_state g ON g.account=u.account
      WHERE u.account=? AND json_extract(u.profile,'$.server')=? AND json_extract(u.profile,'$.scene')='garage'
        AND json_extract(u.profile,'$.visitOwner')=u.account AND json_extract(u.profile,'$.visitTeamId') IS NULL`,account,live.server);
    if(!row)return;
    const claims=row.claims?JSON.parse(row.claims):[];
    return {name:row.name,server:live.server,level:garageBuildingLevel({xp:row.xp??0,tasks:{claims}})};
  }

  function board(account,{sessionId}={},body){
    const self=here(account,sessionId);
    if(!self)throw new ApiError(409,'GARAGE_NEIGHBORS_ROOM','请先回到自己的车库，等场景同步后再看邻居。');
    const serverTime=now(),{server,level}=self;
    for(const [peer,entry] of signs)if(entry.expiresAt<=serverTime)signs.delete(peer);
    const blank=()=>({sessionId,server,sign:randomUUID(),posted:false,expiresAt:serverTime+fiveMinutes,shown:new Map()});
    let mine=signs.get(account);
    if(!mine||mine.sessionId!==sessionId||mine.server!==server)mine=blank();
    if(body){
      if(body.sign!==mine.sign)changed();
      if(body.action==='remove')mine=blank();
      if(body.action==='post'&&!mine.posted){mine.posted=true;mine.expiresAt=serverTime+fiveMinutes;}
    }
    signs.set(account,mine);
    const own={sign:mine.sign,level,until:mine.posted?mine.expiresAt:0};
    function available(peer,entry){
      if(!peer||peer===account||!entry?.posted||entry.server!==server||blocked(account,peer)||
         one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',...[account,peer].sort()))return;
      const person=here(peer,entry.sessionId);
      if(person?.server===server)return person;
    }
    if(body?.action==='card'){
      // A sign must have been displayed to this viewer. Never accept a user
      // number or a sign supplied by another viewer as a card address.
      const peer=mine.shown.get(body.peer),entry=signs.get(peer);
      if(!mine.posted||entry?.sign!==body.peer||!available(peer,entry))changed();
      return {serverTime,own,card:{sign:body.peer,account:peer}};
    }
    if(!mine.posted)return {serverTime,own,neighbors:[]};
    const rows=[];
    for(const [peer,entry] of signs){
      const person=available(peer,entry);
      if(person)rows.push({peer,sign:entry.sign,name:person.name,level:person.level,until:entry.expiresAt});
    }
    rows.sort((a,b)=>Math.abs(a.level-level)-Math.abs(b.level-level)||b.until-a.until);
    mine.shown.clear();
    const neighbors=rows.slice(0,6).map(({peer,...row})=>{mine.shown.set(row.sign,peer);return row;});
    return {serverTime,own,neighbors};
  }

  function garageNeighborAction(account,body,context){
    const keys=body?.action==='card'?['action','sign','peer']:['action','sign'];
    if(!body||typeof body!=='object'||Array.isArray(body)||!['post','remove','card'].includes(body.action)||
       Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k))||
       !signId(body.sign)||body.action==='card'&&!signId(body.peer))
      throw new ApiError(400,'GARAGE_SIGN_FIELDS','请从车库邻居木牌选择操作。');
    return board(account,context,body);
  }
  return {getGarageNeighbors:(account,context)=>board(account,context),garageNeighborAction,garageNeighborLeft};
}
