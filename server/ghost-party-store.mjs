import {createHash,randomInt} from 'node:crypto';
import {createPumpkinStore} from './pumpkin-store.mjs';
import {propUnits} from './magic-catalog.mjs';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {KUNTA_ITEM_BY_ID} from './kunta-catalog.mjs';

// The 2012 notice specified farm harvests and a choice of four relics,
// not the recipe or price. One local harvest bundle earns one choice.
// 5068 gl/116276 and 7k7k 535833: ten seeds per day, 18–31 Oct.
// One ordinary harvest of two ears, and replaying missed days after
// Halloween (up to 14 grants per edition) are local rules.
const cornId='22000010',seedCount=10,dayMs=86400000;
function cornCalendar(day,rows){
  const year=new Date(day*dayMs).getUTCFullYear(),start=y=>Date.UTC(y,9,18)/dayMs;
  const first=start(day<start(year)?year-1:year);
  const visits=rows.filter(r=>r.kind==='corn'&&Number(r.slot)>=first&&Number(r.slot)<=day);
  const today=visits.some(r=>r.slot===String(day)),days=visits.length;
  return {id:cornId,quantity:seedCount,day,first,days,today,annual:day<first+14,canClaim:!today&&days<14};
}
const bundles=[['22000002','草莓',9],['22000003','土豆',6],['22000023','南瓜',3],[cornId,'玉米',2]];
const prizes=['61020004','61020008','61020032','61020031'].map(id=>{
  const {itemId,name,type,levelReq}=KUNTA_ITEM_BY_ID.get('relic:'+id);
  return {id,itemId,name,type,levelReq};
});
const hat='10267',candy='16023';
const isCandy=row=>Array.isArray(row)&&String(row[1])===candy&&propUnits(row)>0;
const candyCount=p=>p.inventory.items.reduce((n,r)=>n+(isCandy(r)?propUnits(r):0),0);
const seal=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
const requestKey=value=>typeof value==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(value);
const validTicket=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
function giveCandy(p){
  const items=p.inventory.items,stack=items.find(isCandy);
  if(candyCount(p)>=1_000_000||!stack&&items.length>=500)fail('FULL','请先整理道具背包，糖果留着等你来拿。');
  if(stack){stack[2]??=3;stack[3]=propUnits(stack)+1;}
  else items.push(['万圣节糖果',candy,3,1]);
}
function fail(code,message,status=409){throw new ApiError(status,'GHOST_PARTY_'+code,message);}

export function createGhostPartyStore({db,one,run,transaction,now,requireProfile,getLiveActor,persist,isDeploymentDraining,partyProduce,grantPartyRelic,grantSeedPack}){
  db.exec(`CREATE TABLE IF NOT EXISTS ghost_party_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, kind TEXT NOT NULL, slot TEXT NOT NULL, receipt TEXT NOT NULL,
    PRIMARY KEY(account,request_id), UNIQUE(account,kind,slot)
  ) STRICT`);
  db.exec(`CREATE TABLE IF NOT EXISTS candy_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(account,request_id)
  ) STRICT`);
  const all=(sql,account)=>db.prepare(sql).all(account);
  function getCandy(account,ctx){
    const p=requireProfile(account),{scene,server,visitOwner,visitTeamId}=p;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||(live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','等场景同步后再拆糖果吧。');
    const stock=candyCount(p);
    const opened=one('SELECT count(*) n FROM candy_receipts WHERE account=?',account).n;
    const ticket=seal(['candy:1',account,sessionId,server,scene,visitOwner||'',visitTeamId??null,stock,opened]);
    return {profile:p,candy:{account,server,scene,stock,ticket}};
  }
  function candyAction(account,body,ctx){
    const {action,requestId,ticket}=body||{};
    if(action!=='open'||!requestKey(requestId)||!validTicket(ticket)||Array.isArray(body)||Object.keys(body).length!==3)
      fail('FIELDS','请从普通背包点开糖果。',400);
    return transaction(()=>{
      const current=getCandy(account,ctx),{profile:p}=current;
      const row=one('SELECT receipt FROM candy_receipts WHERE account=? AND request_id=?',account,requestId);
      if(row){
        const receipt=JSON.parse(row.receipt);
        if(receipt.ticket!==ticket||receipt.server!==p.server||receipt.scene!==p.scene)fail('CONFLICT','请核对原来的拆糖记录。');
        return {...current,receipt,replayed:true};
      }
      if(current.candy.ticket!==ticket)fail('STALE','糖果数量或场景已变化，请重新确认。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新。',503);
      const items=p.inventory.items,index=items.findIndex(isCandy);
      if(index<0)fail('EMPTY','没有糖果啦。去城东或农舍参加幽灵派对吧。');
      // The old ItemManager chose 1–20 locally. Reserve room for the
      // maximum before drawing, so a failed attempt cannot bias the roll.
      if(p.coins>1e9-20)fail('LIMIT','请先到银行存一些盒币，糖果还在背包里。');
      const coins=randomInt(1,21);
      if(propUnits(items[index])===1)items.splice(index,1);else items[index][3]--;
      p.coins+=coins;persist(p);
      const receipt={action,ticket,requestId,scene:p.scene,server:p.server,coins,remaining:current.candy.stock-1};
      run('INSERT INTO candy_receipts VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      return {...getCandy(account,ctx),receipt,replayed:false};
    });
  }
  function inspect(account,ctx){
    const p=requireProfile(account),{scene,server}=p,sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||live.owner||live.teamId||p.visitOwner||p.visitTeamId||
       !['4','nongshe'].includes(scene))fail('ROOM','请到巴拉布城东或农舍，等位置同步后再来。');
    const time=now(),day=yardDay(time);
    const rows=all('SELECT kind,slot FROM ghost_party_receipts WHERE account=? ORDER BY kind,slot',account);
    const days=rows.filter(r=>r.kind==='give').map(r=>Number(r.slot));
    const pending=days.filter(d=>!rows.some(r=>r.kind==='candy'&&r.slot===String(d)));
    const tickets=days.length-rows.filter(r=>r.kind==='exchange').length;
    const enrolled=!!one('SELECT 1 FROM kunta_state WHERE account=?',account);
    const owned=new Set(all('SELECT item_id FROM kunta_items WHERE account=?',account).map(r=>r.item_id));
    const gear=prizes.map(({itemId,...prize})=>({...prize,owned:owned.has(itemId)||rows.some(r=>r.kind==='exchange'&&r.slot===prize.id)}));
    const hasHat=rows.some(r=>r.kind==='hat')||p.inventory.caps.some(r=>String(r?.[0])===hat);
    const done=tickets>=gear.filter(item=>!item.owned).length&&(hasHat||days.length>=3);
    const stock=partyProduce(account,bundles.map(([id])=>id));
    const recipes=bundles.map(([id,name,count])=>({id,name,count,stock:stock[id]}));
    const corn=cornCalendar(day,rows);
    const ticket=seal(['ghost-party-2',account,sessionId,server,scene,day,rows,recipes,gear,enrolled,hasHat]);
    return {p,pending,party:{account,scene,server,ticket,pendingCandy:pending.length,recipes,gear,enrolled,days:days.length,today:days.includes(day),tickets,hasHat,done,corn},day,time};
  }
  function getGhostParty(account,ctx){const {p,party}=inspect(account,ctx);return {profile:p,party};}
  function ghostPartyAction(account,body,ctx){
    const {action,id,ticket,requestId}=body||{};
    const seeds=action==='corn';
    if(!(seeds?id===cornId&&body.confirmed===true:['give','exchange','hat','candy'].includes(action))||typeof id!=='string'||!/^\d{5,8}$/.test(id)||
       Array.isArray(body)||Object.keys(body).length!==(seeds?5:4)||!validTicket(ticket)||!requestKey(requestId))
      fail('FIELDS','请从幽灵派对重新选择。',400);
    return transaction(()=>{
      const {p,party:v,day,pending,time}=inspect(account,ctx);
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
      if(seeds){
        if(v.corn.today)fail('SEEDS_TODAY','今天已领过玉米种子，两处共用同一份。');
        if(!v.corn.canClaim)fail('SEEDS_DONE','本期的十四份种子已领齐。');
        grantSeedPack(account,[{id,quantity:seedCount}],time);
        Object.assign(receipt,{quantity:seedCount,first:v.corn.first,days:v.corn.days+1});
      }else if(action==='give'){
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
      }else if(action==='candy'){
        if(id!==candy)fail('CANDY','请确认要领的是万圣节糖果。',400);
        if(!pending.length)fail('NO_CANDY','没有待领糖果，先来贡献食材吧。');
        giveCandy(p);persist(p);
        receipt.name='万圣节糖果';receipt.earnedDay=pending[0];
      }else{
        if(id!==hat)fail('HAT','派对奖励是女巫帽。',400);
        if(v.hasHat)fail('OWNED','已经领过女巫帽啦。');
        if(v.days<3)fail('DAYS','任选三天各贡献一次，点亮三盏南瓜灯。');
        if(p.inventory.caps.length>=10000)fail('FULL','请先给女巫帽留出背包空位。');
        receipt.name='女巫帽';
        p.inventory.caps.push([hat,receipt.name,0,'Infinity','festival-v1']);
        persist(p);
      }
      run('INSERT INTO ghost_party_receipts VALUES(?,?,?,?,?)',account,requestId,action,(seeds||action==='give')?String(day):action==='candy'?String(receipt.earnedDay):id,JSON.stringify(receipt));
      return {...getGhostParty(account,ctx),receipt,replayed:false,...(kuntaUpdated?{kuntaUpdated}:{})};
    });
  }
  const carving=createPumpkinStore({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining});
  return {getGhostParty,ghostPartyAction,getCandy,candyAction,...carving};
}
