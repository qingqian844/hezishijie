import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {reviewTheme} from '../../scripts/review-tuitui-themes.mjs';
import {channelThemes} from '../../server/tuitui-themes.mjs';

export function themeSession(t){
  let pause=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>pause}),{store,player,filename,now}=x;
  const a=player('紫丁香','7'),b=player('月芽','book'),c=player('青叶','7'),d=player('雪团','coffee2');
  b.visit('book',20);d.visit('coffee2',33);
  const base=(p,action)=>{
    const {scene,server}=p.profile();
    return {action,owner:p.account,scene,server};
  };
  const send=(p,q)=>store.themeAction(p.account,q,p.context);
  const read=(p=a,tab='all',page=1)=>send(p,{...base(p,'read'),tab,page}).desk;
  const visit=(p,id)=>send(p,{...base(p,'visit'),id}).desk.channel;
  const order=(p,action,fields)=>({...base(p,action),version:read(p).version,requestId:randomUUID(),confirmed:true,...fields});
  const act=(p,action,fields)=>send(p,order(p,action,fields));
  const register=(p,category=0,title=channelThemes[category][1])=>act(p,'register',{category,title,review:true}).receipt.id;
  const publish=(p,id)=>act(p,'announce',{id,publish:true});
  const run=(p,category=0)=>{
    const id=register(p,category);publish(p,id);return id;
  };
  const review=(cmd,id,out)=>reviewTheme(filename,cmd,id,out,now);
  return {...x,a,b,c,d,base,send,read,visit,order,act,register,publish,run,review,stop:v=>pause=v};
}
