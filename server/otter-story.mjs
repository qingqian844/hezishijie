// 7k7k 173065、174723。两章共用一本手记，小游戏只在各自原事务里留凭据。
// 配方任选、果实胜一局、核对五块旧冰西瓜、本人完整演出是本机重温安排。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {count} from './island-inventory.mjs';
import {SANCTUARY} from './spirit-sanctuary.mjs';

const readOnly=new Set([...SANCTUARY,'home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1',
  'garden1','mushroom1','story1act1','tang','hmos','dada','divingroom']);
const route=[
  ['enroll'],['horse','inn'],['child','tribe'],['hut','beach'],['continue'],
  ['report','book'],['ask','tribe'],['melon','tribe'],['mother','5'],['invite','beach'],['finish','5']
];
const fields=['action','step','ticket','requestId','confirmed'];
const fail=(code,msg,status=409)=>{throw new ApiError(status,'OTTER_STORY_'+code,msg);};
const damaged=()=>fail('RECORD','手记与任务记录不一致，请先核对。');
const token=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const key=s=>typeof s==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(s);
const hat=id=>['shark','10033'].includes(String(id));
function parse(b){
  if(!b||typeof b!=='object'||Array.isArray(b)||!fields.every(k=>Object.hasOwn(b,k))||
     Object.keys(b).length!==fields.length+Number(b.check===true)||!route.some(([a])=>a===b.action)||
     !Number.isSafeInteger(b.step)||b.step<0||b.step>route.length||
     b.confirmed!==true||!token(b.ticket)||!key(b.requestId))
    fail('FIELDS','请核对手记，只确认当前一步。',400);
  return b;
}
const location=(step,scene)=>!readOnly.has(scene)&&(!route[step][1]||scene===route[step][1]);
const visible=(p,live)=>live&&live.scene===p.scene&&live.server===p.server&&
  (live.owner||'')===(p.visitOwner||'')&&(live.teamId??null)===(p.visitTeamId??null);
const entry=r=>({action:route[r.step-1][0],scene:r.scene,server:r.server,at:r.at,step:r.step});
const receipt=r=>({...entry(r),ticket:r.ticket,requestId:r.request_id});

export function createOtterStory({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS otter_story_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 11),
    scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
    at INTEGER NOT NULL CHECK(at>=0),ticket TEXT NOT NULL,request_id TEXT NOT NULL,
    meal TEXT CHECK(meal IS NULL OR (step=2 AND meal IN ('12071','12070','12069'))),
    started TEXT,station INTEGER,passed INTEGER NOT NULL DEFAULT 0 CHECK(passed IN (0,1)),
    CHECK((started IS NULL AND station IS NULL AND passed=0) OR
      (step IN (3,10) AND started IS NOT NULL AND station IS NOT NULL AND station BETWEEN 1 AND 120)),
    PRIMARY KEY(account,step),UNIQUE(account,request_id)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM otter_story_steps WHERE account=? ORDER BY step');
  const add=db.prepare(`INSERT INTO otter_story_steps(account,step,scene,server,at,ticket,request_id)
    VALUES(?,?,?,?,?,?,?)`);
  const mealMade=db.prepare('UPDATE otter_story_steps SET meal=? WHERE account=? AND step=2 AND meal IS NULL');
  const started=db.prepare('UPDATE otter_story_steps SET started=?,station=? WHERE account=? AND step=? AND passed=0');
  const invalidStage=db.prepare(`UPDATE otter_story_steps SET started=NULL,station=NULL
    WHERE account=? AND step=10 AND started=? AND station<>? AND passed=0`);
  const passed=db.prepare('UPDATE otter_story_steps SET passed=1 WHERE account=? AND step=? AND started=? AND station=? AND passed=0');

  // 任务已到这一步才记录新局，结束只认同场次同站的完整结算。旧局和同毫秒先后顺序不靠时间推断。
  function round(p,step,id,won){
    if(won)passed.run(p.account,step,id,p.server);
    else started.run(id,p.server,p.account,step);
  }
  function onSite(p,step,scene,ctx){
    return p.otterStory?.step===step&&p.scene===scene&&!p.visitOwner&&p.visitTeamId==null&&
      ctx?.sessionId&&visible(p,getLiveActor(p.account,{sessionId:ctx.sessionId}));
  }
  const ownStage=p=>['home','homeEarly','story1act1'].includes(p.scene)&&
    (p.visitOwner||p.account)===p.account&&p.visitTeamId==null&&visible(p,getLiveActor(p.account,{}));
  const otterHooks={
    cook(p,id,ctx){
      if(onSite(p,2,'nongshe',ctx))mealMade.run(id,p.account);
    },
    fruit(p,id,ctx,won=false){
      if(onSite(p,3,'tribe',ctx))round(p,3,id,won);
    },
    cue(p,id){
      // 单人剧场允许换院子继续。水獭只认从开场到谢幕，台词都在自家同一站演出的那一场。
      if(p.otterStory?.step===10)invalidStage.run(p.account,id,ownStage(p)?p.server:0);
    },
    show(account,storyId,id,completed=false){
      if(storyId!=='ugly-dragon')return;
      const p=requireProfile(account);
      if(p.otterStory?.step!==10)return;
      // 合演可能由同场伙伴刷新到谢幕，仍查院主本人的在线角色及站台。
      if(ownStage(p))round(p,10,id,completed);
    }
  };

  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId;
    if(!sessionId||!visible(profile,getLiveActor(account,{sessionId})))
      fail('ROOM','请等待站台和场景同步后再看手记。');
    const rows=records.all(account),step=rows.length,saved=profile.otterStory;
    const meal=rows[1]?.meal??null,fruit=rows[2]?.passed===1,show=rows[9]?.passed===1;
    if((saved===undefined?step>0:saved?.step!==step)||step>2&&!meal||step>3&&!fruit||step>10&&!show||
       rows.some((r,i)=>r.step!==i+1||!location(i,r.scene)||!key(r.request_id)||!token(r.ticket)))
      damaged();
    const shark=hat(profile.outfit?.hat)&&profile.inventory.caps.some(row=>Array.isArray(row)&&hat(row[0]));
    const melons=count(profile.inventory.items,'12099');
    const gate=({1:shark,2:meal,3:fruit,7:melons,10:show})[step]??null;
    const ticket=createHash('sha256').update(JSON.stringify(['otter:1',account,sessionId,
      server,scene,visitOwner||'',visitTeamId??null,step,gate])).digest('hex').slice(0,32);
    const story={account,scene,server,step,ticket,shark,meal,fruit,melons,show,done:step===route.length,history:rows.map(entry)};
    return {profile,story,rows};
  }
  function getOtterStory(account,ctx){
    const {profile,story}=inspect(account,ctx);
    return {profile,story};
  }
  function otterStoryAction(account,body,ctx){
    const {action,step,ticket,requestId,check}=parse(body);
    function run(){
      const {profile,story,rows}=inspect(account,ctx),{scene,server}=story;
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        if(step!==old.step-1||action!==route[old.step-1][0]||ticket!==old.ticket)
          fail('CONFLICT','这个单号另有记录，请用当时的原单核对。');
        return {profile,story,receipt:receipt(old),replayed:true};
      }
      if(check)fail('MISSING','尚未找到这笔确认记录，请刷新手记。');
      if(story.done||step!==story.step||route[step][0]!==action)
        fail('ORDER','请按当前手记的顺序继续。');
      if(profile.visitOwner||profile.visitTeamId!=null||!location(step,scene))
        fail('PLACE','请先回到这一页的任务地点。');
      if(step===1&&!story.shark)fail('SHARK','请先戴好鲨鱼帽，再去找小马枪枪。');
      if(step===2&&!story.meal)fail('MEAL','请先到农舍新做一份套餐。');
      if(step===3&&!story.fruit)fail('FRUIT','请先在部落新开并赢一局果实大丰收。');
      if(step===7&&story.melons<5)fail('MELONS','请带齐五块冰西瓜，再找小土著。');
      if(step===10&&!story.show)fail('SHOW','请在自家院子新开演并演完《丑小龙的梦想》。');
      if(ticket!==story.ticket)fail('STALE','地点、物品或进度已变化，请重新确认。');
      if(isDeploymentDraining?.())fail('PAUSE','本机正在维护，请稍后再试。',503);
      if(add.run(account,step+1,scene,server,now(),ticket,requestId).changes!==1)damaged();
      profile.otterStory={step:step+1};persist(profile);
      const after=inspect(account,ctx);
      return {profile:after.profile,story:after.story,receipt:receipt(after.rows[step]),replayed:false};
    }
    return check?run():transaction(run);
  }
  return {getOtterStory,otterStoryAction,otterHooks};
}
