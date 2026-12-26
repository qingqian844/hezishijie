// 创意杯。导演分工、队员演出见 2012 年 11 月 7 日盒报。
// 这里由好友自愿接演已确认分享的剧本，导演兼任空出的角色。未公开投稿，也不结算任务或奖品。
import {createHash} from 'node:crypto';
import {createCreativeShowcase} from './creative-showcase.mjs';
import {ApiError} from './auth.mjs';

const fail=(code,text,status=409)=>{throw new ApiError(status,'TROUPE_'+code,text);};
const positive=n=>Number.isSafeInteger(n)&&n>0;
const sample=[
 '风总是给我捎来花香，我也想给它寄封信。',
 '我认得风的脚印！你瞧，这一串打着旋儿的叶子。',
 '可风跑得太快，我的靴子追不上呀。',
 '用这根细线试试，信纸折个角，再系一条长尾巴。',
 '看！风把回信写在天上了，好大一只蝴蝶！'
];
const example=s=>s.title==='给风寄封信'&&s.cast.join(',')==='10223,10221,10219,10220,10222'&&
 s.lines.length===sample.length&&s.lines.every((l,i)=>l.text===sample[i]&&l.roleId===String(10219+i)&&
  l.sceneId===[1022,1022,1022,1024,1025][i]);
const extra={
 create:['take','share'],invite:['roleId','peer'],accept:['roleId'],decline:['roleId'],cancel:['roleId'],
 start:[],speak:['index','roleId'],finish:[],reset:[],leave:[],dismiss:[]
};
function parse(b){
 const bad=()=>fail('INPUT','请从剧组里选择操作。',400);
 if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.action!=='string'||!Object.hasOwn(extra,b.action))bad();
 const create=b.action==='create';
 const keys=['action','owner','server','scene','yard','confirmed','requestId',...extra[b.action]];
 if(!create)keys.push('id','version');
 if(keys.length!==Object.keys(b).length||keys.some(k=>!Object.hasOwn(b,k))||
    ![b.owner,b.scene,b.yard,b.requestId].every(s=>typeof s==='string')||!positive(b.server)||b.confirmed!==true||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(b.requestId)||
    (create?(!positive(b.take)||b.share!==true):(!positive(b.id)||!positive(b.version)))||
    keys.includes('roleId')&&typeof b.roleId!=='string'||b.action==='invite'&&typeof b.peer!=='string'||
    b.action==='speak'&&(!Number.isInteger(b.index)||b.index<0||b.index>=15))bad();
 return b;
}

export function createCreativeTroupe({db,transaction,actor,read,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS creative_troupes(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   director TEXT UNIQUE NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   take INTEGER NOT NULL,script TEXT,
   version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
   phase TEXT NOT NULL CHECK(phase IN ('review','returned','casting','playing','done')),
   cursor INTEGER NOT NULL DEFAULT 0 CHECK(cursor BETWEEN 0 AND 15),
   submitted INTEGER NOT NULL,checked INTEGER,finished INTEGER,
   CHECK((phase='returned' AND script IS NULL) OR (phase<>'returned' AND script IS NOT NULL AND json_valid(script))),
   CHECK((phase='done')=(finished IS NOT NULL))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS creative_parts(
   troupe INTEGER NOT NULL REFERENCES creative_troupes(id) ON DELETE CASCADE,
   role TEXT NOT NULL,player TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   low TEXT NOT NULL,high TEXT NOT NULL,
   joined INTEGER,invited INTEGER NOT NULL,
   FOREIGN KEY(low,high) REFERENCES friendships(account_low,account_high) ON DELETE CASCADE,
   PRIMARY KEY(troupe,role),UNIQUE(troupe,player)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS creative_one_role ON creative_parts(player) WHERE joined IS NOT NULL;
  CREATE INDEX IF NOT EXISTS creative_friend ON creative_parts(low,high);
  CREATE INDEX IF NOT EXISTS creative_notice ON creative_parts(player,joined);
  CREATE TABLE IF NOT EXISTS creative_troupe_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS creative_part_left AFTER DELETE ON creative_parts BEGIN
   UPDATE creative_troupes SET version=version+1,
    phase=CASE WHEN phase='playing' THEN 'casting' ELSE phase END,
    cursor=CASE WHEN phase='playing' THEN 0 ELSE cursor END WHERE id=OLD.troupe;
  END;
  CREATE TRIGGER IF NOT EXISTS creative_block AFTER INSERT ON social_blocks BEGIN
   DELETE FROM creative_parts WHERE player=NEW.actor AND troupe IN
    (SELECT troupe FROM creative_parts WHERE player=NEW.target);
  END;`);
 const one=sql=>db.prepare(sql);
 const owner=one('SELECT * FROM creative_troupes WHERE director=?');
 const row=one('SELECT * FROM creative_troupes WHERE id=?');
 const joined=one(`SELECT t.* FROM creative_troupes t JOIN creative_parts p ON p.troupe=t.id
  WHERE p.player=? AND p.joined IS NOT NULL`);
 const part=one('SELECT * FROM creative_parts WHERE troupe=? AND role=?');
 const parts=one('SELECT * FROM creative_parts WHERE troupe=?');
 const remove=one('DELETE FROM creative_parts WHERE troupe=? AND role=?');
 const name=one("SELECT json_extract(profile,'$.name') AS name FROM users WHERE account=?");
 const friends=one(`WITH contacts(peer) AS (
   SELECT account_high FROM friendships WHERE account_low=?
   UNION ALL SELECT account_low FROM friendships WHERE account_high=?)
  SELECT peer,json_extract(u.profile,'$.name') AS name FROM contacts JOIN users u ON u.account=contacts.peer
  WHERE NOT EXISTS(SELECT 1 FROM creative_parts p WHERE p.troupe=? AND p.player=peer)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
     (b.actor=peer AND (b.target=? OR b.target IN (SELECT player FROM creative_parts WHERE troupe=?))) OR
     (b.target=peer AND (b.actor=? OR b.actor IN (SELECT player FROM creative_parts WHERE troupe=?))))
  ORDER BY peer`);
 const invitations=one(`SELECT t.id,t.version,t.director,p.role,json_extract(t.script,'$.title') AS title
  FROM creative_parts p JOIN creative_troupes t ON p.troupe=t.id
  WHERE p.player=? AND p.joined IS NULL AND t.phase='casting' ORDER BY p.invited DESC,t.id DESC`);
 const saved=one('SELECT digest,receipt FROM creative_troupe_actions WHERE account=? AND request_id=?');
 const issue=one('INSERT INTO creative_troupe_actions(account,request_id,digest,receipt) VALUES(?,?,?,?)');
 const group=who=>owner.get(who)||joined.get(who);
 function candidates({id,director},cast){
  if(cast.length>=4)return [];
  return friends.all(director,director,id,director,id,director,id).map(({peer,name})=>({account:peer,name}));
 }

 function page(where,extra={}){
  const {account}=where,t=group(account);
  let active=null,peers=[];
  if(t){
   const mine=t.director===account,cast=parts.all(t.id);
   const script=t.script?JSON.parse(t.script):null;
   const seats=(script?.cast||[]).map(roleId=>{
    const pick=cast.find(s=>s.role===roleId);
    const state=!pick?'director':pick.joined===null?'invited':'actor';
    return {roleId,state,self:pick?pick.player===account:mine,
     ...(mine&&pick?{name:name.get(pick.player).name}:{})};
   });
   active={id:t.id,version:t.version,phase:t.phase,script,seats,mine,example:!!script&&example(script),
    director:name.get(t.director).name,cursor:t.cursor,finished:t.finished};
   if(mine&&t.phase==='casting')
    peers=candidates(t,cast);
  }
  const inbox=invitations.all(account).map(r=>({id:r.id,version:r.version,roleId:r.role,
   title:r.title,director:name.get(r.director).name}));
  return {company:{...where,active,inbox,peers},...extra};
 }
 const getCreativeTroupe=(account,ctx)=>page(actor(account,ctx));
 function open(account,take,time){
  if(group(account))fail('ACTIVE','请先离开当前剧组。');
  const work=read.get(account);
  if(!work||work.phase!=='done'||work.version!==take)fail('TAKE','请选用刚谢幕的工作本。');
  const sample=example(JSON.parse(work.script));
  const record=one(`INSERT INTO creative_troupes(director,take,script,phase,submitted,checked)
   VALUES(?,?,?,?,?,?)`).run(account,take,work.script,sample?'casting':'review',time,sample?time:null);
  return Number(record.lastInsertRowid);
 }

 function mutate(who,t,b,time){
  const {id,phase,version,director}=t,{action,roleId}=b,mine=who===director;
  const cast=parts.all(id),seat=cast.find(s=>s.player===who),guest=seat?.joined!=null;
  const reply=action==='accept'||action==='decline';
  if(reply?(!seat||guest||roleId!==seat.role):!mine&&!guest)fail('GONE','没有这份邀请或角色。');
  if(version!==b.version)fail('STALE','分工或进度已变，请刷新剧组。');
  if(reply){
   if(phase!=='casting')fail('STALE','请刷新邀请。');
   if(action==='decline'){remove.run(id,roleId);return;}
   if(group(who))fail('ACTIVE','请先离开当前剧组。');
   one('UPDATE creative_parts SET joined=? WHERE troupe=? AND role=?').run(time,id,roleId);
  }else if(action==='leave'){
   if(!guest)fail('OWNER','导演请使用解散剧组。');
   remove.run(id,seat.role);return;
  }else if(action==='speak'){
   if(phase!=='playing')fail('STATE','请等待导演开场。');
   const q=JSON.parse(t.script).lines[t.cursor];
   if(!q||q.roleId!==roleId||t.cursor!==b.index)fail('CUE','请按顺序说台词。');
   const selected=cast.find(s=>s.role===roleId);
   if(who!==(selected?.player??director))fail('TURN','还没轮到你的角色。');
   one('UPDATE creative_troupes SET cursor=cursor+1 WHERE id=?').run(id);
  }else{
   if(!mine)fail('OWNER','只有导演可以这样安排。');
   if(action==='dismiss'){
    one('DELETE FROM creative_troupes WHERE id=?').run(id);return;
   }
   if(action==='invite'||action==='cancel'||action==='start'){
    if(phase!=='casting')fail('STATE','请在分工时操作。');
    if(action==='invite'){
     const peer=b.peer;
     if(cast.length>=4||!JSON.parse(t.script).cast.includes(roleId)||part.get(id,roleId))
      fail('ROLE','请选择空出的角色，至少留一个给导演。');
     if(!candidates(t,cast).some(x=>x.account===peer))fail('FRIEND','请选择可邀请的好友。');
     if(invitations.all(peer).length>=10)fail('LIMIT','这位好友邀请已满。');
     const [low,high]=[director,peer].sort();
     one('INSERT INTO creative_parts(troupe,role,player,low,high,invited) VALUES(?,?,?,?,?,?)')
      .run(id,roleId,peer,low,high,time);
    }else if(action==='cancel'){
     if(remove.run(id,roleId).changes!==1)fail('ROLE','请先选中已分配的角色。');
     return;
    }else{
     if(!cast.length||cast.some(s=>s.joined===null))fail('CAST','至少一位好友接演，且所有邀请处理完后再开场。');
     one("UPDATE creative_troupes SET phase='playing',cursor=0 WHERE id=?").run(id);
    }
   }else{
    if(phase!=='playing')fail('STATE','这场戏还没开始。');
    if(action==='reset')one("UPDATE creative_troupes SET phase='casting',cursor=0 WHERE id=?").run(id);
    else if(action==='finish'){
     if(t.cursor!==JSON.parse(t.script).lines.length)fail('WAIT','还有台词没说完。');
     one("UPDATE creative_troupes SET phase='done',finished=? WHERE id=?").run(time,id);
    }else fail('INPUT','请选择剧组操作。',400);
   }
  }
  if(one('UPDATE creative_troupes SET version=version+1 WHERE id=? AND version=?').run(id,version).changes!==1)
   fail('STALE','请刷新剧组。');
 }

 function creativeTroupeAction(account,body,ctx){
  const b=parse(body),{owner,action,requestId,server,scene,yard}=b;
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=createHash('sha256').update(JSON.stringify(Object.keys(b).sort().map(k=>[k,b[k]]))).digest('hex');
  return transaction(()=>{
   const where=actor(account,ctx);
   if(owner!==account||where.server!==server||where.scene!==scene||where.yard!==yard)
    fail('ROOM','角色、院子或站台已改变。');
   const prior=saved.get(account,key);
   if(prior){
    if(prior.digest!==digest)fail('CONFLICT','这张存单已用于其他操作。');
    return page(where,{receipt:JSON.parse(prior.receipt),replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   const at=now(),id=action==='create'?open(account,b.take,at):b.id;
   const t=row.get(id);
   if(!t)fail('GONE','剧组已解散或邀请失效。');
   if(action!=='create')mutate(account,t,b,at);
   const r={requestId,id,action,scene,server,yard,version:action==='create'?1:b.version+1,at};
   issue.run(account,key,digest,JSON.stringify(r));
   return page(where,{receipt:r,replayed:false});
  });
 }
 const showcase=createCreativeShowcase({db,transaction,actor,group,parts,now,isDeploymentDraining});
 return {getCreativeTroupe,creativeTroupeAction,...showcase};
}
