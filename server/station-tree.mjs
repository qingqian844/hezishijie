import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {createChristmasStockings} from './christmas-stockings.mjs';
import {winterCarnival} from './winter-carnival.mjs';

// 2012 news 93/109, item 10357. Independent from the older 10084 sign.
// One free permanent cap per local account. Do not auto-equip it.
export const HOLIDAY_HAT='10357';
const name='欢乐圣诞帽',mark='station-tree-v1';
const fail=(code,msg,status=409)=>{throw new ApiError(status,'STATION_TREE_'+code,msg);};
const nonce=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const keys=['action','server','season','item','confirmed','requestId'];

// 2012 盒报 93/102. A hat is required to invite. Active acceptance,
// one of each material for both participants and three rounds a day are local.
const THREADS=['60034','60033','60035'];
const limit=3;
function stockingSupplies(db){
  db.exec(`CREATE TABLE IF NOT EXISTS stocking_greetings(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    id TEXT NOT NULL,season INTEGER NOT NULL,day INTEGER NOT NULL,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 3),at INTEGER NOT NULL,
    PRIMARY KEY(actor,season,day,slot),UNIQUE(actor,id)) STRICT;`);
  const count=db.prepare('SELECT count(*) earned,count(*) FILTER (WHERE day=?) today FROM stocking_greetings WHERE actor=? AND season=?');
  const save=db.prepare('INSERT INTO stocking_greetings(actor,id,season,day,slot,at) VALUES(?,?,?,?,?,?)');
  function supplies(account,day,season){
    const {earned,today}=count.get(day,account,season);
    return {today,limit,earned,counts:Object.fromEntries(THREADS.map(id=>[id,earned]))};
  }
  function greet([host,guest],day,time,settle,id){
    const span=winterCarnival(day);
    if(!span)fail('CLOSED','圣诞快乐在 12 月 20 日至次年 1 月 9 日开放。');
    if(host.outfit?.hat!==HOLIDAY_HAT||!host.inventory.caps.some(v=>String(v[0])===HOLIDAY_HAT))
      fail('WEAR','发起邀请的小盒子要戴好欢乐圣诞帽。');
    const users=[host,guest],slots=users.map(p=>supplies(p.account,day,span.season).today+1);
    if(slots.some(n=>n>limit))fail('LIMIT','有一方今天已收满 3 次材料，明天再玩吧。');
    if(settle)users.forEach((p,i)=>save.run(p.account,id,span.season,day,slots[i],time));
    return users.map(p=>p.name);
  }
  return {supplies,greet};
}

export function createStationTree({db,now,run,activeTrial,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS station_tree_hats(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;`);
  const {supplies,greet}=stockingSupplies(db);
  const loom=createChristmasStockings({db,run,activeTrial});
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
      supplies:window?supplies(account,day,window.season):null,
      listed:reserved(account,HOLIDAY_HAT),claim:row?JSON.parse(row.detail):null};
    tree.loom=loom.read(profile,tree,serverTime);
    return {profile,serverTime,tree};
  }
  function write(account,body,ctx){
    if(body?.confirmed!==true||!Number.isSafeInteger(body.server)||!Number.isSafeInteger(body.season)||
       typeof body.requestId!=='string'||!nonce.test(body.requestId))fail('FORM','请先核对圣诞树上的选择。',400);
    const hat=body.action==='claim';
    if(hat){
      if(body.item!==HOLIDAY_HAT||Object.keys(body).some(k=>!keys.includes(k)))fail('FORM','请确认领取欢乐圣诞帽。',400);
    }else loom.validate(body);
    return transaction(()=>{
      const state=read(account,ctx),{profile,tree,serverTime}=state;
      if(tree.server!==body.server)fail('STATION','站台变了，请重新打开圣诞树。');
      const prior=tree.claim?.requestId===body.requestId?tree.claim:loom.replay(account,body.requestId);
      if(prior){
        if(['action','season','server','item','sock','slot','job'].some(k=>prior[k]!==body[k]))
          fail('ORDER','请用原来的操作记录核对。');
        return {...state,receipt:prior,replayed:true};
      }
      if(!hat){
        if(isDeploymentDraining?.())fail('PAUSED','圣诞树正在整理礼物，请稍后再来。',503);
        const receipt=loom.apply(state,body);
        persist(profile);
        return {...read(account,ctx),receipt,replayed:false};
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
  return {getStationTree:read,stationTreeAction:write,greet};
}
