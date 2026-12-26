// 本机主持人按匿名编号选择提问者。每次 select 公布一位，空位留给后续候选人。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {artWords} from '../server/artist-posts.mjs';
import {eligibleQuestions,questionTitle,questionPrize} from '../server/artist-awards.mjs';

export function reviewArtistAward(filename,command,id,output,clock=Date.now){
  const change=command==='select';
  if(!filename||!statSync(filename).isFile()||!['list','preview','select'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('指定本机存档。list 查看候选编号，preview 问题号 新文件.txt 核对，select 问题号 正式公布一人。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    const select='SELECT q.id,q.writer,q.seat,q.reporter'+(command==='list'?'':',q.body')+eligibleQuestions;
    const label=r=>[questionTitle(r.reporter),'提问者 '+r.writer+' 号',r.id].join('　');
    if(command==='list'){
      const rows=db.prepare(select+' ORDER BY q.reporter DESC,q.writer,q.rowid').all();
      return rows.map(label).join('\n')||'暂无候选或名额已满。';
    }
    const r=db.prepare(select+' AND q.id=?').get(id);
    if(!r)throw Error('请核对公开问题、提问者和剩余名额。');
    const body=artWords(r.body);
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      writeFileSync(output,[label(r),r.seat+' 号小画家',body,''].join('\n'),{flag:'wx',mode:0o600});
      return '请核对提问内容和组别，确认后再公布。';
    }
    db.prepare(`INSERT INTO artist_question_prizes(writer,question,reporter,announced)
      VALUES(?,?,?,?)`).run(r.writer,r.id,r.reporter,clock());
    db.exec('COMMIT');
    return '已公布　'+label(r)+'　待领取照相机 '+questionPrize(r.reporter)+' 个。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewArtistAward(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
