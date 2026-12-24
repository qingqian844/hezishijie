import {randomUUID,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {createWinterHammers} from './winter-hammers.mjs';
import {winterCarnival} from './winter-carnival.mjs';

// Forum 402750 names both actions and a chance of a lucky star. The
// three public scenes, daily attempts and the last-egg guarantee are local.
const rooms=['1','4','5','7','9','midao','square'];
const spots=[['1','中央车站'],['5','妞妞小庄'],['7','干巴巴湿地']];
const common=['action','requestId','confirmed','server','scene','day'];
const key=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const fail=(code,message,status=409)=>{throw new ApiError(status,'WINTER_EGG_'+code,message);};

export function createWinterEggs({db,run,requireProfile,getLiveActor,transaction,now,isDeploymentDraining,
    persist,hammerVitality,grantSignInSeeds,grantWinterPrize,winterSnow}){
  const hammers=createWinterHammers({db,persist,hammerVitality,grantSignInSeeds,grantWinterPrize,fail});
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
    const snow=winterSnow(account,serverTime);
    const earned=snow.stars+rows.reduce((total,r)=>total+JSON.parse(r.detail).amount,0);
    return {profile,serverTime,festival:{account,server,scene,day,window,eggs,snow,item:'60032',...hammers.view(profile,serverTime,window,earned)}};
  }
  function write(account,body,context){
    const forge=body?.action==='forge',smash=body?.action==='smash';
    const extra=forge?['round']:smash?['hammer','egg']:[];
    if(!body||typeof body!=='object'||Array.isArray(body)||!rooms.includes(body.scene)||
       !Number.isSafeInteger(body.day)||!Number.isSafeInteger(body.server)||
       typeof body.requestId!=='string'||!key.test(body.requestId)||body.confirmed!==true||
       Object.keys(body).some(k=>!common.includes(k)&&!extra.includes(k))||
       (forge?!Number.isSafeInteger(body.round)||body.round<1:
        smash?typeof body.hammer!=='string'||!key.test(body.hammer)||![1,2,3].includes(body.egg):
        !['pray','bless'].includes(body.action)||!spots.some(([place])=>place===body.scene)))
      fail('FORM','请核对选择的福蛋或金蛋。',400);
    return transaction(()=>{
      const state=read(account,context),{festival:f,serverTime:at}=state;
      const {scene,day,server,requestId,action}=body;
      if(scene!==f.scene||server!==f.server)fail('PLACE','站台或场景已经改变，请重新找福蛋。');
      const previous=saved.get(account,requestId);
      const old=previous?JSON.parse(previous.detail):hammers.replay(account,requestId);
      if(old){
        if(['action','scene','server','day',...extra].some(k=>old[k]!==body[k]))fail('ORDER','请按原记录核对收据。');
        return {...state,receipt:old,replayed:true};
      }
      if((!f.window&&!smash)||day!==f.day)fail('DAY','活动日已改变，请重新打开。');
      if(isDeploymentDraining?.())fail('PAUSED','福蛋正在整理中，请稍后再来。',503);
      if(forge||smash){
        const result=hammers.act(state,body);
        return {...read(account,context),...result,replayed:false};
      }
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
