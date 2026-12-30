import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';

export const first=['pier','cloud','fold'];
export const second=['farm','shadow','noon'];
export function taleClub(t,options={}){
  const x=sceneActivity(t,options);
  x.tick(Date.parse('2012-11-01T00:20:00+08:00')-x.now());
  function writer(name='小诗'){
    const p=x.player(name,'7'),{account,context}=p;
    const get=()=>x.store.getTales(account,context);
    const post=b=>x.store.taleAction(account,b,context);
    const read=period=>post({action:'read',period});
    function body(action,extra={},v=get().tales){
      const {account:owner,scene,server,period,ticket}=v;
      return {action,owner,scene,server,period,ticket,...action==='preview'?{}:{requestId:randomUUID(),confirmed:true},...extra};
    }
    function order(parts=first){
      const {preview,tales}=post(body('preview',{parts}));return body('enter',preview,tales);
    }
    const enter=parts=>post(order(parts));
    const check=requestId=>post({action:'check',requestId});
    const claim=start=>post(body('claim',{},read(start).tales));
    return {...p,get,post,read,body,order,enter,check,claim};
  }
  return {...x,writer};
}
