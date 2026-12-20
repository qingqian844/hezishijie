import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {KUNTA_ITEM_BY_ID} from './kunta-catalog.mjs';

// The 2012 notice specified farm harvests and a choice of four relics,
// not the recipe or price. One local harvest bundle earns one choice.
const bundles=[['22000002','草莓',9],['22000003','土豆',6],['22000023','南瓜',3]];
const prizes=['61020004','61020008','61020032','61020031'].map(id=>{
  const {itemId,name,type,levelReq}=KUNTA_ITEM_BY_ID.get('relic:'+id);
  return {id,itemId,name,type,levelReq};
});
const hat='10267';
function fail(code,message,status=409){throw new ApiError(status,'GHOST_PARTY_'+code,message);}

export function createGhostPartyStore({db,one,run,transaction,now,requireProfile,getLiveActor,persist,isDeploymentDraining,partyProduce,grantPartyRelic}){
  db.exec(`CREATE TABLE IF NOT EXISTS ghost_party_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, kind TEXT NOT NULL, slot TEXT NOT NULL, receipt TEXT NOT NULL,
    PRIMARY KEY(account,request_id), UNIQUE(account,kind,slot)
  ) STRICT`);
  const all=(sql,account)=>db.prepare(sql).all(account);
  function inspect(account,ctx){
    const p=requireProfile(account),{scene,server}=p,sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||live.owner||live.teamId||p.visitOwner||p.visitTeamId||
       !['4','nongshe'].includes(scene))fail('ROOM','请到巴拉布城东或农舍，等位置同步后再来。');
    const day=yardDay(now());
    const rows=all('SELECT kind,slot FROM ghost_party_receipts WHERE account=? ORDER BY kind,slot',account);
    const days=rows.filter(r=>r.kind==='give').map(r=>Number(r.slot));
    const tickets=days.length-rows.filter(r=>r.kind==='exchange').length;
    const enrolled=!!one('SELECT 1 FROM kunta_state WHERE account=?',account);
    const owned=new Set(all('SELECT item_id FROM kunta_items WHERE account=?',account).map(r=>r.item_id));
    const gear=prizes.map(({itemId,...prize})=>({...prize,owned:owned.has(itemId)||rows.some(r=>r.kind==='exchange'&&r.slot===prize.id)}));
    const hasHat=rows.some(r=>r.kind==='hat')||p.inventory.caps.some(r=>String(r?.[0])===hat);
    const done=tickets>=gear.filter(item=>!item.owned).length&&(hasHat||days.length>=3);
    const stock=partyProduce(account,bundles.map(([id])=>id));
    const recipes=bundles.map(([id,name,count])=>({id,name,count,stock:stock[id]}));
    const ticket=createHash('sha256').update(JSON.stringify(['ghost-party-1',account,sessionId,server,scene,day,rows,recipes,gear,enrolled,hasHat])).digest('hex').slice(0,32);
    return {p,party:{account,scene,server,ticket,recipes,gear,enrolled,days:days.length,today:days.includes(day),tickets,hasHat,done},day};
  }
  function getGhostParty(account,ctx){const {p,party}=inspect(account,ctx);return {profile:p,party};}
  function ghostPartyAction(account,body,ctx){
    const {action,id,ticket,requestId}=body||{};
    if(!['give','exchange','hat'].includes(action)||typeof id!=='string'||!/^\d{5,8}$/.test(id)||Array.isArray(body)||Object.keys(body).length!==4||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      fail('FIELDS','请从幽灵派对重新选择。',400);
    return transaction(()=>{
      const {p,party:v,day}=inspect(account,ctx);
      const row=one('SELECT receipt FROM ghost_party_receipts WHERE account=? AND request_id=?',account,requestId);
      if(row){
        const old=JSON.parse(row.receipt);
        if(old.ticket!==ticket||old.action!==action||old.id!==id)fail('CONFLICT','请求已使用，请重新选择。');
        return {profile:p,party:v,receipt:old,replayed:true};
      }
      if(v.ticket!==ticket)fail('STALE','派对进度、日期或收成变了，请刷新后重新确认。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新。',503);
      const receipt={action,id,ticket,day,requestId};
      let kuntaUpdated;
      if(action==='give'){
        const selected=v.recipes.find(r=>r.id===id);
        if(!selected)fail('CROP','请选一种派对需要的农场收成。',400);
        if(v.today)fail('TODAY','今天已经贡献过食材，明天再来吧。');
        if(v.done||v.days>=prizes.length)fail('DONE','已有足够的兑换券，不用再交收成啦。');
        partyProduce(account,[id],selected.count);
        receipt.name=selected.name;receipt.count=selected.count;
      }else if(action==='exchange'){
        const prize=prizes.find(item=>item.id===id);
        if(!prize)fail('PRIZE','请选派对里的隐卫装备。',400);
        if(v.gear.some(item=>item.id===id&&item.owned))fail('OWNED','已经拥有这件装备，请选别的吧。');
        if(v.tickets<1)fail('TICKET','请先贡献农场食材。');
        kuntaUpdated=grantPartyRelic(account,prize.itemId);
        receipt.name=prize.name;
      }else{
        if(id!==hat)fail('HAT','派对奖励是女巫帽。',400);
        if(v.hasHat)fail('OWNED','已经领过女巫帽啦。');
        if(v.days<3)fail('DAYS','任选三天各贡献一次，点亮三盏南瓜灯。');
        if(p.inventory.caps.length>=10000)fail('FULL','请先给女巫帽留出背包空位。');
        receipt.name='女巫帽';
        p.inventory.caps.push([hat,receipt.name,0,'Infinity','festival-v1']);
        persist(p);
      }
      run('INSERT INTO ghost_party_receipts VALUES(?,?,?,?,?)',account,requestId,action,action==='give'?String(day):id,JSON.stringify(receipt));
      return {...getGhostParty(account,ctx),receipt,replayed:false,...(kuntaUpdated?{kuntaUpdated}:{})};
    });
  }
  return {getGhostParty,ghostPartyAction};
}
