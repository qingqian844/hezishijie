import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {reviewHot} from '../../scripts/review-tuitui-hot.mjs';

export function hotClub(t,options={}){
  const x=sceneActivity(t,options);
  const review=(command,token)=>reviewHot(x.filename,command,token);
  function writer(name='小诗',room='7'){
    const p=x.player(name,room),{account,context}=p;
    let origin=room==='book'||room==='coffee2'?room:'push',topic='summer';
    const select=(where='push',what='summer')=>{origin=where;topic=what;};
    const post=b=>x.store.hotPostAction(account,b,context);
    const read=(page=1)=>post({action:'read',origin,topic,page}).hot;
    const check=requestId=>post({action:'check',origin,topic,requestId});
    function body(action,extra={},v=read()){
      const {account:owner,scene,server,ticket,origin,topic}=v;
      return {action,owner,scene,server,ticket,origin,topic,
        ...action==='preview'?{}:{requestId:randomUUID(),confirmed:true},...extra};
    }
    function order(parts=[0,0]){
      const {preview,hot}=post(body('preview',{parts}));return body('publish',{...preview,anonymous:true},hot);
    }
    const send=parts=>post(order(parts));
    const save=parts=>post(body('save',{parts}));
    const clear=()=>post(body('withdraw'));
    return {...p,read,select,check,post,body,order,send,save,clear};
  }
  return {...x,writer,review};
}
