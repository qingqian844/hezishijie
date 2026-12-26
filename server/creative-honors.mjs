// 2012 年 11 月 7 日盒报列出三个奖项以及每组奖品。原分发方式不详。
// 本机每项一组、每组一份。导演在谢幕名单中指定一人。撤展不公开旧稿，也不重复发奖。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

export const cupHonors=Object.freeze([
 {category:'idea',award:'最佳创意奖',hat:'cupTeacher',name:'语文老师面具',coins:5000},
 {category:'story',award:'最佳故事奖',hat:'10102',name:'扎士尼',coins:5000},
 {category:'friendship',award:'最友爱故事奖',hat:'10100',name:'哈士奇',coins:5000}
].map(Object.freeze));

const fail=(code,message,status=409)=>{throw new ApiError(status,'HONORS_'+code,message);};
const pos=v=>Number.isSafeInteger(v)&&v>0;
function parse(b){
 const bad=()=>fail('INPUT','请从领奖台核对奖品和领取人。',400);
 const names=['action','id','entry','owner','server','scene','yard','requestId','confirmed'];
 if(b?.action==='designate')names.push('role');
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==names.length||
    names.some(k=>!Object.hasOwn(b,k))||!['designate','claim'].includes(b.action)||
    ![b.owner,b.scene,b.yard,b.requestId].every(s=>typeof s==='string')||
    ![b.id,b.entry,b.server].every(pos)||b.confirmed!==true||b.action==='designate'&&typeof b.role!=='string'||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(b.requestId))bad();
 return b;
}

export function createCreativeHonors({db,transaction,requireProfile,persist,actor,reserved,now,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS creative_honors(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   category TEXT UNIQUE NOT NULL CHECK(category IN ('idea','story','friendship')),
   troupe INTEGER UNIQUE NOT NULL,entry INTEGER UNIQUE NOT NULL,awarded INTEGER NOT NULL,
   recipient TEXT,designated INTEGER,receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
   CHECK((recipient IS NULL)=(designated IS NULL) AND (receipt IS NULL OR designated IS NOT NULL))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS creative_winners(
   honor INTEGER NOT NULL REFERENCES creative_honors(id) ON DELETE CASCADE,
   role TEXT NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   PRIMARY KEY(honor,role),UNIQUE(honor,account)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS creative_honor_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
 const sql=q=>db.prepare(q);
 const prize=sql('SELECT * FROM creative_honors WHERE id=? AND entry=?');
 const member=sql('SELECT role FROM creative_winners WHERE honor=? AND account=?');
 const seats=sql("SELECT role FROM creative_winners WHERE honor=? ORDER BY role='director' DESC,role");
 const ranking=sql(`SELECT h.*,json_extract(t.script,'$.title') AS title FROM creative_honors h
  LEFT JOIN creative_entries e ON e.id=h.entry AND e.troupe=h.troupe AND e.state='published'
  LEFT JOIN creative_troupes t ON t.id=e.troupe AND t.version=e.version AND t.phase='done'`);
 const saved=sql('SELECT digest,receipt FROM creative_honor_actions WHERE account=? AND request_id=?');
 const issue=sql('INSERT INTO creative_honor_actions(account,request_id,digest,receipt) VALUES(?,?,?,?)');
 function page(where,extra={}){
  const current=ranking.all();
  const awards=cupHonors.map(rule=>{
   const r=current.find(x=>x.category===rule.category);
   const mine=r&&member.get(r.id,where.account)?.role;
   const title=r?.title??null;
   if(!mine)return {...rule,title,entry:title?r.entry:null,team:null};
   const team={id:r.id,mine,roles:seats.all(r.id).map(s=>s.role),recipient:r.recipient,paid:!!r.receipt,
    slip:mine===r.recipient&&r.receipt?JSON.parse(r.receipt):null};
   return {...rule,title,entry:r.entry,team};
  });
  const wallet=awards.some(row=>row.team?.slip)?{profile:requireProfile(where.account)}:{};
  return {honors:{...where,awards},...wallet,...extra};
 }
 const getCreativeHonors=(account,ctx)=>page(actor(account,ctx));

 function creativeHonorsAction(account,body,ctx){
  const b=parse(body),{action,id,entry,server,scene,yard,requestId}=b;
  const key=requestId.replaceAll('-','').toLowerCase();
  const digest=createHash('sha256').update(JSON.stringify(Object.keys(b).sort().map(k=>[k,b[k]]))).digest('hex');
  return transaction(()=>{
   const where=actor(account,ctx);
   if(b.owner!==account||where.server!==server||where.scene!==scene||where.yard!==yard)
    fail('ROOM','角色、院子或站台已改变。');
   const old=saved.get(account,key);
   if(old){
    if(old.digest!==digest)fail('CONFLICT','原单对应的是另一次操作。');
    return page(where,{receipt:JSON.parse(old.receipt),replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   const row=prize.get(id,entry),mine=member.get(id,account)?.role;
   if(!row||!mine)fail('TEAM','请核对这场获奖演出的原班成员。');
   const rule=cupHonors.find(a=>a.category===row.category);
   const at=now(),r={action,id,entry,server,scene,yard,requestId,category:rule.category,at};
   if(action==='designate'){
    if(mine!=='director'||!seats.all(id).some(s=>s.role===b.role))
     fail('ROLE','请由原导演指定一位参演者。');
    if(sql('UPDATE creative_honors SET recipient=?,designated=? WHERE id=? AND recipient IS NULL')
      .run(b.role,at,id).changes!==1)fail('CHOSEN','本组已确认领取人。');
    r.role=b.role;
   }else{
    if(row.recipient!==mine)fail('MEMBER','请由导演确认的领奖人本人领取。');
    if(row.receipt)fail('PAID','本组已经领取过这份奖励。');
    const p=requireProfile(account),{hat,name,coins}=rule;
    if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1_000_000_000-coins)
     fail('LIMIT','请先为 5,000 盒币留出余额空间。');
    const kept=p.inventory.caps.some(item=>String(item[0])===hat)||!!reserved(account,hat);
    if(!kept){
     if(p.inventory.caps.length>=10000)fail('FULL','请为奖品留出一个盒帽位置。');
     p.inventory.caps.push([hat,name,0,'Infinity']);
    }
    p.coins+=coins;persist(p);
    Object.assign(r,{role:mine,hat,kept,coins,balance:p.coins,revision:p.revision});
    if(sql('UPDATE creative_honors SET receipt=? WHERE id=? AND receipt IS NULL')
      .run(JSON.stringify(r),id).changes!==1)fail('PAID','请核对领取记录。');
   }
   issue.run(account,key,digest,JSON.stringify(r));
   return page(where,{receipt:r,replayed:false});
  });
 }
 return {getCreativeHonors,creativeHonorsAction};
}
