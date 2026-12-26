// Local-only review of typed news comments and interview drafts.
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';

export function reviewPress(filename,command,id,output,clock=Date.now){
 const write=command==='approve'||command==='reject';
 if(!filename||!statSync(filename).isFile()||!write&&!['list','preview'].includes(command)||
    (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
  throw Error('请指定本机存档。list 查看待审稿件，preview 投稿号 新文件.txt 预览，approve 或 reject 投稿号评定。');
 const db=new DatabaseSync(filename,{readOnly:!write});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='junior_works'").get())
   throw Error('当前存档还没有小记者选拔。');
  const pending=" FROM junior_works WHERE state='pending' ";
  const label=row=>row.desk+' 号 · '+(row.kind==='comment'?'新闻评论':'采访稿');
  if(command==='list'){
   const rows=db.prepare('SELECT desk,kind,id'+pending+'ORDER BY submitted,rowid').all();
   return rows.map(row=>label(row)+' '+row.id).join('\n')||'没有待审稿件。';
  }
  if(write)db.exec('BEGIN IMMEDIATE');
  const row=db.prepare('SELECT desk,kind,title,text'+pending+'AND id=?').get(id);
  if(!row)throw Error('找不到待审核的稿件。');
  if(command==='preview'){
   const dir=realpathSync(dirname(resolve(output)));
   if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
    throw Error('请在网站目录外选择新的 .txt 文件。');
   const text=label(row)+'\n'+(row.title?row.title+'\n':'')+row.text+'\n';
   writeFileSync(output,text,{flag:'wx',mode:0o600});
   return '本机预览已保存，请勿分享未经审核的投稿。';
  }
  const pass=command==='approve',step=row.kind==='comment'?3:4;
  db.prepare('UPDATE junior_works SET state=?,checked=?,title=?,text=? WHERE id=?')
   .run(pass?'approved':'rejected',clock(),pass?row.title:null,pass?row.text:null,id);
  if(db.prepare('UPDATE junior_desks SET version=version+1,step=step+? WHERE number=? AND step=?')
    .run(pass?1:0,row.desk,step).changes!==1)throw Error('选拔进度有变化，请重新核对。');
  db.exec('COMMIT');
  return pass?'已通过，回到专题可以继续。':'已退回并清除文字，可以修改后重新投稿。';
 }catch(error){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw error;
 }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error('参数过多。');
  console.log(reviewPress(...process.argv.slice(2)));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
