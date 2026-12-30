import {ApiError} from './auth.mjs';

// 5068 119299 says only the brave boss's HP follows the player. The
// existing fourth opponent remains the local boss. Never alter the catalog.
const fail=(key,message,status=409)=>{throw new ApiError(status,'LAB_BRAVE_'+key,message);};
const gates=[1,2,3,4];
const scene='boxSchool';
const chosen=body=>Object.hasOwn(body,'braveHp');
export function checkLabTerms(body){
 if(!chosen(body))return;
 if(body.action!=='startRaid'||body.areaId!==5||body.depth!==4||body.scene!==scene||
    !gates.includes(body.gate)||body.orders!==0||body.energy!==0||
    !Number.isSafeInteger(body.braveHp)||body.braveHp<=0)
  fail('TERMS','请在实验楼第四战核对勇者体力。',400);
}
function winsFor(db,account,ids){
 const read=db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='expedition' AND source_id=?");
 return ids.map((id,i)=>{
  if(typeof id!=='string'||!id.startsWith('expedition:'))return null;
  const row=read.get(account,id.slice(11)),r=row&&JSON.parse(row.payload),depth=Math.min(i+1,4);
  if(r?.kind!=='expedition'||r.id!==id||r.areaId!==5||r.key!=='raid:5:'+depth||
     r.depth!==depth||r.scene!==scene||r.outcome!=='won'||r.first!==false)return null;
  if(i<4&&(r.raid?.depth!==depth||r.raid.total!==4||r.raid.complete!==(depth===4)))return null;
  if(i===4&&(r.raid||r.xpAdded!==0))return null;
  return r;
 });
}
export function checkLabRoom(db,account,state,body,fieldSession){
 const starting=body.action==='startRaid'&&chosen(body);
 const continuing=state.expedition?.lab&&['expeditionTurn','leaveExpedition'].includes(body.action);
 if(!(starting||continuing))return;
 if(!fieldSession)fail('ROOM','回到本场实验楼所在的公共场景后再试。');
 if(!starting)return;
 const p=state.raids?.[5],wins=p?.wins;
 if(!wins||![3,4].includes(wins.length)||p.orders!==25||p.energy!==15||p.lab||
    !wins.every((w,i)=>w.key==='raid:5:'+(i+1))||
    !winsFor(db,account,wins.map(w=>w.receiptId)).every(Boolean))
  fail('PROOF','请核对本人已胜的实验楼战报。');
}
export function prepareLab(state,body,combat,target){
 if(!chosen(body))return;
 // combat already includes worn gear, the current level and gate #2.
 if(target.key!=='raid:5:4'||target.scene!==scene||combat.maxHp!==body.braveHp)
  fail('HEALTH','体力与预览不同，请重新核对装备和入口。');
 target.combat.maxHp=combat.maxHp;
 return {hp:combat.maxHp,gate:body.gate,server:body.server,review:state.raids[5].wins.length===4};
}
export function settleLab(account,state,b,record,won,present,event){
 const {lab,entry}=b,p=state.raids[5];
 if(!p||p.lab||p.wins.length!==(lab.review?4:3)||b.target.key!=='raid:5:4'||
    b.scene!==scene||entry?.orders!==0||entry.energy!==0||lab.gate!==b.gate||lab.server!==b.server||
    !Number.isSafeInteger(lab.hp)||lab.hp<=0||lab.hp!==b.combat.maxHp||lab.hp!==b.target.combat.maxHp||
    lab.hp!==b.enemyMaxHp||lab.hp!==b.playerMaxHp)
  fail('SNAPSHOT','本场勇者记录与开战时不一致，请重新读取。');
 record.lab={...lab};
 if(won){
  if(!present||b.playerHp<=0||b.endedAt>=b.expiresAt)fail('BATTLE','请在实验楼现场完成挑战。');
  // An old four-win save can finish this challenge once, without rolling
  // for another mask, consuming a card or getting more XP or tickets.
  const ids=[...p.wins.map(w=>w.receiptId),record.id];
  p.lab={...lab,receiptId:record.id,at:b.endedAt};
  if(!event(account,'labBrave','5',{...p.lab,ids},b.endedAt))fail('DONE','已通过本场勇者试炼。');
 }
 return lab.review;
}
export function passedLab(db,account){
 const row=db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='labBrave' AND source_id='5'").get(account);
 if(!row)return false;
 const p=JSON.parse(row.payload);
 if(!Array.isArray(p?.ids)||typeof p.review!=='boolean'||p.ids.length!==(p.review?5:4)||
    !Number.isSafeInteger(p.hp)||p.hp<=0||!gates.includes(p.gate)||!Number.isSafeInteger(p.server)||p.server<=0||
    p.receiptId!==p.ids.at(-1)||new Set(p.ids).size!==p.ids.length)return false;
 const rows=winsFor(db,account,p.ids),last=rows.at(-1);
 return rows.every(Boolean)&&last.entry?.orders===0&&last.entry.energy===0&&
  ['hp','gate','review','server'].every(k=>last.lab?.[k]===p[k]);
}
