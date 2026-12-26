import {randomUUID} from 'node:crypto';
import {forwardSession} from './theme-forward.mjs';

export function paySession(t){
 const x=forwardSession(t),{a,store,base,sample,tick}=x;
 const payment=(p,q)=>store.themePayAction(p.account,q,p.context);
 const slip=(p=a,week=null)=>payment(p,{...base(p,'read'),week}).pay;
 const claim=(p,week)=>{
   const {channel}=slip(p,week);
   return {...base(p,'claim'),week,channel:channel.id,revision:channel.revision,confirmed:true,requestId:randomUUID()};
 };
 const collect=(p,week)=>payment(p,claim(p,week));
 const full=(p=a,missing=0)=>{
   const week=slip(p).week,posts=[];
   for(let j=0;j<7;j++){
    for(let i=0;i<5-(j===6?missing:0);i++)posts.push(sample(p,i));
    if(j<6)tick(86400000);
   }
   return {week,posts};
 };
 return {...x,payment,slip,claim,collect,full};
}
