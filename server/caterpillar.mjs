// 《爱美的毛毛虫》两章。跳跃花（12828）、五片树叶（12829）和梳妆镜只记在手记中。
// 本机仅开放有确价的 50 盒币买镜分支，不猜矿石数量、等待时长或玩家奖品。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const route=[
  ['announce','ballRoom'],['meet','4'],['panda','treeHouse'],['flower','mouth'],['giveFlower','treeHouse'],
  ['nest','treeHouse'],['kela','5'],...Array(5).fill(['leaf','ranch']),['giveLeaves','treeHouse'],
  ['visit','5'],['buy','mall'],['mirror','5']
];
const fail=(kind,message,status=409)=>{throw new ApiError(status,'CATERPILLAR_'+kind,message);};
const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const fields=['action','step','ticket','requestId','confirmed'];
function parse(body){
  const buy=body?.action==='buy',keys=buy?[...fields,'currency','price','balance']:fields;
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==keys.length||
     !keys.every(k=>Object.hasOwn(body,k))||!route.some(([action])=>action===body.action)||
     !Number.isSafeInteger(body.step)||body.step<0||body.step>route.length||body.confirmed!==true||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     typeof body.requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(body.requestId)||
     buy&&(body.currency!=='coins'||body.price!==50||!Number.isSafeInteger(body.balance)||body.balance<0))
    fail('FIELDS','请从手记核对当前线索和价格后确认。',400);
  return body;
}
function entry(row){
  return {action:route[row.step-1][0],scene:row.scene,server:row.server,at:row.at};
}
const cost=row=>row?.step===15?{currency:'coins',price:50,before:row.balance,after:row.balance-50}:null;
function receipt(row){
  return {...entry(row),step:row.step,ticket:row.ticket,requestId:row.request_id,cost:cost(row)};
}

export function createCaterpillar({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS caterpillar_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 16),
    scene TEXT NOT NULL,server INTEGER NOT NULL,at INTEGER NOT NULL,
    ticket TEXT NOT NULL,request_id TEXT NOT NULL,visit TEXT,balance INTEGER,
    CHECK((step BETWEEN 8 AND 12)=(visit IS NOT NULL)),
    CHECK((step=15 AND balance IS NOT NULL AND balance>=50) OR (step<>15 AND balance IS NULL)),
    PRIMARY KEY(account,step),UNIQUE(account,request_id),UNIQUE(account,visit)
  ) STRICT;`);
  const records=db.prepare('SELECT * FROM caterpillar_steps WHERE account=? ORDER BY step');
  const known=db.prepare('SELECT 1 FROM caterpillar_steps WHERE account=? AND request_id=?');
  const add=db.prepare(`INSERT INTO caterpillar_steps(account,step,scene,server,at,ticket,request_id,visit,balance)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  function inspect(account,ctx){
    const profile=requireProfile(account),{scene,server,visitOwner,visitTeamId}=profile;
    const sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId,ranch:true});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||
       (live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','当前房间尚未同步，请连好后重读手记。');
    const rows=records.all(account),step=rows.length;
    if((profile.caterpillar?.step??0)!==step||rows.some((r,i)=>r.step!==i+1||r.scene!==route[i][1]))
      fail('RECORD','手记与任务进度不符，请先核对记录。');
    const action=route[step]?.[0];
    const visit=action==='leaf'&&scene==='ranch'&&!visitOwner&&visitTeamId==null&&live.ranchVisit
      ?stamp(['leaf:1',account,live.ranchVisit]):null;
    const leafReady=!!visit&&!rows.some(r=>r.visit===visit);
    const ticket=stamp(['caterpillar:1',account,sessionId,server,scene,visitOwner||'',visitTeamId??null,
      step,visit,...(action==='buy'?[profile.revision,profile.coins]:[])]);
    const story={account,scene,server,ticket,step,done:step===route.length,flower:step===4,
      leaves:step>=8&&step<=12?step-7:0,leafReady,mirror:step===15,history:rows.map(entry),cost:cost(rows[14])};
    return {profile,story,rows,visit};
  }
  function getCaterpillar(account,ctx){
    const {profile,story}=inspect(account,ctx);
    return {profile,story};
  }
  function caterpillarAction(account,body,ctx){
    const {action,step,ticket,requestId}=parse(body);
    function run(lookupOnly){
      const {profile,story,rows,visit}=inspect(account,ctx),{scene,server}=story;
      const old=rows.find(r=>r.request_id===requestId);
      // 同一账号可换站、换场或重登录后核对原单，始终返回当前手记与当前余额。
      if(old){
        if(old.step!==step+1||entry(old).action!==action||old.ticket!==ticket||old.balance!==(body.balance??null))
          fail('CONFLICT','这张回执对应另一笔操作，请重读手记。');
        return {profile,story,receipt:receipt(old),replayed:true};
      }
      if(lookupOnly)fail('RECORD','请重新核对原始回执。');
      if(story.done||step!==story.step||route[step][0]!==action)
        fail('ORDER','线索有变化，请从手记的下一步继续。');
      if(profile.visitOwner||profile.visitTeamId!=null||scene!==route[step][1])
        fail('PLACE','请到手记标出的地点继续。');
      if(ticket!==story.ticket)fail('STALE','站台、进场记录或余额有变化，请重新核对。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(action==='announce'&&(!['shark','10033'].includes(String(profile.outfit?.hat))||
        !profile.inventory.caps.some(row=>['shark','10033'].includes(String(row?.[0])))))
        fail('HAT','请先戴好鲨鱼帽，再去歌舞城找咪咪。');
      if(action==='leaf'&&!story.leafReady)fail('ENTRY','每次只能采一片，请从妞妞小庄重新进入牧场。');
      const before=profile.coins,buy=action==='buy';
      if(buy){
        if(body.balance!==before)fail('STALE','盒币有变化，请重新核对买镜价格。');
        if(before<50)fail('COINS','买镜需要 50 盒币，请先备好盒币。');
        profile.coins-=50;
      }
      profile.caterpillar={step:step+1};
      persist(profile);
      if(add.run(account,step+1,scene,server,now(),ticket,requestId,visit,buy?before:null).changes!==1)
        fail('RECORD','手记未写入，请重试。');
      const next=inspect(account,ctx);
      if(next.story.step!==step+1||next.profile.coins!==before-(buy?50:0))
        fail('RECORD','请重新核对手记与余额。');
      return {profile:next.profile,story:next.story,receipt:receipt(next.rows[step]),replayed:false};
    }
    // 已成交的只查账。新请求入事务后再核一次，处理同一单并发到达。
    return known.get(account,requestId)?run(true):transaction(()=>run(false));
  }
  return {getCaterpillar,caterpillarAction};
}
