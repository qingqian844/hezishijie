import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {winterCarnival} from './winter-carnival.mjs';

// 2012 news 93/109, item 10357. Independent from the older 10084 sign.
// One free permanent cap per local account. Do not auto-equip it.
export const HOLIDAY_HAT='10357';
const name='欢乐圣诞帽',mark='station-tree-v1';
const fail=(code,msg,status=409)=>{throw new ApiError(status,'STATION_TREE_'+code,msg);};
const nonce=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const keys=['action','server','season','item','confirmed','requestId'];
export function createStationTree({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS station_tree_hats(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;`);
  const saved=db.prepare('SELECT detail FROM station_tree_hats WHERE account=?');
  const save=db.prepare('INSERT INTO station_tree_hats VALUES(?,?)');

  function read(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    const {server,scene}=profile;
    if(!live||scene!=='1'||live.scene!==scene||live.server!==server||live.owner||live.teamId!=null||
       profile.visitOwner||profile.visitTeamId!=null)fail('ROOM','请回到中央车站，等站台连好再看圣诞树。');
    const serverTime=now(),day=yardDay(serverTime),window=winterCarnival(day),row=saved.get(account);
    const owned=profile.inventory.caps.some(r=>String(r[0])===HOLIDAY_HAT);
    const tree={account,server,scene,day,window,item:HOLIDAY_HAT,name,owned,wearing:owned&&profile.outfit?.hat===HOLIDAY_HAT,
      listed:reserved(account,HOLIDAY_HAT),claim:row?JSON.parse(row.detail):null};
    return {profile,serverTime,tree};
  }
  function write(account,body,ctx){
    if(!body||body.action!=='claim'||body.confirmed!==true||body.item!==HOLIDAY_HAT||
       !Number.isSafeInteger(body.server)||!Number.isSafeInteger(body.season)||
       typeof body.requestId!=='string'||!nonce.test(body.requestId)||
       Object.keys(body).some(k=>!keys.includes(k)))fail('FORM','请确认领取欢乐圣诞帽。',400);
    return transaction(()=>{
      const state=read(account,ctx),{profile,tree,serverTime}=state;
      if(tree.server!==body.server)fail('STATION','站台变了，请重新打开圣诞树。');
      if(tree.claim?.requestId===body.requestId){
        if(tree.claim.season!==body.season||tree.claim.server!==body.server)fail('ORDER','请用原来的领取记录核对。');
        return {...state,receipt:tree.claim,replayed:true};
      }
      if(!tree.window||tree.window.season!==body.season)fail('CLOSED','活动时间是 12 月 20 日至次年 1 月 9 日。');
      if(isDeploymentDraining?.())fail('PAUSED','圣诞树正在整理礼物，请稍后再来。',503);
      if(tree.owned||tree.claim)fail('OWNED','这顶欢乐圣诞帽已经领过了。');
      if(tree.listed)fail('TRADE','请先取回市场里的欢乐圣诞帽。');
      const receipt={id:randomUUID(),requestId:body.requestId,action:'claim',item:HOLIDAY_HAT,
        season:body.season,at:serverTime,server:tree.server};
      profile.inventory.caps.push([HOLIDAY_HAT,name,0,'Infinity',mark]);
      save.run(account,JSON.stringify(receipt));
      persist(profile);
      return {...state,tree:{...tree,claim:receipt,owned:true},receipt,replayed:false};
    });
  }
  return {getStationTree:read,stationTreeAction:write};
}
