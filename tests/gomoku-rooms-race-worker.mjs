import {parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {ApiError} from '../server/auth.mjs';
import {createGomokuRoomsStore} from '../server/gomoku-rooms.mjs';

// Independent SQLite connection and thread: BEGIN IMMEDIATE, unique membership
// and revision checks must arbitrate the race, not JavaScript call ordering.
const db=new DatabaseSync(workerData.filename,{timeout:5000});
db.exec('PRAGMA foreign_keys=ON');
const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','no account');return JSON.parse(row.profile);};
const store=createGomokuRoomsStore({db,one,run,transaction,requireProfile,now:()=>workerData.time});
parentPort.on('message',({account,body})=>{
 try{parentPort.postMessage({ok:true,value:store.actGomokuRoom(account,body)});}
 catch(error){parentPort.postMessage({ok:false,status:error.status,code:error.code,message:error.message});}
});
parentPort.postMessage({ready:true});
