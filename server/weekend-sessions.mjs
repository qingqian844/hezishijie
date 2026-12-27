import {ApiError} from './auth.mjs';
import {weekends} from './weekend-cards.mjs';

function fail(code,message,status=409){
  throw new ApiError(status,'WEEKEND_'+code,message);
}
const id=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const fields=['owner','scene','server','turn','question','choice','requestId'];
const index=n=>Number.isSafeInteger(n)&&n>=0;
const atRoom=scene=>weekends.find(w=>w.scene===scene);
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==fields.length||
    !fields.every(k=>Object.hasOwn(body,k))||!atRoom(body.scene)||!index(body.server)||!body.server||
    typeof body.owner!=='string'||!body.owner||typeof body.requestId!=='string'||!id.test(body.requestId)||
    !index(body.turn)||!index(body.question)||!index(body.choice)||body.choice>2)
    fail('FORM','请核对这次提交的题号和选择。',400);
  return body;
}

// Everyone sees all six questions first. Misses return at the end of the
// queue, with a clue and the prior choices crossed out. At most 3 tries/card.
function sheet(event,rows){
  const {cards,...info}=event;
  const queue=cards.map((_,i)=>i),answers=cards.map(()=>[]),done=[];
  for(const row of rows){
    const {turn,question,choice}=row;
    const card=cards[question];
    if(!card||turn!==done.length||question!==queue.shift()||!index(choice)||
      choice>=card[1].length||answers[question].includes(choice))
      fail('DATA','答题记录不完整，请核对后再来。');
    answers[question].push(choice);
    const correct=choice===card[2];
    if(!correct)queue.push(question);
    done.push({...row,correct});
  }
  const first=done.filter(r=>r.turn<cards.length&&r.correct).length;
  const next=queue[0]??null;
  const note=cards.map(([text,options,answer,hint,why],question)=>{
    const tries=answers[question],solved=tries.includes(answer);
    if(!tries.length&&next!==question)return null;
    return {text,options,tries,solved,...(solved?{answer,why}:tries.length?{hint}:{})};
  });
  return {...info,total:cards.length,turn:rows.length,first,solved:cards.length-queue.length,next,note,done};
}
const summary=({note,done,next,turn,...brief})=>brief;

// The coffee quiz reuses only the queue and clue projection, never the November records.
export {sheet as questionSheet};

export function createWeekends({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS weekend_answers(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server>0),
    turn INTEGER NOT NULL CHECK(turn>=0),question INTEGER NOT NULL CHECK(question>=0),
    choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 2),
    request_id TEXT NOT NULL,at INTEGER NOT NULL,
    PRIMARY KEY(account,scene,turn),UNIQUE(account,scene,question,choice)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS weekend_order ON weekend_answers(account,replace(request_id,'-',''));`);
  const history=db.prepare(`SELECT scene,server,turn,question,choice,request_id AS requestId,at
    FROM weekend_answers WHERE account=? AND scene=? ORDER BY turn`);
  const saved=db.prepare("SELECT scene,request_id AS requestId,server,turn,question,choice FROM weekend_answers WHERE account=? AND replace(request_id,'-','')=?");
  const save=db.prepare('INSERT INTO weekend_answers(account,scene,server,turn,question,choice,request_id,at) VALUES(?,?,?,?,?,?,?,?)');
  function player(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||!atRoom(p.scene)||live.scene!==p.scene||live.server!==p.server||
       p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请回到活动场地，等站台连好再打开。');
    return p;
  }
  function view({account,server,scene}){
    const result=weekends.map(event=>sheet(event,history.all(account,event.scene)));
    const current=result.find(r=>r.scene===scene);
    return {account,server,scene,current,program:result.map(summary)};
  }
  function weekendAnswer(account,body,ctx){
    const b=parse(body);
    return transaction(()=>{
      const p=player(account,ctx);
      if(p.account!==b.owner||p.scene!==b.scene||p.server!==b.server)
        fail('ROOM','账号、站台或场地已变化，请重新打开。');
      const key=b.requestId.replaceAll('-','');
      // Both UUID spellings address the same order. Only the precise
      // original payload can be acknowledged as a replay.
      const old=saved.get(account,key),weekend=view(p);
      if(old){
        if(old.requestId!==b.requestId||old.scene!==b.scene||old.server!==b.server||old.turn!==b.turn||
          old.question!==b.question||old.choice!==b.choice)
          fail('CONFLICT','原答卷与本次选择不一致，请重新打开。');
        return {weekend,receipt:weekend.current.done[b.turn],replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      const c=weekend.current;
      if(c.next===null)fail('END','这一场已经全部答完。');
      if(c.turn!==b.turn||c.next!==b.question)fail('STALE','题目已经更新，请重读答卷。');
      if(c.note[c.next].tries.includes(b.choice))fail('REPEAT','这个答案已经试过了，再想想。');
      save.run(account,p.scene,p.server,b.turn,b.question,b.choice,b.requestId,now());
      const fresh=view(p);
      return {weekend:fresh,receipt:fresh.current.done[b.turn],replayed:false};
    });
  }
  return {getWeekends:(account,ctx)=>({weekend:view(player(account,ctx))}),weekendAnswer};
}
