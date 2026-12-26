// 本机人工审阅。预览文件只含稿件、主题、署名和稿号，不带账号及报名表。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';

export function reviewColumn(filename,command,id,output,clock=Date.now){
  const write=['approve','excellent','reject'].includes(command);
  if(!filename||!statSync(filename).isFile()||!write&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('指定本机存档，list 查看待审号，preview 稿号 新文件.txt 预览，approve、excellent 或 reject 稿号评定。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    const from=" FROM guide_articles WHERE state='pending' ";
    if(command==='list'){
      const rows=db.prepare('SELECT id'+from+'ORDER BY sent,rowid').all();
      return rows.map(r=>r.id).join('\n')||'没有待审攻略。';
    }
    if(write)db.exec('BEGIN IMMEDIATE');
    const row=db.prepare('SELECT *'+from+'AND id=?').get(id);
    if(!row)throw Error('找不到待审稿件。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请在站点外选择新的 .txt 文件。');
      const subject={course:'勇闯试炼场',rush:'隐卫冲冲冲',pollen:'花粉大采集',free:'其他玩法'}[row.topic];
      const text=[row.id,subject,'署名　'+row.byline,row.title,'',row.body,''].join('\n');
      writeFileSync(output,text,{flag:'wx',mode:0o600});
      return '本机预览已保存。请核对署名、原创性、内容及个人信息。';
    }
    const pass=command!=='reject',best=command==='excellent';
    const matching=db.prepare("SELECT 1 FROM users WHERE account=? AND json_extract(profile,'$.name')=?");
    if(pass&&!matching.get(row.account,row.byline))throw Error('署名已变更，请退回原稿并重新送审。');
    const result=db.prepare(`UPDATE guide_articles SET state=?,excellent=?,reviewed=?,
      body=?,title=?,byline=?,fingerprint=? WHERE id=? AND state='pending'`)
      .run(pass?'accepted':'declined',best?1:0,clock(),pass?row.body:null,
        pass?row.title:null,pass?row.byline:null,pass?row.fingerprint:null,id);
    const author=db.prepare('UPDATE guide_authors SET version=version+1 WHERE account=?');
    if(result.changes!==1||author.run(row.account).changes!==1)throw Error('稿箱有变化，请重新核对。');
    db.exec('COMMIT');
    return best?'已选为优秀攻略，作者可回稿箱领奖。':pass?'已采用，作者署名刊登。':'已退回并清除未采用的稿件。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewColumn(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
