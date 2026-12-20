import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {KUNTA_ITEM_BY_ID} from './kunta-catalog.mjs';
import {supplyCatalog} from './kunta-supplies.mjs';
import {expeditionHatNeeded} from './kunta-expeditions.mjs';
import {deriveKuntaCombat} from './kunta-combat.mjs';

// Six hubs from the two map recordings. The daily visit is documented;
// the pairing of existing relics and single-use cards is local.
const places=[
  ['boxSchool','盒子校园',13,'xp'],['illusionSwamp','迷幻沼泽',7,'drop'],
  ['gravelDesert','砂砾荒漠',38,'crit'],['deepSea','深蓝海底',33,'evade'],
  ['jurassicForest','侏罗森林',30,'first'],['blackHole','黑洞',61,'xp']
];
const {cards,limit}=supplyCatalog();
const route=places.map(([scene,title,no,effect])=>{
  const relic=KUNTA_ITEM_BY_ID.get('relic:'+(61020000+no));
  const card=cards.find(c=>c.uses===1&&c.effect===effect);
  return {scene,title,gear:{kind:'gear',name:relic.name,itemId:relic.itemId,level:relic.levelReq},
    card:{kind:'card',itemId:card.itemId,name:card.name}};
});
const error=(code,text,status=409)=>{throw new ApiError(status,'TRAIL_GIFT_'+code,text);};
const key=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);

export function createTrailGifts({now,transaction,actor,read,write,items,grant,one,all,run,getLiveActor,event,idle,isDeploymentDraining}){
  function inspect(account,context){
    const time=now(),day=yardDay(time),start=day*86400000-28800000;
    const profile=actor(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=context?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||(live.teamId??null)!==(visitTeamId??null))
      error('ROOM','等场景同步后再查看探险礼包。');
    const state=read(account),bag=state?items(account):[];
    const receipts=new Map(all(`SELECT payload FROM kunta_events WHERE account=? AND source_kind='trail-gift'
      AND created_at>=? AND created_at<?`,account,start,start+86400000)
      .map(row=>{const r=JSON.parse(row.payload);return [r.scene,r];}));
    const stops=route.map(({scene,title,gear,card})=>{
      const claimed=receipts.get(scene);
      const prize=claimed?(claimed.kind==='gear'?gear:card):bag.some(row=>row.item_id===gear.itemId)?card:gear;
      return {scene,title,claimed:!!claimed,...prize};
    });
    const need=expeditionHatNeeded(profile,time);
    const ticket=key('trail:1',account,sessionId,scene,server,visitOwner,visitTeamId,day,need,state?.revision,stops);
    return {profile,bag,time,state,trail:{account,scene,server,day,need,ticket,stops,enrolled:!!state}};
  }
  function getTrailGift(account,ctx){
    const {profile,trail}=inspect(account,ctx);
    return {profile,trail};
  }
  function trailGiftAction(account,body,ctx){
    const {action,ticket,requestId}=body||{};
    if(action!=='claim'||Array.isArray(body)||Object.keys(body).length!==3||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      error('FIELDS','请在探险地点确认当天的奖励。',400);
    return transaction(()=>{
      const {profile,trail:v,bag,state,time}=inspect(account,ctx);
      const {scene,server,day}=v;
      const fingerprint=JSON.stringify(['trail-gift',ticket,scene,server]);
      const prior=one('SELECT result,fingerprint FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.fingerprint!==fingerprint)error('CONFLICT','请核对原来的领取记录。');
        return {profile,trail:v,receipt:JSON.parse(prior.result).receipt,replayed:true};
      }
      if(v.ticket!==ticket)error('STALE','日期、房间或装备已经变化，请刷新。');
      if(!state)error('ENROLL','先到密道找铁甲守卫登记成为隐卫。');
      const prize=v.stops.find(r=>r.scene===scene);
      if(!prize||profile.visitOwner||profile.visitTeamId)error('STOP','请先前往手册里的探险地点。');
      if(prize.claimed)error('CLAIMED','这处礼包今天已经领过了。');
      if(v.need)error('HAT','请先戴上'+v.need+'。');
      if(isDeploymentDraining?.())error('PAUSE','服务器正在更新。',503);
      idle(account);deriveKuntaCombat(state,bag);
      if(state.revision>=Number.MAX_SAFE_INTEGER)error('VERSION','隐卫档案需要核对。');
      const sourceId=day+':'+scene;
      const {itemId,name,kind}=prize;
      const receipt={action,ticket,requestId,day,server,scene,kind,itemId,name};
      if(kind==='gear'){
        receipt.instanceId=grant(account,state,itemId,'trail-gift:'+sourceId).instanceId;
      }else{
        const stock=state.cardStock??={},count=stock[itemId]??0;
        if(!Number.isSafeInteger(count)||count<0||count>=limit)error('FULL','这种战斗卡已满，先用掉一次再来吧。');
        receipt.left=stock[itemId]=count+1;
      }
      if(!event(account,'trail-gift',sourceId,receipt,time))error('CLAIMED','今天已经领过了。');
      state.revision++;write(account,state);
      run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({receipt}),time);
      return {...getTrailGift(account,ctx),receipt,kuntaUpdated:{revision:state.revision},replayed:false};
    });
  }
  return {getTrailGift,trailGiftAction};
}
