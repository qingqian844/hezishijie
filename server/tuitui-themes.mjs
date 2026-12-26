// 推推 51921「十佳主题推推评选」。主题号是本机主账号管理的独立笔名。
// 开通后须再到话题中报名，公开页面不展示主盒号、昵称或盒粉名单。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

export const channelThemes=[
  ['星座','星星观察簿','和大家分享关于星座的小发现。'],
  ['生肖','十二伙伴','聊聊十二生肖里的动物故事。'],
  ['笑话','笑声收集站','给大家讲点新鲜的笑话。'],
  ['校园','课间十分钟','记下校园里有趣的一刻。'],
  ['自选','我的兴趣角','想找和我有同样爱好的盒粉。']
];
export const themeError=(kind,message,status=409)=>{throw new ApiError(status,'THEME_'+kind,message);};
export const channelId=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
export const positive=n=>Number.isSafeInteger(n)&&n>0;
const category=n=>Number.isInteger(n)&&n>=0&&n<channelThemes.length;
export function channelTitle(s){
  const bad=()=>themeError('TITLE','请用 2 到 12 个汉字或英文字母取名，不写账号和联系方式。',400);
  if(typeof s!=='string'||s.length>48)bad();
  const title=s.trim().normalize('NFC');
  if(!/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(title)||/官方|辅导员|管理员|推推活动|客服|盒号|电话|微信|邮箱|QQ|网址|https?|www/i.test(title))bad();
  return title;
}
const invalid=()=>themeError('FORM','请重新打开主题推推。',400);
function parse(q){
  if(!q||typeof q!=='object'||Array.isArray(q))invalid();
  const {action,owner,server,scene}=q;
  if(!positive(server)||typeof owner!=='string'||!owner||typeof scene!=='string'||!scene)invalid();
  const base={action,owner,server,scene};
  const fields=extra=>{
    const body={...base,...extra},keys=Object.keys(body);
    if(keys.length!==Object.keys(q).length||!keys.every(k=>Object.hasOwn(q,k)))invalid();
    return body;
  };
  if(action==='read'){
    if(!['all','following'].includes(q.tab)||!positive(q.page)||q.page>1000000)invalid();
    return fields({tab:q.tab,page:q.page});
  }
  if(action==='visit'){
    if(!channelId(q.id))invalid();
    return fields({id:q.id});
  }
  const {version,requestId}=q;
  if(!Number.isSafeInteger(version)||version<0||q.confirmed!==true||
    !channelId(requestId)&&!(typeof requestId==='string'&&/^[0-9a-f]{32}$/.test(requestId)))invalid();
  Object.assign(base,{version,requestId,confirmed:true});
  if(action==='register'){
    if(!category(q.category)||q.review!==true)invalid();
    return fields({category:q.category,title:channelTitle(q.title),review:true});
  }
  if(!channelId(q.id))invalid();
  if(action==='announce'&&q.publish===true)return fields({id:q.id,publish:true});
  if(['retire','follow','unfollow'].includes(action))return fields({id:q.id});
  invalid();
}

export function themeSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS theme_people(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,version INTEGER NOT NULL DEFAULT 0
      CHECK(version>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS theme_channels(
    number INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,
    owner TEXT NOT NULL REFERENCES theme_people(account) ON DELETE CASCADE,
    category INTEGER NOT NULL CHECK(category BETWEEN 0 AND 4),title TEXT,
    state TEXT NOT NULL CHECK(state IN ('waiting','ready','open','declined','retired')),
    created INTEGER NOT NULL,checked INTEGER,opened INTEGER,
    CHECK((state IN ('waiting','ready','open'))=(title IS NOT NULL)),
    CHECK(state<>'open' OR (opened IS NOT NULL AND checked IS NOT NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS theme_active_channel ON theme_channels(owner)
    WHERE state IN ('waiting','ready','open');
  CREATE INDEX IF NOT EXISTS theme_latest ON theme_channels(owner,number DESC);
  CREATE INDEX IF NOT EXISTS theme_list ON theme_channels(state,opened DESC,number DESC);
  CREATE TABLE IF NOT EXISTS theme_fans(
    reader TEXT NOT NULL REFERENCES theme_people(account) ON DELETE CASCADE,
    channel TEXT NOT NULL REFERENCES theme_channels(id) ON DELETE CASCADE,
    started INTEGER NOT NULL,PRIMARY KEY(reader,channel)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS theme_by_channel ON theme_fans(channel,reader);
  CREATE TABLE IF NOT EXISTS theme_operations(
    account TEXT NOT NULL REFERENCES theme_people(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS theme_stop_follow AFTER INSERT ON social_blocks BEGIN
    UPDATE theme_people SET version=version+1 WHERE account IN
      (SELECT f.reader FROM theme_fans f JOIN theme_channels c ON c.id=f.channel WHERE
        (c.owner=NEW.actor AND f.reader=NEW.target) OR (c.owner=NEW.target AND f.reader=NEW.actor));
    DELETE FROM theme_fans WHERE
     (reader=NEW.target AND channel IN (SELECT id FROM theme_channels WHERE owner=NEW.actor)) OR
     (reader=NEW.actor AND channel IN (SELECT id FROM theme_channels WHERE owner=NEW.target));
  END;
  CREATE TRIGGER IF NOT EXISTS theme_retire AFTER UPDATE OF state ON theme_channels
    WHEN NEW.state='retired' BEGIN
     UPDATE theme_people SET version=version+1 WHERE account IN (SELECT reader FROM theme_fans WHERE channel=OLD.id);
     DELETE FROM theme_fans WHERE channel=OLD.id;
    END;`);
}
export const visibleChannel=` FROM theme_channels c
 WHERE c.state='open' AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
 (b.actor=c.owner AND b.target=?1) OR (b.target=c.owner AND b.actor=?1))`;
export const fanCheck='EXISTS(SELECT 1 FROM theme_fans f WHERE f.channel=c.id AND f.reader=?1)';
export const fanCount='(SELECT count(*) FROM theme_fans f WHERE f.channel=c.id)';
export const channelFields='c.id,c.number,c.category,c.title,c.owner=?1 AS mine,'+fanCheck+' AS following,'+fanCount+' AS fans';
const format=row=>({...row,mine:!!row.mine,following:!!row.following});

export function createThemes({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak,beforeRetire}){
  themeSchema(db);
  const version=db.prepare('SELECT version FROM theme_people WHERE account=?');
  const current=db.prepare(`SELECT id,number,title,state,category,${fanCount} AS fans
    FROM theme_channels c WHERE c.owner=? ORDER BY number DESC LIMIT 1`);
  const publicOne=db.prepare('SELECT '+channelFields+visibleChannel+' AND c.id=?2');
  const lists={};
  for(const tab of ['all','following']){
    const from=visibleChannel+(tab==='all'?'':' AND '+fanCheck);
    lists[tab]={
      total:db.prepare('SELECT count(*) AS n'+from),
      list:db.prepare('SELECT '+channelFields+from+' ORDER BY c.opened DESC,c.number DESC LIMIT 4 OFFSET ?2')
    };
  }
  function lookup(account,id){
    const row=publicOne.get({'?1':account,'?2':id});
    if(!row)themeError('GONE','这个主题号暂时不能查看。');
    return format(row);
  }
  function view(p,b){
    const {account,server,scene}=p;
    const header={account,server,scene,version:version.get(account)?.version??0,
      themes:channelThemes.map(([label,title,note])=>({label,title,note})),mine:current.get(account)??null};
    if(b.action==='visit')return {...header,channel:lookup(account,b.id)};
    const tab=b.tab||'all',query=lists[tab],values={'?1':account};
    const pages=Math.max(1,Math.ceil(query.total.get(values).n/4)),page=Math.min(pages,b.page||1);
    return {...header,tab,page,pages,rows:query.list.all({...values,'?2':(page-1)*4}).map(format)};
  }

  const start=db.prepare('INSERT INTO theme_people(account) VALUES(?) ON CONFLICT DO NOTHING');
  const advance=db.prepare('UPDATE theme_people SET version=version+1 WHERE account=? AND version=?');
  const previous=db.prepare('SELECT digest,receipt FROM theme_operations WHERE account=? AND request_id=?');
  const receipt=db.prepare('INSERT INTO theme_operations VALUES(?,?,?,?)');
  const apply=db.prepare(`INSERT INTO theme_channels(id,owner,category,title,state,created,checked) VALUES(?,?,?,?,?,?,?)`);
  const announce=db.prepare("UPDATE theme_channels SET state='open',opened=? WHERE id=? AND owner=? AND state='ready'");
  const retire=db.prepare("UPDATE theme_channels SET state='retired',title=NULL WHERE id=? AND owner=? AND state IN ('waiting','ready','open')");
  const follow=db.prepare('INSERT INTO theme_fans VALUES(?,?,?)');
  const remove=db.prepare('DELETE FROM theme_fans WHERE reader=? AND channel=?');
  function change(p,b,r,ctx){
    const {account}=p;
    if(b.action==='register'){
      const last=current.get(account);
      if(last&&!['declined','retired'].includes(last.state))themeError('EXISTS','你已有一个主题号。');
      assertCanSpeak(account,ctx.ip);
      const ready=b.title===channelThemes[b.category][1];
      r.id=randomUUID();r.state=ready?'ready':'waiting';
      apply.run(r.id,account,b.category,b.title,r.state,r.at,ready?r.at:null);return;
    }
    r.id=b.id;
    if(b.action==='announce'){
      assertCanSpeak(account,ctx.ip);
      if(announce.run(r.at,b.id,account).changes!==1)themeError('ANNOUNCE','请选择自己已通过的主题名。');
      r.state='open';return;
    }
    if(b.action==='retire'){
      beforeRetire?.(p,b.id,r.at);
      if(retire.run(b.id,account).changes!==1)themeError('OWNER','请核对自己的主题号。');
      r.state='retired';return;
    }
    const channel=lookup(account,b.id);
    if(channel.mine)themeError('SELF','不能给自己当盒粉。');
    if(channel.following===(b.action==='follow'))themeError('FOLLOW','关注有变化，请刷新。');
    if(b.action==='follow')follow.run(account,b.id,r.at);
    else remove.run(account,b.id);
    r.following=b.action==='follow';
  }
  function themeAction(account,input,ctx){
    const b=parse(input);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||live.scene!==p.scene||live.server!==p.server||b.owner!==account||p.server!==b.server||p.scene!==b.scene)
        themeError('ROOM','请等当前角色和站台连接好。');
      const page=()=>view(p,b);
      if(!b.requestId)return {desk:page()};
      const key=b.requestId.replaceAll('-',''),digest=createHash('sha256').update(JSON.stringify(b)).digest('hex');
      const before=previous.get(account,key);
      if(before){
        if(before.digest!==digest)themeError('CONFLICT','不能改写已有回单。');
        return {desk:page(),receipt:JSON.parse(before.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())themeError('PAUSE','正在更新，请稍后再试。',503);
      start.run(account);
      if(advance.run(account,b.version).changes!==1)themeError('STALE','主题号有变化，请刷新。');
      const r={requestId:b.requestId,action:b.action,at:now(),scene:p.scene,server:p.server,version:b.version+1};
      change(p,b,r,ctx);
      receipt.run(account,key,digest,JSON.stringify(r));
      return {desk:page(),receipt:r,replayed:false};
    });
  }
  return {themeAction};
}
