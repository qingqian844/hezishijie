import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {mineralFor,MINING_RULES} from './mining-catalog.mjs';
import {replay,validTicket} from '../public/legacy/canvas/cherry/orbit.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'CHERRY_'+code,message);};
const gem=mineralFor('12037');
function finish(body){
  const {requestId,ticket,shots,action}=body||{};
  if(!body||Array.isArray(body)||Object.keys(body).length!==4||action!=='finish'||
      typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||!validTicket(ticket))
    fail('FIELDS','请从小樱桃的炮台发射。',400);
  const result=replay(ticket,shots);
  if(!result?.done)fail('TURN','这一轮还没结束，或发射顺序不对。',400);
  return {requestId,ticket,shots,action,won:result.won,hearts:result.hearts,hits:result.hits};
}

export function createCherryStore({db,one,run,requireProfile,getLiveActor,now,persist,transaction}){
  // One row per awarded day, including the original receipt for lost replies.
  db.exec(`CREATE TABLE IF NOT EXISTS cherry_rescues(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL, request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,day), UNIQUE(account,request_id)
  ) STRICT;`);
  function getCherry(account,ctx){
    const profile=requireProfile(account),here=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    const {scene,server}=profile;
    if(scene!=='10'||scene!==here?.scene||server!==here.server)fail('ROOM','请回到梦乡再来帮助小樱桃。');
    const hat=String(profile.outfit?.hat);
    if(!['space','10007'].includes(hat)||!profile.inventory.caps.some(row=>Array.isArray(row)&&String(row[0])===hat))
      fail('HAT','请先戴上太空头盔。没有头盔可以到盒子商城领取。');
    const day=Math.floor((now()+28800000)/86400000);
    const claimed=!!one('SELECT 1 FROM cherry_rescues WHERE account=? AND day=?',account,day);
    const ticket=createHash('sha256').update(JSON.stringify(['cherry',account,server,day])).digest('hex').slice(0,32);
    return {profile,defense:{account,scene,server,day,claimed,ticket}};
  }
  function cherryAction(account,body,ctx){
    const result=finish(body);
    return transaction(()=>{
      const {profile,defense}=getCherry(account,ctx);
      const {ticket,day,server}=defense;
      const old=one('SELECT receipt FROM cherry_rescues WHERE account=? AND request_id=?',account,result.requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.server!==server||receipt.ticket!==result.ticket||JSON.stringify(receipt.shots)!==JSON.stringify(result.shots))
          fail('CONFLICT','请核对原来那一轮的发射记录。');
        return {profile,defense,receipt,replayed:true};
      }
      if(ticket!==result.ticket)fail('STALE','星轨已变化，请刷新再挑战。');
      const changed=result.won&&!defense.claimed;
      const receipt={...result,server,changed};
      if(changed){
        const bag=profile.inventory.gems;
        if(bag.length>=MINING_RULES.maxInventory)fail('FULL','矿石背包满了，请先整理再来。今日奖励还在。');
        bag.push([gem.id,gem.name]);
        persist(profile);
        run('INSERT INTO cherry_rescues VALUES(?,?,?,?)',account,day,result.requestId,JSON.stringify(receipt));
        defense.claimed=true;
      }
      return {profile,defense,receipt,replayed:false};
    });
  }
  return {getCherry,cherryAction};
}
