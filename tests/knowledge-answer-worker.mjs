import {parentPort,workerData} from 'node:worker_threads';
import {openKnowledge} from './helpers/knowledge-fixture.mjs';
const x=openKnowledge(workerData.filename,{now:()=>workerData.time}),signal=new Int32Array(workerData.signal);parentPort.postMessage({ready:true});Atomics.wait(signal,0,0);
try{parentPort.postMessage({result:x.store.answerKnowledge(workerData.account,workerData.body)});}catch(error){parentPort.postMessage({error:{message:error.message,code:error.code}});}finally{x.db.close();}
