import {parentPort,workerData} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
const store=createStore({filename:workerData.filename,now:()=>workerData.time}),signal=new Int32Array(workerData.signal);
parentPort.postMessage({ready:true});Atomics.wait(signal,0,0);
try{parentPort.postMessage({result:store.theaterAction(workerData.account,workerData.body)});}catch(error){parentPort.postMessage({error:{code:error.code,message:error.message}});}finally{store.close();}
