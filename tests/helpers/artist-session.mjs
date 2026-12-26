import {randomUUID} from 'node:crypto';
import {sceneActivity} from './scene-activity.mjs';
import {review} from '../../scripts/review-studio.mjs';
import {reviewArtist} from '../../scripts/review-artist-talk.mjs';
import {reviewArtistPost} from '../../scripts/review-artist-posts.mjs';
import {prompts} from '../../server/artist-posts.mjs';

export function artistSession(t){
  let pause=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>pause}),{store,player,filename,now}=x;
  const a=player('稻草人','7'),b=player('纸船'),c=player('风车'),d=player('小木桥','book');
  b.visit('paintingRoom',20);d.visit('book',33);
  const base=(p,action)=>{
    const {scene,server}=p.profile();
    return {action,owner:p.account,scene,server};
  };
  function membership(p,action,fields){
    const {version}=store.artistTalkAction(p.account,base(p,'read'),p.context).artists;
    return store.artistTalkAction(p.account,{...base(p,action),version,confirmed:true,requestId:randomUUID(),...fields},p.context);
  }
  const guest=(p,work)=>{
    if(!work){
      work=p.act({action:'submit',requestId:randomUUID(),forReview:true,
        content:[['#de5c23',14,320,280,320,120]]}).work.id;
      review(filename,'approve',work,undefined,now);
    }
    const id=membership(p,'apply',{via:'push',intro:0,skill:0,work,publish:true,invite:null}).receipt.id;
    reviewArtist(filename,'select',id,undefined,now);
    return {id,work};
  };
  const leave=(p,id)=>membership(p,'withdraw',{id});
  const send=(p,q)=>store.artistPostAction(p.account,q,p.context);
  const read=(p=a,tab='all',page=1,guest)=>send(p,{...base(p,'read'),tab,page,...(guest?{guest}:{})}).talk;
  const show=(p,id)=>send(p,{...base(p,'thread'),id}).talk;
  const note=(p,id)=>send(p,{...base(p,'note'),id}).talk;
  const make=(p,action,fields={})=>({...base(p,action),version:read(p).version,requestId:randomUUID(),confirmed:true,...fields});
  const ask=(p,guest,text=prompts[0][0])=>send(p,make(p,'ask',{guest,text,publish:true})).receipt.id;
  const answer=(p,thread,text=prompts[0][1])=>send(p,make(p,'answer',{thread,text,publish:true})).receipt.id;
  const withdraw=(p,id)=>send(p,make(p,'withdraw',{id}));
  const reviewPost=(cmd,id,out)=>reviewArtistPost(filename,cmd,id,out,now);
  return {...x,a,b,c,d,base,send,make,read,show,note,guest,leave,ask,answer,withdraw,reviewPost,stop:v=>pause=v};
}
