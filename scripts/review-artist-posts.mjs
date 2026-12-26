// 只对本机隔离存档操作。自写提问和回复使用同一队列，不暴露账号、昵称或原画。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {artWords,validArtistPost} from '../server/artist-posts.mjs';

export function reviewArtistPost(filename,command,id,output,clock=Date.now){
  const change=['approve','reject'].includes(command);
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('指定本机存档。list 看待审号，preview 待审号 新文件.txt 看内容，approve 或 reject 待审号处理。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    if(command==='list'){
      const list=db.prepare("SELECT id FROM artist_posts WHERE state='pending' ORDER BY rowid").all();
      return list.map(r=>r.id).join('\n')||'没有待审的访谈留言。';
    }
    // 已屏蔽的双方不再展示正文，只允许退回。画作撤回、嘉宾退席会关闭整段访谈。
    const from=command==='reject'?" FROM artist_posts p WHERE p.state='pending'":validArtistPost;
    const r=db.prepare('SELECT p.id,p.writer,p.seat,p.thread,p.body'+from+' AND p.id=?').get(id);
    if(!r)throw Error('请核对待审编号、嘉宾与提问状态。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      const entry=[r.id,r.seat+' 号小画家'];
      if(r.thread)entry.push('原问题　'+artWords(db.prepare('SELECT body FROM artist_posts WHERE id=?').get(r.thread).body));
      entry.push((r.thread?'回答':'提问')+'　'+artWords(r.body),'');
      writeFileSync(output,entry.join('\n'),{flag:'wx',mode:0o600});
      return '本机预览已保存，请核对内容与个人信息。';
    }
    const pass=command==='approve';
    const q=db.prepare("UPDATE artist_posts SET body=?,checked=?,state=? WHERE id=? AND state='pending'");
    if(q.run(pass?artWords(r.body):null,clock(),pass?'approved':'declined',id).changes!==1||
       db.prepare('UPDATE artist_writers SET version=version+1 WHERE number=?').run(r.writer).changes!==1)
      throw Error('本次审核没有生效，请重新核对。');
    db.exec('COMMIT');
    return pass?'已展示这条访谈留言。':'已退回并清除文字。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewArtistPost(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
