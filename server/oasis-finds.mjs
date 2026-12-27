import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 珊珊环保问答第 12 题写打风沙怪或捡垃圾，共七种。沿用原七件旧货。
// 个人点位、每件一份、脚底半径和北京时间 08:00 刷新均为本机规则。
const sites=[[245,309],[361,400],[440,478],[496,303],[606,373],[679,474],[783,401]];
const radius=48,period=86400000;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const fields=['action','owner','scene','server','day','id','ticket','confirmed','requestId'];
const errors={
 FORM:'请确认要捡的旧货和本次操作编号。',ROOM:'请到绿洲，等待站台同步。',STALE:'绿洲或拾取日期有变化，请重新查看。',
 FAR:'请先走到这件旧货旁边，等脚步同步后再捡。',TAKEN:'你今天已经拾过这件旧货。',FULL:'请先给道具背包留出一个位置。',
 CONFLICT:'操作编号和原单不一致。',PAUSE:'正在更新，稍后再来捡吧。',DATA:'旧货记录需要核对。'
};
const fail=(key,status=409)=>{throw new ApiError(status,'OASIS_FIND_'+key,errors[key]);};
function parse(b,items){
 const check=b?.action==='check',keys=check?['action','requestId']:fields;
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k))||
    !uuid(b.requestId)&&!hex(b.requestId))fail('FORM',400);
 if(!check&&(b.action!=='pickup'||typeof b.owner!=='string'||!/^[1-9]\d{6}$/.test(b.owner)||b.scene!=='oasis'||
    !Number.isSafeInteger(b.server)||b.server<1||b.server>120||!Number.isSafeInteger(b.day)||b.day<0||
    !items.has(b.id)||!hex(b.ticket)||b.confirmed!==true))fail('FORM',400);
 return check;
}
const near=(feet,point)=>Number.isFinite(feet?.x)&&Number.isFinite(feet?.y)&&Math.hypot(feet.x-point.x,feet.y-point.y)<=radius;

export function createOasisFinds({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,loot,ordinary}){
 db.exec(`CREATE TABLE IF NOT EXISTS oasis_finds(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,day INTEGER NOT NULL CHECK(day>=0),
  item TEXT NOT NULL,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
  PRIMARY KEY(account,day,item),UNIQUE(account,request_id)
 ) STRICT;`);
 const items=new Map(loot.map((item,i)=>[item.id,{...item,x:sites[i][0],y:sites[i][1]}]));
 const today=db.prepare('SELECT item,receipt FROM oasis_finds WHERE account=? AND day=?');
 const lookup=db.prepare('SELECT receipt FROM oasis_finds WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO oasis_finds(account,day,item,request_id,receipt) VALUES(?,?,?,?,?)');
 function room(account,ctx){
  const profile=requireProfile(account);
  const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId,feet:true,oasis:true});
  if(!live||live.online===false||live.authenticated===false||!uuid(live.oasisVisit)||
     live.sessionId!=null&&live.sessionId!==ctx.sessionId||live.account!=null&&live.account!==account||
     profile.account!==account||profile.scene!=='oasis'||live.scene!==profile.scene||live.server!==profile.server||
     profile.visitOwner||live.owner||profile.visitTeamId!=null||live.teamId!=null)fail('ROOM');
  const time=now(),day=Math.floor(time/period);
  if(!Number.isSafeInteger(time)||time<0||!Array.isArray(profile.inventory?.items))fail('DATA');
  const ticket=createHash('sha256').update(JSON.stringify(['oasis-finds-v1',account,ctx.sessionId,profile.server,
   live.oasisVisit,day])).digest('hex').slice(0,32);
  return {profile,feet:live.feet,time,day,ticket};
 }
 function view({profile:p,time,day,ticket}){
  const rows=[...items.values()].map(value=>({...value,held:0,picked:null}));
  const byId=new Map(rows.map(row=>[row.id,row]));
  // Count exactly what 七大大 can buy, including legacy two-field inventory rows.
  for(const item of p.inventory.items){
   const row=byId.get(ordinary(item));
   if(row)row.held++;
  }
  for(const {item,receipt} of today.all(p.account,day)){
   const row=byId.get(item),r=JSON.parse(receipt);
   if(!row||r?.id!==item||r.day!==day||r.owner!==p.account)fail('DATA');
   row.picked=r;
  }
  return {account:p.account,scene:p.scene,server:p.server,now:time,day,resetAt:(day+1)*period,radius,
   full:p.inventory.items.length>=10000,ticket,rows};
 }
 function oasisFindAction(account,b,ctx){
  const check=parse(b,items),key=b.requestId.replaceAll('-','');
  if(!check&&b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const place=room(account,ctx),{profile,time,day,feet,ticket}=place;
   const old=lookup.get(account,key);
   if(old||check){
    const r=old?JSON.parse(old.receipt):null;
    if(old&&(!r||r.requestId!==b.requestId||r.owner!==account||!check&&fields.some(k=>r[k]!==b[k])))fail('CONFLICT');
    return {finds:view(place),profile,receipt:r,replayed:!!old};
   }
   if(profile.server!==b.server)fail('ROOM');
   if(day!==b.day||ticket!==b.ticket)fail('STALE');
   if(isDeploymentDraining?.())fail('PAUSE',503);
   const finds=view(place),row=finds.rows.find(r=>r.id===b.id);
   if(row.picked)fail('TAKEN');
   if(!near(feet,row)||!near({x:profile.x+25,y:profile.y+65},row))fail('FAR');
   if(finds.full)fail('FULL');
   const receipt={...b,at:time,name:row.name,quantity:1,before:row.held,after:row.held+1};
   save.run(account,day,row.id,key,JSON.stringify(receipt));
   profile.inventory.items.push([row.name,row.id,3]);
   persist(profile);
   return {finds:view(place),profile,receipt,replayed:false};
  });
 }
 return {getOasisFinds:(account,ctx)=>transaction(()=>({finds:view(room(account,ctx))})),oasisFindAction};
}
