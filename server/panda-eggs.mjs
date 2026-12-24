import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// The Dec 29, 2011 guide (381502) describes a quest. Its quest items
// 12801..12803 are separate from the sellable eggs and the 2012 lucky stars.
const interval=180000;
const path=[
  {action:'acceptWisdom',scene:'treeHouse'},
  {action:'takeWisdom',scene:'volcano',item:'12801'},
  {action:'giveWisdom',scene:'treeHouse',item:'12801'}
];
const fields=['action','scene','server','step','confirmed','requestId'];
const order=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const fail=(code,message,status=409)=>{throw new ApiError(status,'PANDA_EGGS_'+code,message);};
export function createPandaEggs({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS panda_eggs(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, step INTEGER NOT NULL CHECK(step>0),
    request_id TEXT NOT NULL, at INTEGER NOT NULL, detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(actor,step), UNIQUE(actor,request_id)) STRICT;
    CREATE TABLE IF NOT EXISTS panda_quiz(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    question TEXT PRIMARY KEY, at INTEGER NOT NULL, correct INTEGER NOT NULL CHECK(correct IN (0,1))) STRICT;
    CREATE INDEX IF NOT EXISTS panda_quiz_actor ON panda_quiz(actor,at);`);
  const last=db.prepare('SELECT step, at, detail FROM panda_eggs WHERE actor=? ORDER BY step DESC LIMIT 1');
  const prior=db.prepare('SELECT detail FROM panda_eggs WHERE actor=? AND request_id=?');
  const write=db.prepare('INSERT INTO panda_eggs(actor,step,request_id,at,detail) VALUES(?,?,?,?,?)');
  const totals=db.prepare('SELECT coalesce(sum(correct),0) AS correct,max(at) AS answered FROM panda_quiz WHERE actor=?');
  const mark=db.prepare('INSERT INTO panda_quiz(actor,question,at,correct) VALUES(?,?,?,?)');
  function present(p,context){
    const live=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
    return live&&live.scene===p.scene&&live.server===p.server&&!p.visitOwner&&!p.visitTeamId&&
      !live.owner&&live.teamId==null;
  }
  function quiz(actor){
    const {correct,answered}=totals.get(actor);
    return {correct,nextAt:answered===null||correct===3?0:answered+interval};
  }
  // Called inside the normal Knowledge answer transaction, only while a
  // previously pending ticket is being settled. A retry never calls this.
  function answer(profile,context,row,status,time){
    if(!['correct','incorrect'].includes(status))return;
    const actor=profile.account,start=last.get(actor);
    if(start?.step!==1||time<start.at||!present(profile,context)||isDeploymentDraining?.())return;
    const {correct,nextAt}=quiz(actor);
    if(correct===3||time<nextAt)return;
    mark.run(actor,row.id,time,Number(status==='correct'));
    profile.pandaStory={step:1,...quiz(actor)};
    return true;
  }
  function read(account,context){
    const profile=requireProfile(account),serverTime=now();
    if(!present(profile,context))fail('ROOM','请从当前站台的公共场景打开任务书。');
    const actor=profile.account,entry=last.get(actor),step=entry?.step??0;
    const {server,scene}=profile;
    return {profile,serverTime,panda:{account:actor,server,scene,step,...quiz(actor),
      held:step===2?'12801':null,delivered:step>=3?['12801']:[],
      last:entry?JSON.parse(entry.detail):null}};
  }
  function act(account,body,context){
    const route=path[body?.step];
    if(!route||!Number.isInteger(body.step)||body.step<0||body.action!==route.action||
       body.scene!==route.scene||!Number.isSafeInteger(body.server)||body.confirmed!==true||
       typeof body.requestId!=='string'||!order.test(body.requestId)||Object.keys(body).some(k=>!fields.includes(k)))
      fail('FORM','请重新核对任务、地点和当前步骤。',400);
    return transaction(()=>{
      const state=read(account,context),{panda:p,serverTime:at}=state;
      if(body.scene!==p.scene||body.server!==p.server)fail('PLACE','请回到原站台和任务地点。');
      const old=prior.get(p.account,body.requestId);
      if(old){
        const receipt=JSON.parse(old.detail);
        if(['step','action','server','scene'].some(k=>receipt[k]!==body[k]))fail('ORDER','请核对原来的一步。');
        return {...state,receipt,replayed:true};
      }
      if(p.step!==body.step)fail('STEP','任务进度有变化，请刷新手册。');
      if(isDeploymentDraining?.())fail('PAUSED','任务书正在整理中，请稍后重试。',503);
      if(body.action==='takeWisdom'&&p.correct!==3)fail('QUIZ','先帮 PANDA 神答对三道知识大富翁。');
      const receipt={...body,id:randomUUID(),at,item:route.item??null};
      write.run(p.account,p.step+1,body.requestId,at,JSON.stringify(receipt));
      // Only the short marker for the book, question board and map is
      // cached on the profile. No client-supplied progress is accepted.
      state.profile.pandaStory={step:p.step+1,...quiz(p.account)};
      persist(state.profile);
      return {...read(account,context),receipt,replayed:false};
    });
  }
  return {getPandaEggs:read,pandaEggAction:act,markPandaAnswer:answer};
}
