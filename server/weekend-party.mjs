import {ApiError} from './auth.mjs';
import {partyCards} from './weekend-party-cards.mjs';

const issue='108';
const rooms=['square','book','1','snowMount','5','7','treeHouse','midao'];
const fields=['owner','scene','server','issue','slot','step','turn','picks','requestId'];
const order=/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'WEEKEND_PARTY_'+code,message);};
const byId=id=>partyCards.find(e=>e.slot===id);
function parse(b){
  const card=nat(b?.step)?byId(b?.slot)?.cards[b.step]:null;
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||
     !fields.every(k=>Object.hasOwn(b,k))||!nat(b.server)||!b.server||!rooms.includes(b.scene)||
     b.issue!==issue||!nat(b.turn)||!nat(b.step)||!card||typeof b.owner!=='string'||!b.owner||
     typeof b.requestId!=='string'||!order.test(b.requestId)||!Array.isArray(b.picks)||
     b.picks.length!==card.key.length||!Array.from(b.picks).every(v=>card.kind==='spot'?
      card.options.includes(v):nat(v)&&v<card.options.length)||
     card.kind==='stars'&&new Set(b.picks).size!==b.picks.length)
    fail('FORM','请核对场次、步骤和选择。',400);
  return card;
}
const same=(one,two)=>one.length===two.length&&one.every((v,i)=>v===two[i]);
function receipt(row){
  const {slot,step,server,scene,turn,at}=row;
  const card=byId(slot)?.cards[step],picks=JSON.parse(row.picks),right=!!row.right;
  if(!card||!rooms.includes(scene)||card.scene&&card.scene!==scene||!Array.isArray(picks)||same(picks,card.key)!==right)
    fail('DATA','原来的活动记录没有对上。');
  return {issue,slot,step,scene,server,turn,picks,right,at,requestId:row.request_id,text:right?card.why:card.hint};
}

export function createWeekendParty({db,transaction,getLiveActor,requireProfile,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS weekend_party_turns(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    issue TEXT NOT NULL,slot TEXT NOT NULL,scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server>0),
    turn INTEGER NOT NULL CHECK(turn>=0),step INTEGER NOT NULL CHECK(step>=0),
    picks TEXT NOT NULL CHECK(json_valid(picks)),right INTEGER NOT NULL CHECK(right IN (0,1)),
    request_id TEXT NOT NULL,at INTEGER NOT NULL,
    PRIMARY KEY(account,issue,slot,turn)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS weekend_party_order ON weekend_party_turns(account,replace(request_id,'-',''));
  CREATE UNIQUE INDEX IF NOT EXISTS weekend_party_solved ON weekend_party_turns(account,issue,slot,step) WHERE right=1;`);
  const rows=db.prepare('SELECT * FROM weekend_party_turns WHERE account=? AND issue=? AND slot=? AND right=1 ORDER BY step');
  const last=db.prepare('SELECT * FROM weekend_party_turns WHERE account=? AND issue=? AND slot=? ORDER BY turn DESC LIMIT 1');
  const find=db.prepare("SELECT * FROM weekend_party_turns WHERE account=? AND replace(request_id,'-','')=?");
  const save=db.prepare(`INSERT INTO weekend_party_turns(account,issue,slot,scene,server,turn,step,picks,right,request_id,at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  function player(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||!rooms.includes(p.scene)||p.server!==live.server||p.scene!==live.scene||
      p.visitOwner||p.visitTeamId!=null||live.owner||live.teamId!=null)
      fail('ROOM','请回到活动日程或本机寻物地点，等站台连接好。');
    return p;
  }
  function session(account,{cards,...e}){
    const saved=rows.all(account,issue,e.slot).map(receipt),step=saved.length;
    const prior=last.get(account,issue,e.slot),recent=prior?receipt(prior):null;
    if(saved.some((r,i)=>r.step!==i||i>0&&saved[i-1].turn>=r.turn)||
      recent&&recent.step+Number(recent.right)!==step)
      fail('DATA','这场活动的进度不连贯。');
    let card=null;
    if(cards[step]){
      const {key,hint,why,...question}=cards[step];
      card=question;
    }
    return {...e,total:cards.length,turn:recent?recent.turn+1:0,step,saved,recent,card};
  }
  function view({account,scene,server}){
    return {account,scene,server,issue,program:partyCards.map(e=>session(account,e))};
  }
  function weekendPartyAnswer(account,b,ctx){
    const card=parse(b);
    return transaction(()=>{
      const p=player(account,ctx);
      if(b.owner!==p.account||b.server!==p.server||b.scene!==p.scene||card.scene&&b.scene!==card.scene)
        fail('ROOM','请确认本人站台与寻物地点。');
      const prior=find.get(account,b.requestId.replaceAll('-',''));
      if(prior){
        const r=receipt(prior);
        if(prior.issue!==issue||!['slot','turn','step','scene','server','requestId'].every(k=>r[k]===b[k])||
          !same(r.picks,b.picks))fail('CONFLICT','原单和这次选择不相符。');
        return {party:view(p),receipt:r,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，稍后再试。',503);
      const s=session(account,byId(b.slot));
      if(!s.card)fail('END','这一场已经完成，可以翻看记录。');
      if(s.step!==b.step||s.turn!==b.turn)fail('STALE','活动进度已经变化，请重读。');
      save.run(account,issue,b.slot,p.scene,p.server,b.turn,b.step,JSON.stringify(b.picks),Number(same(b.picks,card.key)),b.requestId,now());
      const party=view(p);
      return {party,receipt:party.program.find(e=>e.slot===b.slot).recent,replayed:false};
    });
  }
  return {getWeekendParty:(account,ctx)=>({party:view(player(account,ctx))}),weekendPartyAnswer};
}
