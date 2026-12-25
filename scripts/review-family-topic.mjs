// Local review has no web route. Only a human reviewing the text chooses
// the grade. A final round ranks authors independently of those grades.
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {familyPeriod} from '../server/tuitui-family.mjs';

function closeRound(db,period,time){
  const round=familyPeriod(period);
  if(round.start!==period||time<round.end)throw Error('本轮尚未结束，或轮次不正确。');
  if(db.prepare('SELECT 1 FROM family_finals WHERE period=?').get(period))
    throw Error('本轮已经公布。');
  const entries=db.prepare(`SELECT a.id,a.number,u.created_at,
    count(CASE WHEN p.state IN ('approved','excellent') THEN 1 END) AS total,
    max(CASE WHEN p.state IN ('approved','excellent') THEN p.submitted END) AS reached,
    max(p.state='excellent') AS excellent,max(p.state='pending') AS pending,max(p.state='rejected') AS blocked
    FROM family_authors a JOIN users u USING(account) JOIN family_posts p ON p.author=a.id
    WHERE a.period=? GROUP BY a.id ORDER BY total DESC,reached ASC,a.number ASC`).all(period);
  if(!entries.length)throw Error('本轮没有投稿。');
  if(entries.some(v=>v.pending))throw Error('请先审完本轮所有投稿。');
  const insert=db.prepare('INSERT INTO family_results(author,total,rank,eligible,excellent,disqualified) VALUES(?,?,?,?,?,?)');
  let rank=0,winners=0;
  for(const v of entries){
    const valid=v.total>0&&!v.blocked,place=valid?++rank:0;
    const eligible=Number(valid&&v.created_at<period);
    insert.run(v.id,v.total,place,eligible,v.excellent,v.blocked);
    if(valid&&place<=3&&v.excellent)winners++;
  }
  db.prepare('INSERT INTO family_finals VALUES(?,?)').run(period,time);
  return '已公布，符合盒帽奖励的有 '+winners+' 位。作者可在六一话题查看结果并领取。';
}

export function reviewFamily(filename,command,id,output,clock=Date.now){
  const decisions=new Map([['approve','approved'],['excellent','excellent'],['reject','rejected']]);
  const review=decisions.has(command),write=review||command==='publish';
  if(!filename||!statSync(filename).isFile()||(!write&&!['list','preview'].includes(command))||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('请指定本机存档。可列出 list、预览 preview 投稿号 新文件.txt、评定 approve / excellent / reject 投稿号，或公布 publish 轮次。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='family_posts'").get())
      throw Error('当前存档还没有六一话题。');
    const source=` FROM family_posts p JOIN family_authors a ON p.author=a.id
      LEFT JOIN family_finals f ON f.period=a.period WHERE f.period IS NULL `;
    if(command==='list'){
      const rows=db.prepare('SELECT a.period,a.number,p.state,p.id'+source+'ORDER BY a.period,a.number,p.submitted').all();
      return rows.map(v=>[v.period,v.number+'号',v.state,v.id].join(' ')).join('\n');
    }
    if(write)db.exec('BEGIN IMMEDIATE');
    if(command==='publish'){
      if(!/^[0-9]{1,16}$/.test(id))throw Error('请使用 list 中的轮次。');
      const text=closeRound(db,Number(id),clock());
      db.exec('COMMIT');return text;
    }
    const row=db.prepare('SELECT a.number,p.tactic,p.reason,p.state'+source+'AND p.id=?').get(id);
    if(!row||!['pending','approved','excellent'].includes(row.state))
      throw Error('投稿已删除、被退回、已结榜或不存在。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请在网站以外选择新的文本文件。');
      writeFileSync(output,row.number+'号小盒子\n我的办法\n'+row.tactic+'\n我的理由\n'+row.reason+'\n',{flag:'wx',mode:0o600});
      return '本机预览已保存，请勿分享未经审核的投稿。';
    }
    const state=decisions.get(command);
    if(state===row.state)throw Error('已经是这项评定。');
    db.prepare(`UPDATE family_posts SET state=?,reviewed=?,
      tactic=CASE WHEN ? THEN NULL ELSE tactic END,reason=CASE WHEN ? THEN NULL ELSE reason END WHERE id=?`)
      .run(state,clock(),+(state==='rejected'),+(state==='rejected'),id);
    db.exec('COMMIT');
    return state==='rejected'?'已取消本轮资格并清除该稿文字。':state==='excellent'?'已通过并评为优秀。':'已通过。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewFamily(...process.argv.slice(2)));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
