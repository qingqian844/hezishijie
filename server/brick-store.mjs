import {randomBytes} from 'node:crypto';
import {createManualTrial} from './manual-trial.mjs';
import {bricks,validPoint,hit} from '../public/legacy/canvas/kung-fu/brick-rule.mjs';

export function createBrickPractice(ctx){
 return createManualTrial(ctx,{
  kind:'brick',name:'硬功',...bricks,
  stepFields:['point'],validStep:b=>validPoint(b.point),
  start:()=>({pattern:randomBytes(16).toString('hex')}),
  advance(a,b,time,fail){
   if(!hit(a.pattern,a.zone,b.point))fail('AIM','这一掌没有击中石心，稍向中下方调整。',400);
   return {point:b.point.slice(),pattern:a.pattern};
  },
  details(one,account,day){
   const light=one('SELECT points FROM kung_fu_summit_days WHERE account=? AND day=?',account,day);
   return {title:bricks.title,count:bricks.count,lightDaily:light?.points||0};
  }
 });
}
