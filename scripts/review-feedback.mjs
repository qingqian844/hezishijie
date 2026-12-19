// Local operator only. Never take a message on the command line.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {letterText,keepFeedback} from '../server/feedback-store.mjs';

const quote=value=>JSON.stringify(value).replace(/[\u007F-\u009F\u2028-\u202E\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
export function reviewFeedback(filename,command,id,{at=Date.now(),input=()=>readFileSync(0,'utf8')}={}){
  if(!filename||!['list','show','reply'].includes(command)||!statSync(filename).isFile()||
      (command==='list'?id!==undefined:typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)))
    throw Error('用法：node scripts/review-feedback.mjs 数据库路径 list | show 编号 | reply 编号 < 回信.txt');
  const db=new DatabaseSync(filename,{readOnly:command!=='reply'});
  try{
    const cutoff=at-keepFeedback,where='message IS NOT NULL AND reply IS NULL AND created>?';
    if(command==='list'){
      const rows=db.prepare('SELECT id,source,created FROM feedback_letters WHERE '+where+' ORDER BY created,id LIMIT 100').all(cutoff);
      return rows.map(r=>[r.id,new Date(r.created).toISOString(),r.source==='help'?'操作帮助':'盒报 '+r.source].join(' ')).join('\n')||'暂无待回复来信。';
    }
    const missing='未找到待回复来信。';
    if(command==='reply'){
      const reply=letterText(input());
      if(!db.prepare('UPDATE feedback_letters SET reply=?,replied=max(created,?) WHERE id=? AND '+where).run(reply,at,id,cutoff).changes)
        throw Error(missing);
      return '已回信，只有写信人能在游戏内查收。';
    }
    const row=db.prepare('SELECT source,subject,message FROM feedback_letters WHERE id=? AND '+where).get(id,cutoff);
    if(!row)throw Error(missing);
    return '来处：'+quote(row.source)+'\n题目：'+quote(row.subject)+'\n玩家来信（未经核实）：'+quote(row.message);
  }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>5)throw Error('回信只接受标准输入。');
    console.log(reviewFeedback(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
