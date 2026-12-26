// 只在本机处理转发请求，公开推荐始终引用仍能阅读的原稿。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {forwardTargets} from '../server/theme-forward.mjs';
import {themeWords} from '../server/theme-stream.mjs';
import {channelTitle,channelThemes} from '../server/tuitui-themes.mjs';

export function reviewThemeForward(filename,command,id,output,clock=Date.now){
  const change=['feature','decline'].includes(command);
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
    (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('用 list 查看申请，preview 稿号 新文件.txt 核对，feature 或 decline 稿号确认处理。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    const from=` FROM theme_forwards f JOIN theme_entries e ON e.id=f.post JOIN theme_channels c ON c.id=e.channel
      WHERE f.state='requested' AND e.state='published' AND c.state='open'`;
    if(command==='list'){
      const rows=db.prepare('SELECT f.post'+from+' ORDER BY f.rowid').all();
      return rows.map(r=>r.post).join('\n')||'暂无请求推荐的推推。';
    }
    const fields='f.post,f.target,c.id,c.number,c.title,c.category,e.words';
    const r=db.prepare('SELECT '+fields+from+' AND f.post=?').get(id);
    if(!r)throw Error('没有找到仍在等待推荐的推推。');
    const target=forwardTargets[r.target],title=channelTitle(r.title),words=themeWords(r.words);
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      const note=[id,'请求 @'+target+' 转发',channelThemes[r.category][0]+'　'+title+' · '+r.number+' 号',words,''];
      writeFileSync(output,note.join('\n'),{flag:'wx',mode:0o600});
      return '请核对接收人、主题和正文。';
    }
    const chosen=command==='feature';
    const q=db.prepare("UPDATE theme_forwards SET state=?,checked=? WHERE post=? AND state='requested'");
    if(q.run(chosen?'featured':'declined',clock(),id).changes!==1||
      db.prepare('UPDATE theme_notebooks SET revision=revision+1 WHERE channel=?').run(r.id).changes!==1)
      throw Error('申请有变化，请重新检查。');
    db.exec('COMMIT');
    return chosen?'已在本机以'+target+'名义推荐。':'这条推推未入选，仍可读原稿。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewThemeForward(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
