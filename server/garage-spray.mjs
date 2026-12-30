import {ApiError} from './auth.mjs';
import {GARAGE_SPRAY_PAINTS} from './garage-catalog.mjs';

export const SPRAY_FIELDS=Object.freeze(['action','owner','server','instanceId','paintId','previousPaintId','version','requestId','confirmed']);
const ids=new Set(['',...GARAGE_SPRAY_PAINTS.map(row=>row.id)]);
const orderId=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const fail=(status,code,message)=>{throw new ApiError(status,'GARAGE_SPRAY_'+code,message);};

// Keep paint revisions separate from the car used by the workshop's pristine
// output check. A -> B -> A must still invalidate a previous spray preview.
// Keep at most one revision per live instance, never one per paint change.
export function advancePaint(data,instanceId,expected){
  const versions=new Map(data.paintVersions);
  const current=versions.get(instanceId)??0;
  if(!Number.isSafeInteger(current)||current<0||current>=Number.MAX_SAFE_INTEGER||
      (expected!==undefined&&current!==expected))
    throw new ApiError(409,'GARAGE_PAINT_CHANGED','涂装已经变化，请重新查看这辆车。');
  versions.set(instanceId,current+1);
  data.paintVersions=data.cars.filter(c=>versions.has(c.instanceId)).map(c=>[c.instanceId,versions.get(c.instanceId)]);
}

// The garage transaction owns both the receipt and the car update. Receipts
// stay private and remain readable even if the original car has since retired.
export function createGarageSprays(db){
  db.exec(`CREATE TABLE IF NOT EXISTS garage_spray_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_key TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,request_key)
  ) STRICT;`);
  const prior=db.prepare('SELECT detail FROM garage_spray_receipts WHERE account=? AND request_key=?');
  const save=db.prepare('INSERT INTO garage_spray_receipts(account,request_key,detail) VALUES(?,?,?)');
  return function spray(profile,body,{here,apply,now,isDeploymentDraining}){
    const {account}=profile;
    if(!SPRAY_FIELDS.every(k=>Object.hasOwn(body,k))||body.confirmed!==true||
        typeof body.owner!=='string'||!/^[1-9]\d{6}$/.test(body.owner)||
        typeof body.instanceId!=='string'||!body.instanceId.trim()||body.instanceId.length>160||/[\u0000-\u001f\u007f]/.test(body.instanceId)||
        !Number.isSafeInteger(body.server)||body.server<1||!Number.isSafeInteger(body.version)||body.version<0||
        !ids.has(body.paintId)||(!ids.has(body.previousPaintId)&&body.previousPaintId!=='cocoa')||
        typeof body.requestId!=='string'||!orderId.test(body.requestId))
      fail(400,'FIELDS','请重新核对赛车、颜色与喷枪确认单。');
    if(!here||body.owner!==account)fail(409,'ROOM','请回到自己的车库，等场景同步后再查看。');
    const key=body.requestId.replaceAll('-',''),found=prior.get(account,key);
    if(found){
      const spray=JSON.parse(found.detail);
      if(SPRAY_FIELDS.some(k=>body[k]!==spray[k]))fail(409,'CONFLICT','这张喷枪确认单的内容已经变化。');
      return {spray,replayed:true};
    }
    if(body.server!==profile.server)fail(409,'ROOM','站台已变化，请重新查看这辆车。');
    if(isDeploymentDraining?.())fail(503,'PAUSED','正在更新，请稍后再使用喷枪。');
    apply();
    const spray={...body,at:now()};
    save.run(account,key,JSON.stringify(spray));
    return {spray,replayed:false};
  };
}
