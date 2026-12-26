// Local review for free-form comments. No network, player names or accounts.
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {maskCaption} from '../server/tuitui-masks.mjs';
import {homeworkPrompt} from '../server/tuitui-homework.mjs';

export function reviewWriting(topic,filename,command,id,output,clock=Date.now){
 const homework=topic==='homework';
 if(!homework&&topic!=='masks')throw Error('请核对推推话题。');
 const label=homework?'作业':'面具',table=homework?'homework_posts':'mask_topic_posts';
 const write=command==='approve'||command==='reject';
 if(!filename||!statSync(filename).isFile()||!write&&!['list','preview'].includes(command)||
    (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
  throw Error('请指定本机存档。用 list 列出待审稿，preview 投稿号 新文件.txt 预览，approve 或 reject 加投稿号评定。');
 const db=new DatabaseSync(filename,{readOnly:!write});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))
   throw Error('当前存档还没有'+label+'话题。');
  const pending=" FROM "+table+" WHERE state='pending' ";
  if(command==='list'){
   const rows=db.prepare('SELECT period,id'+pending+'ORDER BY period,submitted,rowid').all();
   return rows.map(row=>row.period+' '+row.id).join('\n')||'没有待审的'+label+'推推。';
  }
  if(write)db.exec('BEGIN IMMEDIATE');
  const row=db.prepare((homework?'SELECT prompt,reason':'SELECT mask,rival,reason')+pending+'AND id=?').get(id);
  if(!row)throw Error('这条推推已处理、已撤回或不存在。');
  if(command==='preview'){
   const dir=realpathSync(dirname(resolve(output)));
   if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
    throw Error('请在网站以外选择新的文本文件。');
   writeFileSync(output,(homework?homeworkPrompt(row.prompt):maskCaption(row))+'\n'+row.reason+'\n',{flag:'wx',mode:0o600});
   return '本机预览已保存，请勿分享未经审核的投稿。';
  }
  const bad=command==='reject';
  const result=db.prepare(`UPDATE ${table} SET state=?,reviewed=?,
   reason=CASE WHEN ? THEN NULL ELSE reason END WHERE id=? AND state='pending'`)
   .run(bad?'rejected':'approved',clock(),+bad,id);
  if(result.changes!==1)throw Error('稿件状态已变化。');
  db.exec('COMMIT');
  return bad?'已取消本期获奖资格并清除该条文字。':label+'推推已通过。';
 }catch(error){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw error;
 }finally{db.close();}
}
