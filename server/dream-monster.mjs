// 7k7k 166640 · 五地共找五十个鞭炮。每束五个及两处轮换是本机重温安排。
// 只记这本手记的进度，保留旧道具、同名剧目和其他故事的结算。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {SANCTUARY} from './spirit-sanctuary.mjs';

const readOnly=new Set([...SANCTUARY,'home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1',
  'garden1','mushroom1','story1act1','tang','hmos','dada','divingroom']);
const places=['2','5','7','6','4'];
const npc={report:'book',ask:'volcano',return:'volcano',scare:'10'};
const route=['enroll','report','ask',...Array(10).fill('pickup'),'return','scare'];
const fields=['action','step','count','spot','ticket','requestId','confirmed'];
const fail=(code,msg,status=409)=>{throw new ApiError(status,'DREAM_MONSTER_'+code,msg);};
const recordError=()=>fail('RECORD','任务记录和手记不符，请先核对。');
const token=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const key=s=>typeof s==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(s);
const validHelmet=p=>['space','10007'].includes(String(p.outfit?.hat))&&
  Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(row=>Array.isArray(row)&&['space','10007'].includes(String(row[0])));
function parse(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||!fields.every(k=>Object.hasOwn(b,k))||
     Object.keys(b).length!==fields.length+Number(b.check===true)||!route.includes(b.action)||
     !Number.isSafeInteger(b.step)||b.step<0||b.step>6||!Number.isSafeInteger(b.count)||
     b.count<0||b.count>50||b.count%5!==0||![null,0,1].includes(b.spot)||
     b.confirmed!==true||!token(b.ticket)||!key(b.requestId))
    fail('FIELDS','请核对手记并确认当前一步。',400);
  return b;
}
function location(action,scene){
  if(readOnly.has(scene))return false;
  return action==='enroll'||(action==='pickup'?places.includes(scene):npc[action]===scene);
}
// 以实际成交的行号推导下一步。同一位置重现时累计数及票据均已改变。
function phase(index){
  const count=Math.max(0,Math.min(10,index-3))*5;
  const step=index<3?index:index<13?3:index-9;
  return {step,count,spot:step===3?(count/5)%2:null};
}
function entry(r){
  const {step,count}=phase(r.seq);
  return {action:route[r.seq-1],scene:r.scene,server:r.server,at:r.at,step,count,spot:phase(r.seq-1).spot};
}
const receipt=r=>({...entry(r),ticket:r.ticket,requestId:r.request_id});

export function createDreamMonster({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS dream_monster_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 15),
    scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
    at INTEGER NOT NULL CHECK(at>=0),ticket TEXT NOT NULL,request_id TEXT NOT NULL,
    PRIMARY KEY(account,seq),UNIQUE(account,request_id)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM dream_monster_steps WHERE account=? ORDER BY seq');
  const add=db.prepare(`INSERT INTO dream_monster_steps(account,seq,scene,server,at,ticket,request_id)
    VALUES(?,?,?,?,?,?,?)`);

  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','请等当前站台和房间同步，再翻开手记。');
    const rows=records.all(account),{step,count,spot}=phase(rows.length),saved=profile.dreamMonster;
    if((saved===undefined?rows.length>0:saved?.step!==step||saved?.count!==count)||
       rows.some((r,i)=>r.seq!==i+1||!location(route[i],r.scene)||!key(r.request_id)||!token(r.ticket)))
      recordError();
    const helmet=validHelmet(profile);
    const ticket=createHash('sha256').update(JSON.stringify(['dream-monster:1',account,sessionId,
      server,scene,visitOwner||'',visitTeamId??null,rows.length,step===5&&helmet])).digest('hex').slice(0,32);
    const story={account,scene,server,step,count,spot,ticket,helmet,done:step===6,history:rows.map(entry)};
    return {profile,story,rows};
  }
  function getDreamMonster(account,ctx){
    const {profile,story}=inspect(account,ctx);
    return {profile,story};
  }

  function dreamMonsterAction(account,body,ctx){
    const {action,step,count,spot,ticket,requestId,check}=parse(body);
    function run(){
      const {profile,story,rows}=inspect(account,ctx);
      const {scene,server}=story;
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        const before=phase(old.seq-1);
        if(action!==route[old.seq-1]||ticket!==old.ticket||
           step!==before.step||count!==before.count||spot!==before.spot)
          fail('CONFLICT','这笔单号另有记录，请用当时的原单核对。');
        return {profile,story,receipt:receipt(old),replayed:true};
      }
      if(check)fail('MISSING','尚未找到这笔确认记录，请刷新手记。');
      if(story.done||step!==story.step||route[rows.length]!==action)
        fail('ORDER','请按照手记当前进度继续。');
      if(profile.visitOwner||profile.visitTeamId!=null||!location(action,scene))
        fail('PLACE','请先回到任务地点。');
      if(action==='scare'&&!story.helmet)
        fail('HELMET','请戴好太空头盔再去梦乡。');
      if(ticket!==story.ticket||count!==story.count||spot!==story.spot)
        fail('STALE','手记或位置已变化，请重新确认。');
      if(isDeploymentDraining?.())fail('PAUSE','本机正在维护，请稍后再试。',503);

      const index=rows.length+1,next=phase(index);
      if(add.run(account,index,scene,server,now(),ticket,requestId).changes!==1)recordError();
      profile.dreamMonster={step:next.step,count:next.count};
      persist(profile);
      const after=inspect(account,ctx);
      return {profile:after.profile,story:after.story,receipt:receipt(after.rows[rows.length]),replayed:false};
    }
    return check?run():transaction(run);
  }
  return {getDreamMonster,dreamMonsterAction};
}
