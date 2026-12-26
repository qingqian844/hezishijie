// 5068 gl/116278, news/114356 and gl/121168. Replays use Beijing time.
// Custom posts need local review. Exact school samples can appear immediately.
import {schoolTopic,schoolEditions,checkSchoolPost,schoolView,schoolWinners,publishSchool,grantSchool} from './tuitui-school.mjs';
import {checkVoiceRequest,voiceInPost,voiceSchema,yearVoices,yearTag} from './tuitui-voice.mjs';
import {checkDrawing} from './studio-sketches.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,addMagicStack,magicCount} from './magic-catalog.mjs';

const day=86400000,zone=8*3600000;
const editions=new Map([
  ...schoolEditions,
  ['year',{month:12,date:13,days:7,title:'我的2012'}],
  ['happy',{month:10,date:18,days:7,title:'幸福是什么'}],
  // The Oct 11 notice gives a prompt, but no dates for judging or awards.
  // Seven-day repeats and the three recent public walls are local choices.
  ['mirror',{month:10,date:11,days:7,title:'假如我拥有魔镜'}],
  ['inventor',{month:9,date:27,days:14,title:'如果我是发明家'}]
]);
export const autumnTitle=topic=>editions.get(topic)?.title;
export function autumnPeriod(topic,time){
  const spec=editions.get(topic);
  if(!spec)fail('TOPIC','请从推推选择话题。',400);
  const first=y=>Date.UTC(y,spec.month-1,spec.date)-zone;
  const year=new Date(time+zone).getUTCFullYear(),base=first(time<first(year)?year-1:year);
  const duration=spec.days*day;
  const start=base+Math.min(Math.floor(365/spec.days)-1,Math.floor((time-base)/duration))*duration;
  return {topic,start,end:start+duration,annual:start===base,open:time<start+duration};
}
const fail=(code,text,status=409)=>{throw new ApiError(status,'AUTUMN_'+code,text);};
const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const uuid=id=>typeof id==='string'&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(id);
const int=n=>Number.isSafeInteger(n)&&n>0;
const ideaKey=text=>text.normalize('NFKC').toLowerCase().replaceAll(/[\s\p{P}\p{S}]/gu,'');
const sameDay=(a,b)=>Math.floor((a+zone)/day)===Math.floor((b+zone)/day);
function validate(body){
  const invalid=()=>fail('FORM','请从推推话题重新确认。',400);
  if(!body||typeof body!=='object'||Array.isArray(body)||!editions.has(body.topic))invalid();
  if(body.action==='current'&&Object.keys(body).length===2&&Object.hasOwn(body,'action')&&Object.hasOwn(body,'topic'))return body;
  if(!int(body.period)||body.period>8e15)invalid();
  const keys=['action','period','topic'];
  if(body.action==='read'){
    if(!int(body.page)||body.page>1e6)invalid();
    keys.push('page');
  }else{
    keys.push('owner','server','requestId','confirmed');
    if(!uuid(body.requestId)||typeof body.owner!=='string'||!int(body.server)||body.confirmed!==true)invalid();
    if(body.action==='post'){
      if(body.topic==='year'&&Object.hasOwn(body,'drawingId')){
        if(typeof body.drawingId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.drawingId))invalid();
        keys.push('drawingId','publish');
      }else if(body.topic==='year'&&Object.hasOwn(body,'voiceId')){
        if(!uuid(body.voiceId)||body.tag!==yearTag)invalid();
        keys.push('voiceId','tag','publish');
      }else keys.push('text','publish');
    }
    else if(body.action==='withdraw'){if(!uuid(body.id))invalid();keys.push('id');}
    else if(body.action==='reveal'){if(!schoolTopic(body.topic))invalid();}
    else if(body.action!=='claim'||body.topic==='mirror')invalid();
  }
  if(keys.length!==Object.keys(body).length||keys.some(k=>!Object.hasOwn(body,k)))invalid();
  if(body.action!=='post')return body;
  if(body.publish!==true)fail('CONSENT','请先确认按本期编号展示投稿。',400);
  if(Object.hasOwn(body,'drawingId')||Object.hasOwn(body,'voiceId'))return body;
  const line=body.text;
  if(typeof line!=='string'||line.length>200||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(line))
    fail('TEXT','请写一行文字。',400);
  const text=line.trim().normalize('NFC'),key=text.normalize('NFKC').toLowerCase().replaceAll(/\s/gu,'');
  if(!/\p{L}/u.test(key)||Array.from(text).length>80||/(?:https?:|www\.|\d{7,}|[\w.+-]+@[\w.-]+\.)/i.test(key))
    fail('TEXT','写 1 至 80 个字，不要填写联系方式或链接。',400);
  return {...body,text};
}

function schema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS autumn_authors(
    id INTEGER PRIMARY KEY,topic TEXT NOT NULL,period INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    number INTEGER NOT NULL CHECK(number>0),
    UNIQUE(topic,period,account),UNIQUE(topic,period,number)) STRICT;
  CREATE TABLE IF NOT EXISTS autumn_posts(
    id TEXT PRIMARY KEY,author INTEGER NOT NULL REFERENCES autumn_authors(id) ON DELETE CASCADE,
    submitted INTEGER NOT NULL,text TEXT,state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),
    checked INTEGER,CHECK((text IS NULL)=(state IN ('withdrawn','rejected')))) STRICT;
  CREATE INDEX IF NOT EXISTS autumn_by_author ON autumn_posts(author,state);
  CREATE INDEX IF NOT EXISTS autumn_wall ON autumn_posts(state,submitted DESC);
  CREATE TABLE IF NOT EXISTS autumn_finals(
    topic TEXT NOT NULL,period INTEGER NOT NULL,finished INTEGER NOT NULL,winners TEXT NOT NULL CHECK(json_valid(winners)),
    PRIMARY KEY(topic,period)) STRICT;
  CREATE TABLE IF NOT EXISTS autumn_results(
    author INTEGER PRIMARY KEY REFERENCES autumn_authors(id) ON DELETE CASCADE,
    total INTEGER NOT NULL CHECK(total>0),prize TEXT NOT NULL CHECK(json_valid(prize)),
    claim TEXT CHECK(claim IS NULL OR json_valid(claim))) STRICT;
  CREATE TABLE IF NOT EXISTS autumn_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)) STRICT;`);
  // A post points to its original. Rejecting or withdrawing a post only
  // removes that reference. Removing the approved original also retires the
  // live post, including when a local editor is the one taking it down.
  db.exec(`CREATE TABLE IF NOT EXISTS autumn_drawings(
    post_id TEXT PRIMARY KEY REFERENCES autumn_posts(id) ON DELETE CASCADE,
    work_id TEXT NOT NULL REFERENCES studio_works(id) ON DELETE CASCADE) STRICT;
  CREATE INDEX IF NOT EXISTS autumn_picture_source ON autumn_drawings(work_id);
  CREATE TRIGGER IF NOT EXISTS autumn_unlink_picture AFTER UPDATE OF state ON autumn_posts
    WHEN NEW.state IN ('withdrawn','rejected') BEGIN
      DELETE FROM autumn_drawings WHERE post_id=NEW.id;
    END;
  CREATE TRIGGER IF NOT EXISTS autumn_retire_picture AFTER DELETE ON autumn_drawings BEGIN
      UPDATE autumn_posts SET state='withdrawn',text=NULL
        WHERE id=OLD.post_id AND state IN ('pending','approved');
    END;
  CREATE TRIGGER IF NOT EXISTS autumn_source_changed AFTER UPDATE OF state,content,channel,account ON studio_works
    WHEN NEW.state<>'approved' OR NEW.channel<>'paint' OR NEW.content IS NOT OLD.content OR NEW.account<>OLD.account BEGIN
      DELETE FROM autumn_drawings WHERE work_id=NEW.id;
    END;`);
}

// Only authenticated authors see their source ID. Neither the public feed
// nor a receipt contains the author's identity or a permanent copy of the art.
export function readYearDrawing(db,id){
  const row=db.prepare(`SELECT w.id,w.content FROM autumn_drawings d
    JOIN autumn_posts p ON p.id=d.post_id JOIN autumn_authors a ON a.id=p.author
    JOIN studio_works w ON w.id=d.work_id AND w.account=a.account
    WHERE d.post_id=? AND a.topic='year' AND p.state IN ('pending','approved') AND p.text=''
      AND w.channel='paint' AND w.state='approved' AND w.content IS NOT NULL`).get(id);
  if(!row)fail('DRAWING','这幅涂鸦已不可见，请刷新话题。');
  return {drawingId:row.id,drawing:checkDrawing(JSON.parse(row.content))};
}
function showEntry(db,row,mine){
  const {id,...summary}=row;
  const entry=mine?row:summary;
  if(row.text!=='')return entry;
  const voice=voiceInPost(db,id);
  if(voice)return {...entry,voiceSamples:voice.samples,...(mine?{voiceId:voice.id}:{})};
  const {drawingId,drawing}=readYearDrawing(db,id);
  return mine?{...entry,drawingId,drawing}:{...entry,drawing};
}

export function inventionPrize(leader,day){
  return {kind:'invention',id:leader?'10109':null,day,coins:day?10000:leader?0:500};
}

// Keep the original one-author array readable in existing "happy" saves.
// The invention round records its leader and dated draws in one immutable result.
function standings(topic,final){
  if(!final)return topic==='inventor'?{winners:[],draws:[]}:{winners:[]};
  const data=JSON.parse(final.winners);
  if(topic==='year'){
    if(!Array.isArray(data)||data.length<1||data.length>10||!data.every(int)||new Set(data).size!==data.length)
      fail('PRIZE','请重新核对年终推推入选名单。');
    return {winners:data};
  }
  if(schoolTopic(topic))return schoolWinners(topic,data);
  if(topic==='happy')return {winners:data};
  const {leader,draws}=data;
  if(!int(leader)||!Array.isArray(draws)||draws.length>14||
     !draws.every((s,i)=>int(s?.number)&&int(s.day)&&s.day<=14&&(!i||s.day>draws[i-1].day))||
     new Set(draws.map(s=>s.number)).size!==draws.length)
    fail('PRIZE','请重新核对发明家名单。');
  return {winners:[leader],draws};
}

// 5068 gl/121168. The ten selected authors are participants too.
export const yearPrize=winner=>({kind:'year',coins:2012,id:winner?'16010':null,quantity:winner?30:0});
function grantYear(profile,prize,selected){
  const expected=yearPrize(selected);
  if(!prize||Object.keys(prize).length!==4||Object.keys(expected).some(k=>prize[k]!==expected[k]))
    fail('PRIZE','请重新核对年终推推奖励。');
  const before=profile.coins;
  if(!Number.isSafeInteger(before)||before<0||before>1_000_000_000-2012)
    fail('BALANCE','请先为 2012 盒币留出余额。');
  const items=profile.inventory.items,cameras=magicCount(items,'16010');
  if(selected)addMagicStack(items,magicItem('16010'),30,()=>fail('FULL','请先为 30 个照相机留出背包空间。'));
  profile.coins+=2012;
  return {before,after:profile.coins,cameras,camerasAfter:cameras+prize.quantity,changed:true};
}

function grantInvention(profile,prize,reserved,board,number){
  const {caps}=profile.inventory,before=profile.coins;
  const day=board.draws.find(s=>s.number===number)?.day??null;
  const allowed=inventionPrize(board.winners[0]===number,day);
  if(!prize||Object.keys(allowed).some(k=>prize[k]!==allowed[k]))fail('PRIZE','请重新核对发明家奖励。');
  if(!Number.isSafeInteger(before)||before<0||before>1_000_000_000-prize.coins)
    fail('BALANCE','请先为盒币奖励留出余额。');
  const aliases=['10109','xigua'];
  const kept=!!prize.id&&(caps.some(row=>aliases.includes(String(row[0])))||aliases.some(id=>reserved(profile.account,id)));
  if(prize.id&&!kept){
    if(caps.length>=10000)fail('FULL','请为西瓜帽留一个盒帽位置。');
    caps.push([prize.id,'西瓜帽',0,'Infinity']);
  }
  profile.coins+=prize.coins;
  return {before,after:profile.coins,kept,changed:prize.coins>0||!!prize.id&&!kept};
}

function grant(profile,prize,reserved){
  const {caps,items}=profile.inventory;
  if(prize.kind==='hat'&&prize.id==='10034'&&prize.quantity===1){
    if(caps.some(row=>String(row[0])===prize.id)||reserved(profile.account,prize.id))
      return {changed:false,kept:true};
    if(caps.length>=10000)fail('FULL','请为猫头鹰面罩留一个盒帽位置。');
    caps.push([prize.id,'猫头鹰面罩',0,'Infinity']);
    return {changed:true,kept:false};
  }
  if(prize.kind==='prop'&&prize.id==='16040'&&prize.quantity===30){
    const before=magicCount(items,prize.id);
    addMagicStack(items,magicItem(prize.id),prize.quantity,()=>fail('FULL','请为灵音绕留一些背包空间。'));
    return {changed:true,before,after:before+prize.quantity};
  }
  fail('PRIZE','请重新核对话题奖品。');
}

export function createAutumnTopics({db,requireProfile,persist,transaction,getLiveActor,now,isDeploymentDraining,reserved}){
  schema(db);
  voiceSchema(db);
  const voices=yearVoices(db);
  const authors=db.prepare('SELECT id,number FROM autumn_authors WHERE account=? AND topic=? AND period=?');
  const register=db.prepare(`INSERT INTO autumn_authors(account,topic,period,number)
    SELECT ?,?,?,coalesce(max(number),0)+1 FROM autumn_authors WHERE topic=? AND period=?`);
  const entries=db.prepare(`SELECT id,submitted,state,text FROM autumn_posts
    WHERE author=? AND state IN ('pending','approved') ORDER BY submitted DESC,rowid DESC`);
  const rejected=db.prepare("SELECT count(*) n FROM autumn_posts WHERE author=? AND state='rejected'");
  const lastWish=db.prepare('SELECT state FROM autumn_posts WHERE author=? ORDER BY submitted DESC,rowid DESC LIMIT 1');
  const send=db.prepare("INSERT INTO autumn_posts VALUES(?,?,?,?,'pending',NULL)");
  const sendExample=db.prepare("INSERT INTO autumn_posts VALUES(?,?,?,?,'approved',?)");
  const withdraw=db.prepare(`UPDATE autumn_posts SET state='withdrawn',text=NULL
    WHERE id=? AND author=? AND state IN ('pending','approved')`);
  const from=` FROM autumn_authors a JOIN autumn_posts p ON p.author=a.id
    WHERE a.topic=? AND a.period=? AND p.state='approved'`;
  const count=db.prepare('SELECT count(*) AS n'+from);
  const source=db.prepare("SELECT content FROM studio_works WHERE id=? AND account=? AND channel='paint' AND state='approved' AND content IS NOT NULL");
  const attach=db.prepare('INSERT INTO autumn_drawings(post_id,work_id) VALUES(?,?)');
  const feed=db.prepare('SELECT p.id,a.number,p.text,p.submitted'+from+' ORDER BY p.submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
  const published=db.prepare('SELECT finished,winners FROM autumn_finals WHERE topic=? AND period=?');
  const past=db.prepare('SELECT period FROM autumn_finals WHERE topic=? AND period<? ORDER BY period DESC LIMIT 3');
  const mirrorWalls=db.prepare(`SELECT DISTINCT a.period FROM autumn_authors a JOIN autumn_posts p ON p.author=a.id
    WHERE a.topic='mirror' AND a.period<? AND p.state='approved' ORDER BY a.period DESC LIMIT 3`);
  const history=db.prepare(`SELECT a.period,f.finished,r.prize,r.claim FROM autumn_authors a
    LEFT JOIN autumn_results r ON a.id=r.author LEFT JOIN autumn_finals f ON f.period=a.period AND f.topic=a.topic
    WHERE a.account=? AND a.topic=? AND a.period<? ORDER BY a.period DESC`);
  const result=db.prepare('SELECT total,prize,claim FROM autumn_results WHERE author=?');
  const redeem=db.prepare('UPDATE autumn_results SET claim=? WHERE author=? AND claim IS NULL');
  const receipt=db.prepare('SELECT digest,receipt FROM autumn_actions WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO autumn_actions VALUES(?,?,?,?)');
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server)fail('ROOM','请等待站台连接后重开话题。');
    return p;
  }
  function view({account,server},time,topic='happy',period=autumnPeriod(topic,time).start,page=1){
    const active=autumnPeriod(topic,time),round=autumnPeriod(topic,period);
    if(period!==round.start||period>active.start)fail('DATE','请重新选择话题日期。',400);
    const author=authors.get(account,topic,period),row=author&&result.get(author.id);
    const pages=Math.max(1,Math.ceil(count.get(topic,period).n/4));
    page=Math.min(page,pages);
    const dates=new Map([[active.start,{period:active.start}]]);
    if(topic==='mirror'){
      for(const x of mirrorWalls.all(active.start))dates.set(x.period,{period:x.period});
    }else for(const x of past.all(topic,active.start))dates.set(x.period,{period:x.period,finished:true});
    for(const x of history.all(account,topic,active.start))
      dates.set(x.period,{period:x.period,finished:x.finished!==null,unclaimed:!!x.prize&&!x.claim});
    if(topic==='year'){
      for(const x of voices.history(account,active.start))if(!dates.has(x.period))dates.set(x.period,x);
    }
    if(!dates.has(period))fail('DATE',topic==='mirror'?'这期愿望墙已收起，请重读本期。':'没有这期的投稿或公告。');
    const final=published.get(topic,period),finished=final?.finished??null;
    const mine=author?entries.all(author.id).map(e=>showEntry(db,e,true)):[];
    const refused=author?rejected.get(author.id).n:0;
    return {account,server,topic,period,end:round.end,now:time,current:active.start,annual:round.annual,
      open:period===active.start&&active.open&&finished===null,finished,
      number:author?.number??null,entries:mine,rejected:refused,
      ...(schoolTopic(topic)?{school:schoolView(db,topic,period,round.end,time,author,final,mine,refused)}:{}),
      dates:[...dates.values()].sort((a,b)=>b.period-a.period),page,pages,feed:feed.all(topic,period,(page-1)*4).map(e=>showEntry(db,e,false)),
      ...standings(topic,final),
      ...(topic==='year'?{ownVoice:voices.own(account,period)}:{}),
      ...(topic==='mirror'?{lastState:author?lastWish.get(author.id)?.state??null:null}:{}),
      result:row?{total:row.total,prize:JSON.parse(row.prize),claim:row.claim?JSON.parse(row.claim):null}:null};
  }
  function getAutumnTopic(account,ctx){
    return {autumn:view(current(account,ctx),now())};
  }
  function autumnTopicAction(account,body,ctx){
    return execute(account,validate(body),ctx);
  }
  function yearVoiceAction(account,body,ctx){
    const input=checkVoiceRequest(body);
    if(input.action==='listen')return voices.listen(current(account,ctx),input);
    return execute(account,input,ctx);
  }
  function execute(account,input,ctx){
    const {topic,period,action,requestId,owner,server}=input;
    if(action==='current')return {autumn:view(current(account,ctx),now(),topic)};
    if(action==='read')return {autumn:view(current(account,ctx),now(),topic,period,input.page)};
    const key=requestId.toLowerCase().replaceAll('-','');
    // Keep earlier text and award receipts replayable, including undelivered replies.
    const picture=action==='post'&&topic==='year'&&Object.hasOwn(input,'drawingId');
    const forward=action==='post'&&topic==='year'&&Object.hasOwn(input,'voiceId');
    const content=picture?{drawingId:input.drawingId}:forward?{voiceId:input.voiceId,tag:input.tag}:
      action==='voiceSend'?input.clip:input.text;
    const hash=digest([topic,period,action,owner,server,input.id,content]);
    return transaction(()=>{
      const p=current(account,ctx),time=now();
      if(owner!==account||server!==p.server)fail('ROOM','站台或账号有变，请重新确认。');
      const reply=(r,replayed)=>({autumn:view(p,time,topic,period),receipt:r,replayed,...(action==='claim'?{profile:p}:{})});
      const old=receipt.get(account,key);
      if(old){
        const r=JSON.parse(old.receipt);
        if(old.digest!==hash||r.requestId!==requestId)fail('CONFLICT','原收据与这次操作不一致。');
        return reply(r,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      let author=authors.get(account,topic,period);
      const r={topic,period,action,requestId,server,at:time,changed:false};
      if(action==='post'||action==='voiceSend'){
        const active=autumnPeriod(topic,time);
        if(period!==active.start||!active.open||published.get(topic,period))fail('CLOSED','本期已截稿，请查看新一期。');
      }
      if(action==='voiceSend'){
        r.id=voices.send(account,period,time,input.bytes);
      }else if(action==='voiceRemove'){
        voices.remove(account,period,input.id);
        r.id=input.id;
      }else if(action==='post'){
        if(!author){
          register.run(account,topic,period,topic,period);
          author=authors.get(account,topic,period);
        }
        const mine=entries.all(author.id);
        let example=false;
        if(schoolTopic(topic)){
          example=checkSchoolPost(topic,mine,rejected.get(author.id).n,input.text,time,sameDay,ideaKey);
        }else if(topic==='inventor'){
          if(mine.filter(e=>sameDay(e.submitted,time)).length>=3)
            fail('LIMIT','今天已保留三个点子，想修改可以先撤回。');
          const key=ideaKey(input.text);
          if(mine.some(e=>ideaKey(e.text)===key))fail('DUPLICATE','这个点子已经写过，换个新发明吧。');
        }else if(mine.length)fail('LIMIT','本期已有投稿，想修改可以先撤回。');
        r.id=randomUUID();
        if(picture){
          const work=source.get(input.drawingId,account);
          if(!work)fail('DRAWING','请重新选择自己在画室已通过审核的涂鸦。');
          checkDrawing(JSON.parse(work.content));
          send.run(r.id,author.id,time,'');
          attach.run(r.id,input.drawingId);
        }else if(forward){
          send.run(r.id,author.id,time,'');
          voices.forward(account,period,time,input.voiceId,r.id);
        }else if(example)sendExample.run(r.id,author.id,time,input.text,time);
        else send.run(r.id,author.id,time,input.text);
      }else if(action==='reveal'){
        const round=autumnPeriod(topic,period);
        if(!author||round.start!==period)fail('EMPTY','请用参加本期的角色查看结果。');
        publishSchool(db,round,time,{number:author.number});
      }else if(action==='withdraw'){
        if(!author||withdraw.run(input.id,author.id).changes!==1)
          fail('POST','这条投稿已撤回、已退回或不属于你。');
        r.id=input.id;
      }else{
        const final=published.get(topic,period);
        if(!final)fail('PENDING','本期还没有公布结果。');
        const row=author&&result.get(author.id);
        if(!row)fail('EMPTY','本期没有可领的奖励。');
        if(row.claim)fail('TAKEN','本期奖励已领过。');
        r.prize=JSON.parse(row.prize);
        const grantResult=schoolTopic(topic)?
          grantSchool(p,topic,r.prize,standings(topic,final).winners.includes(author.number),reserved):topic==='year'?
          grantYear(p,r.prize,standings(topic,final).winners.includes(author.number)):topic==='inventor'?
          grantInvention(p,r.prize,reserved,standings(topic,final),author.number):grant(p,r.prize,reserved);
        Object.assign(r,grantResult);
        if(redeem.run(JSON.stringify(r),author.id).changes!==1)fail('TAKEN','本期奖励已领过。');
        if(r.changed)persist(p);
      }
      save.run(account,key,hash,JSON.stringify(r));
      return reply(r,false);
    });
  }
  return {getAutumnTopic,autumnTopicAction,yearVoiceAction};
}
