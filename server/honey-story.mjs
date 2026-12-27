// 2012-04-13《蜂蜜的诱惑》只确认授粉采蜜和回报地瓜。未证奖品、交货或重置规则。
// 以答应请求时的累计授粉数为起点，跨日保留。背包蜂蜜可正常交易、换卡。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {SANCTUARY} from './spirit-sanctuary.mjs';
import {gardenDailyLimit as dailyLimit} from './yard-garden.mjs';

const route=['enroll','agree','finish'],goal=100;
const readOnly=new Set([...SANCTUARY,'home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1',
  'garden1','mushroom1','story1act1','tang','hmos','dada','divingroom']);
const fields=['action','step','ticket','requestId','confirmed'];
const stamp=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
const fail=(kind,message,status=409)=>{throw new ApiError(status,'HONEY_STORY_'+kind,message);};
function parse(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==fields.length||
     !fields.every(k=>Object.hasOwn(body,k))||!route.includes(body.action)||body.confirmed!==true||
     !Number.isSafeInteger(body.step)||body.step<0||body.step>route.length||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     typeof body.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(body.requestId))
    fail('FIELDS','请核对任务书并确认当前一步。',400);
  return body;
}
const entry=r=>({action:route[r.step-1],scene:r.scene,server:r.server,at:r.at});
const receipt=r=>({...entry(r),step:r.step,ticket:r.ticket,requestId:r.request_id});

export function createHoneyStory({db,transaction,requireProfile,getLiveActor,persist,getYard,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS honey_story_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 3),
    scene TEXT NOT NULL CHECK(step=1 OR scene='square'),server INTEGER NOT NULL,at INTEGER NOT NULL,
    ticket TEXT NOT NULL,request_id TEXT NOT NULL,pollen INTEGER NOT NULL CHECK(pollen>=0),
    PRIMARY KEY(account,step),UNIQUE(account,request_id)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM honey_story_steps WHERE account=? ORDER BY step');
  const known=db.prepare('SELECT 1 FROM honey_story_steps WHERE account=? AND request_id=?');
  const add=db.prepare(`INSERT INTO honey_story_steps(account,step,scene,server,at,ticket,request_id,pollen)
    VALUES(?,?,?,?,?,?,?,?)`);

  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','请等当前站台和房间同步，再翻开任务书。');
    // 小家原事务只有成功授粉才同时记录一笔 pollen、累计一次并给一瓶蜂蜜。
    // 不数房主果实、背包余量或会随好友关系变化的最近动态。
    const {yard,serverTime}=getYard(account,account);
    const {pollen,bee,honey:stock,pollenLeft}=yard.garden.self;
    const rows=records.all(account),step=rows.length;
    if((profile.honeyStory?.step??0)!==step||!Number.isSafeInteger(pollen)||pollen<0||
       rows.some((r,i)=>r.step!==i+1||r.pollen>pollen||i>0&&r.pollen<rows[i-1].pollen)||
       step===3&&rows[2].pollen-rows[1].pollen<goal)
      fail('RECORD','采蜜记录和任务书不符，请先核对。');
    const progress=step<2?0:Math.min(goal,pollen-rows[1].pollen);
    const today=dailyLimit-pollenLeft;
    const wearing=!!bee&&['bee','10112'].includes(String(profile.outfit?.hat));
    const ticket=stamp(['honey-story:1',account,sessionId,server,scene,visitOwner||'',visitTeamId??null,
      step,step===1?pollen:progress]);
    const honey={account,scene,server,step,ticket,day:yard.day,goal,progress,today,dailyLimit,
      stock,bee,wearing,ready:step===2&&progress===goal,done:step===3,history:rows.map(entry)};
    return {profile,honey,rows,pollen,serverTime};
  }
  function getHoneyStory(account,ctx){
    const {profile,honey}=inspect(account,ctx);
    return {profile,honey};
  }
  function honeyStoryAction(account,body,ctx){
    const {action,step,ticket,requestId}=parse(body);
    function run(lookupOnly){
      const {profile,honey,rows,pollen,serverTime}=inspect(account,ctx),{scene,server}=honey;
      const old=rows.find(r=>r.request_id===requestId);
      if(old){
        if(old.step!==step+1||route[old.step-1]!==action||old.ticket!==ticket)
          fail('CONFLICT','此回执对应另一笔操作，请重读任务书。');
        return {profile,honey,receipt:receipt(old),replayed:true};
      }
      if(lookupOnly)fail('RECORD','请重新核对原始回执。');
      if(honey.done||step!==honey.step||route[step]!==action)
        fail('ORDER','任务进度有变化，请重读任务书。');
      if(profile.visitOwner||profile.visitTeamId!=null||readOnly.has(scene)||step>0&&scene!=='square')
        fail('PLACE',step?'请到盒子广场找地瓜。':'请回公共场景接取任务。');
      if(ticket!==honey.ticket)fail('STALE','站台、登录或采蜜记录有变化，请重新核对。');
      if(action==='finish'&&!honey.ready)fail('GOAL','请在答应地瓜后帮好友授粉采满 100 瓶。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      // 与小家结算共用同一个写事务队列，答应前后的授粉不用按毫秒猜先后。
      profile.honeyStory={step:step+1};
      persist(profile);
      if(add.run(account,step+1,scene,server,serverTime,ticket,requestId,pollen).changes!==1)
        fail('RECORD','任务未记下，请稍后再试。');
      const next=inspect(account,ctx);
      return {profile:next.profile,honey:next.honey,receipt:receipt(next.rows[step]),replayed:false};
    }
    return known.get(account,requestId)?run(true):transaction(()=>run(false));
  }
  return {getHoneyStory,honeyStoryAction};
}
