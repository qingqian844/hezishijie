// The two locations, runaway rabbit, automatic wand and supper come from
// forum 399074. The puzzles and short stage timings are local.
// Forum 399414 describes the trained squirrel, switched portrait, dance,
// racetrack rescue and class celebration. The exact dance and its setting,
// the puzzles and the celebration venue are local choices.
// 豆豆求助的顺序见论坛 399968，议事厅及提问、状态和回复见 7k7k 178163。
// 红帽子、练习选项、回复时间、站长与菠菜所在场景为本机安排，只有固定选项。
// No book spends inventory or replaces the player's active citizen mission.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'STORY_'+code,message);};
const seal=fields=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);
const homework={
 steps:[
  ['5','invite',['milk']],
  ...Array(3).fill(['nongshe','sort',['word-copy','math-copy','art-copy']]),
  ['5','track',['hay']],
  ['5','wand',['panda']],
  ['5','decoy',['book']],
  ...Array(3).fill(['nongshe','supper',['buns','soup','melon']])
 ],
 wait:3500,trigger:'decoy'
};
const teachersDay={
 steps:[
  ...Array(2).fill(['2','train',['flower','card']]),
  ['volcano','open',['scroll']],
  ['volcano','identify',['rabbit']],
  ...['left','hop','right'].map(move=>['5','dance',[move]]),
  ['raceTrack','signal',['squirrel']],
  ['raceTrack','fetch',['portrait']],
  ...Array(3).fill(['2','present',['frame','bouquet','greeting']])
 ],
 wait:4200,trigger:'fetch'
};
const helpDesk={
 steps:[
  ['6','meet',['teacher','miss']],['6','meet',['teacher','miss']],
  ['square','find',['doudou']],
  ['townHall','type',['lost']],
  ['townHall','subject',['hat']],
  ['townHall','detail',['square']],
  ['townHall','submit',['attach','plain']],
  ['townHall','reply',['open']],
  ['square','return',['match']],
  ['1','check',['question']],
  ['4','advice',['number','picture']],['4','advice',['number','picture']]
 ],
 wait:5200,trigger:'submit'
};
const stories={homework,'teachers-day':teachersDay,'help-desk':helpDesk};
function command(b){
 const {action,choice,requestId,ticket}=b??{};
 if(!b||Object.keys(b).length!==4||typeof action!=='string'||!/^[a-zA-Z]{2,24}$/.test(action)||
    typeof choice!=='string'||!/^[a-z0-9-]{1,30}$/.test(choice)||
    typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
    typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))
  fail('FORM','请从手册选择当前的线索。',400);
 return {action,choice,requestId,ticket};
}
export function createSchoolStories({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS school_story_steps(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  book TEXT NOT NULL,revision INTEGER NOT NULL,request_id TEXT NOT NULL,
  receipt TEXT NOT NULL CHECK(json_valid(receipt)),
  PRIMARY KEY(account,book,revision),UNIQUE(account,book,request_id)
 ) STRICT`);
 const pages=db.prepare('SELECT receipt FROM school_story_steps WHERE account=? AND book=? ORDER BY revision');
 const find=db.prepare('SELECT receipt FROM school_story_steps WHERE account=? AND book=? AND request_id=?');
 const add=db.prepare('INSERT INTO school_story_steps VALUES(?,?,?,?,?)');
 function here(account,book,ctx,writing){
  if(typeof book!=='string'||!Object.hasOwn(stories,book))fail('BOOK','没有这本手册。',404);
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||p.scene!==live.scene||p.server!==live.server||
     writing&&(p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null||live.spiritInteraction))
   fail('ROOM','请在当前场景连好房间再打开手册。');
  return p;
 }
 function read(account,book){
  return pages.all(account,book).map(r=>JSON.parse(r.receipt));
 }
 function ticket(p,ctx,book,n){return seal([book,p.account,p.server,p.scene,ctx.sessionId,n]);}
 function view(profile,ctx,book,history,time,extra={}){
  const {account,server,scene}=profile,{steps,trigger,wait}=stories[book];
  const revision=history.length,armed=history.find(row=>row.action===trigger);
  const journal=history.map(({action,choice,at})=>({action,choice,at}));
  return {profile,serverTime:time,story:{book,account,server,scene,revision,journal,
   done:revision===steps.length,readyAt:armed?armed.at+wait:null,ticket:ticket(profile,ctx,book,revision)},...extra};
 }
 function getSchoolStory(account,book,ctx){
  const p=here(account,book,ctx,false);
  return view(p,ctx,book,read(account,book),now());
 }
 function schoolStoryAction(account,book,body,ctx){
  const b=command(body);
  return transaction(()=>{
   const p=here(account,book,ctx,true),time=now(),{steps,trigger,wait}=stories[book];
   const history=read(account,book),n=history.length,old=find.get(account,book,b.requestId);
   if(old){
    const receipt=JSON.parse(old.receipt);
    if(receipt.scene!==p.scene||receipt.server!==p.server||receipt.action!==b.action||
       receipt.choice!==b.choice||receipt.ticket!==b.ticket)fail('CONFLICT','这张回执对应另一条线索。');
    return view(p,ctx,book,history,time,{receipt,replayed:true});
   }
   if(b.ticket!==ticket(p,ctx,book,n))fail('STALE','手册或位置已经变化，请重读。');
   const step=steps[n];
   if(!step||p.scene!==step[0]||b.action!==step[1])fail('STEP','请到手册标出的地点继续。');
   if(!step[2].includes(b.choice)||history.some(r=>r.action===b.action&&r.choice===b.choice))
    fail('CLUE','这条线索不对，或已经收进了手册。');
   const armed=history.find(row=>row.action===trigger);
   if(armed&&time<armed.at+wait)fail('WAIT','请等这一幕演完。');
   if(isDeploymentDraining?.())fail('PAUSE','手册整理中，请稍后再试。',503);
   const receipt={...b,book,at:time,revision:n+1,server:p.server,scene:p.scene};
   add.run(account,book,n+1,b.requestId,JSON.stringify(receipt));
   return view(p,ctx,book,[...history,receipt],time,{receipt,replayed:false});
  });
 }
 return {getSchoolStory,schoolStoryAction};
}
