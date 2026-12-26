// 本机人工审核。只展示通过的内容。辅导员回答也由本机作者亲自填写。
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,realpathSync,statSync,writeFileSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {meetingText} from '../server/junior-meeting.mjs';

export function reviewMeeting(filename,command,key,path,clock=Date.now){
 const list=command==='list',preview=command==='preview',answer=command==='answer';
 const id=Number(key);
 if(!filename||!statSync(filename).isFile()||!['list','preview','approve','reject','answer','recall'].includes(command)||
    (list?key!==undefined:!Number.isSafeInteger(id)||id<1||String(id)!==String(key))||
    (answer||preview?!path:path!==undefined))throw Error('请指定存档和对应的见面会命令、编号与文件。');
 let text;
 if(answer||preview){
  const dir=realpathSync(dirname(resolve(path)));
  if(extname(path).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
   throw Error('请使用网站目录外的纯文本文件。');
  if(answer){
   const file=statSync(path);
   if(!file.isFile()||file.size>1600)throw Error('请给出一行本机辅导员回答。');
   text=meetingText(readFileSync(path,'utf8').trim());
  }
 }
 const db=new DatabaseSync(filename,{readOnly:list||preview});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='junior_meet_posts'").get())
   throw Error('当前存档还没有记者节见面会。');
  const label=r=>'稿件 '+r.id+' · '+r.author+' 号 · '+(r.thread?'答第 '+r.thread+' 问':'提问');
  const pending=" FROM junior_meet_posts WHERE state='pending'";
  if(list)return db.prepare('SELECT id,author,thread'+pending+' ORDER BY id').all().map(label).join('\n')||'没有待审问答。';
  if(!preview)db.exec('BEGIN IMMEDIATE');
  const question=number=>{
   const row=db.prepare("SELECT text FROM junior_meet_posts WHERE id=? AND thread IS NULL AND state='approved'").get(number);
   if(!row)throw Error('此问题未展示。');
   return row.text;
  };
  const at=clock();
  if(answer){
   question(id);
   if(db.prepare("SELECT 1 FROM junior_meet_posts WHERE thread=? AND author IS NULL AND state='approved'").get(id))
    throw Error('该问题已有本机辅导员的回答。');
   const r=db.prepare("INSERT INTO junior_meet_posts(thread,state,submitted,checked,text) VALUES(?,'approved',?,?,?)")
    .run(id,at,at,text);
   db.exec('COMMIT');
   return '已展示本机辅导员回答，编号 '+r.lastInsertRowid+'。';
  }
  if(command==='recall'){
   const r=db.prepare("UPDATE junior_meet_posts SET state='withdrawn',text=NULL WHERE id=? AND author IS NULL AND state='approved'").run(id);
   if(!r.changes)throw Error('没有对应的辅导员回答。');
   db.exec('COMMIT');return '已撤回本机辅导员回答。';
  }
  const item=db.prepare('SELECT id,author,thread,text'+pending+' AND id=?').get(id);
  if(!item)throw Error('找不到待审问答。');
  const q=item.thread?question(item.thread):null;
  if(preview){
   writeFileSync(path,label(item)+'\n'+(q?'原问题　'+q+'\n':'')+item.text+'\n',{flag:'wx',mode:0o600});
   return '已保存本机预览，请勿分享未审核的内容。';
  }
  const ok=command==='approve';
  db.prepare('UPDATE junior_meet_posts SET text=?,checked=?,state=? WHERE id=?')
   .run(ok?item.text:null,at,ok?'approved':'rejected',id);
  const eligible=ok&&!item.thread?at:null;
  const r=db.prepare('UPDATE junior_meet_people SET version=version+1,qualified=coalesce(qualified,?) WHERE number=?')
   .run(eligible,item.author);
  if(r.changes!==1)throw Error('请重新核对见面会编号。');
  db.exec('COMMIT');
  return ok?'已通过并展示。':'已退回并清除文字。';
 }catch(e){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error('参数过多。');
  console.log(reviewMeeting(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
