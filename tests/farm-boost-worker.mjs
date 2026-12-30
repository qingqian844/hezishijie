import {workerData,parentPort} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
const store=createStore({filename:workerData.filename,now:()=>workerData.now}),start=new Int32Array(workerData.start);parentPort.postMessage({type:'ready'});Atomics.wait(start,0,0);
let result;try{const r=store.farmAction(workerData.account,{action:'boost',plot:0,requestId:workerData.requestId,cropId:workerData.cropId,plantedAt:workerData.plantedAt});result={type:'result',ok:true,receiptId:r.receiptId,replayed:r.replayed,boost:r.boost};}catch(error){result={type:'result',ok:false,code:error.code,message:error.message};}
store.close();parentPort.postMessage(result);parentPort.close();
