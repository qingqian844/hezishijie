// 创意杯 · 盒报中有组队表演、截图参赛和获奖剧本链接。
// 选片张数、剧组逐人同意、本机复核和匿名展映均是本机规则。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'SHOWCASE_'+code,message);};
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nat(n)&&n>0;
const retired=s=>s==='returned'||s==='withdrawn';
const size=4;
function parse(b){
 const bad=()=>fail('INPUT','请在展映厅确认本次操作。',400);
 if(!b||typeof b!=='object'||Array.isArray(b)||!['submit','agree','withdraw'].includes(b.action))bad();
 const keys=['action','owner','server','scene','yard','troupe','version','entry','revision','requestId','confirmed'];
 if(b.action!=='withdraw')keys.push('release');
 if(b.action==='submit')keys.push('shots','cover');
 if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k))||
    ![b.owner,b.scene,b.yard,b.requestId].every(k=>typeof k==='string')||b.confirmed!==true||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(b.requestId)||
    ![b.server,b.troupe,b.version].every(pos)||![b.entry,b.revision].every(nat)||
    b.action!=='withdraw'&&b.release!==true)bad();
 if(b.action==='submit'){
  const {shots,cover}=b;
  if(!Array.isArray(shots)||!shots.length||shots.length>5||!shots.includes(cover)||
     !Array.from(shots).every((n,i)=>nat(n)&&n<15&&(!i||n>shots[i-1])))bad();
 }
 return b;
}

export function createCreativeShowcase({db,transaction,actor,group,parts,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS creative_entries(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   troupe INTEGER UNIQUE NOT NULL REFERENCES creative_troupes(id) ON DELETE CASCADE,
   version INTEGER NOT NULL,
   revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
   state TEXT NOT NULL CHECK(state IN ('signing','review','published','returned','withdrawn')),
   shots TEXT NOT NULL CHECK(json_valid(shots)),cover INTEGER,
   roles TEXT NOT NULL CHECK(json_valid(roles)),sent INTEGER NOT NULL,checked INTEGER,
   CHECK((state IN ('returned','withdrawn') AND shots='[]' AND cover IS NULL AND roles='[]') OR
         (state NOT IN ('returned','withdrawn') AND json_array_length(shots) BETWEEN 1 AND 5 AND cover IS NOT NULL)),
   CHECK((state IN ('signing','review'))=(checked IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS creative_show_list ON creative_entries(state,checked,id);
  CREATE TABLE IF NOT EXISTS creative_entry_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS creative_stop_show AFTER DELETE ON creative_parts BEGIN
   DELETE FROM creative_entries WHERE troupe=OLD.troupe;
  END;`);
 const sql=q=>db.prepare(q);
 const read=sql('SELECT * FROM creative_entries WHERE troupe=?');
 // 第 637 批的谢幕存单保留了原始剧组版本。退组、删好友或撤回后不再是同一班人。
 const finished=sql(`SELECT 1 FROM creative_troupe_actions WHERE account=? AND json_extract(receipt,'$.action')='finish'
   AND json_extract(receipt,'$.id')=? AND json_extract(receipt,'$.version')=? LIMIT 1`);
 const visible=` FROM creative_entries e JOIN creative_troupes t ON t.id=e.troupe AND t.version=e.version
  WHERE t.phase='done' AND e.state='published'`;
 const total=sql('SELECT count(*) AS n'+visible);
 const posters=sql('SELECT e.id,e.shots,e.cover,t.script'+visible+' ORDER BY e.checked DESC,e.id DESC LIMIT ? OFFSET ?');
 const saved=sql('SELECT digest,receipt FROM creative_entry_actions WHERE account=? AND request_id=?');
 const issue=sql('INSERT INTO creative_entry_actions(account,request_id,digest,receipt) VALUES(?,?,?,?)');
 function detail(who){
  const t=group(who);
  if(!t||t.phase!=='done')return null;
  const seats=parts.all(t.id),director=t.director===who;
  const roleId=director?null:seats.find(s=>s.player===who&&s.joined!==null)?.role;
  if(!director&&!roleId)return null;
  const complete=!!(seats.length&&seats.every(s=>s.joined!==null)&&finished.get(t.director,t.id,t.version));
  const r=complete&&read.get(t.id);
  let entry=null;
  if(r){
   const roles=JSON.parse(r.roles);
   entry={id:r.id,revision:r.revision,state:r.state,shots:JSON.parse(r.shots),cover:r.cover,
    count:roles.length,agreed:!retired(r.state)&&(director||roles.includes(roleId))};
  }
  return {troupe:t.id,version:t.version,script:JSON.parse(t.script),director,roleId,partners:seats.length,complete,entry};
 }
 function page(where,n=1,extra={}){
  const count=total.get().n,pages=Math.max(1,Math.ceil(count/size));
  const current=Math.min(n,pages);
  const items=posters.all(size,(current-1)*size).map(({id,shots,cover,script})=>
   ({id,shots:JSON.parse(shots),cover,script:JSON.parse(script)}));
  return {showcase:{...where,mine:detail(where.account),page:current,pages,count,items},...extra};
 }
 function getCreativeShowcase(account,ctx,n=1){
  if(!pos(n))fail('PAGE','请选择有效的展映页码。',400);
  return page(actor(account,ctx),n);
 }

 function change(who,b,at){
  const mine=detail(who);
  if(!mine||mine.troupe!==b.troupe||!mine.complete)fail('CAST','需要完整的好友合演。请核对原剧组和谢幕进度。');
  const {entry,troupe,version,roleId}=mine;
  if(version!==b.version||(entry?.id??0)!==b.entry||(entry?.revision??0)!==b.revision)
   fail('STALE','参赛进度有变化，请重新读取。');
  if(b.action==='submit'){
   if(!mine.director)fail('DIRECTOR','只有导演可以选片送出。');
   if(entry&&!retired(entry.state))fail('OPEN','已有这一场的投稿。');
   if(b.shots.some(i=>i>=mine.script.lines.length))fail('FRAME','请选择这场合演的台词。');
   if(entry)sql('DELETE FROM creative_entries WHERE id=?').run(entry.id);
   sql(`INSERT INTO creative_entries(troupe,version,state,shots,cover,roles,sent)
     VALUES(?,?,'signing',?,?,'[]',?)`).run(troupe,version,JSON.stringify(b.shots),b.cover,at);
  }else{
   if(!entry||retired(entry.state))fail('GONE','这份投稿已收回。');
   if(b.action==='agree'){
    if(mine.director||entry.state!=='signing'||entry.agreed)fail('VOTE','请由未确认的演员本人决定。');
    const roles=JSON.parse(read.get(troupe).roles);roles.push(roleId);
    const next=roles.length===mine.partners?'review':'signing';
    sql('UPDATE creative_entries SET revision=revision+1,roles=?,state=?,sent=? WHERE id=?')
     .run(JSON.stringify(roles),next,at,entry.id);
   }else{
    sql(`UPDATE creative_entries SET revision=revision+1,state='withdrawn',shots='[]',cover=NULL,roles='[]',checked=?
      WHERE id=?`).run(at,entry.id);
   }
  }
  return read.get(troupe);
 }
 function creativeShowcaseAction(account,body,ctx){
  const b=parse(body),{requestId,action,server,scene,yard,troupe}=b;
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=createHash('sha256').update(JSON.stringify(Object.keys(b).sort().map(k=>[k,b[k]]))).digest('hex');
  return transaction(()=>{
   const where=actor(account,ctx);
   if(b.owner!==account||where.server!==server||where.scene!==scene||where.yard!==yard)
    fail('ROOM','角色、院子或站台已改变。');
   const old=saved.get(account,key);
   if(old){
    if(old.digest!==digest)fail('CONFLICT','原单对应的是另一次参赛操作。');
    return page(where,1,{receipt:JSON.parse(old.receipt),replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   const at=now(),r=change(account,b,at);
   const receipt={requestId,action,server,scene,yard,troupe,entry:r.id,revision:r.revision,state:r.state,at};
   issue.run(account,key,digest,JSON.stringify(receipt));
   return page(where,1,{receipt,replayed:false});
  });
 }
 return {getCreativeShowcase,creativeShowcaseAction};
}
