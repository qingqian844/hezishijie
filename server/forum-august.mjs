// 论坛 397840 的一题重温。沿用五季的北京时间周次，不写推推投票或七月四问。
// 史料只确认当届公布过获奖消息，本机无发奖流程。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {sportsClock,SPORTS_WEEK} from './sports-season.mjs';

const topic=397840;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'AUGUST_FORUM_'+code,msg);};
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const fields=['action','topic','owner','scene','server','week','gold'];
function check(body){
  const bad=()=>fail('FORM','请核对八月论坛竞猜的期次和金牌数。',400);
  if(!body||typeof body!=='object'||Array.isArray(body)||!whole(body.week))bad();
  const exact=keys=>Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k));
  if(body.action==='read'&&exact(['action','week']))return;
  const {action,owner,server,scene,gold,ticket,requestId}=body;
  if(body.topic!==topic||typeof owner!=='string'||!owner||!whole(server)||!server||
    typeof scene!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(scene)||!whole(gold)||gold>302)bad();
  if(action==='preview'&&exact(fields))return;
  if(action!=='guess'||!exact([...fields,'ticket','requestId','confirmed'])||body.confirmed!==true||
    typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||typeof requestId!=='string'||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(requestId))bad();
}

export function createAugustForum({db,now,transaction,context,isDeploymentDraining}){
  // 一行同时是锁定的预测和原始凭证，不另建草稿、兑奖或封榜任务。
  db.exec(`CREATE TABLE IF NOT EXISTS forum_august_guesses(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,serial TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,week),UNIQUE(account,serial)
  ) STRICT;`);
  const history=db.prepare(`SELECT week,CASE WHEN week=? THEN receipt END AS mine
    FROM forum_august_guesses WHERE account=? AND week<=? ORDER BY week DESC`);
  const saved=db.prepare('SELECT receipt FROM forum_august_guesses WHERE account=? AND serial=?');
  const insert=db.prepare('INSERT INTO forum_august_guesses(account,week,serial,receipt) VALUES(?,?,?,?)');

  function actor(account,ctx){
    let p;
    try{p=context(account,ctx).profile;}
    catch(error){
      if(error.code==='SPORTS_ROOM')fail('ROOM','等本人和站台、场景同步后再看竞猜。');
      throw error;
    }
    if(p.visitTeamId!=null||p.visitOwner&&p.visitOwner!==account)fail('VISIT','请先结束拜访再看竞猜。');
    return p;
  }
  function view(p,time,selected){
    const {account,scene,server}=p,current=sportsClock(time).week,week=selected??current;
    const rows=history.all(week,account,current),own=rows.find(row=>row.week===week);
    if(week!==current&&week!==current-SPORTS_WEEK&&!own)fail('WEEK','只能看本周、上周和本人参加过的往期。');
    return {topic,account,scene,server,now:time,current,week,ends:week+SPORTS_WEEK,
      history:rows.filter(row=>row.week<current).map(row=>row.week),
      mine:own?JSON.parse(own.mine):null,answer:week<current?38:null};
  }
  function preview(p,ctx,b,at){
    if(p.account!==b.owner||p.scene!==b.scene||p.server!==b.server)fail('ROOM','站台或场景已变化，请重读。');
    if(b.week!==sportsClock(at).week)fail('WEEK','本期已经封榜，请重新查看。');
    const august=view(p,at,b.week);
    if(august.mine)fail('LOCKED','本周已确认过预测，不能重复提交或改猜。');
    const ticket=createHash('sha256').update(JSON.stringify(['forum-397840',p.account,ctx.sessionId,
      p.server,p.scene,p.visitOwner||'',b.week,b.gold])).digest('hex').slice(0,32);
    return {august,preview:{gold:b.gold,ticket}};
  }
  function getAugustForum(account,ctx){
    return {august:view(actor(account,ctx),now())};
  }
  function augustForumAction(account,b,ctx){
    check(b);
    // 浏览或预览只读，不持写锁，也不生成待提交记录。
    if(b.action==='read')return {august:view(actor(account,ctx),now(),b.week)};
    if(b.action==='preview')return preview(actor(account,ctx),ctx,b,now());
    if(b.owner!==account)fail('ROOM','请使用本人当时确认的竞猜。');
    const serial=b.requestId.replaceAll('-','');
    function replay(row){
      const p=actor(account,ctx),receipt=JSON.parse(row.receipt);
      if([...fields,'ticket','requestId'].some(key=>receipt[key]!==b[key]))
        fail('CONFLICT','这张回执属于另一笔竞猜，请核对原单。');
      return {august:view(p,now(),receipt.week),receipt,replayed:true};
    }
    // 已确认的原单只读。新单拿到写锁再查一次，避免两次确认恰好同时到达。
    const old=saved.get(account,serial);
    if(old)return replay(old);
    return transaction(()=>{
      const other=saved.get(account,serial);
      if(other)return replay(other);
      const p=actor(account,ctx),at=now();
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再确认。',503);
      if(preview(p,ctx,b,at).preview.ticket!==b.ticket)fail('STALE','预测数字或会话有变化，请重新预览。');
      const {action,owner,scene,server,week,gold,ticket,requestId}=b;
      const receipt={action,topic,owner,scene,server,week,gold,ticket,requestId,at,id:randomUUID()};
      insert.run(account,week,serial,JSON.stringify(receipt));
      return {august:view(p,at,week),receipt,replayed:false};
    });
  }
  return {getAugustForum,augustForumAction};
}
