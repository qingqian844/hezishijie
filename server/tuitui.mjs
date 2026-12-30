import {ApiError} from './auth.mjs';

// 7k7k 570593 (dream topic) and 570454 (cropped profile picture).
// Both stay private and separate from mood bread and public medals.
const names={dream:'重温旧梦',face:'有头有脸',dragon:'龙舟竞渡'};
function fail(code,message,status=409){throw new ApiError(status,'TUITUI_'+code,message);}
function dreamText(text){
  if(typeof text!=='string'||text.length>80||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(text))
    fail('TEXT','请用一行普通文字写下梦境。',400);
  const clean=text.trim().normalize('NFC');
  if(!/[^\s\p{M}]/u.test(clean)||Array.from(clean).length>40)
    fail('TEXT','请写下 1 到 40 个字。',400);
  if(/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(clean.normalize('NFKC')))
    fail('TEXT','别写联系方式或链接哦。',400);
  return clean;
}

// RGB, exactly 60 by 60. There is no file path, image container, URL,
// EXIF or original file in the request. Draw only as a fixed pixel grid.
function portrait(value){
  if(typeof value!=='string'||value.length!==14400||/[^a-zA-Z0-9+/]/.test(value))
    fail('PIXELS','请重新裁剪推推头像。',400);
  return value;
}

function parse(data){
  const fields=['action','badge','server','owner','version','confirmed','requestId'];
  if(data?.action==='post')fields.push('text');
  if(data?.action==='photo')fields.push('pixels');
  if(!data||Array.isArray(data)||typeof data!=='object'||!['post','photo','forget','read'].includes(data.action)||
      data.action==='post'&&data.badge!=='dream'||data.action==='photo'&&data.badge!=='face'||
      typeof data.badge!=='string'||!Object.hasOwn(names,data.badge)||data.confirmed!==true||
      data.badge==='dragon'&&data.action!=='read'||
      !Number.isSafeInteger(data.version)||data.version<0||!Number.isSafeInteger(data.server)||data.server<1||
      typeof data.owner!=='string'||typeof data.requestId!=='string'||!/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(data.requestId)||
      Object.keys(data).length!==fields.length||fields.some(k=>!Object.hasOwn(data,k)))
    fail('FORM','请重新核对这枚推推勋章。',400);
  return data.action==='post'?dreamText(data.text):data.action==='photo'?portrait(data.pixels):null;
}

export function createTuitui({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,inUse}){
  db.exec('CREATE TABLE IF NOT EXISTS tuitui_badges('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,badge TEXT NOT NULL,'+
    'version INTEGER NOT NULL CHECK(version>=1),earned_at INTEGER NOT NULL,read_at INTEGER,'+
    'post_id TEXT,message TEXT,CHECK((post_id IS NULL)=(message IS NULL)),PRIMARY KEY(account,badge)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS tuitui_actions(account TEXT NOT NULL,request_id TEXT NOT NULL,badge TEXT NOT NULL,'+
    'receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id),'+
    'FOREIGN KEY(account,badge) REFERENCES tuitui_badges(account,badge) ON DELETE CASCADE) STRICT;');
  const mine=db.prepare('SELECT * FROM tuitui_badges WHERE account=? AND badge=?');
  const old=db.prepare('SELECT receipt FROM tuitui_actions WHERE account=? AND request_id=?');
  const first=db.prepare('INSERT INTO tuitui_badges VALUES(?,?,1,?,NULL,?,?)');
  const write=db.prepare('UPDATE tuitui_badges SET version=version+1,post_id=?,message=? WHERE account=? AND badge=?');
  const mark=db.prepare('UPDATE tuitui_badges SET version=version+1,read_at=? WHERE account=? AND badge=?');
  const record=db.prepare('INSERT INTO tuitui_actions VALUES(?,?,?,?)');

  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.server!==p.server||live.scene!==p.scene)
      fail('STATION','请等人物站稳，再打开推推勋章。');
    return p;
  }
  function view({account,server}){
    function card(badge){
      const row=mine.get(account,badge);
      return {badge,name:names[badge],version:row?.version??0,earnedAt:row?.earned_at??null,readAt:row?.read_at??null,
        ...(row?.message&&(badge==='face'?{pixels:portrait(row.message)}:{text:row.message}))};
    }
    // Older clients expect exactly two private badges. The topic medal
    // uses the same notification ledger and never stores the published post.
    const template=inUse?.(account);
    return {account,server,...(template&&{template}),badges:[card('dream'),card('face')],dragonBadge:card('dragon')};
  }
  function getTuitui(account,ctx){
    return {tuitui:view(current(account,ctx))};
  }
  function tuituiAction(account,body,ctx){
    const message=parse(body);
    const {badge,version,server,action}=body,requestId=body.requestId.toLowerCase();
    return transaction(()=>{
      const p=current(account,ctx);
      if(body.owner!==account||p.server!==server)fail('STATION','请核对当前账号和站台。');
      const entry=mine.get(account,badge),prior=old.get(account,requestId);
      const reply=(receipt,replayed)=>({tuitui:view(p),receipt,replayed});
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(receipt.action!==action||receipt.badge!==badge||receipt.server!==server||receipt.version!==version+1||
            message!==null&&(entry?.post_id!==requestId||entry.message!==message))
          fail('REUSED','这张收据已使用或原文已清除，请重新查看。');
        return reply(receipt,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      if(version!==(entry?.version??0))fail('CHANGED','勋章记录有变化，请重新查看。');
      const at=now();
      if(action==='read'){
        if(!entry||entry.read_at!==null)fail('READ','没有待确认的通知。');
        mark.run(at,account,badge);
      }else if(action==='forget'){
        if(!entry?.message)fail('EMPTY',badge==='face'?'当前没有个人头像。':'没有可以清除的梦境。');
        write.run(null,null,account,badge);
      }else{
        if(action==='post'&&entry?.message)fail('EXISTS','已经写过啦，清除后可以重新写。');
        if(entry)write.run(requestId,message,account,badge);
        else first.run(account,badge,at,requestId,message);
      }
      // Clearing or replacing private content invalidates its initial submission.
      // The ledger holds neither the pixels nor the text.
      const receipt={requestId,action,badge,version:version+1,server,at,awarded:!entry};
      record.run(account,requestId,badge,JSON.stringify(receipt));
      return reply(receipt,false);
    });
  }
  return {getTuitui,tuituiAction};
}
