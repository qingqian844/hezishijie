import {randomUUID,createHash} from 'node:crypto';
import {createGuideColumns} from './guide-columns.mjs';
import {ApiError} from './auth.mjs';
import {checkStory} from './studio-stories.mjs';
import {guideTopics,choices,sheetData,readGuide} from './guide-desk-topics.mjs';

const cap='10262';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const uid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
function fail(key,text,status=409){throw new ApiError(status,'GUIDES_'+key,text);}
function bad(){fail('FORM','请核对报名表和试写稿。',400);}
function exact(b,keys){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||
     keys.some(k=>!Object.hasOwn(b,k)))bad();
}
function form(f){
  const keys=['since','time','skill','topic','kind'];
  const custom=f?.kind==='own';
  exact(f,keys.concat(custom?['title','text']:['order']));
  for(const [k,v]of Object.entries(choices))if(!nat(f[k])||f[k]>=v.length)bad();
  if(typeof f.topic!=='string'||!Object.hasOwn(guideTopics,f.topic))bad();
  const clean=Object.fromEntries(keys.map(k=>[k,f[k]]));
  if(custom){
    const draft=checkStory({title:f.title,text:f.text});
    const compact=(draft.title+' '+draft.text).normalize('NFKC').replace(/\s/gu,'');
    if(/https?:|www\.|[\w+.\-]+@[\w.\-]+\.|\d{7}|(?:微信|电话|手机|住址|QQ|邮箱|盒号)[:：]?\w/iu.test(compact))
      fail('TEXT','请不要填写联系方式、账号或链接。',400);
    return {...clean,...draft};
  }
  const v=f.order;
  if(clean.kind!=='cards'||!Array.isArray(v)||v.length>3||v.length!==new Set(v).size||
     !Array.from(v).every(i=>nat(i)&&i<4))bad();
  return {...clean,order:[...v]};
}
function parse(q){
  const keys=['action','owner','scene','server','version','requestId','confirmed'];
  if(q?.action==='save'||q?.action==='apply')keys.push('form');
  else if(!['clear','claim'].includes(q?.action))bad();
  exact(q,keys);
  const {action,owner,scene,server,version,requestId,confirmed}=q;
  if(!uid(requestId)||scene!=='book'||!nat(version)||!nat(server)||!server||
    typeof owner!=='string'||!owner||confirmed!==true)bad();
  return {action,owner,scene,server,version,requestId,confirmed,...(keys.includes('form')?{form:form(q.form)}:{})};
}
function verifyCards(pack){
  const {key,clues}=guideTopics[pack.topic];
  const wrong=key.findIndex((n,i)=>pack.order[i]!==n);
  if(wrong!==-1)fail('ORDER','第'+(wrong+1)+'段再想想。'+clues[wrong],400);
}

// 报名表只对本人和本机审稿者可见。自写稿不会自动入选。
export function createGuideDesk({db,transaction,requireProfile,getLiveActor,now,persist,isDeploymentDraining,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS guide_desks(
    number INTEGER PRIMARY KEY AUTOINCREMENT,
    account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
    state TEXT NOT NULL DEFAULT 'empty' CHECK(state IN ('empty','draft','pending','accepted','declined','withdrawn')),
    form TEXT CHECK(form IS NULL OR json_valid(form)),
    submission TEXT UNIQUE,updated INTEGER NOT NULL,
    admitted INTEGER,claim TEXT CHECK(claim IS NULL OR json_valid(claim)),
    CHECK((state='accepted')=(admitted IS NOT NULL)),
    CHECK(claim IS NULL OR admitted IS NOT NULL),
    CHECK((state='pending')=(submission IS NOT NULL)),
    CHECK(state='accepted' OR (form IS NOT NULL)=(state IN ('draft','pending')))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS guide_desk_actions(
    account TEXT NOT NULL REFERENCES guide_desks(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;`);
  const one=db.prepare('SELECT * FROM guide_desks WHERE account=?');
  const add=db.prepare('INSERT INTO guide_desks(account,updated) VALUES (?,?)');
  const write=db.prepare(`UPDATE guide_desks SET version=version+1,state=?,form=?,submission=?,updated=?,admitted=?,claim=?
    WHERE account=? AND version=?`);
  const past=db.prepare('SELECT digest,receipt FROM guide_desk_actions WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO guide_desk_actions VALUES(?,?,?,?)');
  function actor(account,ctx){
    const p=requireProfile(account);
    const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='book'||live.scene!=='book'||live.server!==p.server||p.visitOwner||live.owner||
       p.visitTeamId!=null||live.teamId!=null)fail('ROOM','请到盒子书屋，等站台连好再来。');
    return p;
  }
  function page(p){
    const {account,scene,server}=p,d=one.get(account),pack=d?.form?form(JSON.parse(d.form)):null;
    return {account,scene,server,number:d?.number??null,version:d?.version??0,state:d?.state??'empty',
      updated:d?.updated??null,admitted:d?.admitted??null,form:pack,
      sample:pack?readGuide(pack):null,claim:d?.claim?JSON.parse(d.claim):null,...sheetData()};
  }
  function accept(d,b,r){
    if(d.state==='pending'||d.state==='accepted')fail('LOCKED','这一份已送审或已入选。');
    d.form=JSON.stringify(b.form);
    if(b.action==='save'){d.state='draft';return;}
    if(b.form.kind==='own'){
      d.state='pending';d.submission=randomUUID();return;
    }
    verifyCards(b.form);
    d.state='accepted';d.admitted=r.at;
  }
  function clear(d){
    if(d.form===null)fail('EMPTY','已经没有报名稿。');
    d.form=null;d.submission=null;
    if(d.state!=='accepted')d.state='withdrawn';
  }
  function give(p,d,r){
    if(d.state!=='accepted'||d.claim!==null)fail('PRIZE','请先核对入选和领帽记录。');
    const caps=p.inventory.caps;
    r.state=d.state;r.hat=cap;
    r.kept=caps.some(row=>String(row[0])===cap)||!!reserved(p.account,cap);
    if(!r.kept){
      if(caps.length>=10000)fail('FULL','请先给攻略团帽留一个位置。');
      caps.push([cap,'攻略团帽',0,'Infinity']);
      persist(p);
    }
    r.revision=p.revision;
    d.claim=JSON.stringify(r);
  }
  function getGuideDesk(account,ctx){
    return {guides:page(actor(account,ctx))};
  }
  function guideDeskAction(account,raw,ctx){
    const b=parse(raw),{action,server,requestId,version}=b;
    const key=requestId.replaceAll('-','');
    const digest=createHash('sha256').update(JSON.stringify(b)).digest('hex');
    return transaction(()=>{
      const p=actor(account,ctx);
      if(b.owner!==p.account||server!==p.server)fail('ROOM','角色或站台有变化，请重新打开。');
      const reply=(receipt,replayed)=>({guides:page(p),receipt,replayed,...(action==='claim'?{profile:p}:{})});
      const old=past.get(account,key);
      if(old){
        if(old.digest!==digest)fail('CONFLICT','这次操作和原收据不一致。');
        return reply(JSON.parse(old.receipt),true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const at=now();
      if(!one.get(account))add.run(account,at);
      const d=one.get(account);
      if(version!==d.version)fail('STALE','报名进度有变化，请先刷新。');
      const r={action,server,scene:'book',at,number:d.number,requestId,version:version+1};
      if(action==='claim')give(p,d,r);
      else if(action==='clear')clear(d);
      else accept(d,b,r);
      r.state=d.state;
      if(write.run(d.state,d.form,d.submission,at,d.admitted,d.claim,account,version).changes!==1)
        fail('STALE','请刷新报名记录。');
      save.run(account,key,digest,JSON.stringify(r));
      return reply(r,false);
    });
  }
  const columns=createGuideColumns({db,transaction,actor,now,persist,isDeploymentDraining});
  return {getGuideDesk,guideDeskAction,...columns};
}
