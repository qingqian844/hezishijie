// 本机主题推推。预览只将主题与待审文字写入新的站点外文件。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {themeWords} from '../server/theme-stream.mjs';
import {channelThemes,channelTitle} from '../server/tuitui-themes.mjs';

export function reviewThemePost(filename,command,id,output,clock=Date.now){
  const change=['approve','reject'].includes(command);
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('指定本机存档。用 list 查看稿号，preview 稿号 新文件.txt 审阅，approve 或 reject 稿号处理。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    const from=` FROM theme_entries e JOIN theme_channels c ON c.id=e.channel
      WHERE e.state='waiting' AND c.state='open'`;
    if(command==='list'){
      const rows=db.prepare('SELECT e.id'+from+' ORDER BY e.rowid').all();
      return rows.map(r=>r.id).join('\n')||'没有待审的主题推推。';
    }
    const r=db.prepare('SELECT e.id,e.words,e.channel,c.title,c.category'+from+' AND e.id=?').get(id);
    if(!r)throw Error('没有找到这份待审的主题推推。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      const note=[id,channelThemes[r.category][0]+'　'+channelTitle(r.title),themeWords(r.words),''];
      writeFileSync(output,note.join('\n'),{flag:'wx',mode:0o600});
      return '请核对主题相关性、个人信息和内容。';
    }
    const pass=command==='approve';
    const q=db.prepare("UPDATE theme_entries SET words=?,state=?,checked=? WHERE id=? AND state='waiting'");
    if(q.run(pass?themeWords(r.words):null,pass?'published':'declined',clock(),id).changes!==1||
       db.prepare('UPDATE theme_notebooks SET revision=revision+1 WHERE channel=?').run(r.channel).changes!==1)
      throw Error('稿件有变化，请重新核对。');
    db.exec('COMMIT');
    return pass?'已展示这条主题推推。':'已退回并清除文字。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewThemePost(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
