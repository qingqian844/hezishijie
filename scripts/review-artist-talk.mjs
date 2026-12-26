// 仅供本机主持人选角。复用画室笔迹预览，输出不包含账号或推荐关系。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {previewSvg} from './review-studio.mjs';
import {skills,introductions} from '../server/artist-talk.mjs';

export function reviewArtist(filename,command,id,output,clock=Date.now){
  const change=['select','decline'].includes(command);
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('使用本机存档。list 查看报名，preview 报名号 新文件.svg 看画，select 或 decline 报名号处理。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    const from=" FROM artist_visits a JOIN studio_works w ON w.id=a.work AND w.account=a.account "+
      "WHERE a.state='pending' AND w.channel='paint' AND w.state='approved' AND w.content IS NOT NULL";
    if(command==='list'){
      const rows=db.prepare('SELECT a.id'+from+' ORDER BY a.rowid').all();
      return rows.map(r=>r.id).join('\n')||'没有待选的嘉宾。';
    }
    const r=db.prepare('SELECT a.account,a.skill,a.intro,w.content'+from+' AND a.id=?').get(id);
    if(!r)throw Error('未找到这份有效报名，请重新查看待选号。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.svg'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选站点外的新文件，扩展名为 .svg。');
      writeFileSync(output,previewSvg(JSON.parse(r.content)),{flag:'wx',mode:0o600});
      return skills[r.skill]+'。'+introductions[r.intro];
    }
    const accepted=command==='select',at=clock();
    if(accepted){
      const taken=db.prepare("SELECT seat FROM artist_visits WHERE state='guest'").all().map(v=>v.seat);
      const slot=[1,2,3].find(n=>!taken.includes(n));
      if(!slot)throw Error('三位嘉宾已经选齐，有空位后再来。');
      db.prepare("UPDATE artist_visits SET state='guest',seat=?,reviewed=? WHERE id=?").run(slot,at,id);
    }else{
      db.prepare("UPDATE artist_visits SET state='declined',via=NULL,skill=NULL,intro=NULL,work=NULL,reviewed=? WHERE id=?")
        .run(at,id);
    }
    if(db.prepare('UPDATE artist_readers SET version=version+1 WHERE account=?').run(r.account).changes!==1)
      throw Error('请重新核对候选编号。');
    db.exec('COMMIT');
    return accepted?'已入选推推访谈第一期。':'已退回报名，画室原画保留。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewArtist(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
