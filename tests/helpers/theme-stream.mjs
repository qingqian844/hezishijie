import {randomUUID} from 'node:crypto';
import {themeSession} from './theme-session.mjs';
import {reviewThemePost} from '../../scripts/review-theme-stream.mjs';

export function streamSession(t){
  const x=themeSession(t),{a,store,base,filename,now}=x;
  const submit=(p,q)=>store.themePostAction(p.account,q,p.context);
  const timeline=(p=a,tab='latest',page=1,extra={})=>submit(p,{...base(p,'read'),tab,page,...extra}).stream;
  const article=(p,post)=>submit(p,{...base(p,'article'),post}).stream.entry;
  const form=(p,fields)=>{
    const {editor,day}=timeline(p);
    return {...base(p,'send'),requestId:randomUUID(),confirmed:true,channel:editor.id,revision:editor.revision,
      ...(fields.action==='withdraw'?{}:{day,publish:true}),...fields};
  };
  const sendPost=(p,text)=>submit(p,form(p,{text})).receipt.post;
  const sample=(p,index=0)=>sendPost(p,timeline(p).editor.examples[index]);
  const withdraw=(p,post)=>submit(p,form(p,{action:'withdraw',post}));
  const reviewPost=(cmd,id,out)=>reviewThemePost(filename,cmd,id,out,now);
  return {...x,submit,timeline,article,form,sendPost,sample,withdraw,reviewPost};
}
