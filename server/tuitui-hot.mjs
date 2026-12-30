import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {allowed,card} from '../public/legacy/canvas/moodnote/hot-lines.mjs';

// 盒报 377。两题不计奖励，地点只标在私稿里。站台、匿名、私稿与短句审核均为本机规则。
const fail=(code,msg,status=409)=>{throw new ApiError(status,'HOT_'+code,msg);};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tag=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const id=v=>tag(v)||typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const changed=r=>{if(r.changes!==1)fail('CHANGED','留言有变化，请再读一次。');};
const size=3;
function parse(b){
  const bad=()=>fail('FORM','请使用本机提供的小盒子和短句。',400);
  if(!b||typeof b!=='object'||Array.isArray(b))bad();
  const {action,owner,server,scene,origin,topic,requestId,parts,confirmed,stamp,ticket}=b;
  if(typeof topic!=='string'||typeof origin!=='string'||!allowed(topic,origin))bad();
  const keys=['action','origin','topic'];
  if(action==='read'){
    keys.push('page');if(!Number.isSafeInteger(b.page)||b.page<1||b.page>1000000)bad();
  }else if(action==='check'){
    keys.push('requestId');if(!id(requestId))bad();
  }else{
    if(!['preview','save','erase','publish','withdraw'].includes(action)||
       typeof owner!=='string'||!/^[1-9][0-9]{6}$/.test(owner)||!Number.isSafeInteger(server)||
       server<1||server>120||typeof scene!=='string'||!scene||!tag(ticket))bad();
    keys.push('owner','scene','server','ticket');
    if(['save','preview','publish'].includes(action)){
      keys.push('parts');if(!card(topic,parts))bad();
    }
    if(action==='publish'){
      keys.push('stamp','anonymous');if(!tag(stamp)||b.anonymous!==true)bad();
    }
    if(action!=='preview'){
      keys.push('requestId','confirmed');if(!id(requestId)||confirmed!==true)bad();
    }
  }
  if(keys.length!==Object.keys(b).length||keys.some(k=>!Object.hasOwn(b,k)))bad();
}

export function createHotPosts({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,moderation}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS tuitui_hot_drafts(
      author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      topic TEXT NOT NULL,voice INTEGER NOT NULL,tail INTEGER NOT NULL,
      places TEXT NOT NULL CHECK(json_valid(places)),PRIMARY KEY(author,topic)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tuitui_hot_posts(
      author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      topic TEXT NOT NULL,token TEXT NOT NULL UNIQUE,server INTEGER NOT NULL,created_at INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN('pending','approved','rejected','removed')),
      voice INTEGER,tail INTEGER,PRIMARY KEY(author,topic),
      CHECK((voice IS NULL)=(tail IS NULL) AND (voice IS NULL)=(state IN('rejected','removed')))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS tuitui_hot_wall ON tuitui_hot_posts(topic,server,created_at DESC,token) WHERE state='approved';
    CREATE TABLE IF NOT EXISTS tuitui_hot_orders(
      author TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(author,request_id)
    ) STRICT;
  `);
  const sql=q=>db.prepare(q);
  const draft=sql('SELECT voice,tail,places FROM tuitui_hot_drafts WHERE author=? AND topic=?');
  const save=sql(`INSERT INTO tuitui_hot_drafts VALUES(?,?,?,?,?)
    ON CONFLICT(author,topic) DO UPDATE SET voice=excluded.voice,tail=excluded.tail,places=excluded.places`);
  const erase=sql('DELETE FROM tuitui_hot_drafts WHERE author=? AND topic=?');
  const mine=sql('SELECT server,state,voice,tail FROM tuitui_hot_posts WHERE author=? AND topic=?');
  const publish=sql('INSERT INTO tuitui_hot_posts VALUES(?,?,?,?,?,?,?,?)');
  const withdraw=sql('DELETE FROM tuitui_hot_posts WHERE author=? AND topic=?');
  const version=sql('SELECT count(*) n FROM tuitui_hot_orders WHERE author=?');
  const prior=sql('SELECT digest,receipt FROM tuitui_hot_orders WHERE author=? AND request_id=?');
  const record=sql('INSERT INTO tuitui_hot_orders VALUES(?,?,?,?)');
  const where=` FROM tuitui_hot_posts p WHERE p.topic=? AND p.server=? AND p.state='approved'
    AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (actor=? AND target=p.author) OR (actor=p.author AND target=?))`;
  const total=sql('SELECT count(*) n'+where);
  const rows=sql('SELECT voice,tail,author=? AS mine'+where+' ORDER BY created_at DESC,token LIMIT ? OFFSET ?');
  const pair=row=>row?.voice!=null?[row.voice,row.tail]:null;
  function participant(account,ctx,origin){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!==p.scene||actor.server!==p.server||origin!=='push'&&origin!==p.scene||
       actor.account!==undefined&&actor.account!==account||actor.sessionId!==undefined&&actor.sessionId!==ctx.sessionId)
      fail('ROOM','请等自己的角色连接当前站台，再从相应地点打开。');
    return p;
  }
  function page(p,ctx,topic,origin,number=1){
    const {account,scene,server}=p;
    const d=draft.get(account,topic),post=mine.get(account,topic);
    const args=[topic,server,account,account],count=total.get(...args).n;
    const pages=Math.max(1,Math.ceil(count/size)),page=Math.min(number,pages);
    const posts=rows.all(account,...args,size,(page-1)*size).map(r=>({parts:pair(r),mine:!!r.mine}));
    const ticket=hash(['hot',account,ctx.sessionId,scene,server,topic,origin,version.get(account).n,post?.state]).slice(0,32);
    return {account,scene,server,origin,topic,ticket,draft:pair(d),places:d?JSON.parse(d.places):[],
      entry:post?{state:post.state,server:post.server,parts:pair(post)}:null,posts,page,pages,total:count};
  }
  const getHotPosts=(account,ctx)=>transaction(()=>({hot:page(participant(account,ctx,'push'),ctx,'summer','push')}));
  function hotPostAction(account,b,ctx){
    parse(b);
    return transaction(()=>{
      const {topic,origin,action,parts}=b,p=participant(account,ctx,origin);
      const view=()=>page(p,ctx,topic,origin,b.page);
      if(action==='read')return {hot:view()};
      const key=b.requestId?.toLowerCase(),old=key&&prior.get(account,key);
      const receipt=old?JSON.parse(old.receipt):null;
      if(action==='check')return {hot:view(),receipt:receipt?.topic===topic?receipt:null,replayed:true};
      if(b.owner!==account||b.server!==p.server||b.scene!==p.scene)
        fail('ROOM','角色或地点已变化，请重新打开。');
      const digest=hash([action,account,p.server,p.scene,origin,topic,b.ticket,parts,b.stamp]);
      if(old){
        if(old.digest!==digest)fail('CONFLICT','这张回单已用于另一次操作。');
        return {hot:view(),receipt,replayed:true};
      }
      const v=view();
      if(v.ticket!==b.ticket)fail('STALE','审核或私稿有变化，请刷新再操作。');
      if(action==='preview'||action==='publish'){
        if(v.entry)fail('POSTED','本题已有留言记录，撤下或清除后才能再发。');
        const stamp=hash([ctx.sessionId,v.ticket,parts]).slice(0,32);
        if(action==='preview')return {hot:v,preview:{parts,stamp}};
        if(b.stamp!==stamp)fail('PREVIEW','请先重新预览这张卡。');
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再操作。',503);
      const at=now(),result={account,scene:p.scene,server:p.server,origin,topic,action,requestId:key,at};
      if(action==='save'){
        const places=[...new Set([...v.places,origin])];
        changed(save.run(account,topic,...parts,JSON.stringify(places)));
      }else if(action==='erase'){
        if(!v.draft)fail('EMPTY','没有已存的私稿。');
        changed(erase.run(account,topic));
      }else if(action==='withdraw'){
        if(!v.entry)fail('EMPTY','本题没有待撤下的留言。');
        changed(withdraw.run(account,topic));
      }else{
        moderation.assertCanSpeak(account,ctx.ip);
        result.state=card(topic,parts).preset?'approved':'pending';
        changed(publish.run(account,topic,randomUUID(),p.server,at,result.state,...parts));
      }
      changed(record.run(account,key,digest,JSON.stringify(result)));
      return {hot:view(),receipt:result,replayed:false};
    });
  }
  return {getHotPosts,hotPostAction};
}
