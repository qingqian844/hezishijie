import {workerData,parentPort} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
const store=createStore({filename:workerData.filename,now:()=>workerData.now}),start=new Int32Array(workerData.start);
parentPort.postMessage({type:'ready'});Atomics.wait(start,0,0);
let result;try{const r=store.farmAction(workerData.account,{action:'sow',plot:0,cropId:'22000003'});result={type:'result',ok:true,receiptId:r.receiptId,sownToday:r.farm.plots[0].sownToday};}catch(error){result={type:'result',ok:false,code:error.code};}
store.close();parentPort.postMessage(result);parentPort.close();
