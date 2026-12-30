import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 17173, 2010-11-26: three people in gratitude week and ten minutes from
// 16:00 on November 27. The annual replay and postcard link are local.
const itemId='10067',name='感恩帽',zone=8*3600000;
const fail=(code,tip,status=409)=>{throw new ApiError(status,'THANKS_RELAY_'+code,tip);};
const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const claim=['action','owner','requestId','server','ticket','year','confirmed'];
const check=['action','owner','requestId'];
function validate(account,b){
  if(!b||typeof b!=='object'||Array.isArray(b)||!['claim','check'].includes(b.action)||!uuid(b.requestId))
    fail('FORM','请重新打开感恩接力。',400);
  const keys=b.action==='claim'?claim:check;
  if(keys.length!==Object.keys(b).length||!keys.every(k=>Object.hasOwn(b,k))||
    b.action==='claim'&&(b.confirmed!==true||typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
      !Number.isSafeInteger(b.year)||!Number.isSafeInteger(b.server)))fail('FORM','请核对感恩帽领取单。',400);
  if(b.owner!==account)fail('OWNER','请用自己的接力卡。');
}

function schedule(at){
  const year=new Date(at+zone).getUTCFullYear();
  const from=Date.UTC(year,10,22)-zone,until=Date.UTC(year,10,29)-zone;
  const opens=Date.UTC(year,10,27,16)-zone,closes=opens+600000;
  return {year,from,until,opens,closes};
}

export function createPostalRelay({db,transaction,now,requireProfile,persist,getLiveActor,reserved,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS postal_relay_hats(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, ticket TEXT NOT NULL, year INTEGER NOT NULL,
    server INTEGER NOT NULL, claimed_at INTEGER NOT NULL, receipt_id TEXT NOT NULL UNIQUE
  ) STRICT`);
  const find=db.prepare(`SELECT request_id AS requestId,ticket,year,server,claimed_at AS claimedAt,receipt_id AS id
    FROM postal_relay_hats WHERE account=?`);
  const insert=db.prepare('INSERT INTO postal_relay_hats VALUES(?,?,?,?,?,?,?)');
  // Count successful, non-retracted postcards only. Never load text or names into the activity.
  const progress=db.prepare(`SELECT count(*) AS n FROM (
    SELECT DISTINCT r.recipient FROM postal_send_receipts r
    JOIN postal_greetings g ON g.letter_id=r.letter_id
    JOIN postal_letters l ON l.id=r.letter_id AND l.sender=r.sender AND l.recipient=r.recipient
      AND l.request_id=r.request_id AND l.created_at=r.created_at AND l.content_hash=r.content_hash
    WHERE r.sender=? AND r.created_at>=? AND r.created_at<? AND r.created_at<=?
      AND l.text<>'[内容已撤回]' LIMIT 3)`);
  function here(account,ctx){
    const p=requireProfile(account),sessionId=ctx?.sessionId;
    const a=sessionId&&getLiveActor(account,{sessionId});
    if(!a||p.scene!=='mail'||a.scene!==p.scene||a.server!==p.server||p.visitOwner||a.owner||
       p.visitTeamId!=null||a.teamId!=null||a.account!=null&&a.account!==account||
       a.sessionId!=null&&a.sessionId!==sessionId)fail('ROOM','请回到邮局并等待场景同步。');
    return p;
  }
  const receiptOf=old=>old&&({id:old.id,itemId,name,year:old.year,server:old.server,claimedAt:old.claimedAt,requestId:old.requestId});
  function summary(p,ctx,at,old){
    const {account,server}=p,window=schedule(at);
    const count=progress.get(account,window.from,window.until,at).n;
    const held=p.inventory.caps.some(row=>Array.isArray(row)&&String(row[0])===itemId);
    const listed=!!reserved(account,itemId),room=p.inventory.caps.length<10000;
    const open=at>=window.opens&&at<window.closes;
    const ready=!old&&!held&&!listed&&room&&open&&count===3;
    const ticket=ready?createHash('sha256').update(JSON.stringify(
      ['post-relay-1',account,ctx.sessionId,server,window.year,itemId])).digest('hex').slice(0,32):null;
    return {serverTime:at,relay:{account,server,...window,count,held,listed,room,ready,ticket,receipt:receiptOf(old)??null}};
  }
  function getPostalRelay(account,ctx){
    return transaction(()=>summary(here(account,ctx),ctx,now(),find.get(account)));
  }
  function postalRelayAction(account,b,ctx){
    validate(account,b);
    return transaction(()=>{
      const p=here(account,ctx),at=now(),old=find.get(account);
      if(old&&b.requestId===old.requestId){
        if(b.action==='claim'&&(b.ticket!==old.ticket||b.year!==old.year||b.server!==old.server))
          fail('CONFLICT','领取单发生变化，请查原单。');
        return {...summary(p,ctx,at,old),profile:p,replayed:true};
      }
      if(b.action==='check')fail('MISSING','没有查到这张领取单，请重读接力进度。');
      if(old)fail('OWNED','已经领过感恩帽了。');
      if(isDeploymentDraining())fail('PAUSED','邮局正在更新，请稍后再试。',503);
      const {relay:v}=summary(p,ctx,at,old);
      if(at<v.opens||at>=v.closes)fail('TIME','请在北京时间 11 月 27 日 16:00 至 16:10 前领取。');
      if(v.count!==3)fail('SHORT','请在感恩周给三位不同的好友寄出感恩卡。');
      if(v.held||v.listed)fail('OWNED','已有感恩帽，不再发一顶。');
      if(!v.room)fail('FULL','请给感恩帽留一个背包位置。');
      if(!v.ready||b.server!==p.server||b.year!==v.year||b.ticket!==v.ticket)
        fail('STALE','站台或领取单有变化，请重新查看。');
      const second=here(account,ctx),commitAt=now();
      if(second.server!==p.server||commitAt<at||commitAt>=v.closes)fail('STALE','请重新核对领取时间和站台。');
      insert.run(account,b.requestId,b.ticket,b.year,b.server,commitAt,randomUUID());
      p.inventory.caps.push([itemId,name,0,'Infinity','thanks-relay']);
      persist(p);
      return {...summary(p,ctx,commitAt,find.get(account)),profile:p,replayed:false};
    });
  }
  return {getPostalRelay,postalRelayAction};
}
