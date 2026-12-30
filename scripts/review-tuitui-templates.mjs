// 本机评选。只读拼花，列表不输出账号，客户端没有入选权限。
import {DatabaseSync} from 'node:sqlite';
import {statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {isPrint,templateTones,templateEdges} from '../server/tuitui-templates.mjs';

export function reviewTemplate(filename,command,id,clock=Date.now){
  const write=command==='choose'||command==='reject';
  if(!filename||!statSync(filename).isFile()||!write&&!['list','preview'].includes(command)||
    (command==='list'?id!==undefined:!id))
    throw Error('请指定本机存档。list 看待选编号，preview 编号看拼花，choose 或 reject 编号处理。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    if(write)db.exec('BEGIN IMMEDIATE');
    const where=" FROM template_entries WHERE state='waiting'";
    if(command==='list')return db.prepare('SELECT id'+where+' ORDER BY number').all().map(r=>r.id).join('\n')||'没有待选模板。';
    const row=db.prepare('SELECT *'+where+' AND id=?').get(id);
    if(!row)throw Error('没有这份待选设计。');
    if(command!=='reject'&&!isPrint(row))throw Error('拼花记录有误。');
    if(command==='preview'){
      const cells=[...row.print].map(s=>'·★✿◆●'[s]);
      return [row.id,'第 '+row.number+' 号  '+templateTones[row.tone]+' · '+templateEdges[row.edge],
        ...[0,4,8,12].map(i=>cells.slice(i,i+4).join(' '))].join('\n');
    }
    if(command==='choose')db.prepare("UPDATE template_entries SET state='chosen',chosen=? WHERE id=?").run(clock(),id);
    else db.prepare('DELETE FROM template_entries WHERE id=?').run(id);
    if(db.prepare('UPDATE template_desk SET version=version+1 WHERE account=?').run(row.owner).changes!==1)
      throw Error('请重新核对作者状态。');
    db.exec('COMMIT');
    return command==='choose'?'已入选，大家可试穿使用。':'未入选，已清除本次拼花。';
  }catch(e){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw e;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>5)throw Error('参数过多。');
    console.log(reviewTemplate(...process.argv.slice(2)));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
