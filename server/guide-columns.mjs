// 招募公告有署名、选为优秀后按篇奖励和盒报推荐。本机稿件需要单独送审。
// 试写稿、报名表均不进入专栏。离线审稿只评定这一次提交。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkStory} from './studio-stories.mjs';
import {guideTopics,readGuide} from './guide-desk-topics.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';

const nat=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
const digest=v=>createHash('sha256').update(v).digest('hex');
const short=v=>v.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Z}]/gu,'');
const exercises=new Set(Object.entries(guideTopics).map(([topic,t])=>short(readGuide({topic,order:t.key}).text)));
const subjects=['rush','course','pollen','free'];
function fail(code,message,status=409){throw new ApiError(status,'COLUMN_'+code,message);}
function parse(q){
  const bad=()=>fail('FORM','请重新核对攻略专栏的操作。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {owner,scene,server,action}=q;
  if(typeof owner!=='string'||!owner||scene!=='book'||!nat(server)||!server)bad();
  const keys=['owner','scene','server','action'];
  const exact=(...rest)=>{
    const all=keys.concat(rest);
    if(Object.keys(q).length!==all.length||!all.every(k=>Object.hasOwn(q,k)))bad();
  };
  if(action==='read'){
    exact('shelf','page');
    if(!['mine','all','best'].includes(q.shelf)||!nat(q.page)||q.page<1||q.page>1000000)bad();
    return {owner,scene,server,action,shelf:q.shelf,page:q.page};
  }
  keys.push('requestId','version','confirmed');
  const {requestId,version}=q;
  if(!id(requestId)||!nat(version)||q.confirmed!==true)bad();
  const data={owner,scene,server,action,requestId,version};
  if(action==='claim'||action==='withdraw'){
    exact('work');if(!id(q.work))bad();
    return {...data,work:q.work};
  }
  if(action!=='submit')bad();
  exact('topic','byline','publish','title','text');
  if(!subjects.includes(q.topic)||q.publish!==true||typeof q.byline!=='string'||!q.byline)bad();
  const draft=checkStory({title:q.title,text:q.text});
  const compact=(draft.title+' '+draft.text).normalize('NFKC').replace(/\s/gu,'');
  if(/https?:|www\.|[\w+.\-]+@[\w.\-]+\.|\d{7}|(?:微信|电话|手机|住址|QQ|邮箱|盒号)[:：]?\w/iu.test(compact))
    fail('TEXT','请勿留下联系方式、账号或链接。',400);
  const letters=short(draft.text);
  if(exercises.has(letters))fail('PRACTICE','这段是报名练习，请用自己的话写一篇攻略。',400);
  return {...data,topic:q.topic,byline:q.byline,...draft};
}

function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS guide_authors(
    account TEXT PRIMARY KEY REFERENCES guide_desks(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS guide_articles(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES guide_authors(account) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK(state IN ('pending','accepted','declined','withdrawn')),
    topic TEXT NOT NULL CHECK(topic IN ('rush','course','pollen','free')),
    sent INTEGER NOT NULL,reviewed INTEGER,excellent INTEGER NOT NULL DEFAULT 0 CHECK(excellent IN (0,1)),
    byline TEXT,title TEXT,body TEXT,fingerprint TEXT,claim TEXT CHECK(claim IS NULL OR json_valid(claim)),
    CHECK((state IN ('pending','accepted'))=(byline IS NOT NULL)),
    CHECK((byline IS NOT NULL)=(title IS NOT NULL)),CHECK((title IS NOT NULL)=(body IS NOT NULL)),
    CHECK(state NOT IN ('accepted','declined') OR reviewed IS NOT NULL),
    CHECK(excellent=0 OR (reviewed IS NOT NULL AND state IN ('accepted','withdrawn'))),
    CHECK(claim IS NULL OR excellent=1)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS guide_article_pending ON guide_articles(account) WHERE state='pending';
  CREATE UNIQUE INDEX IF NOT EXISTS guide_article_copy ON guide_articles(account,fingerprint) WHERE fingerprint IS NOT NULL;
  CREATE INDEX IF NOT EXISTS guide_article_list ON guide_articles(state,reviewed DESC);
  CREATE INDEX IF NOT EXISTS guide_article_owner ON guide_articles(account,sent DESC);
  CREATE TABLE IF NOT EXISTS guide_article_actions(
    account TEXT NOT NULL REFERENCES guide_authors(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;`);
}
export function createGuideColumns({db,transaction,actor,now,persist,isDeploymentDraining}){
  init(db);
  const author=db.prepare(`SELECT d.state,coalesce(a.version,0) AS version FROM guide_desks d
    LEFT JOIN guide_authors a ON a.account=d.account WHERE d.account=?`);
  const pending=db.prepare("SELECT 1 FROM guide_articles WHERE account=? AND state='pending'");
  const unclaimed=db.prepare("SELECT count(*) AS n FROM guide_articles WHERE account=? AND excellent=1 AND claim IS NULL");
  const start=db.prepare('INSERT INTO guide_authors(account) VALUES(?) ON CONFLICT DO NOTHING');
  const advance=db.prepare('UPDATE guide_authors SET version=version+1 WHERE account=? AND version=?');
  const duplicate=db.prepare('SELECT 1 FROM guide_articles WHERE account=? AND fingerprint=?');
  const send=db.prepare(`INSERT INTO guide_articles(id,account,state,topic,sent,byline,title,body,fingerprint)
      VALUES (?,?,'pending',?,?,?,?,?,?)`);
  const remove=db.prepare(`UPDATE guide_articles SET state='withdrawn',body=NULL,title=NULL,byline=NULL,
    fingerprint=CASE WHEN excellent=1 THEN fingerprint ELSE NULL END
    WHERE id=? AND account=? AND state IN ('accepted','pending')`);
  const pay=db.prepare('UPDATE guide_articles SET claim=? WHERE id=? AND account=? AND excellent=1 AND claim IS NULL');
  const byId=db.prepare('SELECT * FROM guide_articles WHERE id=? AND account=?');
  const old=db.prepare('SELECT digest,receipt FROM guide_article_actions WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO guide_article_actions VALUES(?,?,?,?)');
  // 编号、个人回单和待审数量只在本人稿箱出现。先过滤双向屏蔽再分页。
  const publicRows=` FROM guide_articles a JOIN users u ON u.account=a.account
     WHERE a.state='accepted'
       AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=?1 AND target=a.account)
       AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=a.account AND target=?1)`;
  function shelf(select,from,order,publicShelf=false){
    return {
      size:db.prepare('SELECT count(*) AS n'+from),
      rows:db.prepare('SELECT '+select+from+' ORDER BY '+order+' LIMIT 3 OFFSET ?2'),publicShelf
    };
  }
  const credit=`a.topic,a.title,a.body AS text,a.excellent,a.reviewed,
    CASE WHEN json_extract(u.profile,'$.name')=a.byline THEN a.byline END AS byline`;
  const shelves={
    mine:shelf('a.id,a.state,a.topic,a.sent,a.reviewed,a.title,a.body AS text,a.byline,a.excellent,a.claim',
      ' FROM guide_articles a WHERE a.account=?1','a.rowid DESC'),
    best:shelf(credit,publicRows+' AND a.excellent=1','a.reviewed DESC,a.rowid DESC',true),
    all:shelf(credit,publicRows,'a.reviewed DESC,a.rowid DESC',true)
  };
  function view(p,shelf,page){
    const {account,server,scene}=p,a=author.get(account),s=shelves[shelf];
    const pages=Math.max(1,Math.ceil(s.size.get({'?1':account}).n/3));
    page=Math.min(page,pages);
    const works=s.rows.all({'?1':account,'?2':(page-1)*3}).map(r=>{
      const row={...r,excellent:!!r.excellent};
      if(!s.publicShelf)row.claim=r.claim?JSON.parse(r.claim):null;
      return row;
    });
    return {account,server,scene,version:a?.version??0,member:a?.state==='accepted',byline:p.name,
      pending:!!pending.get(account),unclaimed:unclaimed.get(account).n,shelf,page,pages,works};
  }
  function submit(p,b,r){
    if(b.byline!==p.name)fail('NAME','当前盒名已改变，请核对署名。');
    if(pending.get(p.account))fail('PENDING','还有一篇待审的攻略。');
    const fingerprint=digest(short(b.text));
    if(duplicate.get(p.account,fingerprint))fail('COPY','这篇攻略已投稿或获过奖，请换一篇。');
    r.work=randomUUID();
    send.run(r.work,p.account,b.topic,r.at,p.name,b.title,b.text,fingerprint);
  }
  function grant(p,r){
    const row=byId.get(r.work,p.account);
    if(!row?.excellent||row.claim)fail('PRIZE','请核对优秀攻略及领取记录。');
    const before=p.coins;
    if(!nat(before)||before>1_000_000_000-3000)fail('BALANCE','请先为三千盒币留出余额。');
    const rows=p.inventory.items.map(x=>x.slice());
    const count=magicCount(rows,'partyBomb');
    addMagicStack(rows,magicItem('partyBomb'),2,()=>fail('FULL','请先给两个炸弹留出背包空间。'));
    p.inventory.items=rows;p.coins+=3000;
    persist(p);
    Object.assign(r,{before,after:p.coins,item:'partyBomb',count,quantity:2,revision:p.revision});
    if(pay.run(JSON.stringify(r),r.work,p.account).changes!==1)fail('PRIZE','请重读领稿酬记录。');
  }
  function guideColumnAction(account,raw,ctx){
    const b=parse(raw),{action,requestId,version}=b;
    return transaction(()=>{
      const p=actor(account,ctx);
      if(b.owner!==account||b.server!==p.server)fail('ROOM','角色或站台有变化。');
      if(action==='read')return {columns:view(p,b.shelf,b.page)};
      const key=requestId.replaceAll('-',''),hash=digest(JSON.stringify(b));
      const cached=old.get(account,key);
      const reply=(receipt,replayed)=>({columns:view(p,'mine',1),receipt,replayed,
        ...(action==='claim'?{profile:p}:{})});
      if(cached){
        if(cached.digest!==hash)fail('CONFLICT','本次操作与原收据不符。');
        return reply(JSON.parse(cached.receipt),true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const member=author.get(account);
      if(member?.state!=='accepted')fail('MEMBER','请先入选盒子攻略团。');
      if(member.version!==version)fail('STALE','稿箱有变化，请刷新后再来。');
      start.run(account);
      const r={action,requestId,server:p.server,scene:p.scene,at:now(),version:version+1};
      if(action==='submit')submit(p,b,r);
      else{
        r.work=b.work;
        if(action==='claim')grant(p,r);
        else if(remove.run(r.work,account).changes!==1)fail('WORK','找不到可撤回的本人稿件。');
      }
      if(advance.run(account,version).changes!==1)fail('STALE','请重读本人的稿箱。');
      save.run(account,key,hash,JSON.stringify(r));
      return reply(r,false);
    });
  }
  return {guideColumnAction};
}
