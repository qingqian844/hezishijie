import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkDrawing} from './studio-sketches.mjs';
import {cameraPrint} from './camera-store.mjs';
const PAGE_SIZE=20,DAY_MS=86400000,OFFSET_MS=8*3600000,MAX=Number.MAX_SAFE_INTEGER,MAX_DATE=8640000000000000-OFFSET_MS;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function fields(value,allowed,required=allowed){if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(value,key)))fail(400,'MOOD_BREAD_FIELDS','心情面包请求格式无效');}
const positive=value=>Number.isSafeInteger(value)&&value>0;
const hashText=value=>createHash('sha256').update(value,'utf8').digest('hex');
const fingerprint=value=>hashText(JSON.stringify(value));
const encode=value=>Buffer.from(JSON.stringify({v:2,scope:value.scope,dayKey:value.dayKey,snapshotMaxId:value.snapshotMaxId,beforeAt:value.beforeAt,beforeId:value.beforeId}),'utf8').toString('base64url');
const validTime=value=>Number.isSafeInteger(value)&&value>=0&&value<=MAX_DATE;
function acceptedText(value){
  if(typeof value!=='string')return null;const text=value.trim(),chars=Array.from(text);
  return chars.length&&chars.length<=40&&!/[\x00-\x1f\x7f-\x9f]/.test(text)&&!chars.some(char=>{const cp=char.codePointAt(0);return cp>=0xd800&&cp<=0xdfff;})?text:null;
}
function canonical(value){
  if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(plain(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  throw new TypeError('Invalid historical item');
}

export function createMoodBreadStore({db,one,run,transaction,now=Date.now,requireProfile}){
  // Keep original post IDs and every referencing like/receipt/job. Renaming the
  // old unique day column gives imported records an independent durable quota.
  transaction(()=>{
    const columns=db.prepare('PRAGMA table_info(mood_bread_posts)').all().map(row=>row.name);
    if(!columns.length)db.exec(`CREATE TABLE mood_bread_posts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      quota_key TEXT NOT NULL,created_at INTEGER NOT NULL CHECK(created_at>=0),mood INTEGER NOT NULL CHECK(mood BETWEEN 1 AND 10),
      text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 40),status TEXT NOT NULL CHECK(status IN('visible','retracted')),
      retracted_at INTEGER,day_key TEXT NOT NULL,origin TEXT NOT NULL CHECK(origin IN('native','legacy')),UNIQUE(author,quota_key)) STRICT;`);
    else if(!columns.includes('quota_key')){
      if(!columns.includes('day_key')||columns.includes('origin'))throw new Error('Unsupported mood bread schema');
      db.exec(`ALTER TABLE mood_bread_posts RENAME COLUMN day_key TO quota_key;
        ALTER TABLE mood_bread_posts ADD COLUMN day_key TEXT NOT NULL DEFAULT '';
        ALTER TABLE mood_bread_posts ADD COLUMN origin TEXT NOT NULL DEFAULT 'native' CHECK(origin IN('native','legacy'));
        UPDATE mood_bread_posts SET day_key=quota_key;`);
    }else if(!columns.includes('day_key')||!columns.includes('origin'))throw new Error('Incomplete mood bread schema');
    db.exec(`DROP INDEX IF EXISTS mood_bread_feed;
      CREATE INDEX mood_bread_feed ON mood_bread_posts(day_key,status,created_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS mood_bread_history_feed ON mood_bread_posts(status,created_at DESC,id DESC);
      CREATE INDEX IF NOT EXISTS mood_bread_own_feed ON mood_bread_posts(author,status,created_at DESC,id DESC);
      CREATE TABLE IF NOT EXISTS mood_bread_photos(
      post_id INTEGER PRIMARY KEY REFERENCES mood_bread_posts(id) ON DELETE CASCADE,
      serial INTEGER NOT NULL REFERENCES camera_photos(serial) ON DELETE CASCADE) STRICT;
      CREATE INDEX IF NOT EXISTS mood_photo_source ON mood_bread_photos(serial);
      CREATE TABLE IF NOT EXISTS mood_bread_drawings(
      post_id INTEGER PRIMARY KEY REFERENCES mood_bread_posts(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL REFERENCES studio_works(id) ON DELETE CASCADE) STRICT;
      CREATE INDEX IF NOT EXISTS mood_drawing_source ON mood_bread_drawings(work_id);
      CREATE TABLE IF NOT EXISTS mood_bread_likes(
      post_id INTEGER NOT NULL REFERENCES mood_bread_posts(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,created_at INTEGER NOT NULL CHECK(created_at>=0),
      PRIMARY KEY(post_id,account)) STRICT;
      CREATE TABLE IF NOT EXISTS mood_bread_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN('bake','like')),fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
      result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL CHECK(created_at>=0),
      PRIMARY KEY(account,request_id)) STRICT;
      CREATE TABLE IF NOT EXISTS mood_bread_meta(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL CHECK(revision>=0)) STRICT;
      INSERT INTO mood_bread_meta(id,revision) VALUES(1,0) ON CONFLICT(id) DO NOTHING;
      CREATE TABLE IF NOT EXISTS mood_bread_legacy_sources(
      source_key TEXT PRIMARY KEY CHECK(length(source_key)=64),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      post_id INTEGER NOT NULL UNIQUE REFERENCES mood_bread_posts(id) ON DELETE CASCADE,event_id TEXT NOT NULL UNIQUE,
      text_hash TEXT NOT NULL CHECK(length(text_hash)=64),moderation_job_id INTEGER NOT NULL REFERENCES moderation_jobs(id) ON DELETE CASCADE) STRICT;`);
  });
  const hasBlocks=!!one("SELECT name FROM sqlite_master WHERE type='table' AND name='social_blocks'");
  const blockFilter=hasBlocks?' AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.actor=? AND b.target=p.author) OR (b.actor=p.author AND b.target=?))':'';
  const blockArgs=account=>hasBlocks?[account,account]:[];
  let importStatus=null;
  function at(){const time=now();if(!validTime(time))fail(503,'MOOD_BREAD_TIME','服务器时间暂时无法确认');return time;}
  function dayFor(time){const dayStart=Math.floor((time+OFFSET_MS)/DAY_MS)*DAY_MS-OFFSET_MS;return {dayKey:new Date(dayStart+OFFSET_MS).toISOString().slice(0,10),dayStart,dayEnd:dayStart+DAY_MS,timezone:'Asia/Shanghai'};}
  function revision(){const value=one('SELECT revision FROM mood_bread_meta WHERE id=1')?.revision;if(!Number.isSafeInteger(value)||value<0)fail(409,'MOOD_BREAD_REVISION','面包墙版本暂时无法确认');return value;}
  function bump(){if(revision()>=MAX)fail(409,'MOOD_BREAD_REVISION','面包墙版本已达到上限');run('UPDATE mood_bread_meta SET revision=revision+1 WHERE id=1');}
  function viewer(account,day){const row=one("SELECT id FROM mood_bread_posts WHERE author=? AND origin='native' AND quota_key=?",account,day.dayKey);return {account,todayPostId:row?.id??null,canBake:!row};}
  // Only attach to already-visible rows, after block and moderation checks.
  // Do not expose an album cursor, precise shutter time, room or visit owner.
  const shared=db.prepare(`SELECT c.* FROM mood_bread_photos b JOIN camera_photos c ON c.serial=b.serial
    WHERE b.post_id=? AND c.account=?`);
  // Store a reference, not a copy. Recheck both sides at read time, even for
  // receipts: a withdrawn drawing must disappear without removing the bread.
  const approved="w.channel='paint' AND w.state='approved' AND w.content IS NOT NULL";
  const linked=' FROM mood_bread_drawings b JOIN studio_works w ON w.id=b.work_id WHERE b.post_id=? AND w.account=? AND '+approved;
  function getMoodDrawings(account){
    return transaction(()=>{
      requireProfile(account);
      const drawings=db.prepare('SELECT id,content FROM studio_works w WHERE account=? AND '+approved+
        ' ORDER BY submitted_at DESC,id LIMIT 12').all(account)
        .map(({id,content})=>({id,lines:checkDrawing(JSON.parse(content))}));
      return {account,drawings};
    });
  }
  function getMoodDrawing(account,postId){
    if(!positive(postId))fail(400,'MOOD_BREAD_POST','请选择有效的心情面包');
    return transaction(()=>{
      requireProfile(account);
      const row=publicRow(account,postId),art=row&&one('SELECT w.content'+linked,row.id,row.author);
      if(!art)fail(404,'MOOD_BREAD_NOT_FOUND','这张涂鸦已不可见，请刷新面包墙。');
      return {account,postId,lines:checkDrawing(JSON.parse(art.content))};
    });
  }
  function attachment(row){
    const print=shared.get(row.id,row.author);
    if(!print)return one('SELECT 1'+linked,row.id,row.author)?{drawing:true}:{};
    const {takenAt,...photo}=cameraPrint(print);
    return {photo:{...photo,date:dayFor(takenAt).dayKey}};
  }
  function dto(row,account){
    const count=one('SELECT count(*) AS total FROM mood_bread_likes WHERE post_id=?',row.id).total;
    return {...attachment(row),id:row.id,author:{account:row.author,name:typeof row.author_name==='string'?row.author_name:'小盒子'},text:row.text,mood:row.mood,createdAt:row.created_at,dayKey:row.day_key,origin:row.origin,likeCount:count,likedByMe:!!one('SELECT 1 FROM mood_bread_likes WHERE post_id=? AND account=?',row.id,account),isMine:row.author===account,status:'visible'};
  }
  function publicRow(account,id){return one(`SELECT p.*,json_extract(u.profile,'$.name') AS author_name FROM mood_bread_posts p JOIN users u ON u.account=p.author WHERE p.id=? AND p.status='visible'${blockFilter}`,id,...blockArgs(account));}
  function cursor(value,scope,day,maxId){
    if(typeof value!=='string'||!value||value.length>256||!/^[A-Za-z0-9_-]+$/.test(value))fail(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');
    let parsed;try{const bytes=Buffer.from(value,'base64url');if(bytes.toString('base64url')!==value)throw Error();parsed=JSON.parse(bytes.toString('utf8'));}catch{fail(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');}
    if(plain(parsed)&&Object.keys(parsed).sort().join(',')==='beforeId,dayKey,snapshotMaxId,v'&&parsed.v===1&&typeof parsed.dayKey==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(parsed.dayKey)&&Number.isSafeInteger(parsed.snapshotMaxId)&&parsed.snapshotMaxId>=0&&parsed.snapshotMaxId<MAX&&positive(parsed.beforeId)&&parsed.beforeId<=parsed.snapshotMaxId+1&&Buffer.from(JSON.stringify({v:1,dayKey:parsed.dayKey,snapshotMaxId:parsed.snapshotMaxId,beforeId:parsed.beforeId})).toString('base64url')===value)fail(409,'MOOD_BREAD_CURSOR_CHANGED','面包墙已更新，请重新读取');
    if(!plain(parsed)||Object.keys(parsed).sort().join(',')!=='beforeAt,beforeId,dayKey,scope,snapshotMaxId,v'||parsed.v!==2||!['all','today','mine'].includes(parsed.scope)||parsed.scope!==scope||typeof parsed.dayKey!=='string'||(scope!=='today'?parsed.dayKey!=='*':!/^\d{4}-\d{2}-\d{2}$/.test(parsed.dayKey))||!Number.isSafeInteger(parsed.snapshotMaxId)||parsed.snapshotMaxId<0||parsed.snapshotMaxId>=MAX||!Number.isSafeInteger(parsed.beforeAt)||parsed.beforeAt<0||!positive(parsed.beforeId)||parsed.beforeId>parsed.snapshotMaxId+1||parsed.beforeAt>MAX||parsed.beforeAt===MAX&&parsed.beforeId!==parsed.snapshotMaxId+1||parsed.beforeAt!==MAX&&(parsed.beforeAt>MAX_DATE||parsed.beforeId>parsed.snapshotMaxId)||encode(parsed)!==value)fail(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');
    if(scope==='today'&&parsed.dayKey!==day.dayKey)fail(409,'MOOD_BREAD_DAY_CHANGED','新的一天开始了，请刷新今日面包墙');
    if(parsed.snapshotMaxId>maxId)fail(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');
    return parsed;
  }
  function getMoodBread(account,options={}){
    if(!plain(options)||Object.keys(options).some(key=>!['cursor','scope'].includes(key))||Object.hasOwn(options,'scope')&&!['all','today','mine'].includes(options.scope))fail(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');
    const scope=options.scope??'all';
    return transaction(()=>{
      requireProfile(account);const time=at(),day=dayFor(time),maxId=one('SELECT COALESCE(MAX(id),0) AS id FROM mood_bread_posts').id;
      if(!Number.isSafeInteger(maxId)||maxId<0||maxId>=MAX)fail(409,'MOOD_BREAD_REVISION','面包墙编号已达到上限');
      const page=Object.hasOwn(options,'cursor')?cursor(options.cursor,scope,day,maxId):{v:2,scope,dayKey:scope!=='today'?'*':day.dayKey,snapshotMaxId:maxId,beforeAt:MAX,beforeId:maxId+1};
      // myBlog is a view of the public wall, never a second save or
      // publishing quota. The author comes from the current session only.
      const scopeFilter=scope==='today'?' AND p.day_key=?':scope==='mine'?' AND p.author=?':'';
      const scopeArgs=scope==='today'?[day.dayKey]:scope==='mine'?[account]:[];
      const total=one(`SELECT count(*) AS total FROM mood_bread_posts p WHERE p.status='visible' AND p.id<=?${scopeFilter}${blockFilter}`,page.snapshotMaxId,...scopeArgs,...blockArgs(account)).total;
      const rows=db.prepare(`SELECT p.*,json_extract(u.profile,'$.name') AS author_name FROM mood_bread_posts p JOIN users u ON u.account=p.author WHERE p.status='visible' AND p.id<=? AND (p.created_at<? OR (p.created_at=? AND p.id<?))${scopeFilter}${blockFilter} ORDER BY p.created_at DESC,p.id DESC LIMIT ?`).all(page.snapshotMaxId,page.beforeAt,page.beforeAt,page.beforeId,...scopeArgs,...blockArgs(account),PAGE_SIZE+1),shown=rows.slice(0,PAGE_SIZE);
      return {wall:{items:shown.map(row=>dto(row,account)),total,pageSize:PAGE_SIZE,nextCursor:rows.length>PAGE_SIZE?encode({...page,beforeAt:shown.at(-1).created_at,beforeId:shown.at(-1).id}):null,cursor:encode(page),revision:revision(),scope,...day},viewer:viewer(account,day),serverTime:time};
    });
  }
  function actionBody(body){
    if(!plain(body)||!['bake','like'].includes(body.action))fail(400,'MOOD_BREAD_FIELDS','请选择心情面包操作');
    const required=body.action==='bake'?['action','text','mood','requestId']:['action','postId','liked','requestId'];
    fields(body,body.action==='bake'?[...required,'photoId','drawingId']:required,required);
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{7,79}$/.test(body.requestId))fail(400,'MOOD_BREAD_REQUEST','心情面包请求编号无效');
    if(body.action==='bake'){
      const text=acceptedText(body.text);if(text===null)fail(400,'MOOD_BREAD_TEXT','心情内容限1到40个字，请勿使用控制字符');
      if(!Number.isInteger(body.mood)||body.mood<1||body.mood>10)fail(400,'MOOD_BREAD_MOOD','请选择有效的心情表情');
      const intent={action:'bake',text,mood:body.mood};
      if(Object.hasOwn(body,'photoId')){
        if(typeof body.photoId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.photoId))
          fail(400,'MOOD_BREAD_PHOTO','请从自己的相册里选择一张相片。');
        intent.photoId=body.photoId;
      }
      if(Object.hasOwn(body,'drawingId')){
        if(intent.photoId||typeof body.drawingId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.drawingId))
          fail(400,'MOOD_BREAD_DRAWING','只能选一张自己的已展示涂鸦或旅行照。');
        intent.drawingId=body.drawingId;
      }
      return intent;
    }
    if(!positive(body.postId))fail(400,'MOOD_BREAD_POST','请选择有效的心情面包');if(typeof body.liked!=='boolean')fail(400,'MOOD_BREAD_FIELDS','点赞状态必须明确');
    return {action:'like',postId:body.postId,liked:body.liked};
  }
  function resultFor(account,receipt,day,time,replayed){const row=publicRow(account,receipt.postId),post=row?dto(row,account):null;return {post,postId:receipt.postId,visibility:post?'visible':'retracted',receiptId:receipt.receiptId,replayed,revision:revision(),viewer:viewer(account,day),serverTime:time};}
  function nextPostId(){const highest=one('SELECT COALESCE(MAX(id),0) AS id FROM mood_bread_posts').id,sequence=one("SELECT seq FROM sqlite_sequence WHERE name='mood_bread_posts'")?.seq??0;if(!Number.isSafeInteger(highest)||!Number.isSafeInteger(sequence)||Math.max(highest,sequence)>=MAX-1)fail(409,'MOOD_BREAD_REVISION','面包墙编号已达到上限');}
  function moodBreadAction(account,body){
    const intent=actionBody(body),hash=fingerprint(intent);
    return transaction(()=>{
      requireProfile(account);const time=at(),day=dayFor(time),prior=one('SELECT * FROM mood_bread_receipts WHERE account=? AND request_id=?',account,body.requestId);
      if(prior){if(prior.action!==intent.action||prior.fingerprint!==hash)fail(409,'MOOD_BREAD_REQUEST_REUSED','请求编号已经用于其他面包操作');return resultFor(account,JSON.parse(prior.result),day,time,true);}
      let postId;
      if(intent.action==='bake'){
        if(!viewer(account,day).canBake)fail(409,'MOOD_BREAD_TODAY_DONE','今天已经烤过一片了，明天再来');nextPostId();
        const photo=intent.photoId&&one('SELECT serial FROM camera_photos WHERE account=? AND photo_id=?',account,intent.photoId);
        if(intent.photoId&&!photo)fail(409,'MOOD_BREAD_PHOTO','这张相片不在你的相册，请重新选择。');
        if(intent.drawingId&&!one('SELECT 1 FROM studio_works w WHERE id=? AND account=? AND '+approved,intent.drawingId,account))
          fail(409,'MOOD_BREAD_DRAWING','这张涂鸦不在你的已展示作品中，请重新选择。');
        postId=Number(run("INSERT INTO mood_bread_posts(author,quota_key,created_at,mood,text,status,day_key,origin) VALUES(?,?,?,?,?,'visible',?,'native')",account,day.dayKey,time,intent.mood,intent.text,day.dayKey).lastInsertRowid);
        if(intent.drawingId)run('INSERT INTO mood_bread_drawings(post_id,work_id) VALUES(?,?)',postId,intent.drawingId);
        if(photo)run('INSERT INTO mood_bread_photos(post_id,serial) VALUES(?,?)',postId,photo.serial);
        bump();
      }else{
        const row=publicRow(account,intent.postId);if(!row)fail(404,'MOOD_BREAD_NOT_FOUND','这片面包目前不可见，请刷新面包墙');postId=row.id;
        const liked=!!one('SELECT 1 FROM mood_bread_likes WHERE post_id=? AND account=?',postId,account);
        if(liked!==intent.liked){if(intent.liked)run('INSERT INTO mood_bread_likes VALUES(?,?,?)',postId,account,time);else run('DELETE FROM mood_bread_likes WHERE post_id=? AND account=?',postId,account);bump();}
      }
      const receipt={receiptId:randomUUID(),postId,action:intent.action,...(intent.action==='like'?{liked:intent.liked}:{})};
      run('INSERT INTO mood_bread_receipts VALUES(?,?,?,?,?,?)',account,body.requestId,intent.action,hash,JSON.stringify(receipt),time);
      return resultFor(account,receipt,day,time,false);
    });
  }
  function importLegacyMoodBread(enqueueModeration){
    if(typeof enqueueModeration!=='function'||enqueueModeration.constructor.name==='AsyncFunction')throw new TypeError('Historical import requires synchronous durable moderation');
    const time=at(),stats={saves:0,items:0,imported:0,alreadyImported:0,skippedInvalid:0,reasons:{invalidJson:0,invalidRoot:0,invalidItems:0,invalidItem:0,invalidText:0,invalidCanonical:0}};
    for(const source of db.prepare("SELECT account,data,updated_at FROM saves WHERE slot='moodnote' ORDER BY account").all()){
      const delta=transaction(()=>{
        const part={items:0,imported:0,alreadyImported:0,skippedInvalid:0,reasons:{...stats.reasons}};for(const key of Object.keys(part.reasons))part.reasons[key]=0;
        const skip=reason=>{part.skippedInvalid++;part.reasons[reason]++;};let saved;
        try{saved=JSON.parse(source.data);}catch{skip('invalidJson');return part;}
        if(!plain(saved)){skip('invalidRoot');return part;}
        if(!Array.isArray(saved.items)){skip('invalidItems');return part;}
        const occurrences=new Map(),fallback=validTime(source.updated_at)?Math.min(source.updated_at,time):time;
        for(const item of saved.items){
          part.items++;if(!plain(item)){skip('invalidItem');continue;}
          let encoded;try{encoded=canonical(item);}catch{skip('invalidCanonical');continue;}
          const occurrence=(occurrences.get(encoded)||0)+1;occurrences.set(encoded,occurrence);
          const text=acceptedText(item.text);if(text===null){skip('invalidText');continue;}
          const sourceKey=fingerprint(['mood-bread-legacy-v1',source.account,encoded,occurrence]);
          if(one('SELECT 1 FROM mood_bread_legacy_sources WHERE source_key=?',sourceKey)){part.alreadyImported++;continue;}
          const createdAt=validTime(item.at)&&item.at<=fallback?item.at:fallback,day=dayFor(createdAt),mood=Number.isInteger(item.mood)&&item.mood>=1&&item.mood<=10?item.mood:1;
          nextPostId();const postId=Number(run("INSERT INTO mood_bread_posts(author,quota_key,created_at,mood,text,status,day_key,origin) VALUES(?,?,?,?,?,'visible',?,'legacy')",source.account,'legacy:'+sourceKey,createdAt,mood,text,day.dayKey).lastInsertRowid);
          const eventId='moodBreadLegacy:'+sourceKey,textHash=hashText(text),queued=enqueueModeration({account:source.account,channel:'dreamText',text,eventId,ip:null,context:{field:'moodBread',id:postId,sourceId:sourceKey}});
          if(queued&&typeof queued.then==='function'||!positive(queued?.id))throw new TypeError('Historical moderation must complete synchronously');
          run('INSERT INTO mood_bread_legacy_sources(source_key,account,post_id,event_id,text_hash,moderation_job_id) VALUES(?,?,?,?,?,?)',sourceKey,source.account,postId,eventId,textHash,queued.id);bump();part.imported++;
        }
        return part;
      });
      stats.saves++;for(const key of ['items','imported','alreadyImported','skippedInvalid'])stats[key]+=delta[key];for(const key of Object.keys(stats.reasons))stats.reasons[key]+=delta.reasons[key];
    }
    importStatus=stats;return getMoodBreadImportStatus();
  }
  function getMoodBreadImportStatus(){return importStatus?structuredClone(importStatus):null;}
  function isHistoricalMoodBread(job){
    const context=job?.context;
    if(job?.channel!=='dreamText'||!plain(context)||context.field!=='moodBread'||!positive(context.id)||typeof context.sourceId!=='string'||!/^[a-f0-9]{64}$/.test(context.sourceId)||!positive(job.id)||typeof job.account!=='string'||typeof job.text!=='string'||typeof job.textHash!=='string'||hashText(job.text)!==job.textHash||job.eventId!=='moodBreadLegacy:'+context.sourceId)return false;
    return !!one("SELECT 1 FROM mood_bread_legacy_sources l JOIN mood_bread_posts p ON p.id=l.post_id WHERE l.source_key=? AND l.account=? AND l.post_id=? AND l.event_id=? AND l.text_hash=? AND l.moderation_job_id=? AND p.author=l.account AND p.origin='legacy'",context.sourceId,job.account,context.id,job.eventId,job.textHash,job.id);
  }
  function retractMoodBread(job){
    const {account,text,context={}}=job||{};if(job?.channel!=='dreamText'||context.field!=='moodBread'||!positive(context.id)||typeof account!=='string'||typeof text!=='string')return {profiles:[],notifyAccounts:[]};
    return transaction(()=>{const row=one("SELECT id FROM mood_bread_posts WHERE id=? AND author=? AND text=? AND status='visible'",context.id,account,text);if(row){run("UPDATE mood_bread_posts SET status='retracted',text='[内容已撤回]',retracted_at=? WHERE id=?",at(),row.id);bump();}return {profiles:[],notifyAccounts:[account]};});
  }
  return {getMoodBread,getMoodDrawings,getMoodDrawing,moodBreadAction,retractMoodBread,importLegacyMoodBread,getMoodBreadImportStatus,isHistoricalMoodBread};
}
