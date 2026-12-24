import {randomUUID} from 'node:crypto';
import {PANDA_SOFA,LIFE_RULES} from './life-catalog.mjs';
import {DADA} from './dada-fleet.mjs';
import {ApiError} from './auth.mjs';

// The Dec 29, 2011 guide (381502) describes a quest. Its quest items
// 12801..12803 are separate from the sellable eggs and the 2012 lucky stars.
const interval=180000;
const path=[
  {action:'acceptWisdom',scene:'treeHouse'},
  {action:'takeWisdom',scene:'volcano',item:'12801'},
  {action:'giveWisdom',scene:'treeHouse',item:'12801'},
  {action:'acceptLuck',scene:'treeHouse'},
  {action:'takeLuck',scene:'mouth',item:'12803'},
  {action:'giveLuck',scene:'treeHouse',item:'12803'},
  {action:'acceptHealth',scene:'treeHouse'},
  {action:'takeHealth',scene:'5',item:'12802'},
  {action:'giveHealth',scene:'treeHouse',item:'12802'}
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
  db.exec(`CREATE TABLE IF NOT EXISTS panda_passages(
    actor TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, departure INTEGER NOT NULL, landed INTEGER NOT NULL,
    round_id TEXT, climbed INTEGER, score INTEGER,
    CHECK(landed>=departure),CHECK(climbed IS NULL OR climbed>=landed),
    CHECK(score IS NULL OR score>20000)) STRICT;`);
  const sail=db.prepare('SELECT server,departure,landed,climbed,score FROM panda_passages WHERE actor=?');
  const land=db.prepare(`INSERT INTO panda_passages(actor,server,departure,landed) VALUES(?,?,?,?)
    ON CONFLICT(actor) DO UPDATE SET server=excluded.server,departure=excluded.departure,
      landed=excluded.landed,round_id=NULL
    WHERE climbed IS NULL AND departure<excluded.departure`);
  const startClimb=db.prepare('UPDATE panda_passages SET round_id=? WHERE actor=? AND server=? AND landed<=? AND climbed IS NULL');
  const climb=db.prepare(`UPDATE panda_passages SET climbed=?,score=? WHERE actor=? AND server=? AND round_id=?
    AND landed<=? AND climbed IS NULL`);
  // A shot counts only after the boss has accepted and consumed the right
  // ammunition. Keep the current encounter private, then seal it at payout.
  db.exec(`CREATE TABLE IF NOT EXISTS panda_hunts(
    actor TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, scene TEXT NOT NULL, round_id TEXT NOT NULL,
    fireball INTEGER NOT NULL CHECK(fireball IN (0,1)),
    icebomb INTEGER NOT NULL CHECK(icebomb IN (0,1)), won INTEGER,
    CHECK(won IS NULL OR (fireball=1 AND icebomb=1))) STRICT;`);
  const battle=db.prepare('SELECT server,scene,fireball,icebomb,won FROM panda_hunts WHERE actor=?');
  const point=db.prepare(`INSERT INTO panda_hunts(actor,server,scene,round_id,fireball,icebomb)
    VALUES(?,?,?,?,?,?) ON CONFLICT(actor) DO UPDATE SET
    server=excluded.server,scene=excluded.scene,round_id=excluded.round_id,
    fireball=max(excluded.fireball,fireball*(round_id=excluded.round_id)),
    icebomb=max(excluded.icebomb,icebomb*(round_id=excluded.round_id))
    WHERE won IS NULL`);
  const finish=db.prepare(`UPDATE panda_hunts SET won=? WHERE actor=? AND server=? AND scene=? AND round_id=?
    AND fireball=1 AND icebomb=1 AND won IS NULL`);
  const roundRecord=db.prepare('SELECT fireball,icebomb,won FROM panda_hunts WHERE actor=? AND round_id=?');
  function progress(actor,round){
    const row=roundRecord.get(actor,round);
    return {fireball:!!row?.fireball,icebomb:!!row?.icebomb,won:!!row?.won};
  }
  function hunt(actor){
    const row=battle.get(actor);
    return row?{...row}:null;
  }
  function hit(p,round,weapon,t){
    const q=last.get(p.account);
    if(q?.step!==7||q.at>t)return;
    if(point.run(p.account,p.server,p.scene,round,Number(weapon==='fireball'),Number(weapon==='icebomb')).changes)
      p.pandaStory.hunt=hunt(p.account);
  }
  function victory(p,round,t){
    if(p.pandaStory?.step!==7||!finish.run(t,p.account,p.server,p.scene,round).changes)return false;
    p.pandaStory.hunt=hunt(p.account);
    return true;
  }
  function passage(actor){
    const row=sail.get(actor);
    return row?{...row}:null;
  }
  // Only a real-time transition off the authenticated fleet can supply this
  // context. The position patch, destination and sea-monster reward alone can't.
  function landed(p,before,link){
    const journey=link?.voyage;
    if(!journey||p.pandaStory?.step!==4||p.server!==before.server||before.scene!=='dada'||p.scene!=='beach'||
       journey.phase!=='arrived'||journey.destination!=='beach'||journey.id!==journey.departure||
       !Number.isSafeInteger(journey.departure)||journey.arrival!==journey.departure+DADA.travel||
       journey.serverTime<journey.arrival||!present(p,link))return;
    const current=last.get(p.account),at=now();
    if(current?.step!==4||current.at>journey.departure||at<journey.arrival)return;
    if(land.run(p.account,p.server,journey.departure,at).changes)p.pandaStory.passage=passage(p.account);
  }
  function inForest(p,context){
    return p.pandaStory?.step===4&&p.scene==='forest'&&present(p,context)&&
      last.get(p.account)?.step===4;
  }
  function begin(p,id,time,context){
    if(inForest(p,context))startClimb.run(id,p.account,p.server,time);
  }
  // Keep the existing gotomouth threshold, duration and one-use ticket.
  // This stamps the quest book. The item is only taken at the mouth.
  function arrive(p,row,score,time,context){
    if(score<=20000||!inForest(p,context))return;
    if(climb.run(time,score,p.account,p.server,row.token_hash,row.started_at).changes)
      p.pandaStory.passage=passage(p.account);
  }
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
      passage:step>=4?passage(actor):null,
      hunt:step>=7?hunt(actor):null,roomForGift:profile.inventory.furniture.length<LIFE_RULES.maxFurniture,
      held:step===2?'12801':step===5?'12803':step===8?'12802':null,
      delivered:step>=9?['12801','12803','12802']:step>=6?['12801','12803']:step>=3?['12801']:[],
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
      if(body.action==='takeLuck'&&(!p.passage?.climbed||p.passage.climbed>at))
        fail('CLIMB','接下任务后乘哒哒号靠岸，再从恐龙丛林挑战登上龙嘴。');
      if(body.action==='takeHealth'&&(!p.hunt?.won||p.hunt.won>at))
        fail('HUNT','用冰弹和火球分别命中同一只巨蚊兽，和大家一起击败它。');
      const receipt={...body,id:randomUUID(),at,item:route.item??null};
      if(body.action==='giveHealth'){
        if(!p.roomForGift)fail('FULL','家具仓库已满，留出一个位置再交还健康蛋。');
        const {id,name}=PANDA_SOFA;
        state.profile.inventory.furniture.push([id,name,0,'Infinity']);
        receipt.gift={id,name,quantity:1};
      }
      write.run(p.account,p.step+1,body.requestId,at,JSON.stringify(receipt));
      // Only the short marker for the book, question board and map is
      // cached on the profile. No client-supplied progress is accepted.
      state.profile.pandaStory={step:p.step+1,...quiz(p.account),...(p.passage?{passage:p.passage}:{}),
        ...(p.hunt?{hunt:p.hunt}:{})};
      persist(state.profile);
      return {...read(account,context),receipt,replayed:false};
    });
  }
  return {getPandaEggs:read,pandaEggAction:act,markPandaAnswer:answer,pandaTrip:{landed,begin,arrive},pandaHunt:{hit,victory,progress}};
}
