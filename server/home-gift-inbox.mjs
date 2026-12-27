// 2012 年 5 月 2 日院子与格子屋攻略。沿用送达即入库，阅读只确认来件。
// 每件来礼关联一张回赠单是本机防重规则，原有单独赠送流程继续可用。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {giftAddress} from './home-checkout.mjs';
import {LIFE_RULES} from './life-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const idOk=id=>typeof id==='string'&&id.length>0&&id.length<=80;
const fields=['action','requestId','replyTo','recipient','itemId','quantity','message','confirmed','scene','server'];
const rooms=['home','homeEarly',...LIFE_RULES.homeRooms];
function parse(account,body){
  if(!body||Array.isArray(body)||body.action!=='returnGift'||body.confirmed!==true||
     Object.keys(body).some(k=>!fields.includes(k))||!idOk(body.replyTo)||
     typeof body.requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.requestId)||
     !Number.isSafeInteger(body.server)||!rooms.includes(body.scene)||!Number.isSafeInteger(body.quantity)||
     typeof body.itemId!=='string'||Object.hasOwn(body,'message')&&typeof body.message!=='string')
    fail(400,'GIFT_RETURN_FORM','请核对来礼、收件人、家具及数量后再确认回赠。');
  const {replyTo,itemId,quantity,scene,server,requestId}=body;
  const {recipient,message}=giftAddress(account,body);
  const intent=createHash('sha256').update(JSON.stringify([replyTo,recipient,itemId,quantity,message,scene,server])).digest('hex');
  return {requestId,replyTo,intent,delivery:{recipient,itemId,quantity,message}};
}

export function createHomeGiftInbox({db,transaction,now,requireProfile,getLiveActor,resolveVisit,
  isDeploymentDraining,readHome,homeView,giftView,transfer}){
  db.exec(`CREATE INDEX IF NOT EXISTS home_gifts_unread ON home_gifts(recipient) WHERE read_at IS NULL;
    CREATE TABLE IF NOT EXISTS home_gift_returns(
      account TEXT NOT NULL REFERENCES users(account),
      request_id TEXT NOT NULL,request_hash TEXT NOT NULL,
      source_id TEXT NOT NULL UNIQUE REFERENCES home_gifts(id),
      gift_id TEXT NOT NULL UNIQUE REFERENCES home_gifts(id),returned_at INTEGER NOT NULL,
      PRIMARY KEY(account,request_id),CHECK(source_id<>gift_id)
    ) STRICT;`);
  const stats=db.prepare(`SELECT
    (SELECT count(*) FROM home_gifts WHERE recipient=?) AS total,
    (SELECT count(*) FROM home_gifts WHERE recipient=? AND read_at IS NULL) AS unread,
    (SELECT id FROM home_gifts WHERE recipient=? ORDER BY created_at DESC,rowid DESC LIMIT 1) AS latest`);
  const summary=account=>({account,...stats.get(account,account,account),serverTime:now()});
  const query=`SELECT g.*,r.returned_at FROM home_gifts g
    LEFT JOIN home_gift_returns r ON r.source_id=g.id AND r.account=g.recipient WHERE g.recipient=?`;
  const order=' ORDER BY g.created_at DESC,g.rowid DESC LIMIT 101';
  const first=db.prepare(query+order);
  const older=db.prepare(query+' AND (g.created_at,g.rowid)<(?,?)'+order);
  const cursor=db.prepare('SELECT created_at,rowid FROM home_gifts WHERE recipient=? AND id=?');
  const received=db.prepare(query+' AND g.id=?');
  const mark=db.prepare('UPDATE home_gifts SET read_at=? WHERE recipient=? AND id=? AND read_at IS NULL');
  const prior=db.prepare(`SELECT r.request_hash,g.* FROM home_gift_returns r
    JOIN home_gifts g ON g.id=r.gift_id AND g.sender=r.account WHERE r.account=? AND r.request_id=?`);
  const link=db.prepare('INSERT INTO home_gift_returns(account,request_id,request_hash,source_id,gift_id,returned_at) VALUES(?,?,?,?,?,?)');
  // 好友表在小家模块之后初始化。名单只用于显示允许回赠的按钮，提交时再走正式好友校验。
  let peers;
  function display(account,rows){
    let allowed;
    if(resolveVisit&&rows.some(r=>r.read_at!==null&&r.returned_at===null)){
      peers??=db.prepare(`WITH contacts(peer) AS (
        SELECT account_low FROM friendships WHERE account_high=?
        UNION ALL SELECT account_high FROM friendships WHERE account_low=?
      ) SELECT peer FROM contacts WHERE NOT EXISTS(
        SELECT 1 FROM social_blocks WHERE actor=? AND target=peer OR target=? AND actor=peer
      )`);
      allowed=new Set(peers.all(account,account,account,account).map(r=>r.peer));
    }
    return rows.map(r=>({...giftView(r),returnedAt:r.returned_at,
      canReturn:r.read_at!==null&&r.returned_at===null&&!!allowed?.has(r.sender)}));
  }
  function homeInbox(account,{summary:countsOnly=false,before=null}={}){
    requireProfile(account);
    if(countsOnly)return summary(account);
    return transaction(()=>{
      let rows;
      if(before===null)rows=first.all(account);
      else{
        const anchor=idOk(before)&&cursor.get(account,before);
        if(!anchor)fail(400,'GIFT_CURSOR','请从本人的礼物箱重新翻页。');
        rows=older.all(account,anchor.created_at,anchor.rowid);
      }
      // 同一毫秒也按入库先后顺序翻页。新礼物不会挤掉下一页的第一条。
      const next=rows.length>100?rows[99].id:null;
      return {...summary(account),next,gifts:display(account,rows.slice(0,100))};
    });
  }
  function readHomeGift(account,id){
    if(!idOk(id))fail(400,'INVALID_GIFT','请选择有效的礼物');
    return transaction(()=>{
      requireProfile(account);
      const row=received.get(account,id);
      if(!row)fail(404,'GIFT_NOT_FOUND','礼物不存在');
      if(row.read_at===null&&mark.run(now(),account,id).changes!==1)
        fail(409,'GIFT_READ_CHANGED','没有确认这份来礼，请重新读取。');
      return {...summary(account),gift:display(account,[received.get(account,id)])[0]};
    });
  }
  function returnHomeGift(account,body,context){
    const {requestId,replyTo,intent,delivery}=parse(account,body);
    return transaction(()=>{
      const profile=requireProfile(account),{scene,server,visitOwner}=profile;
      const actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
      if(!actor||scene!==body.scene||server!==body.server||actor.scene!==scene||actor.server!==server||
        (visitOwner||account)!==account||(actor.owner||'')!==(visitOwner||'')||actor.teamId!=null||profile.visitTeamId!=null)
        fail(409,'GIFT_RETURN_ROOM','请回到自己原来的院子或格子屋，等站台连好再确认。');
      const old=prior.get(account,requestId);
      if(old){
        if(old.request_hash!==intent)fail(409,'GIFT_RETURN_CONFLICT','请按原先确认的回赠单核对。');
        const serverTime=now();
        // 重查只返回本人当前仓库和当时寄出的礼物。寄语以审核后的现存文本为准。
        return {profile,home:homeView(profile,readHome(account),serverTime),serverTime,
          gift:{...giftView(old),readAt:null},requestId,replyTo,replayed:true,message:'已核对原回赠单，没有再次送出。'};
      }
      if(isDeploymentDraining?.())fail(503,'GIFT_RETURN_PAUSE','正在更新，请稍后再确认回赠。');
      const source=received.get(account,replyTo);
      if(!source)fail(404,'GIFT_NOT_FOUND','礼物不存在');
      if(source.sender!==delivery.recipient)fail(409,'GIFT_RETURN_RECIPIENT','请核对原来的送礼人。');
      if(source.read_at===null)fail(409,'GIFT_RETURN_READ','请先点「我收到了」，再选择要回赠的家具。');
      if(source.returned_at!==null)fail(409,'GIFT_RETURN_DONE','这份来礼已经回赠过了。');
      if(!resolveVisit)fail(403,'VISIT_FORBIDDEN','请先和对方成为好友。');
      resolveVisit(account,delivery.recipient,'home');
      const result=transfer(account,delivery);
      // 两边的库存都落库后再关联来信。只写入其中一边时，连同寄出的新礼物一起撤回。
      for(const p of [result.profile,result.recipientProfile]){
        if(JSON.stringify(requireProfile(p.account).inventory.furniture)!==JSON.stringify(p.inventory.furniture))
          fail(409,'GIFT_CHANGED','赠送库存没有保存，请重新核对。');
      }
      if(link.run(account,requestId,intent,replyTo,result.gift.id,result.serverTime).changes!==1)
        fail(409,'GIFT_RETURN_CONFLICT','回赠没有保存，请重新核对。');
      return {...result,requestId,replyTo,replayed:false};
    });
  }
  return {homeInbox,readHomeGift,returnHomeGift};
}
