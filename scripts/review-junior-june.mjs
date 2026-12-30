// Local review only. No HTTP approval path or third-party submission.
import {DatabaseSync} from 'node:sqlite';
import {realpathSync,statSync,writeFileSync} from 'node:fs';
import {resolve,dirname,extname} from 'node:path';
import {pathToFileURL} from 'node:url';

const labels={story:'故事泡泡机',news:'推推播报',memo:'珊珊收件箱（不公开）'};
const topics={gift:'农场和精灵小屋的每日礼包',flower:'密使蓝色花儿'};
const usage='请先指定本机存档路径，再用 list，preview 稿号 新文件.txt，approve 稿号 或 reject 稿号。';

export function reviewJuneStore(db,command,id,now=Date.now){
 if(!['list','preview','approve','reject'].includes(command)||(command==='list'?id!==undefined:!id))throw Error(usage);
 if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='junior_june_works'").get())
  throw Error('该存档还未开放六月记者专栏。');
 const pending=" FROM junior_june_works WHERE state='pending'";
 if(command==='list')return db.prepare('SELECT id,kind'+pending+' ORDER BY rowid').all()
  .map(r=>labels[r.kind]+'　'+r.id).join('\n')||'没有待审稿。';
 const write=command!=='preview';
 if(write)db.exec('BEGIN IMMEDIATE');
 try{
  const r=db.prepare('SELECT account,kind,title,text,source,others'+pending+' AND id=?').get(id);
  if(!r)throw Error('这份稿件已处理、撤回或不存在。');
  if(!write){
   const content=r.kind==='memo'?['自己的建议',r.text,'匿名汇总',r.others]:[r.title??topics[r.source],r.text];
   return [labels[r.kind],...content,''].join('\n');
  }
  const approve=command==='approve';
  const result=db.prepare("UPDATE junior_june_works SET state=?,checked=?,title=?,text=?,source=?,others=? WHERE state='pending' AND id=?")
   .run(approve?'approved':'rejected',now(),approve?r.title:null,approve?r.text:null,
    approve?r.source:null,approve?r.others:null,id);
  if(result.changes!==1||db.prepare('UPDATE junior_june_desks SET version=version+1 WHERE account=?').run(r.account).changes!==1)
   throw Error('稿件或进度已改变，请重新核对。');
  db.exec('COMMIT');
  return approve?(r.kind==='memo'?'已替本机珊珊签收，不公开。':'已通过，在本机专栏匿名展示。'):'已退回并清除文字。';
 }catch(e){
  if(write&&db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }
}

export function reviewJune(filename,command,id,output){
 const preview=command==='preview';
 if(!filename||!statSync(filename).isFile()||(preview?!output:output!==undefined))throw Error(usage);
 const db=new DatabaseSync(filename,{readOnly:!['approve','reject'].includes(command)});
 try{
  const result=reviewJuneStore(db,command,id);
  if(!preview)return result;
  const dir=realpathSync(dirname(resolve(output)));
  if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
   throw Error('请在网站目录外选一个新的 .txt 文件。');
  writeFileSync(output,result,{flag:'wx',mode:0o600});
  return '本机预览已保存，请勿公开待审稿或珊珊的收件内容。';
 }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error(usage);
  console.log(reviewJune(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
