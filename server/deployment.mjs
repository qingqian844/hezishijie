import {readFileSync,statSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

// Only the host deployment tool can write this file in the private data volume.
// Expiry prevents an abandoned release from blocking new challenges forever.
export function createDeploymentDrain(dataFile,{now=Date.now}={}){
  const marker=resolve(dirname(resolve(dataFile)),'deploy-drain.json');
  return function isDeploymentDraining(){
    try{
      const info=statSync(marker);
      if(!info.isFile())return false;
      if(info.size>16384)return info.mtimeMs+15*60000>now();
      const value=JSON.parse(readFileSync(marker,'utf8'));
      if(value.schema!==1||!Number.isFinite(value.expiresAt))return info.mtimeMs+15*60000>now();
      return value.expiresAt>now();
    }catch(error){
      if(error.code==='ENOENT')return false;
      // A malformed/inaccessible fresh marker must not admit a match at cutover.
      try{return statSync(marker).mtimeMs+15*60000>now();}catch{return false;}
    }
  };
}
