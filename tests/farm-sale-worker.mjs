import {parentPort,workerData} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
const store=createStore({filename:workerData.filename});
try{parentPort.postMessage({ok:true,result:store.farmAction(workerData.account,workerData.body)});}
catch(error){parentPort.postMessage({ok:false,code:error.code,message:error.message});}
finally{store.close();}
