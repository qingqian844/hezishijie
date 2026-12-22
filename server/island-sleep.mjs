// config.xml 79,374 and 5068 hzsj/zl/17580. The original guide specifies
// a one-minute transformation. A new visit needs a new uninterrupted rest.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const duration=60000,grace=300000;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SLEEP_'+code,message);};
const avatar=id=>['zztest','10110'].includes(String(id));
export const wearingAvatar=p=>avatar(p?.outfit?.hat)&&
  p.inventory?.caps?.some(row=>String(row?.[0])===String(p.outfit.hat))===true;

export function createIslandSleep({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,transformAtMachine,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS island_sleep_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    ticket TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,ticket)
  ) STRICT;`);
  const prior=db.prepare('SELECT detail FROM island_sleep_receipts WHERE account=? AND ticket=?');
  const record=db.prepare('INSERT INTO island_sleep_receipts VALUES(?,?,?)');
  // Keys are private room objects. Movement, disconnect or a room change drops
  // the connection's reference. Waiting does not mutate the profile or bag.
  const sleeping=new WeakMap();
  function visit(account,ctx){
    const profile=requireProfile(account);
    if(profile.scene!=='dinosaur')throw new ApiError(409,'CLAIM_SCENE_REQUIRED','请到恐龙岛使用沉睡器。');
    const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId,still:true});
    if(!live||live.scene!=='dinosaur'||live.server!==profile.server||live.owner||live.teamId!=null)
      fail('ROOM','请等恐龙岛连接好再使用沉睡器。');
    if(live.moving||!live.still||typeof live.still!=='object')fail('MOVE','请先站稳再使用沉睡器。');
    const serverTime=now(),key=live.still;
    const attempt=sleeping.get(key);
    return {profile,key,serverTime,attempt};
  }
  function startSleep(account,ctx){
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
    const {profile,key,serverTime,attempt}=visit(account,ctx);
    if(wearingAvatar(profile))fail('WORN','你已变身，可以去恐龙丛林了！');
    if(['zztest','10110'].some(id=>reserved(account,id)))
      throw new ApiError(409,'FLEA_ITEM_RESERVED','帽子仍在跳蚤市场托管。');
    const hat=profile.outfit?.hat||'default';
    if(attempt&&attempt.hat===hat&&serverTime<attempt.readyAt+grace)return {profile,serverTime,sleep:attempt};
    const sleep=Object.freeze({account,server:profile.server,hat,ticket:randomUUID(),startedAt:serverTime,readyAt:serverTime+duration});
    sleeping.set(key,sleep);
    return {profile,serverTime,sleep};
  }
  function sleepAction(account,body,ctx){
    if(!body||typeof body!=='object'||Array.isArray(body)||!['finish','cancel'].includes(body.action)||
       typeof body.ticket!=='string'||!/^[a-f0-9-]{36}$/.test(body.ticket)||
       Object.keys(body).some(k=>k!=='action'&&k!=='ticket'))fail('FORM','请核对沉睡器的操作。',400);
    const {action,ticket}=body;
    const old=prior.get(account,ticket);
    if(old){
      if(action!=='finish')fail('DONE','这次变身已经完成，请查看背包。');
      return {profile:requireProfile(account),serverTime:now(),receipt:JSON.parse(old.detail),replayed:true};
    }
    const {profile,key,serverTime,attempt}=visit(account,ctx);
    if(!attempt||attempt.ticket!==ticket||attempt.server!==profile.server||attempt.account!==account)
      fail('STOP','你移动过或已离开，请重新使用沉睡器。');
    if(action==='cancel'){
      sleeping.delete(key);
      return {profile,serverTime,cancelled:true,ticket};
    }
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
    if(serverTime<attempt.readyAt)fail('WAIT','还没睡满一分钟，稍等一会儿。');
    if(serverTime>=attempt.readyAt+grace||attempt.hat!==(profile.outfit?.hat||'default')){
      sleeping.delete(key);fail('CHANGED','装扮或时间已变化，请重新使用沉睡器。');
    }
    const result=transaction(()=>{
      const {profile:updated,item,alreadyOwned}=transformAtMachine(account,'avatar');
      const receipt={...attempt,completedAt:serverTime,itemId:item.id,alreadyOwned};
      record.run(account,ticket,JSON.stringify(receipt));
      return {profile:updated,serverTime,item,alreadyOwned,receipt,replayed:false};
    });
    sleeping.delete(key);
    return result;
  }
  return {startSleep,sleepAction};
}
