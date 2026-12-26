// 推推访谈第一期。本人从画室选已审核作品，同意后才交本机主持人选角。
// 推荐只给当前好友一张邀请，主持人和观众均看不到推荐关系。
import {createHash,randomUUID} from 'node:crypto';
import {createArtistAwards} from './artist-awards.mjs';
import {createArtistPosts} from './artist-posts.mjs';
import {ApiError} from './auth.mjs';
import {checkDrawing} from './studio-sketches.mjs';

export const skills=['我擅长搭配颜色','我常观察小动物','我喜欢画风景','我用图画讲故事'];
export const introductions=['画之前，我会先在纸上排一排。','我喜欢先画大轮廓，再添细节。',
  '我会对着实物练习，找一找光影。','试着换一种配色，常常会有新发现。'];
const validId=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const index=(xs,n)=>Number.isInteger(n)&&n>=0&&n<xs.length;
const pos=n=>Number.isSafeInteger(n)&&n>0;
function fail(key,text,status=409){throw new ApiError(status,'ARTIST_'+key,text);}
function parse(q){
  const bad=()=>fail('FORM','请核对访谈室的选项。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,scene,server,action}=q;
  if(typeof owner!=='string'||!owner||typeof scene!=='string'||!scene||!pos(server))bad();
  const common={owner,scene,server,action};
  const take=(data={})=>{
    const b={...common,...data};
    if(Object.keys(q).length!==Object.keys(b).length||!Object.keys(b).every(k=>Object.hasOwn(q,k)))bad();
    return b;
  };
  if(action==='read')return take();
  if(action==='drawings'){
    if(!pos(q.page)||q.page>10000)bad();
    return take({page:q.page});
  }
  const {requestId,version}=q;
  if(!validId(requestId)&&!(typeof requestId==='string'&&/^[a-f0-9]{32}$/.test(requestId))||
     !Number.isSafeInteger(version)||version<0||q.confirmed!==true)bad();
  Object.assign(common,{requestId,version,confirmed:true});
  if(['decline','cancel','withdraw'].includes(action)){
    if(!validId(q.id))bad();
    return take({id:q.id});
  }
  const {via,skill,link,friend,invite,work,intro,publish}=q;
  if(!['teacher','push'].includes(via)||!index(skills,skill))bad();
  if(action==='recommend'){
    if(!pos(link)||typeof friend!=='string'||!friend)bad();
    return take({via,skill,link,friend});
  }
  if(action!=='apply'||invite!==null&&!validId(invite)||!validId(work)||!index(introductions,intro)||publish!==true)bad();
  return take({via,skill,invite,work,intro,publish});
}
function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS artist_readers(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS artist_invitations(
    id TEXT PRIMARY KEY,
    author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    peer TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    link INTEGER NOT NULL REFERENCES friend_requests(id) ON DELETE CASCADE,
    via TEXT NOT NULL CHECK(via IN ('push','teacher')),
    skill INTEGER NOT NULL CHECK(skill BETWEEN 0 AND 3),sent INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('waiting','used','declined','cancelled','closed')),
    CHECK(author<>peer), UNIQUE(author,link)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS artist_inbox ON artist_invitations(peer,state);
  CREATE TRIGGER IF NOT EXISTS artist_drop_invites AFTER DELETE ON friendships BEGIN
    UPDATE artist_invitations SET state='closed' WHERE state='waiting'
      AND ((author=OLD.account_low AND peer=OLD.account_high)
        OR (author=OLD.account_high AND peer=OLD.account_low));
  END;
  CREATE TABLE IF NOT EXISTS artist_visits(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES artist_readers(account) ON DELETE CASCADE,
    work TEXT REFERENCES studio_works(id) ON DELETE CASCADE,via TEXT CHECK(via IN ('push','teacher')),
    skill INTEGER CHECK(skill BETWEEN 0 AND 3),intro INTEGER CHECK(intro BETWEEN 0 AND 3),
    sent INTEGER NOT NULL,reviewed INTEGER,seat INTEGER UNIQUE CHECK(seat BETWEEN 1 AND 3),
    state TEXT NOT NULL CHECK(state IN ('pending','guest','declined','withdrawn','closed')),
    CHECK((state='guest')=(seat IS NOT NULL)),
    CHECK((state IN ('pending','guest'))=(work IS NOT NULL)),
    CHECK((work IS NOT NULL)=(skill IS NOT NULL) AND (work IS NOT NULL)=(intro IS NOT NULL) AND (work IS NOT NULL)=(via IS NOT NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS artist_one_visit ON artist_visits(account) WHERE state IN ('pending','guest');
  CREATE INDEX IF NOT EXISTS artist_drawing ON artist_visits(work);
  CREATE TRIGGER IF NOT EXISTS artist_unhang AFTER UPDATE OF state,content ON studio_works
    WHEN OLD.channel='paint' AND (NEW.state<>'approved' OR NEW.content IS NOT OLD.content) BEGIN
      UPDATE artist_readers SET version=version+1 WHERE account IN (SELECT account FROM artist_visits WHERE work=OLD.id);
      UPDATE artist_visits SET work=NULL,via=NULL,skill=NULL,intro=NULL,seat=NULL,state='closed' WHERE work=OLD.id;
    END;
  CREATE TABLE IF NOT EXISTS artist_actions(
    account TEXT NOT NULL REFERENCES artist_readers(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
  ) STRICT;`);
}

export function createArtistTalk({db,persist,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  init(db);
  const start=db.prepare('INSERT INTO artist_readers(account) VALUES(?) ON CONFLICT DO NOTHING');
  const find=db.prepare('SELECT version FROM artist_readers WHERE account=?');
  const advance=db.prepare('UPDATE artist_readers SET version=version+1 WHERE account=? AND version=?');
  const previous=db.prepare('SELECT digest,receipt FROM artist_actions WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO artist_actions VALUES(?,?,?,?)');
  const shown=` FROM artist_visits a JOIN studio_works w ON a.work=w.id AND a.account=w.account
    WHERE a.state='guest' AND w.channel='paint' AND w.state='approved' AND w.content IS NOT NULL`;
  const unseen=who=>` AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=?1 AND s.target=${who})
    AND NOT EXISTS(SELECT 1 FROM social_blocks s WHERE s.actor=${who} AND s.target=?1)`;
  const stage=db.prepare('SELECT a.id,a.seat,a.skill,a.intro,a.account=?1 AS mine,w.content'+shown+
    unseen('a.account')+' ORDER BY a.seat');
  const me=db.prepare(`SELECT a.id,a.state,a.seat,a.skill,a.intro,a.via,w.content
    FROM artist_visits a LEFT JOIN studio_works w ON a.work=w.id AND a.account=w.account
      AND w.channel='paint' AND w.state='approved' WHERE a.account=? ORDER BY a.rowid DESC LIMIT 1`);
  const paintings=" FROM studio_works WHERE account=? AND channel='paint' AND state='approved' AND content IS NOT NULL";
  const exists=db.prepare('SELECT 1'+paintings+' AND id=?');
  const count=db.prepare('SELECT count(*) AS n'+paintings);
  const art=db.prepare('SELECT id,content'+paintings+' ORDER BY reviewed_at DESC,id DESC LIMIT 3 OFFSET ?');
  const choices=db.prepare(`SELECT r.id AS link,u.account,json_extract(u.profile,'$.name') AS name,
    NOT EXISTS(SELECT 1 FROM artist_invitations i WHERE i.author=?1 AND i.link=r.id) AS fresh
    FROM friendships f JOIN friend_requests r ON r.id=(
      SELECT max(id) FROM friend_requests WHERE account_low=f.account_low AND account_high=f.account_high AND state='accepted')
    JOIN users u ON u.account=CASE WHEN f.account_low=?1 THEN f.account_high ELSE f.account_low END
    WHERE (f.account_low=?1 OR f.account_high=?1)`+unseen('u.account')+' ORDER BY r.id DESC');
  const invitations=db.prepare(`SELECT id,author,peer,via,link,skill FROM artist_invitations
    WHERE (author=? OR peer=?) AND state='waiting' ORDER BY rowid DESC`);
  const invite=db.prepare("INSERT INTO artist_invitations VALUES(?,?,?,?,?,?,?,'waiting')");
  const resolve=db.prepare("UPDATE artist_invitations SET state=? WHERE id=? AND state='waiting'");
  const register=db.prepare(`INSERT INTO artist_visits(id,account,work,via,skill,intro,sent,state)
    VALUES(?,?,?,?,?,?,?,'pending')`);
  const remove=db.prepare(`UPDATE artist_visits SET work=NULL,via=NULL,skill=NULL,intro=NULL,seat=NULL,state='withdrawn'
    WHERE account=? AND id=? AND state IN ('pending','guest')`);
  function friends(account){
    const roster=choices.all({'?1':account});
    const valid=new Map(roster.map(v=>[v.link,v]));
    const notes=[];
    for(const row of invitations.all(account,account)){
      const mine=row.author===account,peer=valid.get(row.link);
      if(peer&&peer.account===(mine?row.peer:row.author))
        notes.push({id:row.id,via:row.via,skill:row.skill,name:peer.name,mine});
    }
    return {notes,roster};
  }
  const withArt=({content,...v})=>({...v,art:content?checkDrawing(JSON.parse(content)):null});
  function view(p,b){
    const {account,server,scene}=p;
    const result={account,server,scene,version:find.get(account)?.version??0};
    if(b.action==='drawings'){
      const pages=Math.max(1,Math.ceil(count.get(account).n/3)),page=Math.min(b.page,pages);
      return {...result,page,pages,pictures:art.all(account,(page-1)*3).map(withArt)};
    }
    const {notes,roster}=friends(account),mine=me.get(account);
    const guests=stage.all({'?1':account}).map(g=>({...withArt(g),mine:!!g.mine}));
    return {...result,skills,introductions,guests,notes,mine:mine?withArt(mine):null,
      friends:roster.filter(r=>r.fresh).map(({link,name})=>({link,name}))};
  }

  function action(p,b,r,ctx){
    const account=p.account;
    const resolved=state=>{
      const id=state==='used'?b.invite:b.id;
      const note=friends(account).notes.find(n=>n.id===id);
      if(!note||note.mine!==(state==='cancelled')||state==='used'&&note.via!==b.via||
         resolve.run(state,id).changes!==1)fail('NOTE','这份推荐已经变化，请重读推荐信。');
    };
    switch(b.action){
      case 'recommend':{
        const peer=choices.all({'?1':account}).find(row=>row.link===b.link&&row.fresh&&row.name===b.friend);
        if(!peer)fail('FRIEND','好友名单或推荐情况有变化，请重新选择。');
        assertCanSpeak(account,ctx.ip);
        r.id=randomUUID();
        invite.run(r.id,account,peer.account,peer.link,b.via,b.skill,r.at);
        break;
      }
      case 'cancel':case 'decline':
        resolved(b.action==='cancel'?'cancelled':'declined');r.id=b.id;
        break;
      case 'apply':{
        if(['pending','guest'].includes(me.get(account)?.state))fail('JOINED','请先看看自己的报名进度。');
        if(!exists.get(account,b.work))fail('WORK','请选择本人在画室通过审核的作品。');
        assertCanSpeak(account,ctx.ip);
        if(b.invite!==null)resolved('used');
        r.id=randomUUID();
        register.run(r.id,account,b.work,b.via,b.skill,b.intro,r.at);
        break;
      }
      case 'withdraw':
        if(remove.run(account,b.id).changes!==1)fail('GONE','本人的报名已经变化。');
        r.id=b.id;
        break;
      default:fail('FORM','请重新选择操作。',400);
    }
  }
  function artistTalkAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||b.owner!==account||b.scene!==p.scene||b.server!==p.server||
         live.server!==p.server||live.scene!==p.scene)fail('ROOM','请等当前角色和站台连接好再试。');
      const board=()=>view(p,b);
      if(b.action==='read'||b.action==='drawings')return {artists:board()};
      const key=b.requestId.replaceAll('-',''),hash=createHash('sha256').update(JSON.stringify(b)).digest('hex');
      const old=previous.get(account,key);
      if(old){
        if(old.digest!==hash)fail('CONFLICT','这张回单的内容有变化。');
        return {artists:board(),receipt:JSON.parse(old.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      start.run(account);
      if(advance.run(account,b.version).changes!==1)fail('STALE','访谈进度有变化，请重读访谈室。');
      const receipt={requestId:b.requestId,action:b.action,version:b.version+1,at:now(),server:p.server,scene:p.scene};
      action(p,b,receipt,ctx);
      save.run(account,key,hash,JSON.stringify(receipt));
      return {artists:board(),receipt,replayed:false};
    });
  }
  const posts=createArtistPosts({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak});
  const awards=createArtistAwards({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,persist});
  return {artistTalkAction,...posts,...awards};
}
