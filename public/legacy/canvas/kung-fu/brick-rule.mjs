import {arena,lands,stone,validTicket} from './palm-drill.mjs?v=video-763';

// 7k7k 566794 names the hard-practice entry and its 2 / 4 contribution.
// The three-stone threshold is local. Reuse the existing Iron Palm target.
export const bricks=Object.freeze({count:3,points:2,daily:4,title:'棉花拳',source:'hard-brick'});
export const validPoint=p=>Array.isArray(p)&&p.length===2&&
 Number.isInteger(p[0])&&p[0]>=0&&p[0]<arena.width&&
 Number.isInteger(p[1])&&p[1]>=0&&p[1]<arena.height;
export const aimAt=(pattern,index)=>validTicket(pattern)?stone(pattern,index):null;
export const hit=(pattern,index,point)=>validPoint(point)&&lands(aimAt(pattern,index),point);
