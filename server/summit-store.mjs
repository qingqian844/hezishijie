import {randomInt} from 'node:crypto';
import {createManualTrial} from './manual-trial.mjs';
import {mountain as R,validPath,replay} from '../public/legacy/canvas/kung-fu/summit-motion.mjs';

export function createSummit(ctx){
 return createManualTrial(ctx,{
  kind:'summit',name:'轻功',count:R.zones.length,points:R.points,daily:R.daily,source:'light-summit',
  stepFields:['phase','frames','moves'],validStep:b=>validPath(b.phase,b.frames,b.moves),
  start:()=>({seed:randomInt(16777216),boosts:0,rescues:0,jumps:0}),
  advance(a,b,time,fail){
   if((time-a.checkpointAt)*R.hz<b.frames*1000)
    fail('EARLY','石台还没走到这里，请稍后核对。');
   const replayed=replay(a.seed,a.zone,b);
   if(!replayed)fail('PATH','未完成这一段石台，请从本区重新起跳。',400);
   a.boosts+=replayed.boosts;a.rescues+=replayed.rescues;a.jumps+=replayed.jumps;
   return {phase:b.phase,frames:b.frames,boosts:a.boosts,rescues:a.rescues,jumps:a.jumps};
  }
 });
}
