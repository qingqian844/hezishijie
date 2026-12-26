// Local text review and award selection, with no corresponding HTTP route.
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {autumnPeriod} from '../server/tuitui-autumn.mjs';

function closeRound(db,edition,choice,time){
  if(!/^happy\/[0-9]{1,16}$/.test(edition))throw Error('请用 list 中的话题和轮次。');
  const [topic,stamp]=edition.split('/'),period=Number(stamp);
  const round=autumnPeriod(topic,period);
  if(round.start!==period||time<round.end||period>8e15)throw Error('本轮未结束或轮次不正确。');
  if(db.prepare('SELECT 1 FROM autumn_finals WHERE topic=? AND period=?').get(topic,period))
    throw Error('本轮已经公布。');
  const entries=db.prepare(`SELECT a.id,a.number,p.state FROM autumn_authors a JOIN autumn_posts p ON a.id=p.author
    WHERE a.topic=? AND a.period=? AND p.state IN ('pending','approved') ORDER BY a.number,p.submitted`).all(topic,period);
  if(entries.some(e=>e.state==='pending'))throw Error('请先审完本轮所有投稿。');
  if(!entries.length)throw Error('本轮没有通过审核的投稿。');
  if(!entries.some(e=>String(e.number)===choice))throw Error('请选择通过审核的作者编号作为本轮最佳。');
  const award=db.prepare('INSERT INTO autumn_results(author,total,prize) VALUES(?,?,?)');
  for(const entry of entries){
    const prize=String(entry.number)===choice?{kind:'hat',id:'10034',quantity:1}:{kind:'prop',id:'16040',quantity:30};
    award.run(entry.id,1,JSON.stringify(prize));
  }
  db.prepare('INSERT INTO autumn_finals VALUES(?,?,?,?)').run(topic,period,time,JSON.stringify([Number(choice)]));
  return '已公布「幸福是什么」结果，最佳为 '+choice+' 号，另有 '+(entries.length-1)+' 位参与者。请在推推中领取。';
}

export function reviewAutumn(filename,command,id,detail,clock=Date.now){
  const review=command==='approve'||command==='reject',write=review||command==='publish';
  if(!filename||!statSync(filename).isFile()||!['list','preview','publish','approve','reject'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'||command==='publish'?!detail:detail!==undefined))
    throw Error('指定本机存档。list 列出投稿，preview 投稿号 新文件.txt，approve 或 reject 投稿号，publish 话题/轮次 最佳编号。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='autumn_posts'").get())
      throw Error('当前存档还没有十月推推话题。');
    const from=` FROM autumn_posts p JOIN autumn_authors a ON p.author=a.id
      LEFT JOIN autumn_finals f ON f.topic=a.topic AND f.period=a.period
      WHERE f.finished IS NULL AND p.state IN ('pending','approved') `;
    if(command==='list'){
      const rows=db.prepare('SELECT a.topic,a.period,a.number,p.state,p.id'+from+'ORDER BY a.period,a.topic,a.number,p.submitted').all();
      return rows.map(v=>[v.topic+'/'+v.period,v.number+'号',v.state,v.id].join(' ')).join('\n');
    }
    if(write)db.exec('BEGIN IMMEDIATE');
    if(command==='publish'){
      const text=closeRound(db,id,detail,clock());
      db.exec('COMMIT');return text;
    }
    const row=db.prepare('SELECT a.number,a.topic,p.text,p.state'+from+' AND p.id=?').get(id);
    if(!row)throw Error('投稿不存在、已结榜、已退回或已撤回。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(detail)));
      if(extname(detail).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请在网站以外选择新的文本文件。');
      writeFileSync(detail,row.number+'号小盒子 · 幸福是什么\n'+row.text+'\n',{flag:'wx',mode:0o600});
      return '本机预览已保存，请勿分享未经审核的投稿。';
    }
    const state=command==='approve'?'approved':'rejected';
    if(state===row.state)throw Error('已通过审核。');
    db.prepare('UPDATE autumn_posts SET state=?,checked=?,text=? WHERE id=?')
      .run(state,clock(),state==='rejected'?null:row.text,id);
    db.exec('COMMIT');return state==='approved'?'已通过。':'已退回并清除文字。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewAutumn(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
