import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {ICE_CREAM_CARS} from './garage-catalog.mjs';
import {parkingView,releaseGarageCar} from './garage-parking.mjs';

// 7k7k 176865: no compensation or recall; keep at least one racer.
// The ordered collection, automatic replacement of the active driver, and
// retaining the one-time purchase history across retirement are local rules.
const fail=(code,message,status=409)=>{throw new ApiError(status,'GARAGE_RETIRE_'+code,message);};
const validId=s=>typeof s==='string'&&s.length>0&&s.length<=160&&!/[\u0000-\u001f\u007f]/.test(s);
export function createRetirements(db){
 db.exec('CREATE TABLE IF NOT EXISTS garage_retirements('+
  'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,'+
  'instance_id TEXT NOT NULL,model TEXT NOT NULL,limited INTEGER NOT NULL CHECK(limited IN (0,1)),'+
  'detail TEXT NOT NULL CHECK(json_valid(detail)),PRIMARY KEY(account,request_id),UNIQUE(account,instance_id)) STRICT;');
 const prior=db.prepare('SELECT detail FROM garage_retirements WHERE account=? AND request_id=?');
 const latest=db.prepare('SELECT detail FROM garage_retirements WHERE account=? ORDER BY rowid DESC LIMIT 1');
 const spent=db.prepare('SELECT DISTINCT model FROM garage_retirements WHERE account=? AND limited=1 ORDER BY model');
 const locked=db.prepare('SELECT 1 FROM garage_retirements WHERE account=? AND limited=1 AND model=? LIMIT 1');
 const starter=db.prepare("SELECT 1 FROM garage_retirements WHERE account=? AND model='appleCar' LIMIT 1");
 const save=db.prepare('INSERT INTO garage_retirements VALUES(?,?,?,?,?,?)');
 // Include the order shown in the album: identical models may have different
 // levels, finishes or attachments. A new selection or changed kit needs a new dialog.
 function snapshot({account,server},data){
  return createHash('sha256').update(JSON.stringify(['retire',account,server,data.cars,
   data.selectedCarId,data.parking?.version??0,data.parking?.occupants,data.parkingCards])).digest('hex').slice(0,32);
 }
 const ticket=(base,id)=>createHash('sha256').update(base).update(id).digest('hex').slice(0,32);
 function view(profile,data){
  const row=latest.get(profile.account),base=snapshot(profile,data);
  return {tickets:data.cars.map(car=>ticket(base,car.instanceId)),...(row&&{last:JSON.parse(row.detail)}),spent:spent.all(profile.account).map(row=>row.model)};
 }
 function retire(profile,data,body,requireIdle,time){
  const {account,server}=profile,{instanceId,nextId,requestId}=body;
  if(!validId(instanceId)||!validId(nextId)||body.confirmed!==true||
     !Number.isSafeInteger(body.server)||body.server<1||!Number.isSafeInteger(body.version)||body.version<0||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId))
   fail('FIELDS','请核对赛车并确认退役。',400);
  if(body.server!==server)fail('ROOM','请在原站台的自家车库确认。');
  const old=prior.get(account,requestId);
  if(old){
   const saved=JSON.parse(old.detail);
   if(!['instanceId','ticket','server','version','nextId'].every(k=>body[k]===saved[k]))
    fail('REUSED','这张退役收据属于另一笔操作。');
   return {replayed:true,retired:saved};
  }
  const {spaces,version}=parkingView(data);
  if(version!==body.version||ticket(snapshot(profile,data),instanceId)!==body.ticket)
   fail('CHANGED','车库有变化，请重新选择要退役的车。');
  const index=data.cars.findIndex(c=>c.instanceId===instanceId),car=data.cars[index];
  if(!car||data.cars.filter(c=>c.instanceId===instanceId).length!==1)
   fail('CAR','请选择自己收藏中的一辆赛车。');
  if(data.cars.length<=1)fail('LAST','这是你最后一辆小车了，不能退役！');
  const space=spaces.find(s=>s.instanceId===instanceId)?.id??0;
  const current=spaces[0].instanceId,remaining=data.cars.filter(c=>c!==car);
  const next=instanceId===current?
   remaining.find(c=>!spaces.some(s=>s.instanceId===c.instanceId))??remaining[0]:
   remaining.find(c=>c.instanceId===current);
  if(!next||next.instanceId!==nextId||nextId===instanceId)
   fail('NEXT','接替的赛车已变化，请重新核对。');
  requireIdle();
  // An offspring of the same model is not a shop purchase.
  const limited=!car.researchJobId&&(ICE_CREAM_CARS.some(c=>c.id===car.id)||
   car.id==='41000005'&&data.flyingPigCar===1);
  const retired={requestId,instanceId,nextId,server,version,ticket:body.ticket,model:car.id,
   name:car.name,number:index+1,space,...(car.researchJobId&&{jobId:car.researchJobId}),before:data.cars.length,after:remaining.length,at:time,reward:null};
  releaseGarageCar(data,space,nextId);
  data.cars=remaining;
  save.run(account,requestId,instanceId,car.id,Number(limited),JSON.stringify(retired));
  return {replayed:false,retired};
 }
 return {retire,view,spent:(account,id)=>!!locked.get(account,id),lostApple:account=>!!starter.get(account)};
}
