// Offline judging only. Match the exhibit number to the anonymous room
// pictured in 格子屋 → 装扮赛 → 萌小家. No web method can award a grade.
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {cutePeriod} from '../server/cute-home-contest.mjs';

export function reviewCuteHome(filename,command,id,clock=Date.now){
  const titles=new Map([['first','一等奖'],['second','二等奖'],['third','三等奖'],['participant','参与奖'],['reject','不合规']]);
  const write=command!=='list';
  if(!filename||!statSync(filename).isFile()||
      (write?!(titles.has(command)||command==='publish')||!/^[1-9]\d{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)):id!==undefined))
    throw Error('用法为 本机存档 list、first / second / third / participant / reject 作品号，或 publish 轮次。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='cute_home_entries'").get())
      throw Error('该存档尚未开启萌小家。');
    const pending=` FROM cute_home_entries e LEFT JOIN cute_home_finals f USING(period) WHERE f.published IS NULL`;
    if(!write){
      const rows=db.prepare('SELECT period,number,grade'+pending+' ORDER BY period,number').all();
      return rows.map(v=>[v.period,v.number+'号',titles.get(v.grade)||(v.grade==='pending'?'待评':'不合规')].join(' ')).join('\n')||'没有待公布的作品。';
    }
    db.exec('BEGIN IMMEDIATE');
    const time=clock();
    let message;
    if(command==='publish'){
      const period=Number(id),round=cutePeriod(period);
      if(period!==round.start||time<round.end)throw Error('轮次不正确或尚未截稿。');
      const rows=db.prepare('SELECT grade'+pending+' AND period=?').all(period);
      if(!rows.length)throw Error('本轮没有作品或已公布。');
      if(rows.some(r=>r.grade==='pending'))throw Error('本轮还有未评定的作品。');
      db.prepare('INSERT INTO cute_home_finals VALUES(?,?)').run(period,time);
      message='已公布。可领奖的作品共 '+rows.filter(r=>r.grade!=='rejected').length+' 件。';
    }else{
      const row=db.prepare('SELECT period,grade'+pending+' AND e.number=? AND e.card IS NOT NULL').get(Number(id));
      if(!row)throw Error('没有此作品，或作品已撤下、退回、公布。');
      const grade=command==='reject'?'rejected':command;
      if(grade!=='rejected'&&time<cutePeriod(row.period).end)throw Error('尚未截稿，请等所有作品交齐再评奖。');
      if(row.grade===grade)throw Error('已经是这项评定。');
      db.prepare(`UPDATE cute_home_entries SET grade=?,card=CASE WHEN ? THEN NULL ELSE card END WHERE number=?`)
        .run(grade,+(grade==='rejected'),Number(id));
      message=id+' 号已评为'+titles.get(command)+(grade==='rejected'?'，已撤下并清除图稿。':'，待本轮公布。');
    }
    db.exec('COMMIT');
    return message;
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>5)throw Error('参数过多。');
    console.log(reviewCuteHome(...process.argv.slice(2)));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
