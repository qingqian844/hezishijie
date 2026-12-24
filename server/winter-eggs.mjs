import {randomUUID,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {winterCarnival} from './winter-carnival.mjs';

// Forum 402750 names both actions and a chance of a lucky star. The
// three public scenes, daily attempts and the last-egg guarantee are local.
const rooms=['1','4','5','7','9','midao','square'];
const spots=[['1','中央车站'],['5','妞妞小庄'],['7','干巴巴湿地']];
const common=['action','requestId','confirmed','server','scene','day'];
const key=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const fail=(code,message,status=409)=>{throw new ApiError(status,'WINTER_EGG_'+code,message);};

export function createWinterEggs({db,run,requireProfile,getLiveActor,transaction,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS winter_eggs(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,day INTEGER NOT NULL,scene TEXT NOT NULL CHECK(scene IN ('1','5','7')),
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(actor,day,scene),UNIQUE(actor,request_id)) STRICT;`);
  const saved=db.prepare('SELECT detail FROM winter_eggs WHERE actor=? AND request_id=?');
  const history=db.prepare('SELECT day,scene,detail FROM winter_eggs WHERE actor=? AND season=? ORDER BY day,scene');
  function read(account,context){
    const profile=requireProfile(account),{server,scene}=profile;
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||!rooms.includes(scene)||live.scene!==scene||live.server!==server||live.owner||live.teamId!=null||
       profile.visitOwner||profile.visitTeamId!=null)fail('ROOM','请回到公共场景，等站台连好后再打开。');
    const serverTime=now(),day=yardDay(serverTime),window=winterCarnival(day);
    const rows=window?history.all(account,window.season):[],today=rows.filter(r=>r.day===day);
    const eggs=spots.map(([place,name])=>{
      const row=today.find(r=>r.scene===place);
      return {scene:place,name,visit:row?JSON.parse(row.detail):null};
    });
    const stars=rows.reduce((total,r)=>total+JSON.parse(r.detail).amount,0);
    return {profile,serverTime,festival:{account,server,scene,day,window,eggs,stars,item:'60032'}};
  }
  function write(account,body,context){
    if(!body||typeof body!=='object'||Array.isArray(body)||!['pray','bless'].includes(body.action)||
       !spots.some(([place])=>place===body.scene)||!Number.isSafeInteger(body.day)||!Number.isSafeInteger(body.server)||
       typeof body.requestId!=='string'||!key.test(body.requestId)||body.confirmed!==true||
       Object.keys(body).some(k=>!common.includes(k)))fail('FORM','请先选好祈祷或祝福。',400);
    return transaction(()=>{
      const state=read(account,context),{festival:f,serverTime:at}=state;
      const {scene,day,server,requestId,action}=body;
      if(scene!==f.scene||server!==f.server)fail('PLACE','站台或场景已经改变，请重新找福蛋。');
      const previous=saved.get(account,requestId);
      if(previous){
        const receipt=JSON.parse(previous.detail);
        if(['action','scene','server','day'].some(k=>receipt[k]!==body[k]))fail('ORDER','请按原记录核对福蛋。');
        return {...state,receipt,replayed:true};
      }
      if(!f.window||day!==f.day)fail('DAY','已过领星时间，请重新打开活动。');
      if(isDeploymentDraining?.())fail('PAUSED','福蛋正在整理中，请稍后再来。',503);
      if(f.eggs.find(e=>e.scene===scene).visit)fail('TAKEN','这枚福蛋今天已许过愿了。');
      const seen=f.eggs.filter(e=>e.visit);
      const guaranteed=seen.length===spots.length-1&&seen.every(e=>e.visit.amount===0);
      const receipt={id:randomUUID(),action,requestId,server,scene,day,season:f.window.season,at,
        item:f.item,guaranteed,amount:guaranteed?1:randomInt(2)};
      run('INSERT INTO winter_eggs VALUES(?,?,?,?,?,?)',account,f.window.season,day,scene,requestId,JSON.stringify(receipt));
      return {...read(account,context),receipt,replayed:false};
    });
  }
  return {getWinterEggs:read,winterEggAction:write};
}
