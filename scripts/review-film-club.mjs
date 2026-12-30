// 只供本机离线审阅。列表只有匿名稿号和写作角度，正文只存为指定的新文本文件。
import {DatabaseSync} from 'node:sqlite';
import {realpathSync,statSync,writeFileSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {manuscript,angles,uuid} from '../public/legacy/canvas/paint/club-words.mjs';

const lists={list:'pending',queue:'approved',selected:'selected'};
const changes={
  approve:[['pending'],'approved'],reject:[['pending','approved','selected'],'rejected'],
  select:[['approved'],'selected'],unselect:[['selected'],'approved']
};
const usage='请给出本机临时库和 list、queue、selected、preview 稿号 新文件.txt、approve 稿号、reject 稿号、select 稿号或 unselect 稿号。';
const check=(v,note=usage)=>{if(!v)throw Error(note);};
export function reviewClub(filename,args,clock=Date.now){
  check(typeof filename==='string'&&filename&&statSync(filename).isFile()&&Array.isArray(args));
  const [command,id,file]=args,listing=Object.hasOwn(lists,command),write=Object.hasOwn(changes,command);
  check(listing&&args.length===1||(write||command==='preview')&&uuid(id)&&args.length===(write?2:3));
  const db=new DatabaseSync(filename,{readOnly:!write,timeout:3000});
  try{
    check(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='film_club_reviews'").get(),'这份本机存档没有观影团稿件。');
    if(listing)return db.prepare('SELECT id,content FROM film_club_reviews WHERE state=? ORDER BY created_at,id')
      .all(lists[command]).map(r=>({id:r.id,angle:angles[manuscript(JSON.parse(r.content),true).angle][0]}));
    if(write)db.exec('BEGIN IMMEDIATE');
    const row=db.prepare("SELECT state,content FROM film_club_reviews WHERE id=? AND state NOT IN ('withdrawn','rejected')").get(id);
    check(row,'稿件已撤回、退回或不存在。');
    const content=manuscript(JSON.parse(row.content),true);
    check(content,'请先检查稿件格式。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(file)));
      check(extname(file).toLowerCase()==='.txt'&&!dir.split(/[\\/]/).some(x=>['public','dist'].includes(x.toLowerCase())),
        '请选择网站目录以外的新文本文件。');
      writeFileSync(file,[angles[content.angle][0],content.title,'',content.text,''].join('\n'),{flag:'wx',mode:0o600});
      return '已另存本机匿名预览。请勿转发未选登的稿件。';
    }
    const [before,next]=changes[command];
    check(before.includes(row.state),'当前稿件状态不允许这项操作。须先通过初审，才能选登。');
    const time=clock();
    check(Number.isSafeInteger(time)&&time>=0,'请核对本机时间。');
    const result=db.prepare('UPDATE film_club_reviews SET state=?,reviewed_at=coalesce(reviewed_at,?),selected_at=? WHERE id=? AND state=?')
      .run(next,time,next==='selected'?time:null,id,row.state);
    check(result.changes===1,'稿件已更新，请重新核对。');
    db.exec('COMMIT');
    return {id,state:next};
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(reviewClub(process.argv[2],process.argv.slice(3)),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
