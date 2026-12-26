// 推推话题 51773 按本期嘉宾提问。以下练习由本项目新写，回答由嘉宾本人选择。
// 每次入选具有独立的报名号，调换座位不会把旧问题转给下一位画家。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

export const prompts=[
  ['画面里有很多颜色，你会先选哪一种？',
   '我先挑主角的颜色，再试两种能衬出主角的颜色。','我会先画一片小色块，看看放在一起好不好看。'],
  ['刚开始画的时候，你怎么安排画面的位置？',
   '我用很轻的线先画几个圈，给每个东西留一块地方。','我先想好哪里要留白，再把主角放到旁边。'],
  ['画到一半发现线条歪了，你会怎么办？',
   '我会用上一步退一笔，慢一点重新画。','我会顺着这条线添一片叶子，看看能不能变出新图案。']
];
const fail=(kind,message,status=409)=>{throw new ApiError(status,'ARTPOST_'+kind,message);};
const positive=n=>Number.isSafeInteger(n)&&n>0;
const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
export function artWords(value){
  if(typeof value!=='string'||value.length>640||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(value))
    fail('TEXT','请用一行纯文字。',400);
  const text=value.trim().normalize('NFC');
  if(!/\p{L}/u.test(text)||[...text].length>200)fail('TEXT','请写 1 到 200 字。',400);
  const flat=text.normalize('NFKC').replace(/\s/gu,'');
  if(/https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(flat))
    fail('TEXT','请选择嘉宾，正文请勿包含账号、网址或联系方式。',400);
  return text;
}
function parse(q){
  const bad=()=>fail('FORM','请重新打开访谈话题。',400);
  if(!q||typeof q!=='object'||Array.isArray(q))bad();
  const {action,owner,server,scene}=q;
  if(!positive(server)||!owner||typeof owner!=='string'||!scene||typeof scene!=='string')bad();
  const common={action,owner,server,scene};
  const take=data=>{
    const b={...common,...data},keys=Object.keys(b);
    if(Object.keys(q).length!==keys.length||!keys.every(key=>Object.hasOwn(q,key)))bad();
    return b;
  };
  if(action==='read'){
    const {tab,page}=q;
    if(!['all','open','guest','mine'].includes(tab)||!positive(page)||page>1000000)bad();
    if(tab!=='guest')return take({tab,page});
    if(!id(q.guest))bad();
    return take({tab,page,guest:q.guest});
  }
  if(action==='thread'||action==='note'){
    if(!id(q.id))bad();
    return take({id:q.id});
  }
  const {version,requestId}=q;
  if(!Number.isSafeInteger(version)||version<0||q.confirmed!==true||
      !id(requestId)&&!(typeof requestId==='string'&&/^[a-f0-9]{32}$/.test(requestId)))bad();
  Object.assign(common,{requestId,version,confirmed:true});
  if(action==='withdraw'){
    if(!id(q.id))bad();
    return take({id:q.id});
  }
  if(!['ask','answer'].includes(action)||q.publish!==true)bad();
  const key=action==='ask'?'guest':'thread';
  if(!id(q[key]))bad();
  return take({[key]:q[key],text:artWords(q.text),publish:true});
}

function init(db){
  db.exec(`CREATE TABLE IF NOT EXISTS artist_writers(
    number INTEGER PRIMARY KEY AUTOINCREMENT,account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS artist_posts(
    id TEXT PRIMARY KEY,writer INTEGER NOT NULL REFERENCES artist_writers(number) ON DELETE CASCADE,
    guest TEXT NOT NULL REFERENCES artist_visits(id) ON DELETE CASCADE,
    seat INTEGER NOT NULL CHECK(seat BETWEEN 1 AND 3),
    thread TEXT REFERENCES artist_posts(id) ON DELETE CASCADE,
    reporter INTEGER NOT NULL CHECK(reporter IN (0,1)),
    sent INTEGER NOT NULL,checked INTEGER,
    state TEXT NOT NULL CHECK(state IN ('pending','approved','declined','withdrawn','closed')),
    body TEXT,CHECK((state IN ('pending','approved'))=(body IS NOT NULL)),
    CHECK(state<>'approved' OR checked IS NOT NULL)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS artist_posts_by_owner ON artist_posts(writer,sent DESC);
  CREATE INDEX IF NOT EXISTS artist_posts_by_guest ON artist_posts(guest,state);
  CREATE INDEX IF NOT EXISTS artist_public_posts ON artist_posts(state,checked DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS artist_one_answer ON artist_posts(thread)
    WHERE thread IS NOT NULL AND state IN ('pending','approved');
  CREATE UNIQUE INDEX IF NOT EXISTS artist_one_question ON artist_posts(writer,guest,body)
    WHERE thread IS NULL AND state IN ('pending','approved');
  CREATE TABLE IF NOT EXISTS artist_post_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS artist_close_talk AFTER UPDATE OF state ON artist_visits
    WHEN OLD.state='guest' AND NEW.state<>'guest' BEGIN
      UPDATE artist_writers SET version=version+1 WHERE number IN
        (SELECT writer FROM artist_posts WHERE guest=OLD.id AND state IN ('approved','pending'));
      UPDATE artist_posts SET state='closed',body=NULL
        WHERE guest=OLD.id AND state IN ('pending','approved');
    END;`);
}
const active="state IN ('pending','approved')";
const allowed=(a,b)=>`NOT EXISTS(SELECT 1 FROM social_blocks x WHERE
  (x.actor=${a} AND x.target=${b}) OR (x.actor=${b} AND x.target=${a}))`;
// 审核与公开阅读使用相同的访谈号、作品和提问人判断。昵称及画作正文不进入话题。
export const publicArtistQuestion=` FROM artist_posts q
  JOIN artist_visits a ON a.id=q.guest AND a.seat=q.seat AND a.state='guest'
  JOIN studio_works w ON a.work=w.id AND w.account=a.account AND w.state='approved' AND w.channel='paint'
  JOIN artist_writers t ON t.number=q.writer
  WHERE q.thread IS NULL AND q.state='approved' AND ${allowed('a.account','t.account')}`;
export const validArtistPost=` FROM artist_posts p
  JOIN artist_visits a ON a.id=p.guest AND a.seat=p.seat AND a.state='guest'
  JOIN studio_works w ON a.work=w.id AND w.account=a.account AND w.state='approved' AND w.channel='paint'
  JOIN artist_writers t ON t.number=p.writer
  WHERE p.state='pending' AND (
    (p.thread IS NULL AND t.account<>a.account AND ${allowed('a.account','t.account')})
    OR (p.thread IS NOT NULL AND t.account=a.account AND p.thread IN
      (SELECT q.id${publicArtistQuestion} AND q.guest=p.guest)))`;

export function createArtistPosts({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  init(db);
  const user=db.prepare('SELECT number,version FROM artist_writers WHERE account=?');
  const reporter=db.prepare('SELECT 1 FROM junior_desks WHERE account=? AND step=5');
  const stage=db.prepare(`SELECT a.id,a.seat,a.account=?1 AS mine FROM artist_visits a
    JOIN studio_works w ON w.id=a.work AND w.account=a.account AND w.channel='paint' AND w.state='approved'
    WHERE a.state='guest' AND ${allowed('a.account','?1')} ORDER BY a.seat`);
  const venue=account=>stage.all({'?1':account}).map(g=>({...g,mine:!!g.mine}));
  const current=(account,id)=>{
    const g=venue(account).find(r=>r.id===id);
    if(!g)fail('GONE','嘉宾有变化，请重新选择。');
    return g;
  };
  const asked=publicArtistQuestion+` AND ${allowed('t.account','?1')} AND ${allowed('a.account','?1')}`;
  const answered=`EXISTS(SELECT 1 FROM artist_posts z WHERE z.thread=q.id AND z.state='approved')`;
  const publicFields='q.id,q.seat,q.guest,q.body AS text,q.writer AS number,'+answered+' AS answered';
  const personalFields='id,seat,thread,state,body AS text';
  const personalFrom=' FROM artist_posts WHERE writer=?1';
  const own=db.prepare('SELECT '+personalFields+personalFrom+' AND id=?2');
  const thread=db.prepare('SELECT '+publicFields+asked+' AND q.id=?2');
  const reply=db.prepare("SELECT body AS text FROM artist_posts WHERE thread=? AND state='approved'");
  const exists=db.prepare("SELECT 1 FROM artist_posts WHERE thread=? AND "+active);
  const lists={};
  for(const [name,extra] of Object.entries({all:'',guest:' AND q.guest=?2',open:' AND NOT '+answered,mine:''})){
    const mine=name==='mine';
    const from=mine?personalFrom:asked+extra;
    const order=mine?'rowid DESC':'q.checked DESC,q.rowid DESC';
    const offset=name==='guest'?'?3':'?2';
    lists[name]={
      count:db.prepare('SELECT count(*) AS n'+from),
      rows:db.prepare('SELECT '+(mine?personalFields:publicFields)+from+' ORDER BY '+order+' LIMIT 3 OFFSET '+offset),
      offset
    };
  }
  const publicRow=(q,number)=>({...q,answered:!!q.answered,mine:q.number===number});
  function publicEntry(account,id){
    const row=thread.get({'?1':account,'?2':id});
    if(!row)fail('GONE','这条问题暂时不能查看，请刷新话题。');
    return row;
  }
  function view(p,b){
    const {account,scene,server}=p;
    const r=user.get(account),number=r?.number??null;
    const guests=venue(account);
    const result={account,scene,server,version:r?.version??0,number,guests,
      reporter:!!reporter.get(account),prompts:prompts.map(pair=>pair[0])};
    if(b.action==='thread'){
      const row=publicEntry(account,b.id);
      const canAnswer=guests.some(g=>g.id===row.guest&&g.mine)&&!exists.get(row.id);
      const hints=canAnswer?prompts.find(pair=>pair[0]===row.text)?.slice(1)??[]:[];
      return {...result,question:publicRow(row,number),answer:reply.get(row.id)?.text??null,canAnswer,hints};
    }
    if(b.action==='note'){
      const note=own.get({'?1':number,'?2':b.id});
      if(!note)fail('NOTE','找不到本人的这条留言。');
      const open=note.state==='approved'&&!!thread.get({'?1':account,'?2':note.thread??note.id});
      return {...result,note,open};
    }
    const {tab='mine'}=b,s=lists[tab],params={'?1':tab==='mine'?number:account};
    if(tab==='guest')params['?2']=current(account,b.guest).id;
    const pages=Math.max(1,Math.ceil(s.count.get(params).n/3));
    const page=Math.min(b.page??1,pages);
    const rows=s.rows.all({...params,[s.offset]:(page-1)*3}).map(row=>tab==='mine'?row:publicRow(row,number));
    return {...result,tab,page,pages,rows,...(tab==='guest'?{guest:b.guest}:{})};
  }

  const begin=db.prepare('INSERT INTO artist_writers(account) VALUES(?) ON CONFLICT DO NOTHING');
  const advance=db.prepare('UPDATE artist_writers SET version=version+1 WHERE account=? AND version=?');
  const previous=db.prepare('SELECT digest,receipt FROM artist_post_actions WHERE account=? AND request_id=?');
  const receipt=db.prepare('INSERT INTO artist_post_actions VALUES(?,?,?,?)');
  const duplicate=db.prepare("SELECT 1 FROM artist_posts WHERE writer=? AND guest=? AND thread IS NULL AND body=? AND "+active);
  const post=db.prepare(`INSERT INTO artist_posts(id,writer,guest,seat,thread,reporter,sent,checked,state,body)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const cancel=db.prepare("UPDATE artist_posts SET state='withdrawn',body=NULL WHERE id=? AND writer=? AND "+active);
  const closed=db.prepare("UPDATE artist_posts SET state='closed',body=NULL WHERE thread=? AND "+active);
  const changed=db.prepare("UPDATE artist_writers SET version=version+1 WHERE number IN (SELECT writer FROM artist_posts WHERE thread=? AND "+active+")");
  function publish(p,b,r,n,ctx){
    let guest,immediate;
    if(b.action==='ask'){
      guest=current(p.account,b.guest);
      if(guest.mine)fail('SELF','可以向其他小画家提问。');
      if(duplicate.get(n,guest.id,b.text))fail('COPY','这道问题已经问过了。');
      immediate=prompts.some(pair=>pair[0]===b.text);
    }else{
      const q=publicEntry(p.account,b.thread);
      guest=current(p.account,q.guest);
      if(!guest.mine)fail('GUEST','只有收到提问的小画家能回答。');
      if(exists.get(q.id))fail('ANSWER','这道问题已有回答或有回答正在审核。');
      immediate=prompts.some(pair=>pair[0]===q.text&&pair.slice(1).includes(b.text));
    }
    assertCanSpeak(p.account,ctx.ip);
    r.id=randomUUID();r.state=immediate?'approved':'pending';
    post.run(r.id,n,guest.id,guest.seat,b.thread??null,reporter.get(p.account)?1:0,r.at,
      immediate?r.at:null,r.state,b.text);
  }
  function artistPostAction(account,raw,ctx){
    const b=parse(raw);
    return transaction(()=>{
      const p=requireProfile(account);
      const live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      if(!live||p.scene!==live.scene||p.server!==live.server||account!==b.owner||b.server!==p.server||b.scene!==p.scene)
        fail('ROOM','请等当前站台连接好再来。');
      if(!b.requestId)return {talk:view(p,b)};
      const key=b.requestId.replaceAll('-',''),hash=createHash('sha256').update(JSON.stringify(b)).digest('hex');
      const cached=previous.get(account,key);
      if(cached){
        if(cached.digest!==hash)fail('CONFLICT','操作和原回单不符。');
        return {talk:view(p,b),receipt:JSON.parse(cached.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      begin.run(account);
      if(advance.run(account,b.version).changes!==1)fail('STALE','我的留言有变化，请刷新。');
      const n=user.get(account).number;
      const r={requestId:b.requestId,action:b.action,server:p.server,scene:p.scene,at:now(),version:b.version+1};
      if(b.action==='withdraw'){
        if(cancel.run(b.id,n).changes!==1)fail('NOTE','找不到可撤回的本人留言。');
        changed.run(b.id);closed.run(b.id);
        r.id=b.id;r.state='withdrawn';
      }else publish(p,b,r,n,ctx);
      receipt.run(account,key,hash,JSON.stringify(r));
      return {talk:view(p,b),receipt:r,replayed:false};
    });
  }
  return {artistPostAction};
}
