import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';

// 盒报 29 · 2012-11-14. Drag into the chest at the left. Ten rounds of ten
// per Beijing day. The board geometry and this distribution are local.
// Store the rolled gift on capture, so a full bag cannot reroll an envelope.
const DAY=86400000,dayAt=time=>Math.floor((time+28800000)/DAY);
const ordinary=['bubblegum','sparkler','libao'],special=['scepter','partyBomb'];
const amount=10,perRound=10,maximum=100;
function prize(n){
 const place=n%perRound;
 if(!place)return special[randomInt(special.length)];
 return place%3===0?ordinary[randomInt(ordinary.length)]:'coins';
}
const number=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'PACKET_'+code,message);};
const proof=(...values)=>createHash('sha256').update(JSON.stringify(['west-packets',...values])).digest('hex').slice(0,32);
function check(b){
 const drop=b?.action==='catch';
 const keys=['action','scene','server','day','ticket','requestId',
  ...(drop?['slot','fromX','fromY','toX','toY']:['quantity','confirmed'])];
 if(!b||Array.isArray(b)||(!drop&&b.action!=='open')||Object.keys(b).length!==keys.length||
    !keys.every(k=>Object.hasOwn(b,k))||!number(b.day)||b.scene!=='3'||!number(b.server)||b.server<1||
    typeof b.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(b.requestId)||
    typeof b.ticket!=='string'||!/^[0-9a-f]{32}$/.test(b.ticket)||
    (drop?![b.slot,b.fromX,b.fromY,b.toX,b.toY].every(number)||b.slot>=perRound:
       !number(b.quantity)||b.quantity<1||b.quantity>perRound||b.confirmed!==true))
  fail('FORM','请重新查看城西的红包和箱子。',400);
 if(drop){
  const x=300+b.slot%5*120,y=b.slot<5?76:220;
  if(Math.abs(b.fromX-x)>48||Math.abs(b.fromY-y)>62||
     b.toX<10||b.toX>214||b.toY<57||b.toY>259)
   fail('DROP','请按住红包，拖到左边箱子内再松手。',400);
 }
 return keys;
}
function award(p,rows){
 const counts=new Map(),items=p.inventory.items;
 for(const {prize:id} of rows)counts.set(id,(counts.get(id)??0)+1);
 const coins=(counts.get('coins')??0)*amount,before=p.coins;
 if(!number(before)||before>999999999-coins)fail('BALANCE','请给盒币留出空间，红包已保留。');
 const gifts=[];
 for(const [id,quantity] of counts){
  if(id==='coins')continue;
  const item=magicItem(id),held=magicCount(items,id);
  addMagicStack(items,item,quantity,()=>fail('FULL','请先整理道具栏，红包仍在箱子里。'));
  gifts.push({id,name:item.name,quantity,before:held,after:held+quantity});
 }
 p.coins+=coins;
 return {coins,before,after:p.coins,gifts};
}

export function createGratitudePackets({db,getLiveActor,requireProfile,transaction,now,persist,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS gratitude_packet_catches(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
   day INTEGER NOT NULL,round INTEGER NOT NULL,slot INTEGER NOT NULL,
   prize TEXT NOT NULL,opened_by TEXT,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id),UNIQUE(account,day,round,slot)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS gratitude_packet_box ON gratitude_packet_catches(account) WHERE opened_by IS NULL;
  CREATE TABLE IF NOT EXISTS gratitude_packet_openings(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
   receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
  ) STRICT;`);
 const prior=db.prepare('SELECT receipt FROM gratitude_packet_catches WHERE account=? AND request_id=? '+
   'UNION ALL SELECT receipt FROM gratitude_packet_openings WHERE account=? AND request_id=?');
 const today=db.prepare('SELECT slot FROM gratitude_packet_catches WHERE account=? AND day=? ORDER BY rowid');
 const size=db.prepare('SELECT COUNT(*) AS n FROM gratitude_packet_catches WHERE account=? AND opened_by IS NULL');
 const top=db.prepare('SELECT rowid AS seq,prize FROM gratitude_packet_catches WHERE account=? AND opened_by IS NULL ORDER BY rowid LIMIT 10');
 const last=db.prepare('SELECT receipt FROM gratitude_packet_openings WHERE account=? ORDER BY rowid DESC LIMIT 1');
 const insert=db.prepare('INSERT INTO gratitude_packet_catches VALUES(?,?,?,?,?,?,NULL,?)');
 const unpack=db.prepare('UPDATE gratitude_packet_catches SET opened_by=? WHERE account=? AND rowid=? AND opened_by IS NULL');
 const save=db.prepare('INSERT INTO gratitude_packet_openings VALUES(?,?,?)');
 function actor(account,ctx){
  const p=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
  if(!live||p.scene!=='3'||live.scene!==p.scene||live.server!==p.server||p.visitOwner||live.owner||
     p.visitTeamId!=null||live.teamId!=null)fail('ROOM','请回到自己的巴拉布城西，等人物站稳。');
  return p;
 }
 function view(p,time,ctx){
  const {account,scene,server}=p,day=dayAt(time);
  const all=today.all(account,day),caught=all.length,sealed=size.get(account).n;
  const round=Math.min(10,Math.floor(caught/perRound)+1);
  const slots=caught===maximum?[]:all.slice(caught-caught%perRound).map(r=>r.slot);
  const latest=last.get(account);
  const previous=latest?JSON.parse(latest.receipt):null;
  const ticket=proof(account,scene,server,ctx.sessionId,day,caught,sealed,slots,previous?.id);
  return {account,scene,server,time,day,caught,round,slots,sealed,ticket,previous};
 }
 function getGratitudePackets(account,ctx){
  const profile=actor(account,ctx);
  return {profile,packets:view(profile,now(),ctx)};
 }
 function gratitudePacketAction(account,body,ctx){
  const keys=check(body);
  return transaction(()=>{
   const profile=actor(account,ctx),time=now(),{requestId,day,action,quantity}=body;
   if(body.server!==profile.server)fail('SERVER','请回到原站台核对。');
   const saved=prior.get(account,requestId,account,requestId);
   if(saved){
    const receipt=JSON.parse(saved.receipt);
    if(keys.some(k=>body[k]!==receipt[k]))fail('REUSED','这张收据属于上一次抓取或拆封。');
    return {profile,packets:view(profile,time,ctx),receipt,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','请稍后再试，箱子里的红包已保留。',503);
   const state=view(profile,time,ctx);
   if(state.day!==day||state.ticket!==body.ticket)fail('STALE','红包进度已更新，请刷新箱子。');
   const {caught,round,sealed,slots}=state;
   const receipt={...body,id:randomUUID(),time};
   if(action==='catch'){
    if(caught>=maximum)fail('LIMIT','今天已抓满 100 个，明天再来吧！');
    if(slots.includes(body.slot))fail('TAKEN','这个红包已经在箱子里了。');
    Object.assign(receipt,{round,caught:caught+1,sealed:sealed+1});
    insert.run(account,requestId,day,round,body.slot,prize(caught+1),JSON.stringify(receipt));
   }else{
    const rows=top.all(account);
    if(!rows.length||(quantity!==1&&quantity!==rows.length))fail('COUNT','请按箱子里的数量拆红包。');
    const chosen=rows.slice(0,quantity);
    Object.assign(receipt,award(profile,chosen),{sealed:sealed-quantity});
    for(const row of chosen)if(unpack.run(requestId,account,row.seq).changes!==1)
     fail('STALE','箱子里有变化，请刷新。');
    persist(profile);
    save.run(account,requestId,JSON.stringify(receipt));
   }
   return {profile,packets:view(profile,time,ctx),receipt,replayed:false};
  });
 }
 return {getGratitudePackets,gratitudePacketAction};
}
