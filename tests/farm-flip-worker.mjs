import {workerData,parentPort} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
const store=createStore({filename:workerData.filename,now:()=>workerData.now}),start=new Int32Array(workerData.start);
parentPort.postMessage({type:'ready'});Atomics.wait(start,0,0);
let result;try{const r=workerData.buy?store.buyFarmFlipChance(workerData.account,workerData.buy):store.revealFarmFlip(workerData.account,{cardIndex:workerData.cardIndex,requestId:workerData.requestId,...(workerData.chanceId?{chanceId:workerData.chanceId}:{})});result={type:'result',ok:true,receiptId:r.receiptId||r.purchase?.chanceId,replayed:r.replayed,result:r.result};}catch(error){result={type:'result',ok:false,code:error.code,message:error.message};}
store.close();parentPort.postMessage(result);parentPort.close();
