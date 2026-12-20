import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {citizenState} from './mission-catalog.mjs';
import {magicCount,magicItem,propUnits} from './magic-catalog.mjs';

const steps=[['alert','1'],['pick','ditch'],['hand','townHall']];
const photoId='12124',camera='16010',prize={coins:100,honor:1,cameras:5};
const isPhoto=row=>Array.isArray(row)&&String(row[1])===photoId;
const fail=(code,message,status=409)=>{throw new ApiError(status,'MARIANA_'+code,message);};

function reward(p){
  const items=p.inventory.items,index=items.findIndex(row=>isPhoto(row)&&row.length===3&&row[2]===3);
  if(index<0)fail('PHOTO','没找到告急照片，请核对背包。');
  if(p.coins+prize.coins>1e9)fail('BALANCE','请先去存些盒币，照片会为你保留。');
  const c=citizenState(p.citizen);
  if(c.honor>=1e9||c.xp>=1e9)fail('LIMIT','公民荣誉或经验已达上限。');
  if(magicCount(items,camera)+prize.cameras>1e6)fail('LIMIT','请先用掉一些照相机。');
  items.splice(index,1);
  const old=items.find(r=>Array.isArray(r)&&r[1]===camera&&propUnits(r));
  if(old)old[3]=propUnits(old)+prize.cameras;
  else items.push([magicItem(camera).name,camera,3,prize.cameras]);
  p.citizen=citizenState({...c,honor:c.honor+prize.honor,xp:c.xp+prize.honor});
  p.coins+=prize.coins;
}

export function createMarianaStore({db,one,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist}){
  // The small public-facing stage flag drives the local scene overlay. Keep
  // private request stamps in their own table, never in a shared profile.
  db.exec(`CREATE TABLE IF NOT EXISTS mariana_receipts(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE, receipt TEXT NOT NULL
  ) STRICT`);
  function getMariana(account,context){
    const profile=requireProfile(account),sessionId=context?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    const {scene,server}=profile;
    if(!live||live.scene!==scene||live.server!==server||profile.visitOwner||live.owner||profile.visitTeamId||live.teamId)
      fail('ROOM','请回到公共场景，等位置同步后再来。');
    const step=profile.marianaAlert??0;
    const ticket=createHash('sha256').update(JSON.stringify(['mariana-1',account,sessionId,server,scene,step])).digest('hex').slice(0,32);
    const shark=['shark','10033'].includes(String(profile.outfit?.hat))&&
      profile.inventory.caps.some(row=>['shark','10033'].includes(String(row?.[0])));
    return {profile,mariana:{account,scene,server,step,ticket,shark,cameras:magicCount(profile.inventory.items,camera)}};
  }
  function marianaAction(account,body,ctx){
    const {action,ticket,requestId}=body||{},i=steps.findIndex(([key])=>key===action);
    if(i<0||Array.isArray(body)||Object.keys(body).length!==3||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
      typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      fail('FIELDS','请从任务书重新确认。',400);
    return transaction(()=>{
      const before=getMariana(account,ctx),{profile:p,mariana:v}=before;
      const row=one('SELECT receipt FROM mariana_receipts WHERE account=?',account);
      const last=row&&JSON.parse(row.receipt);
      if(last?.requestId===requestId){
        if(last.action!==action||last.ticket!==ticket||last.after!==v.ticket)fail('CONFLICT','回执已经变化，请重新查看。');
        return {...before,receipt:last,replayed:true};
      }
      if(v.ticket!==ticket||v.step!==i)fail('ORDER','任务或房间已经变化，请重新确认。');
      if(v.scene!==steps[i][1])fail('PLACE','请到任务标记的地方。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新。',503);
      if(action==='pick'){
        if(!v.shark)fail('HAT','请先戴上鲨鱼帽。');
        const items=p.inventory.items;
        if(items.some(isPhoto))fail('DUPLICATE','已经有一张告急照片，请核对背包。');
        if(items.length>=10000)fail('FULL','请给照片留一个背包空位。');
        items.push(['土鱼沟告急照片',photoId,3]);
      }
      if(action==='hand')reward(p);
      p.marianaAlert=i+1;persist(p);
      const next=getMariana(account,ctx);
      const receipt={action,requestId,ticket,after:next.mariana.ticket,step:i+1,changed:true,
        ...(action==='hand'?{reward:{...prize}}:{})};
      run(`INSERT INTO mariana_receipts(account,receipt) VALUES(?,?)
        ON CONFLICT(account) DO UPDATE SET receipt=excluded.receipt`,account,JSON.stringify(receipt));
      return {...next,receipt,replayed:false};
    });
  }
  return {getMariana,marianaAction};
}
