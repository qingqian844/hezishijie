import {givePearlItem,pearlIngredients,pearlItem,spendPearlItem} from './pearl-store.mjs';
import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {POSTAL_VERSION,POSTAL_RULES,POSTAL_TASK_POLICY,postalContentHash} from './postal-catalog.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const fields=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'POSTAL_FIELDS','邮局请求包含不允许的字段');};
const id=value=>{if(typeof value!=='string'||!/^postal-letter:[a-f0-9-]{36}$/.test(value))fail(404,'POSTAL_LETTER','没有找到这封信');return value;};
function textValue(value){
  if(typeof value!=='string'||value.length>4096)fail(400,'POSTAL_TEXT','信件内容须为1至500个字');
  const text=value.replace(/\r\n?/g,'\n').trim(),points=Array.from(text);
  if(!points.length||points.length>POSTAL_RULES.maxTextLength||/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(text)||points.some(point=>point.length===1&&point.charCodeAt(0)>=0xd800&&point.charCodeAt(0)<=0xdfff))fail(400,'POSTAL_TEXT','信件内容须为1至500个字，请勿输入控制字符');
  return text;
}
function requestId(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(value))fail(400,'POSTAL_REQUEST_ID','寄信请求标识无效');return value;}
const identity=profile=>({account:profile.account,name:profile.name});
const ownerKey=profile=>String(profile.visitOwner||profile.account||'');

export function createPostalStore({db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks,getLiveActor,uuid=randomUUID}={}){
  if(!db||![one,run,transaction,now,requireProfile,persist,missionHooks?.mailSent,uuid].every(fn=>typeof fn==='function'&&fn.constructor.name!=='AsyncFunction'))throw new TypeError('Postal storage requires synchronous trusted callbacks');
  db.exec(`CREATE TABLE IF NOT EXISTS postal_letters(
    id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,recipient_name TEXT NOT NULL,text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 500),
    content_version TEXT NOT NULL,content_hash TEXT NOT NULL CHECK(length(content_hash)=64),request_id TEXT NOT NULL,
    created_at INTEGER NOT NULL CHECK(created_at>=0),read_at INTEGER CHECK(read_at IS NULL OR read_at>=created_at),UNIQUE(sender,request_id),CHECK(sender<>recipient)) STRICT;
    CREATE INDEX IF NOT EXISTS postal_sender ON postal_letters(sender,created_at,id);
    CREATE INDEX IF NOT EXISTS postal_recipient ON postal_letters(recipient,read_at,created_at,id);
    CREATE TABLE IF NOT EXISTS postal_send_receipts(
    sender TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,receipt_id TEXT NOT NULL UNIQUE,
    letter_id TEXT NOT NULL UNIQUE REFERENCES postal_letters(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    content_version TEXT NOT NULL,content_hash TEXT NOT NULL CHECK(length(content_hash)=64),scene TEXT NOT NULL CHECK(scene='mail'),
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),visit_owner TEXT NOT NULL,created_at INTEGER NOT NULL CHECK(created_at>=0),
    mission_context TEXT NOT NULL CHECK(json_valid(mission_context)),PRIMARY KEY(sender,request_id),CHECK(sender<>recipient)) STRICT;
    CREATE INDEX IF NOT EXISTS postal_send_quota ON postal_send_receipts(sender,created_at);
    CREATE TABLE IF NOT EXISTS postal_ingredients(
    letter_id TEXT PRIMARY KEY REFERENCES postal_letters(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(item_id IN ('12041','12042','12043')),
    stock_before INTEGER NOT NULL CHECK(stock_before>0)) STRICT;
    CREATE TABLE IF NOT EXISTS postal_greetings(
    letter_id TEXT PRIMARY KEY REFERENCES postal_letters(id) ON DELETE CASCADE,
    salutation TEXT NOT NULL CHECK(salutation IN ('family','teacher','classmate','friend'))) STRICT;
    CREATE TABLE IF NOT EXISTS postal_versions(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;`);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const revision=account=>one('SELECT revision FROM postal_versions WHERE account=?',account)?.revision??0;
  const unread=account=>one('SELECT count(*) AS n FROM postal_letters WHERE recipient=? AND read_at IS NULL',account).n;
  function bump(accounts){const versions={};for(const account of new Set(accounts)){if(revision(account)>=Number.MAX_SAFE_INTEGER)fail(409,'POSTAL_REVISION_LIMIT','邮局状态版本已达到上限');run('INSERT INTO postal_versions VALUES(?,1) ON CONFLICT(account) DO UPDATE SET revision=revision+1',account);versions[account]=revision(account);}return versions;}
  function time(){const value=now();if(!Number.isSafeInteger(value)||value<0)fail(409,'POSTAL_TIME','服务器时间无效');return value;}
  function common(profile){return {owner:identity(profile),version:POSTAL_VERSION,revision:revision(profile.account),unreadCount:unread(profile.account),serverTime:time()};}
  const packageFor=id=>one('SELECT item_id AS id,stock_before AS stock FROM postal_ingredients WHERE letter_id=?',id);
  const greetingFor=id=>one('SELECT salutation FROM postal_greetings WHERE letter_id=?',id)?.salutation;
  function letter(row,full=true){
    const parcel=packageFor(row.id),greeting=greetingFor(row.id);
    const result={id:row.id,sender:{account:row.sender,name:row.sender_name},recipient:{account:row.recipient,name:row.recipient_name},createdAt:row.created_at,readAt:row.read_at,version:row.content_version,...(greeting?{greeting}:{}),...(parcel?{ingredient:parcel.id}:{}),...(row.request_id.startsWith('rally:')?{rally:true}:{})};return full?{...result,text:row.text}:{...result,preview:Array.from(row.text).slice(0,60).join('')};}
  function permitted(account,peer){const [low,high]=account<peer?[account,peer]:[peer,account];return !!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)&&!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',account,peer,peer,account);}
  function accessible(account,value){const row=one('SELECT rowid AS ordinal,* FROM postal_letters WHERE id=? AND (sender=? OR recipient=?)',id(value),account,account);if(!row)fail(404,'POSTAL_LETTER','没有找到这封信');return row;}
  // 通知只带收信人本人的版本和未读数。无需装载正文、好友名单和档案。
  function getPostalNotice(account){
    const who=requireAccount(account);
    return {account:who,revision:revision(who),unreadCount:unread(who)};
  }
  function postalCatalog(account){return transaction(()=>{const profile=requireProfile(requireAccount(account)),friends=all('SELECT CASE WHEN account_low=? THEN account_high ELSE account_low END AS account FROM friendships WHERE account_low=? OR account_high=? ORDER BY account',account,account,account).filter(row=>permitted(account,row.account)).map(row=>identity(requireProfile(row.account)));return {...common(profile),rules:{...POSTAL_RULES},friends,ingredients:pearlIngredients(profile)};});}
  function getPostalLetters(account,options={}){
    fields(options,['folder','before','limit']);if(!['inbox','sent'].includes(options.folder))fail(400,'POSTAL_FOLDER','请选择收件箱或已寄出');
    const limit=options.limit??POSTAL_RULES.maxPageSize;if(!Number.isSafeInteger(limit)||limit<1||limit>POSTAL_RULES.maxPageSize)fail(400,'POSTAL_LIMIT','每页最多20封信');
    return transaction(()=>{const profile=requireProfile(requireAccount(account)),column=options.folder==='inbox'?'recipient':'sender';let before;
      if(options.before!==undefined){const row=accessible(account,options.before);if(row[column]!==account)fail(404,'POSTAL_LETTER','这封信不属于当前信箱');before=row.ordinal;}
      const rows=before===undefined?all(`SELECT * FROM postal_letters WHERE ${column}=? ORDER BY rowid DESC LIMIT ?`,account,limit+1):all(`SELECT * FROM postal_letters WHERE ${column}=? AND rowid<? ORDER BY rowid DESC LIMIT ?`,account,before,limit+1),hasMore=rows.length>limit,visible=rows.slice(0,limit);
      return {...common(profile),folder:options.folder,letters:visible.map(row=>letter(row,false)),total:one(`SELECT count(*) AS n FROM postal_letters WHERE ${column}=?`,account).n,limit,hasMore,nextBefore:hasMore?visible.at(-1).id:null};
    });
  }
  function getPostalLetter(account,value){return transaction(()=>{const profile=requireProfile(requireAccount(account));return {...common(profile),letter:letter(accessible(account,value))};});}
  function markPostalRead(account,body){
    fields(body,['id']);return transaction(()=>{const profile=requireProfile(requireAccount(account)),row=accessible(account,body.id);if(row.recipient!==account)fail(403,'POSTAL_READ_FORBIDDEN','只有收信人可以标记已读');
      if(row.read_at!==null)return {...common(profile),letter:letter(row),changed:false,notifyAccounts:[]};
      const at=time();if(at<row.created_at)fail(409,'POSTAL_TIME','服务器时间无效');run('UPDATE postal_letters SET read_at=? WHERE id=? AND recipient=? AND read_at IS NULL',at,row.id,account);bump([row.sender,row.recipient]);
      return {...common(profile),letter:letter(one('SELECT * FROM postal_letters WHERE id=?',row.id)),changed:true,notifyAccounts:[row.sender,row.recipient]};
    });
  }
  function sendResponse(profile,row,{replayed=false,changed=false,missions}={}){
    const parcel=packageFor(row.letter_id),value=letter(one('SELECT * FROM postal_letters WHERE id=?',row.letter_id));
    return {...common(profile),profile,letter:value,...(missions?{missions}:{}),postalSend:{...(value.greeting?{greeting:value.greeting}:{}),...(parcel?{parcel:{...parcel}}:{}),requestId:row.request_id,version:row.content_version,contentHash:row.content_hash,receiptId:row.receipt_id,context:{account:row.sender,scene:row.scene,server:row.server,visitOwner:String(row.visit_owner||row.sender||'')},replayed,taskAdvanced:changed},notifyAccounts:replayed?[]:[row.sender,row.recipient]};
  }
  // 2012 年感恩月在本机借用邮局投递。卡面称呼只决定排版，收件人仍从好友中选一个。
  function sendPostalLetter(account,body,ctx){
    const sendingCard=body&&Object.hasOwn(body,'greeting');
    const base=['recipient','text','requestId','version'];
    fields(body,sendingCard?[...base,'greeting','server','confirmed']:base);
    const text=textValue(body.text);
    if(!sendingCard)return send(account,body,text);
    if(!['family','teacher','classmate','friend'].includes(body.greeting)||body.confirmed!==true||
      !Number.isSafeInteger(body.server)||body.server<1||body.server>120)
      fail(400,'POSTAL_FIELDS','选好称呼并确认这张感恩卡后再寄出。');
    if(Array.from(text).length>120)fail(400,'POSTAL_TEXT','请把祝福写在 120 字以内。');
    return send(account,body,text,null,{name:body.greeting,server:body.server,sessionId:ctx?.sessionId});
  }
  // 7k7k 166679 Q5 and config.xml 653–655. A parcel uses a server note,
  // separate from the free-text letter task. One unit, no automatic return.
  function sendPostalIngredient(account,body,ctx){
    fields(body,['recipient','requestId','version','id','stock','server','confirmed']);
    if(!['12041','12042','12043'].includes(body.id)||body.confirmed!==true||
      !Number.isSafeInteger(body.server)||!Number.isSafeInteger(body.stock)||body.stock<1)
      fail(400,'POSTAL_FIELDS','请选好一份食材，再确认寄出。');
    const text='给你寄来一份'+pearlItem(body.id).name+'，一起帮抱抱兔找珍珠吧！';
    return send(account,body,text,{id:body.id,stock:body.stock,server:body.server,sessionId:ctx?.sessionId});
  }
  function send(account,body,text,parcel,card){
    requireAccount(account);
    const recipient=requireAccount(body.recipient),key=requestId(body.requestId),hash=postalContentHash(text);
    if(body.version!==POSTAL_VERSION)fail(409,'POSTAL_VERSION','邮局内容版本已更新，请刷新');if(recipient===account)fail(400,'POSTAL_SELF','请选择其他朋友作为收信人');
    return transaction(()=>{const profile=requireProfile(account),at=time(),previous=one('SELECT * FROM postal_send_receipts WHERE sender=? AND request_id=?',account,key);
      const delivery=parcel||card;
      if(delivery){
        const room=delivery.sessionId&&getLiveActor?.(account,{sessionId:delivery.sessionId});
        if(room?.scene!=='mail'||room.server!==delivery.server||room.owner||room.teamId!=null||
          profile.scene!=='mail'||profile.server!==delivery.server||profile.visitOwner||profile.visitTeamId!=null)
          fail(409,'POSTAL_SCENE',card?'请回到刚才的邮局重新确认感恩卡。':'请回到刚才的邮局重新确认包裹。');
      }
      if(previous){
        const original=packageFor(previous.letter_id);
        if(previous.recipient!==recipient||previous.content_version!==body.version||previous.content_hash!==hash||
          original?.id!==parcel?.id||original?.stock!==parcel?.stock||delivery&&delivery.server!==previous.server||
          greetingFor(previous.letter_id)!==card?.name)
          fail(409,'POSTAL_REQUEST_CONFLICT','这个寄信标识已用于其他信件');
        return sendResponse(profile,previous,{replayed:true});
      }
      if(profile.scene!==POSTAL_TASK_POLICY.scene||!Number.isSafeInteger(profile.server)||profile.server<1||profile.server>120)fail(409,'POSTAL_SCENE','请在邮局寄出信件');
      if(!permitted(account,recipient))fail(403,'POSTAL_FORBIDDEN','只有已接受且双方没有屏蔽的朋友可以收信');const receiver=requireProfile(recipient);
      const minute=one('SELECT count(*) AS n,min(created_at) AS oldest FROM postal_send_receipts WHERE sender=? AND created_at>?',account,at-POSTAL_RULES.minuteWindowMs),offset=POSTAL_RULES.dayOffsetMinutes*60000,dayStart=Math.floor((at+offset)/86400000)*86400000-offset;
      const day=one('SELECT count(*) AS n FROM postal_send_receipts WHERE sender=? AND created_at>=?',account,dayStart);
      if(minute.n>=POSTAL_RULES.perMinute||day.n>=POSTAL_RULES.perDay){const error=new ApiError(429,'POSTAL_RATE_LIMIT',minute.n>=POSTAL_RULES.perMinute?'每分钟最多寄出5封信，请稍后再试':'今天已经寄出100封信，请明天再来');error.retryAfter=Math.max(1,Math.ceil(((minute.n>=POSTAL_RULES.perMinute?minute.oldest+POSTAL_RULES.minuteWindowMs:dayStart+86400000)-at)/1000));throw error;}
      const progress=one('SELECT data FROM mission_progress WHERE account=?',account),data=progress?JSON.parse(progress.data):null,context=data&&!card?{activeId:data.activeId,step:data.step,dialogueIndex:data.dialogueIndex,acceptedAt:data.acceptedAt}:null;
      const letterId='postal-letter:'+uuid(),receiptId='postal-send:'+uuid();
      run('INSERT INTO postal_letters VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',letterId,account,recipient,profile.name,receiver.name,text,POSTAL_VERSION,hash,key,at);
      run('INSERT INTO postal_send_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',account,key,receiptId,letterId,recipient,POSTAL_VERSION,hash,profile.scene,profile.server,ownerKey(profile),at,JSON.stringify(context));bump([account,recipient]);
      const row=one('SELECT * FROM postal_send_receipts WHERE sender=? AND request_id=?',account,key);
      if(parcel){
        if(pearlIngredients(profile).find(item=>item.id===parcel.id).quantity!==parcel.stock)
          fail(409,'POSTAL_STOCK','食材数量变了，请刷新后重新确认。');
        spendPearlItem(profile,parcel.id);
        givePearlItem(receiver,parcel.id);
        run('INSERT INTO postal_ingredients VALUES(?,?,?)',letterId,parcel.id,parcel.stock);
        persist(profile);
        const recipientProfile=persist(receiver);
        return {...sendResponse(profile,row),recipientProfile};
      }
      if(card){
        run('INSERT INTO postal_greetings VALUES(?,?)',letterId,card.name);
        return sendResponse(profile,row);
      }
      const result=missionHooks.mailSent(profile,{receiptId});
      if(result.changed)persist(profile);
      return sendResponse(profile,row,result);
    });
  }
  // Called only by the event stores inside their transactions. Normal
  // letter request ids cannot contain ':'. No post office task receipt or XP.
  function deliverRallyLetter(sender,recipient,side,token,at){
    const team=side===1?'龙队':'虎队';
    const text='【'+team+'邀请】我在参加龙争虎斗，想邀你一起为'+team+'加油！\n'+
      '请在 7 天内去中央车站，点击双旗，打开「龙虎邀请」查看。阅读不等于报名，确认加入后不能换队。';
    return invite(sender,recipient,text,'rally:'+token,at);
  }
  function deliverRingLetter(sender,recipient,at){
    const text='【擂台赛邀请】我在 '+sender.server+' 服的擂台赛场，想请你来观战助威！\n'+
      '从中央车站进密道，走右侧的「擂台赛」入口。想打擂，先找密道里的铁甲守卫登记为隐卫。由你决定是否前往。';
    return invite(sender,recipient,text,'leitai:'+uuid(),at);
  }
  function invite(sender,recipient,text,request,at){
    if(!permitted(sender.account,recipient.account))fail(403,'POSTAL_FORBIDDEN','请先确认好友关系。');
    const key='postal-letter:'+uuid();
    run('INSERT INTO postal_letters VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',key,sender.account,recipient.account,
      sender.name,recipient.name,text,POSTAL_VERSION,postalContentHash(text),request,at);
    bump([sender.account,recipient.account]);
    return {letter:letter(one('SELECT * FROM postal_letters WHERE id=?',key)),serverTime:at};
  }
  return {postalCatalog,getPostalNotice,getPostalLetters,getPostalLetter,markPostalRead,sendPostalLetter,sendPostalIngredient,deliverRallyLetter,deliverRingLetter};
}
