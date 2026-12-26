// 主题号以开通时的名称和编号署名，关注只改变读者自己的订阅列表。
// 先依照当前屏蔽和停办状态过滤，再统计页数。每天五个可编辑的例子均为本机新写。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {positive,channelId,visibleChannel,channelFields,fanCheck} from './tuitui-themes.mjs';
import {createThemeForwards,validTarget,forwardFilter,forwardOrder} from './theme-forward.mjs';
import {dailyExamples} from './theme-examples.mjs';

export const themeDay=ms=>Math.floor((ms+8*3600000)/86400000);
const fail=(kind,message,status=409)=>{throw new ApiError(status,'THEMEPOST_'+kind,message);};
export function themeWords(value){
  if(typeof value!=='string'||value.length>640||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(value))
    fail('TEXT','请写一行纯文字。',400);
  const text=value.trim().normalize('NFC');
  if(!/\p{L}/u.test(text)||[...text].length>200)fail('TEXT','请写 1 到 200 字。',400);
  const flat=text.normalize('NFKC').replace(/\s/gu,'');
  if(/https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(flat))
    fail('TEXT','正文请勿包含账号、网址或联系方式。',400);
  return text;
}
function parse(q){
  const bad=()=>fail('FORM','请重新打开主题推推。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {action,owner,server,scene,channel,post}=q;
  if(!positive(server)||!owner||typeof owner!=='string'||!scene||typeof scene!=='string')bad();
  const base={action,owner,server,scene};
  const fields=extra=>{
    const body={...base,...extra},keys=Object.keys(body);
    if(keys.length!==Object.keys(q).length||!keys.every(k=>Object.hasOwn(q,k)))bad();
    return body;
  };
  if(action==='read'){
    const {page,tab}=q;
    if(!['latest','following','mine','channel','featured'].includes(tab)||!positive(page)||page>1000000)bad();
    if(tab!=='channel')return fields({page,tab});
    if(!channelId(channel))bad();
    return fields({page,tab,channel});
  }
  if(action==='article'){
    if(!channelId(post))bad();
    return fields({post});
  }
  const {requestId,revision}=q;
  if(!channelId(channel)||!Number.isSafeInteger(revision)||revision<0||q.confirmed!==true||
    !channelId(requestId)&&!(typeof requestId==='string'&&/^[a-f0-9]{32}$/.test(requestId)))bad();
  Object.assign(base,{requestId,channel,revision,confirmed:true});
  if(action==='forward'&&channelId(post)&&validTarget(q.target))return fields({post,target:q.target});
  if(action==='withdraw'&&channelId(post))return fields({post});
  if(action==='send'&&Number.isSafeInteger(q.day)&&q.publish===true)
    return fields({text:themeWords(q.text),day:q.day,publish:true});
  bad();
}

function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_notebooks(
    channel TEXT PRIMARY KEY REFERENCES theme_channels(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS theme_entries(
    id TEXT PRIMARY KEY,channel TEXT NOT NULL REFERENCES theme_notebooks(channel) ON DELETE CASCADE,
    day INTEGER NOT NULL,sent INTEGER NOT NULL,checked INTEGER,words TEXT,
    state TEXT NOT NULL CHECK(state IN ('waiting','published','declined','withdrawn','closed')),
    CHECK((state IN ('published','waiting'))=(words IS NOT NULL)),
    CHECK(state<>'published' OR checked IS NOT NULL)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS theme_posts_recent ON theme_entries(state,checked DESC);
  CREATE INDEX IF NOT EXISTS theme_posts_period ON theme_entries(channel,day,state);
  CREATE UNIQUE INDEX IF NOT EXISTS theme_posts_unique ON theme_entries(channel,day,words)
    WHERE state IN ('published','waiting');
  CREATE TABLE IF NOT EXISTS theme_stream_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS theme_stop_stream AFTER UPDATE OF state ON theme_channels
    WHEN NEW.state='retired' AND OLD.state='open' BEGIN
      UPDATE theme_entries SET state='closed',words=NULL
        WHERE channel=OLD.id AND state IN ('waiting','published');
    END;`);
}
export const publicThemeEntries=` FROM theme_entries e JOIN theme_channels c ON c.id=e.channel
 WHERE e.state='published' AND e.channel IN (SELECT c.id${visibleChannel})`;
const mineFrom=` FROM theme_entries e JOIN theme_channels c ON c.id=e.channel
 WHERE c.owner=?1 AND c.state='open'`;
const entryFields=channelFields+',e.id AS post,e.day,e.words AS text,e.state';
const show=row=>({...row,mine:!!row.mine,following:!!row.following});

export function createThemeStream({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  init(db);
  const {decorate,requestForward}=createThemeForwards(db,fail);
  const story=row=>decorate(show(row));
  const current=db.prepare('SELECT '+channelFields+visibleChannel+' AND c.owner=?1');
  const target=db.prepare('SELECT '+channelFields+visibleChannel+' AND c.id=?2');
  const book=db.prepare('SELECT revision FROM theme_notebooks WHERE channel=?');
  const tally=db.prepare("SELECT count(*) AS n FROM theme_entries WHERE channel=? AND day=? AND state='published'");
  const find=db.prepare('SELECT '+entryFields+publicThemeEntries+' AND e.id=?2');
  const personal=db.prepare('SELECT '+entryFields+mineFrom+' AND e.id=?2');
  const lists={};
  for(const [tab,from] of Object.entries({latest:publicThemeEntries,following:publicThemeEntries+' AND '+fanCheck,
    featured:publicThemeEntries+forwardFilter,mine:mineFrom,channel:publicThemeEntries+' AND c.id=?2'})){
    const offset=tab==='channel'?'?3':'?2';
    const order=tab==='featured'?forwardOrder:tab==='mine'?'e.rowid DESC':'e.checked DESC,e.rowid DESC';
    lists[tab]={count:db.prepare('SELECT count(*) AS n'+from),
      query:db.prepare('SELECT '+entryFields+from+' ORDER BY '+order+' LIMIT 3 OFFSET '+offset),offset};
  }
  function view(p,b,day){
    const {account,server,scene}=p,values={'?1':account};
    const own=current.get(values);
    const editor=own?{...show(own),revision:book.get(own.id)?.revision??0,today:tally.get(own.id,day).n,
      examples:dailyExamples(own.category,day)}:null;
    const intro={account,server,scene,day,editor};
    if(b.action==='article'){
      const v={...values,'?2':b.post};
      const entry=personal.get(v)||find.get(v);
      if(!entry)fail('GONE','这条推推已收起或不能查看。');
      return {...intro,entry:story(entry)};
    }
    const tab=b.tab||'mine',s=lists[tab];
    if(tab==='channel'){
      values['?2']=b.channel;
      const channel=target.get(values);
      if(!channel)fail('GONE','暂时看不到这个主题号。');
      intro.channel=show(channel);
    }
    const pages=Math.max(1,Math.ceil(s.count.get(values).n/3)),page=Math.min(pages,b.page||1);
    const rows=s.query.all({...values,[s.offset]:(page-1)*3}).map(story);
    return {...intro,page,pages,tab,rows};
  }

  const start=db.prepare('INSERT INTO theme_notebooks(channel) VALUES(?) ON CONFLICT DO NOTHING');
  const advance=db.prepare('UPDATE theme_notebooks SET revision=revision+1 WHERE channel=? AND revision=?');
  const previous=db.prepare('SELECT digest,receipt FROM theme_stream_actions WHERE account=? AND request_id=?');
  const receipt=db.prepare('INSERT INTO theme_stream_actions VALUES(?,?,?,?)');
  const insert=db.prepare('INSERT INTO theme_entries(id,channel,day,sent,checked,words,state) VALUES(?,?,?,?,?,?,?)');
  const withdraw=db.prepare(`UPDATE theme_entries SET state='withdrawn',words=NULL
    WHERE id=? AND channel=? AND state IN ('published','waiting')`);
  const duplicate=db.prepare(`SELECT 1 FROM theme_entries
    WHERE channel=? AND day=? AND words=? AND state IN ('published','waiting')`);
  function themePostAction(account,input,ctx){
    const b=parse(input);
    return transaction(()=>{
      const p=requireProfile(account),time=now(),day=themeDay(time);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.server!==p.server||live.scene!==p.scene||b.server!==p.server||b.scene!==p.scene||b.owner!==account)
        fail('ROOM','请等当前角色和站台连接好。');
      const page=()=>view(p,b,day);
      if(!b.requestId)return {stream:page()};
      const key=b.requestId.replaceAll('-',''),hash=createHash('sha256').update(JSON.stringify(b)).digest('hex');
      const old=previous.get(account,key);
      if(old){
        if(old.digest!==hash)fail('CONFLICT','请求与原单不一致。');
        return {stream:page(),receipt:JSON.parse(old.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const own=current.get({'?1':account});
      if(!own||own.id!==b.channel)fail('OWNER','请先用自己的主题号报名。');
      start.run(own.id);
      if(advance.run(b.channel,b.revision).changes!==1)fail('STALE','稿件有变化，请刷新。');
      const r={requestId:b.requestId,action:b.action,server:p.server,scene:p.scene,at:time,
        revision:b.revision+1,channel:b.channel};
      if(b.action==='send'){
        if(day!==b.day)fail('DAY','日期已变化，请核对今天的主题推推。');
        if(duplicate.get(b.channel,day,b.text))fail('COPY','今天已经发过这段文字。');
        assertCanSpeak(account,ctx.ip);
        const sample=dailyExamples(own.category,day).includes(b.text);
        r.post=randomUUID();r.state=sample?'published':'waiting';
        insert.run(r.post,b.channel,day,time,sample?time:null,b.text,r.state);
      }else if(b.action==='forward'){
        assertCanSpeak(account,ctx.ip);
        Object.assign(r,requestForward(b,time));
      }else{
        if(withdraw.run(b.post,b.channel).changes!==1)fail('GONE','没有可撤回的本人推推。');
        r.post=b.post;r.state='withdrawn';
      }
      receipt.run(account,key,hash,JSON.stringify(r));
      return {stream:page(),receipt:r,replayed:false};
    });
  }
  return {themePostAction};
}
