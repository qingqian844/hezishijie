import {workerData,parentPort} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {ApiError} from '../server/auth.mjs';
import {createTimedEventStore} from '../server/timed-event-store.mjs';

// Worker-only concurrent regression driver. Parent supplies a scoped temporary
// database; no deployment filename or account is inferred by this helper.
const db=new DatabaseSync(workerData.filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON;');
const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),transaction=fn=>{
  db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}
},requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);},persist=p=>{
  for(const key of ['coins','bankCoins'])if(!Number.isSafeInteger(p[key])||p[key]<0||p[key]>1000000000)throw new ApiError(400,'BALANCE_LIMIT','余额无效');
  const current=JSON.parse(one('SELECT profile FROM users WHERE account=?',p.account).profile).revision??0;if(current>=Number.MAX_SAFE_INTEGER)throw new ApiError(409,'REVISION_LIMIT','版本上限');p.revision=current+1;
  run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),workerData.now,p.account);
};
const module=createTimedEventStore({db,one,run,transaction,requireProfile,persist,now:()=>workerData.now}),start=new Int32Array(workerData.start);
parentPort.postMessage({type:'ready'});Atomics.wait(start,0,0);
let result;try{const r=module.claimTimedEvent(workerData.account,{eventId:'local-desert-ice-daily',requestId:workerData.requestId});result={type:'result',ok:true,id:r.receipt.id,replayed:r.replayed,owned:r.timedEvents.events[0].owned};}
catch(error){result={type:'result',ok:false,code:error.code,message:error.message};}
db.close();parentPort.postMessage(result);parentPort.close();
