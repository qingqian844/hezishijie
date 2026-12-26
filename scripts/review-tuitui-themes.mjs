// 主持人只核对自选名字。审核后仍由玩家亲自到话题报名。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {channelThemes,channelTitle} from '../server/tuitui-themes.mjs';

export function reviewTheme(filename,command,id,output,clock=Date.now){
  const change=['approve','reject'].includes(command);
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('指定本机存档。list 看申请号，preview 申请号 新文件.txt 检查，approve 或 reject 申请号处理。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    const where=" FROM theme_channels WHERE state='waiting'";
    if(command==='list'){
      const rows=db.prepare('SELECT id'+where+' ORDER BY number').all();
      return rows.map(r=>r.id).join('\n')||'没有待审的主题名。';
    }
    const r=db.prepare('SELECT id,number,category,owner,title'+where+' AND id=?').get(id);
    if(!r)throw Error('找不到待核对的主题名。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      writeFileSync(output,[r.id,'主题 '+channelThemes[r.category][0],channelTitle(r.title),''].join('\n'),
        {flag:'wx',mode:0o600});
      return '请核对个人信息、冒名和内容。';
    }
    const ok=command==='approve';
    const row=db.prepare("UPDATE theme_channels SET title=?,state=?,checked=? WHERE id=? AND state='waiting'");
    if(row.run(ok?channelTitle(r.title):null,ok?'ready':'declined',clock(),id).changes!==1||
       db.prepare('UPDATE theme_people SET version=version+1 WHERE account=?').run(r.owner).changes!==1)
      throw Error('主题名状态有变化，请重新核对。');
    db.exec('COMMIT');
    return ok?'主题名已通过，需本人确认报名。':'已退回并清除主题名。';
  }catch(e){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw e;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewTheme(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
