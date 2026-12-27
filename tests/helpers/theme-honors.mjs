import {boardSession} from './theme-boards.mjs';
import {reviewThemeHonors} from '../../scripts/review-theme-honors.mjs';
import {themeIssue,issueDate} from '../../server/theme-honors.mjs';
import {themeDay} from '../../server/theme-stream.mjs';

export function honorSession(t){
 const x=boardSession(t),{a,store,filename,now,base}=x;
 const start=themeIssue(themeDay(now()));
 const perform=(p,q)=>store.themeHonorAction(p.account,q,p.context);
 const honors=(p=a,issue=null,page=1)=>perform(p,{...base(p,'read'),issue,page}).honors;
 const detail=(p,channel,issue=start)=>perform(p,{...base(p,'visit'),channel,issue}).honors.entry;
 const judge=(cmd,id,out,issue=start)=>reviewThemeHonors(filename,cmd,issueDate(issue),
   id==null?id:String(id),out,now);
 return {...x,start,perform,honors,detail,judge};
}
