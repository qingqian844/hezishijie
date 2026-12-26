import {streamSession} from './theme-stream.mjs';
import {reviewThemeForward} from '../../scripts/review-theme-forward.mjs';

export function forwardSession(t){
 const x=streamSession(t),{form,submit,filename,now}=x;
 const ask=(p,post,target='official')=>form(p,{action:'forward',post,target});
 const request=(p,post,target)=>submit(p,ask(p,post,target));
 const reviewForward=(command,id,output)=>reviewThemeForward(filename,command,id,output,now);
 const feature=(p,post,target)=>{request(p,post,target);reviewForward('feature',post);return post;};
 return {...x,ask,request,reviewForward,feature};
}
