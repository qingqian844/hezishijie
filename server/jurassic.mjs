import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {fossils} from './island-catalog.mjs';

// 17173，2010-07-01、07-08、07-29。十地、两所虚拟学校、补报与每项一分是本机重温规则。
// 寻蛋用学校印记，绝不读取或消费背包里的 12114。
const places=['2','3','4','5','6','7','matou','square','townHall','treeHouse'];
const schools=['fern','sun'],actions=['join','pick','deliver'];
const fields=['action','owner','scene','server','year','school','ticket','requestId','confirmed'];
const order=s=>typeof s==='string'&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(s);
const yearOK=n=>Number.isInteger(n)&&n>=1970&&n<=9999;
const errors={
 FORM:'请核对这张夏令营确认单。',ROOM:'请回到本人当前站台，等场景连好后重新打开。',
 HISTORY:'只能回看自己报过名的往届夏令营。',TIME:'本次操作不在活动时间内。',
 PLACE:'请亲自到指定地点再确认。',SCHOOL:'请先加入本届夏令营，核对校队后再试。',
 JOINED:'本届已经选过学校，不能重复报名。',FOUND:'同学已经找到这里的蛋了，请刷新查看。',
 MISSING:'同校还没找齐十枚恐龙蛋。',ZERO:'请先取得巨蚊兽胜场或复活成功，十枚印记已保留。',
 DELIVERED:'本校已向营长交齐恐龙蛋。',STALE:'站台、场次或学校积分已变化，请重读后确认。',
 CONFLICT:'这张回单与原操作不符，请重新核对。',PAUSE:'正在更新，请稍后再确认。'
};
const fail=(code,status=409)=>{throw new ApiError(status,'JURASSIC_'+code,errors[code]);};
function parse(b){
 if(!b||typeof b!=='object'||Array.isArray(b))fail('FORM',400);
 const exact=keys=>keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k));
 if(b.action==='read'&&exact(['action','year'])&&yearOK(b.year))return;
 if(!order(b.requestId))fail('FORM',400);
 if(b.action==='check'&&exact(['action','requestId']))return;
 if(!exact(fields)||!actions.includes(b.action)||!yearOK(b.year)||!schools.includes(b.school)||
    typeof b.owner!=='string'||!/^[1-9]\d{6}$/.test(b.owner)||typeof b.scene!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(b.scene)||
    !Number.isInteger(b.server)||b.server<1||b.server>120||typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
    b.confirmed!==true)fail('FORM',400);
}

const offset=8*3600000;
const currentYear=ms=>new Date(ms+offset).getUTCFullYear();
function schedule(time,year=currentYear(time)){
 const signupAt=Date.UTC(year,6,1)-offset,startsAt=Date.UTC(year,6,10)-offset,endsAt=Date.UTC(year,7,11)-offset;
 const phase=time<signupAt?'before':time<startsAt?'signup':time<endsAt?'race':'closed';
 return {year,signupAt,startsAt,endsAt,phase};
}
function available(v){
 if(!v.school)return (v.phase==='signup'||v.phase==='race')&&v.scene==='1'?'join':null;
 if(v.phase!=='race'||v.joinedAt>v.now||v.team.deliveredAt!==null)return null;
 if(v.scene==='1')return v.team.eggs.length===places.length&&v.team.base>0?'deliver':null;
 return places.includes(v.scene)&&!v.team.eggs.includes(v.scene)?'pick':null;
}

// Capture only new settlements in their original transactions. A victory
// immediately before registration cannot be back-credited, even in the same ms.
function init(db){
 const pieces=fossils.map(f=>f.piece);
 if(!pieces.every(s=>/^\d+$/.test(s)))throw new Error('Invalid fossil catalogue');
 db.exec(`CREATE TABLE IF NOT EXISTS jurassic_orders(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,serial TEXT NOT NULL,
   year INTEGER NOT NULL,school TEXT NOT NULL CHECK(school IN ('fern','sun')),
   action TEXT NOT NULL CHECK(action IN ('join','pick','deliver')),scene TEXT NOT NULL,
   eligible_from INTEGER,eligible_until INTEGER,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,serial)
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS jurassic_member ON jurassic_orders(account,year) WHERE action='join';
 CREATE UNIQUE INDEX IF NOT EXISTS jurassic_egg ON jurassic_orders(year,school,scene) WHERE action='pick';
 CREATE UNIQUE INDEX IF NOT EXISTS jurassic_delivery ON jurassic_orders(year,school) WHERE action='deliver';
 CREATE TABLE IF NOT EXISTS jurassic_points(
   year INTEGER NOT NULL,school TEXT NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   kind TEXT NOT NULL CHECK(kind IN ('won','revived')),source TEXT NOT NULL,at INTEGER NOT NULL,
   PRIMARY KEY(account,kind,source)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS jurassic_school_points ON jurassic_points(year,school,kind,account);
 CREATE TRIGGER IF NOT EXISTS jurassic_boss AFTER INSERT ON island_spoils
 WHEN EXISTS(SELECT 1 FROM world_battle_awards WHERE account=NEW.account AND event_id=NEW.event_id AND kind='boss')
 BEGIN
   INSERT INTO jurassic_points SELECT year,school,account,'won',NEW.event_id,NEW.won_at
   FROM jurassic_orders WHERE account=NEW.account AND action='join'
     AND NEW.won_at>=eligible_from AND NEW.won_at<eligible_until
   ON CONFLICT(account,kind,source) DO NOTHING;
 END;
 CREATE TRIGGER IF NOT EXISTS jurassic_revive AFTER INSERT ON island_receipts
 WHEN json_extract(NEW.receipt,'$.action')='revive' AND json_type(NEW.receipt,'$.changed')='true'
  AND json_extract(NEW.receipt,'$.requestId')=NEW.request_id AND json_type(NEW.receipt,'$.at')='integer'
  AND json_extract(NEW.receipt,'$.piece') IN ('${pieces.join("','")}')
  AND json_type(NEW.receipt,'$.rewards')='array'
  AND EXISTS(SELECT 1 FROM json_each(NEW.receipt,'$.rewards') WHERE value=json_extract(NEW.receipt,'$.piece'))
 BEGIN
   INSERT INTO jurassic_points SELECT year,school,account,'revived',NEW.request_id,json_extract(NEW.receipt,'$.at')
   FROM jurassic_orders WHERE account=NEW.account AND action='join'
     AND json_extract(NEW.receipt,'$.at')>=eligible_from AND json_extract(NEW.receipt,'$.at')<eligible_until
   ON CONFLICT(account,kind,source) DO NOTHING;
 END;`);
}

export function createJurassic({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining}){
 init(db);
 const session=db.prepare('SELECT 1 FROM sessions WHERE account=? AND token_hash=? AND expires_at>?');
 const member=db.prepare("SELECT school,json_extract(receipt,'$.at') joinedAt FROM jurassic_orders WHERE account=? AND year=? AND action='join'");
 const past=db.prepare("SELECT year FROM jurassic_orders WHERE account=? AND year<? AND action='join' ORDER BY year DESC");
 const found=db.prepare("SELECT 1 FROM jurassic_orders WHERE year=? AND school=? AND scene=? AND action='pick'");
 const marks=db.prepare("SELECT scene,account=? mine FROM jurassic_orders WHERE year=? AND school=? AND action='pick'");
 const delivery=db.prepare(`SELECT account=? mine,json_extract(receipt,'$.at') at,json_extract(receipt,'$.bonus') bonus
   FROM jurassic_orders WHERE year=? AND school=? AND action='deliver'`);
 const totals=db.prepare(`SELECT count(*) FILTER(WHERE kind='won') won,count(*) FILTER(WHERE kind='revived') revived,
   count(*) FILTER(WHERE kind='won' AND account=?) myWon,count(*) FILTER(WHERE kind='revived' AND account=?) myRevived
   FROM jurassic_points WHERE year=? AND school=?`);
 const prior=db.prepare('SELECT receipt FROM jurassic_orders WHERE account=? AND serial=?');
 const save=db.prepare('INSERT INTO jurassic_orders VALUES(?,?,?,?,?,?,?,?,?)');

 function actor(account,ctx,time){
  const id=ctx?.sessionId;
  if(typeof id!=='string'||!id||!session.get(account,id,time))
   throw new ApiError(401,'AUTH_REQUIRED','请重新登录再参加夏令营。');
  const p=requireProfile(account),live=getLiveActor(account,{sessionId:id});
  if(!live||live.online===false||live.authenticated===false||p.account!==account||
     p.scene!==live.scene||p.server!==live.server||p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null||
     live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==id)fail('ROOM');
  return p;
 }
 function map({account,scene,server},time){
  const {year,startsAt,endsAt,phase}=schedule(time),m=member.get(account,year),school=m?.school??null;
  const known=!!school&&!!found.get(year,school,scene);
  return {account,scene,server,now:time,year,startsAt,endsAt,school,found:known,
   visible:!!school&&m.joinedAt<=time&&phase==='race'&&places.includes(scene)&&!known};
 }
 function view({account,scene,server},ctx,time,year=currentYear(time)){
  const current=currentYear(time),history=past.all(account,current).map(r=>r.year);
  if(year!==current&&!history.includes(year))fail('HISTORY');
  const m=member.get(account,year),school=m?.school??null;
  const v={account,scene,server,now:time,current,...schedule(time,year),history,
   school,joinedAt:m?.joinedAt??null,mine:null,team:null,ticket:null};
  if(m){
   const {won,revived,myWon,myRevived}=totals.get(account,account,year,school);
   const rows=marks.all(account,year,school),paid=delivery.get(account,year,school);
   const eggs=own=>places.filter(scene=>rows.some(r=>r.scene===scene&&(!own||r.mine)));
   const base=won+revived,bonus=paid?.bonus??0;
   v.mine={won:myWon,revived:myRevived,base:myWon+myRevived,eggs:eggs(true),delivered:!!paid?.mine};
   v.team={won,revived,base,eggs:eggs(false),bonus,total:base+bonus,deliveredAt:paid?.at??null};
  }
  const action=available(v);
  if(action)v.ticket=createHash('sha256').update(JSON.stringify(['jurassic',account,ctx.sessionId,
   scene,server,year,v.phase,action,school,action==='deliver'?v.team.base:null])).digest('hex').slice(0,32);
  return v;
 }
 function getJurassic(account,ctx,light=false){
  const time=now(),p=actor(account,ctx,time);
  return light?{mark:map(p,time)}:{jurassic:view(p,ctx,time)};
 }
 function jurassicAction(account,b,ctx){
  parse(b);
  if(b.action==='read'){
   const time=now();return {jurassic:view(actor(account,ctx,time),ctx,time,b.year)};
  }
  if(b.action!=='check'&&b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const time=now(),p=actor(account,ctx,time),serial=b.requestId.replaceAll('-','');
   const row=prior.get(account,serial),old=row?JSON.parse(row.receipt):null;
   if(old||b.action==='check'){
    if(old&&(old.requestId!==b.requestId||b.action!=='check'&&fields.some(k=>old[k]!==b[k])))fail('CONFLICT');
    return {jurassic:view(p,ctx,time,old?.year),receipt:old,replayed:!!old};
   }
   if(isDeploymentDraining?.())fail('PAUSE',503);
   if(p.server!==b.server||p.scene!==b.scene)fail('ROOM');
   if(b.year!==currentYear(time))fail('TIME');
   const v=view(p,ctx,time);
   if(v.phase!=='race'&&!(b.action==='join'&&v.phase==='signup'))fail('TIME');
   if(b.action==='pick'?!places.includes(p.scene):p.scene!=='1')fail('PLACE');
   if(b.action==='join'){
    if(v.school)fail('JOINED');
   }else{
    if(b.school!==v.school)fail('SCHOOL');
    if(b.action==='pick'){
     if(v.team.eggs.includes(p.scene))fail('FOUND');
    }else{
     if(v.team.deliveredAt!==null)fail('DELIVERED');
     if(v.team.eggs.length<places.length)fail('MISSING');
     if(!v.team.base)fail('ZERO');
    }
   }
   if(available(v)!==b.action||b.ticket!==v.ticket)fail('STALE');
   const receipt={...b,at:time,bonus:b.action==='deliver'?v.team.base:0},join=b.action==='join';
   save.run(account,serial,b.year,b.school,b.action,p.scene,join?Math.max(time,v.startsAt):null,
    join?v.endsAt:null,JSON.stringify(receipt));
   return {jurassic:view(p,ctx,time),receipt,replayed:false};
  });
 }
 return {getJurassic,jurassicAction};
}
