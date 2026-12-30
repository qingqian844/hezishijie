import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createLights} from './cupid-lights.mjs';
import {createCupidTeam} from './cupid-team.mjs';

// 2012-11-07 盒报 16 / 19. The two ways to rescue a baby, the bottles
// and 爱之翼 are attested. Three guaranteed finds after joining are local.
const hat='10272',name='爱之翼',goal=3;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'CUPID_'+code,msg);};
const fields=['action','ticket','confirmed','requestId'];
const ticket=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,32);

export function createCupid({db,now,transaction,requireProfile,getLiveActor,persist,isDeploymentDraining,reserved,grantSeeds}){
 const lantern=createLights({db,grantSeeds});
 const relay=createCupidTeam({db,grantSeeds,persist,ticket});
 db.exec(`CREATE TABLE IF NOT EXISTS cupid_actions(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK(action IN ('join','claim')),request_id TEXT NOT NULL,
  detail TEXT NOT NULL CHECK(json_valid(detail)),
  PRIMARY KEY(account,action),UNIQUE(account,request_id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS cupid_finds(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 3), source TEXT NOT NULL CHECK(source IN ('farm','tower')),
  source_id TEXT NOT NULL,found_at INTEGER NOT NULL,
  PRIMARY KEY(account,slot),UNIQUE(account,source,source_id)
 ) STRICT;`);
 const log=db.prepare('SELECT action,detail FROM cupid_actions WHERE account=?');
 const hasKunta=account=>!!db.prepare('SELECT 1 FROM kunta_state WHERE account=?').get(account);
 const joined=db.prepare("SELECT 1 FROM cupid_actions WHERE account=? AND action='join'");
 const previous=db.prepare('SELECT detail FROM cupid_actions WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO cupid_actions VALUES(?,?,?,?)');
 const history=db.prepare('SELECT slot,source,found_at AS at FROM cupid_finds WHERE account=? ORDER BY slot');
 const size=db.prepare('SELECT COUNT(*) AS n FROM cupid_finds WHERE account=?');
 const record=db.prepare('INSERT INTO cupid_finds VALUES(?,?,?,?,?) ON CONFLICT(account,source,source_id) DO NOTHING');
 const actor=(account,ctx)=>ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
 function matching(p,ctx){
  const live=actor(p.account,ctx);
  return !!live&&live.scene===p.scene&&live.server===p.server&&
   (live.owner||'')===(p.visitOwner||'')&&(live.teamId??null)===(p.visitTeamId??null);
 }
 function own(p){
  return (!p.visitOwner||p.visitOwner===p.account)&&p.visitTeamId==null;
 }
 function view(p,ctx,time){
  const {account,scene,server}=p;
  if(!matching(p,ctx))fail('ROOM','请等场景连接好，再找猪比特。');
  const steps=Object.fromEntries(log.all(account).map(row=>[row.action,JSON.parse(row.detail)]));
  const finds=history.all(account),held=p.inventory.caps.some(row=>String(row[0])===hat);
  const listed=!!reserved(account,hat),home=own(p),lights=lantern.view(account),teamWings=relay.hasWings(account);
  const stamp=ticket(['cupid',account,ctx.sessionId,scene,server,p.visitOwner||'',p.visitTeamId??null,
   steps.join?.id,finds.length,steps.claim?.id,held,listed,...(lights.revision?[lights.revision]:[]),...(teamWings?['wing']:[])]);
  const team=home&&scene==='4'?relay.view(account,stamp,time):null;
  return {profile:p,serverTime:time,cupid:{account,scene,server,goal,finds,enrolled:hasKunta(account),join:steps.join??null,claim:steps.claim??null,
   held,listed,home,lights,team,teamWings,ticket:stamp,available:home&&!teamWings&&!lights.active&&!lights.gift&&!!steps.join&&!steps.claim&&finds.length===goal&&!held&&!listed}};
 }
 const getCupid=(account,ctx)=>view(requireProfile(account),ctx,now());
 function cupidAction(account,body,ctx){
  const call=relay.isCall(body?.action),allowed=call?[...fields,'target']:fields;
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==allowed.length||
     !Object.keys(body).every(k=>allowed.includes(k))||call&&(typeof body.target!=='string'||!/^\d{1,9}$/.test(body.target))||
     !['join','claim'].includes(body.action)&&!lantern.handles(body.action)&&!relay.handles(body.action)||body.confirmed!==true||
     typeof body.requestId!=='string'||!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket))fail('FIELDS','请核对活动和确认信息。',400);
  return transaction(()=>{
   const current=getCupid(account,ctx),{profile:p,serverTime:at,cupid:c}=current;
   const {action,requestId,ticket}=body,prior=previous.get(account,requestId)||lantern.previous(account,requestId)||relay.previous(account,requestId);
   if(prior){
    const receipt=JSON.parse(prior.detail);
    if(receipt.action!==action||receipt.ticket!==ticket||receipt.target!==body.target)fail('CONFLICT','请核对同一次确认。');
    return {...current,receipt,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   if(!c.home)fail('VISIT','请回到自己的小家或公共场景。');
   if(relay.handles(action)){
    const receipt=relay.action(p,c,body,at);
    return {...view(p,ctx,at),receipt,replayed:false};
   }
   if(ticket!==c.ticket)fail('CHANGED','进度或房间有变化，请重新确认。');
   if(lantern.handles(action)){
    const receipt=lantern.action(c,body,at);
    return {...view(p,ctx,at),receipt,replayed:false};
   }
   if(c.lights.active)fail('ROUTE','请到城东暂停放飞，再走三瓶快线。');
   if(action==='claim'&&c.lights.gift)fail('TAKEN','已经领取过放飞路线的爱神大礼包。');
   if(c[action])fail('TAKEN',action==='join'?'已经接到求助。':'已经领过爱神大礼包。');
   const receipt={action,id:randomUUID(),requestId,ticket,at};
   if(action==='claim'){
    if(!c.join||c.finds.length!==goal)fail('NEED','先点亮所有爱心瓶吧。');
    if(c.teamWings||c.held||c.listed)fail('OWNED','已有爱之翼，不会重复发放。');
    if(p.inventory.caps.length>=10000)fail('LIMIT','请先为爱之翼留出一个盒帽位置。');
    p.inventory.caps.push([hat,name,0,'Infinity','cupid-v1']);
    Object.assign(receipt,{itemId:hat,name});
    persist(p);
   }
   save.run(account,action,requestId,JSON.stringify(receipt));
   return {...view(p,ctx,at),receipt,replayed:false};
  });
 }
 // These callbacks run only inside the authoritative farm and tower
 // transactions. A disconnected actor cannot earn an event find.
 function collecting(p,ctx){
  return joined.get(p.account)&&size.get(p.account).n<goal&&!lantern.active(p.account)&&own(p)&&matching(p,ctx);
 }
 function find(p,ctx,source,id,time){
  if(!collecting(p,ctx))return;
  const slot=size.get(p.account).n+1;
  if(record.run(p.account,slot,source,id,time).changes)return {slot,source,at:time};
 }
 const canFight=(p,ctx)=>!p.visitOwner&&!!collecting(p,ctx);
 return {getCupid,cupidAction,canFight,lightBattle:lantern.battle,
  harvest(p,ctx,id,time){
   if(p.scene!=='farm'||p.visitOwner!==p.account||!own(p)||!matching(p,ctx))return;
   return lantern.active(p.account)?lantern.harvest(p,id,time):find(p,ctx,'farm',id,time);
  },
  tower:(p,ctx,b)=>b.cupid&&b.qualified&&b.scene===p.scene&&b.server===p.server&&!p.visitOwner?
   find(p,ctx,'tower',b.id,b.endedAt):undefined};
}
