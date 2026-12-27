// 395060、395302《封印恶魔蛋》。五灯的寻找和任务棉花只在本机手记里操作。
// 不占农场仓库，不改战斗伤害、奖励或物品，也不占用寻找福蛋的专用登顶凭证。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {inDen} from './world-battle-catalog.mjs';

const route=[
  ['start'],...Array(9).fill(['scroll','dinosaur']),['restore','treeHouse'],['bobo','2'],
  ...Array(5).fill(['lamp','2']),['continue'],['master','1'],['peak','mouth'],
  ['ask','ditch'],['return','ditch'],['cotton','5'],['tree','5'],['heat','volcano'],
  ...Array(3).fill(['ice','2']),['crater','volcano'],['space','10'],['smile']
];
const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'DEMON_SEAL_'+code,message);};
const fields=['action','step','ticket','requestId','confirmed'];
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==fields.length||
     !fields.every(k=>Object.hasOwn(body,k))||!route.some(([action])=>action===body.action)||
     !Number.isSafeInteger(body.step)||body.step<0||body.step>route.length||body.confirmed!==true||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     typeof body.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(body.requestId))
    fail('FIELDS','请核对当前手记，只确认眼前这一步。',400);
  return body;
}
const needsVisit=action=>['scroll','peak','ice'].includes(action);
const wearing=(p,ids)=>ids.includes(String(p.outfit?.hat))&&
  p.inventory.caps.some(row=>ids.includes(String(row?.[0])));
function entry(r){
  return {action:route[r.step-1][0],scene:r.scene,server:r.server,at:r.at};
}
const receipt=r=>({...entry(r),step:r.step,ticket:r.ticket,requestId:r.request_id});

export function createDemonSeal({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS demon_seal_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 31),
    scene TEXT NOT NULL,server INTEGER NOT NULL,at INTEGER NOT NULL,
    ticket TEXT NOT NULL,request_id TEXT NOT NULL,visit TEXT,
    CHECK(step=1 OR ((step BETWEEN 2 AND 10 OR step=20 OR step BETWEEN 26 AND 28)=(visit IS NOT NULL))),
    PRIMARY KEY(account,step),UNIQUE(account,request_id),UNIQUE(account,visit)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS demon_seal_hits(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    scene TEXT NOT NULL,server INTEGER NOT NULL,at INTEGER NOT NULL
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM demon_seal_steps WHERE account=? ORDER BY step');
  const known=db.prepare('SELECT 1 FROM demon_seal_steps WHERE account=? AND request_id=?');
  const add=db.prepare(`INSERT INTO demon_seal_steps(account,step,scene,server,at,ticket,request_id,visit)
    VALUES(?,?,?,?,?,?,?,?)`);
  const battle=db.prepare('SELECT scene,server,at FROM demon_seal_hits WHERE account=?');
  const firstHit=db.prepare(`INSERT INTO demon_seal_hits(account,scene,server,at)
    SELECT ?,?,?,? WHERE (SELECT MAX(step) FROM demon_seal_steps WHERE account=?)=21
    ON CONFLICT(account) DO NOTHING`);
  // 仅由编号洞战斗事务内部调用。问作作以前的命中、重放、治疗、围观和他人的伤害均不记。
  function recordSealHit(p,at){
    if(p.demonSeal?.step===21&&inDen(p.scene))
      firstHit.run(p.account,p.scene,p.server,at,p.account);
  }
  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId,seal:true});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','角色和房间还未同步，请稍后再看。');
    const rows=records.all(account),step=rows.length;
    const found=step>=21?battle.get(account):null;
    const hit=found?{scene:found.scene,server:found.server,at:found.at}:null;
    if((profile.demonSeal?.step??0)!==step||step>21&&!hit||hit&&!inDen(hit.scene)||
       rows.some((r,i)=>r.step!==i+1||route[i][1]&&route[i][1]!==r.scene))
      fail('RECORD','进度和手记不符，请核对记录。');
    const [action,place]=route[step]??[];
    // 岛上接任务时记下这一趟，不能用接取前的入场记录领第一张。
    const onSite=needsVisit(action)&&place===scene&&!visitOwner&&visitTeamId==null;
    const visit=(onSite||action==='start'&&scene==='dinosaur')&&live.sealVisit
      ?stamp(['seal-visit:1',account,server,scene,live.sealVisit]):null;
    const visitReady=onSite&&!!visit&&!rows.some(r=>r.visit===visit);
    const ticket=stamp(['demon-seal:1',account,sessionId,server,scene,visitOwner||'',visitTeamId??null,step,visit,hit]);
    const placed=[20,22,24,29,30].filter(n=>step>=n).length;
    const story={account,scene,server,step,done:step===route.length,ticket,visitReady,hit,
      scrolls:step>=2&&step<=10?step-1:0,lamps:Math.min(5,Math.max(0,step-12))-placed,
      placed,cotton:step===23,ice:step>=26&&step<=28?step-25:0,history:rows.map(entry)};
    return {profile,story,rows,visit};
  }
  function getDemonSeal(account,ctx){
    const {profile,story}=inspect(account,ctx);
    return {profile,story};
  }
  function demonSealAction(account,body,ctx){
    const {action,step,ticket,requestId}=parse(body);
    function run(lookupOnly){
      const {profile,story,rows,visit}=inspect(account,ctx),{scene,server}=story;
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        if(old.step!==step+1||entry(old).action!==action||old.ticket!==ticket)
          fail('CONFLICT','这张回执对应另一笔操作，请重读手记。');
        return {profile,story,receipt:receipt(old),replayed:true};
      }
      if(lookupOnly)fail('RECORD','请重新核对原始回执。');
      if(story.done||step!==story.step||route[step][0]!==action)
        fail('ORDER','请从当前线索继续。');
      if(profile.visitOwner||profile.visitTeamId!=null||['dada','divingroom'].includes(scene)||
         route[step][1]&&route[step][1]!==scene)
        fail('PLACE','请回到手记标出的公共场景。');
      if(ticket!==story.ticket)fail('STALE','站台、登录或入场记录有变化，请重新核对。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(needsVisit(action)&&!story.visitReady)
        fail('ENTRY',action==='peak'?'请从恐龙丛林登上龙嘴。':'这趟还不能领取，请离开再进来。');
      if(['ask','return'].includes(action)&&!wearing(profile,['shark','10033']))
        fail('HAT','请戴好鲨鱼帽，再回土鱼沟找作作。');
      if(action==='return'&&!story.hit)fail('BATTLE','请戴上阵营帽，进编号巨蚊洞打中巨蚊兽一次。');
      if(action==='space'&&!wearing(profile,['space','10007']))fail('HAT','请戴好太空头盔，再去梦乡找呼噜大侠。');
      profile.demonSeal={step:step+1};
      persist(profile);
      if(add.run(account,step+1,scene,server,now(),ticket,requestId,visit).changes!==1)
        fail('RECORD','手记未写入，请重试。');
      const next=inspect(account,ctx);
      return {profile:next.profile,story:next.story,receipt:receipt(next.rows[step]),replayed:false};
    }
    return known.get(account,requestId)?run(true):transaction(()=>run(false));
  }
  return {getDemonSeal,demonSealAction,recordSealHit};
}
