import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {POSTAL_RULES} from './postal-catalog.mjs';
import {topic,titleText,wishText} from '../public/legacy/canvas/moodnote/dedication-words.mjs';

// 盒报 118 只给出三项和 1 月 10–16 日的活动期。本机常驻重温只有文字卡片。
// 只按当前游戏内好友关系投递，不进入推推广场、私聊、邮局或外部消息通道。
const fail=(code,message,status=409)=>{throw new ApiError(status,'DEDICATION_'+code,message);};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const boxSize=4,dayMs=86400000;
const midnight=t=>Math.floor((t+28800000)/dayMs)*dayMs-28800000;
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const person=s=>typeof s==='string'&&/^[1-9][0-9]{6}$/.test(s);
function parse(body){
  const bad=()=>fail('FORM','请核对话题、好友和这张卡片。',400);
  if(!body||typeof body!=='object'||Array.isArray(body))bad();
  const fields=(...allowed)=>{
    if(Object.keys(body).length!==allowed.length||allowed.some(k=>!Object.hasOwn(body,k)))bad();
  };
  const {action,requestId,card}=body;
  if(action==='list'){
    fields('action','box','page');
    if(!['inbox','outbox'].includes(body.box)||!Number.isSafeInteger(body.page)||body.page<1)bad();
    return body;
  }
  if(action==='open'){
    fields('action','card');if(!id(card))bad();
    return body;
  }
  if(!id(requestId))bad();
  if(action==='check'){fields('action','requestId');return body;}
  if(!['send','withdraw'].includes(action))bad();
  const {owner,scene,server,ticket,recipient}=body;
  fields('action','requestId','owner','scene','server','ticket','confirmed',
    ...(action==='send'?['recipient','title','wish']:['card']));
  if(!person(owner)||!Number.isInteger(server)||server<1||server>120||typeof scene!=='string'||
     !scene||typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket)||body.confirmed!==true)bad();
  if(action==='withdraw'){if(!id(card))bad();return body;}
  if(!person(recipient)||recipient===owner)bad();
  const title=titleText(body.title),wish=wishText(body.wish);
  if(!title||!wish)fail('TEXT','请写 1 至 18 字的歌名和 1 至 24 字的短祝福。请勿填写歌词、链接或联系方式。',400);
  return {...body,title,wish};
}
export function createDedications({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,moderation}){
  // Removing the accepted friendship (also done on block) erases the card.
  // A new acceptance, even in the same millisecond, cannot revive old text.
  db.exec(`
    CREATE TABLE IF NOT EXISTS tuitui_dedications(
      id TEXT PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,
      low TEXT NOT NULL,high TEXT NOT NULL,at INTEGER NOT NULL,title TEXT NOT NULL,wish TEXT NOT NULL,
      FOREIGN KEY(low,high) REFERENCES friendships(account_low,account_high) ON DELETE CASCADE,
      CHECK(low=min(sender,recipient) AND high=max(sender,recipient) AND low<high)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS dedications_from ON tuitui_dedications(sender,at);
    CREATE INDEX IF NOT EXISTS dedications_to ON tuitui_dedications(recipient,at);
    CREATE INDEX IF NOT EXISTS dedications_pair ON tuitui_dedications(low,high);
    CREATE TABLE IF NOT EXISTS tuitui_dedication_actions(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      digest TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('send','withdraw')),
      card TEXT NOT NULL,server INTEGER NOT NULL,scene TEXT NOT NULL,at INTEGER NOT NULL,
      PRIMARY KEY(account,request_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS dedication_frequency ON tuitui_dedication_actions(account,action,at);
  `);
  const peers=db.prepare(`SELECT u.account,json_extract(u.profile,'$.name') AS name
    FROM (SELECT account_high AS peer,created_at FROM friendships WHERE account_low=?
      UNION ALL SELECT account_low,created_at FROM friendships WHERE account_high=?) f
    JOIN users u ON u.account=f.peer
    WHERE NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.actor=? AND b.target=f.peer) OR (b.actor=f.peer AND b.target=?))
    ORDER BY f.created_at DESC,u.account`);
  const permitted=` FROM tuitui_dedications c JOIN friendships f ON f.account_low=c.low AND f.account_high=c.high
    WHERE NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.actor=c.low AND b.target=c.high)
      OR (b.actor=c.high AND b.target=c.low))`;
  const lists={};
  for(const [box,column,other]of [['inbox','recipient','sender'],['outbox','sender','recipient']]){
    const where=permitted+' AND c.'+column+'=?';
    lists[box]={
      total:db.prepare('SELECT count(*) n'+where),
      recent:db.prepare('SELECT c.id,c.at,c.'+other+' peer'+where+' ORDER BY c.at DESC,c.rowid DESC LIMIT 4 OFFSET ?')
    };
  }
  const detail=db.prepare('SELECT c.*'+permitted+' AND c.id=? AND (c.sender=? OR c.recipient=?)');
  const peerName=db.prepare("SELECT json_extract(profile,'$.name') AS name FROM users WHERE account=?");
  const insert=db.prepare('INSERT INTO tuitui_dedications VALUES(?,?,?,?,?,?,?,?)');
  const remove=db.prepare('DELETE FROM tuitui_dedications WHERE id=? AND sender=?');
  const counts=db.prepare(`SELECT count(*) n,min(at) oldest FROM tuitui_dedication_actions WHERE
    account=? AND action='send' AND at>=?`);
  const version=db.prepare('SELECT count(*) n FROM tuitui_dedication_actions WHERE account=?');
  const social=db.prepare('SELECT revision FROM social_versions WHERE account=?');
  const find=db.prepare('SELECT * FROM tuitui_dedication_actions WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO tuitui_dedication_actions VALUES(?,?,?,?,?,?,?,?)');
  function station(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!==p.scene||actor.server!==p.server||
       actor.account!==undefined&&actor.account!==account||actor.sessionId!==undefined&&actor.sessionId!==ctx.sessionId)
      fail('ROOM','请等自己的角色和站台连接好再打开点歌台。');
    return p;
  }
  function readList(account,box,requested){
    const {total,recent}=lists[box],count=total.get(account).n;
    const pages=Math.max(1,Math.ceil(count/boxSize)),page=Math.min(pages,requested);
    return {page,pages,total:count,rows:recent.all(account,(page-1)*boxSize)};
  }
  function view(p,ctx,at,b={}){
    const {account,server,scene}=p,start=midnight(at);
    const friends=peers.all(account,account,account,account);
    const revision=version.get(account).n,dayCount=counts.get(account,start).n;
    const ticket=digest([topic,account,scene,server,ctx.sessionId,revision,start,social.get(account)?.revision,friends]).slice(0,32);
    return {topic,account,scene,server,now:at,ticket,revision,friends,dayCount,
      inbox:readList(account,'inbox',b.box==='inbox'?b.page:1),
      outbox:readList(account,'outbox',b.box==='outbox'?b.page:1)};
  }
  function open({account,scene,server},card,at){
    const row=detail.get(card,account,account);
    const result={topic,account,scene,server,now:at,card:null};
    if(row){
      const sent=row.sender===account,peer=sent?row.recipient:row.sender;
      result.card={id:row.id,at:row.at,sent,peer,name:peerName.get(peer).name,title:row.title,wish:row.wish};
    }
    return {detail:result};
  }
  function receipt(r){
    if(!r)return null;
    const {account,scene,server,action,request_id:requestId,card,at}=r;
    return {topic,account,scene,server,action,requestId,card,at};
  }
  function getDedications(account,ctx){
    return transaction(()=>({dedications:view(station(account,ctx),ctx,now())}));
  }
  function dedicationAction(account,body,ctx){
    const b=parse(body);
    return transaction(()=>{
      const p=station(account,ctx),at=now(),{action,requestId}=b;
      if(action==='open')return open(p,b.card,at);
      if(action==='list')return {dedications:view(p,ctx,at,b)};
      const key=requestId.toLowerCase(),old=find.get(account,key);
      const reply=(record,replayed)=>({dedications:view(p,ctx,at),receipt:receipt(record),replayed});
      if(action==='check')return reply(old,true);
      if(b.owner!==account||b.scene!==p.scene||b.server!==p.server)
        fail('ROOM','站台或角色已变，请重新核对。');
      const hash=digest([action,account,p.server,p.scene,b.ticket,b.recipient,b.title,b.wish,b.card]);
      if(old){
        if(old.digest!==hash)fail('CONFLICT','这张回单属于另一次操作。');
        return reply(old,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const v=view(p,ctx,at);
      if(b.ticket!==v.ticket)fail('STALE','好友或寄件记录有变，请重新预览。');
      let card=b.card;
      if(action==='send'){
        moderation.assertCanSpeak(account,ctx.ip);
        const peer=b.recipient;
        if(!v.friends.some(f=>f.account===peer))fail('FRIEND','只能为未互相屏蔽的游戏好友点歌。',403);
        const minute=counts.get(account,at-POSTAL_RULES.minuteWindowMs+1);
        if(minute.n>=POSTAL_RULES.perMinute||v.dayCount>=POSTAL_RULES.perDay){
          const limit=minute.n>=POSTAL_RULES.perMinute?minute.oldest+POSTAL_RULES.minuteWindowMs:midnight(at)+dayMs;
          const e=new ApiError(429,'DEDICATION_RATE','每分钟最多寄五张，每天最多一百张，请稍后再试。');
          e.retryAfter=Math.max(1,Math.ceil((limit-at)/1000));throw e;
        }
        card=randomUUID();
        const [low,high]=[account,peer].sort();
        if(insert.run(card,account,peer,low,high,at,b.title,b.wish).changes!==1)
          fail('RECORD','卡片没能保存，请重试。');
        moderation.enqueueModeration({account,ip:ctx.ip,channel:'privateChat',eventId:'dedication:'+card,
          text:b.title+'\n'+b.wish,context:{field:'dedication',id:card,peer}});
      }else{
        if(detail.get(card,account,account)?.sender!==account||remove.run(card,account).changes!==1)
          fail('GONE','卡片已经收起或不属于你。');
      }
      if(record.run(account,key,hash,action,card,p.server,p.scene,at).changes!==1)
        fail('RECORD','没有留下操作回单，请重新核对。');
      return reply(find.get(account,key),false);
    });
  }
  return {getDedications,dedicationAction};
}
