import {paySession} from './theme-pay.mjs';
import {reviewThemeBoard} from '../../scripts/review-theme-boards.mjs';

export function boardSession(t){
 const x=paySession(t),{a,store,base,filename,now}=x;
 const boardAction=(p,q)=>store.themeBoardAction(p.account,q,p.context);
 const boards=(p=a,board='star',page=1,week=null)=>boardAction(p,{...base(p,'read'),board,page,week}).chart;
 const entry=(p,channel,board='star',week=boards(p).week)=>
   boardAction(p,{...base(p,'visit'),board,channel,week}).chart.entry;
 const pick=(cmd,id,out)=>reviewThemeBoard(filename,cmd,id==null?id:String(id),out,now);
 return {...x,boardAction,boards,entry,pick};
}
