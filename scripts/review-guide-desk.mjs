// 本机审读个人报名稿。批准只授予成员资格，申报内容不公开。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {guideTopics,choices} from '../server/guide-desk-topics.mjs';

export function reviewDesk(filename,command,id,output,clock=Date.now){
  const write=command==='approve'||command==='reject';
  if(!filename||!statSync(filename).isFile()||!write&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('请指定本机存档。list 查看待审号，preview 待审号 新文件.txt 预览，approve 或 reject 待审号评定。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    const pending=" FROM guide_desks WHERE state='pending' ";
    if(command==='list'){
      const rows=db.prepare('SELECT number,submission'+pending+'ORDER BY updated,number').all();
      return rows.map(r=>r.number+' 号 '+r.submission).join('\n')||'没有待审报名稿。';
    }
    if(write)db.exec('BEGIN IMMEDIATE');
    const row=db.prepare('SELECT number,version,form'+pending+'AND submission=?').get(id);
    if(!row)throw Error('找不到待审报名稿。');
    const f=JSON.parse(row.form);
    if(f?.kind!=='own')throw Error('请核对报名稿。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请在网站目录外选择新的 .txt 文件。');
      const text=[row.number+' 号报名稿',choices.since[f.since],choices.time[f.time],choices.skill[f.skill],
        guideTopics[f.topic].title,f.title,f.text,''].join('\n');
      writeFileSync(output,text,{flag:'wx',mode:0o600});
      return '本机预览已保存，报名资料仅供审稿。';
    }
    const yes=command==='approve',at=clock();
    const result=db.prepare(`UPDATE guide_desks SET state=?,updated=?,admitted=?,submission=NULL,
      version=version+1,form=? WHERE number=? AND state='pending' AND submission=? AND version=?`)
      .run(yes?'accepted':'declined',at,yes?at:null,yes?row.form:null,row.number,id,row.version);
    if(result.changes!==1)throw Error('报名进度有变化，请重新核对。');
    db.exec('COMMIT');
    return yes?'已入选，可回书屋领取攻略团帽。':'已退回并清除报名稿，可重新报名。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewDesk(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
