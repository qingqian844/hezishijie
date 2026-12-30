// 只核对本机题库组合。审核员看不到私稿、作者、地点或站台。玩家撤下后旧审核号立即失效。
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {card,topics} from '../public/legacy/canvas/moodnote/hot-lines.mjs';

export function reviewHot(filename,command,token){
  const read=command==='list'||command==='wall';
  if(!filename||!statSync(filename).isFile()||
     (read?token!==undefined:!['approve','reject','remove'].includes(command)||typeof token!=='string'||!/^[0-9a-f-]{36}$/.test(token)))
    throw Error('指定本机存档和 list（待审）、wall（已发），或 approve、reject、remove 加审核号。');
  const db=new DatabaseSync(filename,{readOnly:read});
  try{
    const state=command==='wall'||command==='remove'?'approved':'pending';
    if(read){
      const rows=db.prepare('SELECT topic,token,voice,tail FROM tuitui_hot_posts WHERE state=? ORDER BY created_at,token').all(state);
      return rows.map(row=>{
        const {voice,start,end}=card(row.topic,[row.voice,row.tail]);
        return {token:row.token,title:topics[row.topic].title,voice,text:start+end};
      });
    }
    const next={approve:'approved',reject:'rejected',remove:'removed'}[command];
    const clear=command==='approve'?'':',voice=NULL,tail=NULL';
    const result=db.prepare('UPDATE tuitui_hot_posts SET state=?'+clear+' WHERE token=? AND state=?').run(next,token,state);
    if(result.changes!==1)throw Error('审核号或状态已变，请重新读取。');
    return next;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>5)throw Error('参数过多。');
    console.log(reviewHot(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
