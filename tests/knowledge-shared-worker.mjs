import {parentPort,workerData} from 'node:worker_threads';
import {openKnowledge} from './helpers/knowledge-fixture.mjs';
const x=openKnowledge(workerData.filename,{now:()=>workerData.time}),signal=new Int32Array(workerData.signal);
parentPort.postMessage({ready:true});Atomics.wait(signal,0,0);
try{parentPort.postMessage({result:workerData.action==='get'?x.store.getKnowledge(workerData.account):x.store.answerKnowledge(workerData.account,workerData.body)});}
catch(error){parentPort.postMessage({error:{code:error.code,message:error.message}});}
finally{x.db.close();}
