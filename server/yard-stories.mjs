// 7k7k 166681、166686 只写了返程，没有奖品明细或重新接取的日期。
// 本机跨日保留，草只核验。打扫和锄草都在原院子事务内按本人成功操作计数。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {SANCTUARY} from './spirit-sanctuary.mjs';

const scenes={sweep:'square',cow:'ranch'},route=['enroll','agree','finish'];
const readOnly=new Set([...SANCTUARY,'home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1',
  'garden1','mushroom1','story1act1','tang','hmos','dada','divingroom']);
const ids=['12064','12065','12066'];
const fields=['task','action','step','ticket','requestId','confirmed'];
const stamp=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const fail=(kind,message,status=409)=>{throw new ApiError(status,'YARD_STORY_'+kind,message);};
const damaged=()=>fail('RECORD','委托进度和记录不符，请先核对。');
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const entry=r=>({action:route[r.step-1],scene:r.scene,server:r.server,at:r.at});
const receipt=r=>({...entry(r),task:r.task,step:r.step,ticket:r.ticket,requestId:r.request_id});

function parse(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||!fields.every(k=>Object.hasOwn(b,k))||
     Object.keys(b).length!==fields.length+Number(b.check===true)||
     typeof b.task!=='string'||!Object.hasOwn(scenes,b.task)||!route.includes(b.action)||
     !natural(b.step)||b.step>3||b.confirmed!==true||
     typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
     typeof b.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(b.requestId))
    fail('FIELDS','请从任务书核对本次委托。',400);
  return b;
}

export function createYardStories({db,transaction,now,requireProfile,persist,getLiveActor,captainHerbs,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS yard_story_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    task TEXT NOT NULL CHECK(task IN ('sweep','cow')),
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 3),
    scene TEXT NOT NULL CHECK(step=1 OR scene=CASE task WHEN 'sweep' THEN 'square' ELSE 'ranch' END),
    server INTEGER NOT NULL,at INTEGER NOT NULL,ticket TEXT NOT NULL,request_id TEXT NOT NULL,
    swept INTEGER NOT NULL DEFAULT 0 CHECK(swept BETWEEN 0 AND 3),
    herb64 INTEGER NOT NULL DEFAULT 0 CHECK(herb64 BETWEEN 0 AND 2),
    herb65 INTEGER NOT NULL DEFAULT 0 CHECK(herb65 BETWEEN 0 AND 2),
    herb66 INTEGER NOT NULL DEFAULT 0 CHECK(herb66 BETWEEN 0 AND 2),
    CHECK(swept=0 OR (task='sweep' AND step=2)),
    CHECK(herb64+herb65+herb66=0 OR (task='cow' AND step=2)),
    PRIMARY KEY(account,task,step),UNIQUE(account,request_id)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM yard_story_steps WHERE account=? ORDER BY task,step');
  const add=db.prepare(`INSERT INTO yard_story_steps(account,task,step,scene,server,at,ticket,request_id)
    VALUES(?,?,?,?,?,?,?,?)`);
  // 只更新已经答应的那一步。完成时所有计数均已到顶，不记录好友身份或院子位置。
  const counters=new Map(['sweep',...ids].map(id=>{
    const sweep=id==='sweep',column=sweep?'swept':'herb'+id.slice(-2);
    return [id,db.prepare(`UPDATE yard_story_steps SET ${column}=${column}+1
      WHERE account=? AND task='${sweep?'sweep':'cow'}' AND step=2 AND ${column}<${sweep?3:2}`)];
  }));
  function recordYardStory(account,id){
    if(!db.isTransaction||!counters.has(id))damaged();
    counters.get(id).run(account);
  }

  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','请等当前站台和房间同步，再翻开任务书。');
    const rows=records.all(account),saved=profile.yardStories;
    if(saved!==undefined&&(!saved||!natural(saved.sweep)||!natural(saved.cow)))damaged();
    const {herbs}=captainHerbs(profile,false);
    const stock=Object.fromEntries(herbs.map(h=>[h.id,h.n]));
    if(!ids.every(id=>natural(stock[id])))damaged();

    function view(task){
      const track=rows.filter(r=>r.task===task),step=track.length,active=track[1];
      if((saved?.[task]??0)!==step||track.some((r,i)=>r.step!==i+1||!natural(r.at)))damaged();
      const sweep=task==='sweep',goal=sweep?3:2;
      const progress=sweep?(active?.swept??0):
        Object.fromEntries(ids.map(id=>[id,active?.['herb'+id.slice(-2)]??0]));
      const earned=sweep?progress===goal:ids.every(id=>progress[id]===goal);
      if(step===3&&!earned)damaged();
      const ready=step===2&&earned&&(sweep||ids.every(id=>stock[id]>=goal));
      const ticket=stamp(['yard-story:1',account,sessionId,server,scene,visitOwner||'',visitTeamId??null,
        task,step,progress,!sweep&&step===2?stock:null]);
      return {step,ticket,goal,progress,...(sweep?{}:{stock}),ready,done:step===3,history:track.map(entry)};
    }
    return {profile,rows,stories:{account,scene,server,sweep:view('sweep'),cow:view('cow')}};
  }
  function getYardStories(account,ctx){
    const {profile,stories}=inspect(account,ctx);
    return {profile,stories};
  }
  function yardStoriesAction(account,body,ctx){
    const {task,action,step,ticket,requestId,check}=parse(body);
    function run(){
      const {profile,rows,stories}=inspect(account,ctx),{scene,server}=stories,view=stories[task];
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        if(old.task!==task||old.step!==step+1||route[step]!==action||old.ticket!==ticket)
          fail('CONFLICT','这张回执对应另一笔操作，请核对原单。');
        return {profile,stories,receipt:receipt(old),replayed:true};
      }
      if(check)fail('MISSING','没有查到这笔操作，请先重读任务书。');
      if(view.done||view.step!==step||route[step]!==action)
        fail('ORDER','委托进度已变化，请重读任务书。');
      if(profile.visitOwner||profile.visitTeamId!=null||readOnly.has(scene)||step>0&&scene!==scenes[task])
        fail('PLACE',!step?'请回公共场景接取任务。':task==='sweep'?'请到盒子广场找地瓜。':'请到牧场找小妞。');
      if(ticket!==view.ticket)fail('STALE','站台、登录或委托记录已变化，请重新核对。');
      if(action==='finish'&&!view.ready)
        fail('GOAL',task==='sweep'?'答应地瓜后，请亲自在自家或好友院子打扫三次。':
          '答应小妞后，请在好友院子锄得三种草各两棵，食材柜里也要各有两棵。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(add.run(account,task,step+1,scene,server,now(),ticket,requestId).changes!==1)damaged();
      profile.yardStories={sweep:stories.sweep.step,cow:stories.cow.step,[task]:step+1};
      persist(profile);
      const next=inspect(account,ctx),row=next.rows.find(r=>r.request_id===requestId);
      return {profile:next.profile,stories:next.stories,receipt:receipt(row),replayed:false};
    }
    return check?run():transaction(run);
  }
  return {recordYardStory,getYardStories,yardStoriesAction};
}
