// 本机评选。只读已经全员同意且审核通过的合演，不在这里改背包或余额。
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {cupHonors} from '../server/creative-honors.mjs';

export function giveCupHonor(filename,category,key,clock=Date.now){
 const list=category==='list',rule=cupHonors.find(h=>h.category===category),id=Number(key);
 if(!filename||!statSync(filename).isFile()||
   (list?key!==undefined:!rule||!Number.isSafeInteger(id)||id<1||String(id)!==String(key)))
  throw Error('请给出存档文件、奖项和作品编号，或用 list 看可选作品。');
 const db=new DatabaseSync(filename,{readOnly:list});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='creative_honors'").get())
   throw Error('请先在本机打开含创意杯领奖台的存档。');
  if(!list)db.exec('BEGIN IMMEDIATE');
  const awarded=db.prepare('SELECT category,entry FROM creative_honors').all();
  const current=` FROM creative_entries e JOIN creative_troupes t ON t.id=e.troupe AND t.version=e.version
    WHERE e.state='published' AND t.phase='done'
    AND NOT EXISTS(SELECT 1 FROM creative_honors h WHERE h.troupe=e.troupe OR h.entry=e.id)`;
  if(list){
   const open=cupHonors.map(({category,award})=>{
    const row=awarded.find(r=>r.category===category);
    return category+' · '+award+'　'+(row?'已评给第 '+row.entry+' 号':'待评');
   });
   const ids=db.prepare('SELECT e.id'+current+' ORDER BY e.id').all().map(r=>r.id);
   return open.join('\n')+'\n可评作品编号　'+(ids.join('、')||'暂无');
  }
  if(awarded.some(r=>r.category===category))throw Error('该奖项已评出。');
  const row=db.prepare('SELECT t.director,e.roles,e.troupe'+current+' AND e.id=?').get(id);
  if(!row)throw Error('请选仍在展映且此前未获奖的合演。');
  const roles=JSON.parse(row.roles);
  const team=db.prepare('SELECT player,role,joined FROM creative_parts WHERE troupe=?').all(row.troupe);
  if(!team.length||team.length!==roles.length||team.some(s=>s.joined===null||!roles.includes(s.role)))
   throw Error('原班成员或参赛同意记录不完整。');
  const record=db.prepare('INSERT INTO creative_honors(category,entry,troupe,awarded) VALUES(?,?,?,?)')
   .run(category,id,row.troupe,clock());
  const save=db.prepare('INSERT INTO creative_winners(honor,role,account) VALUES(?,?,?)');
  save.run(record.lastInsertRowid,'director',row.director);
  for(const s of team)save.run(record.lastInsertRowid,s.role,s.player);
  db.exec('COMMIT');
  return '已将'+rule.award+'评给第 '+id+' 号剧组，由原导演指定一位组员领奖。';
 }catch(e){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>5)throw Error('参数过多。');
  console.log(giveCupHonor(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
