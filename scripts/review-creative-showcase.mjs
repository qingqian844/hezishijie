// 展映使用单独的本机审核。送审后不能换选片，编号也不复用。
import {DatabaseSync} from 'node:sqlite';
import {realpathSync,statSync,writeFileSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {THEATER_STORIES} from '../server/theater-catalog.mjs';

export function reviewShowcase(filename,command,key,path,clock=Date.now){
 const list=command==='list',preview=command==='preview',recall=command==='recall';
 const id=Number(key);
 if(!filename||!statSync(filename).isFile()||!['list','preview','approve','reject','recall'].includes(command)||
    (list?key!==undefined:!Number.isSafeInteger(id)||id<1||String(id)!==String(key))||
    (preview?!path:path!==undefined))throw Error('请指定存档、展映命令和对应的编号与文件。');
 if(preview){
  const dir=realpathSync(dirname(resolve(path)));
  if(extname(path).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
   throw Error('请使用网站目录外的纯文本文件。');
 }
 const db=new DatabaseSync(filename,{readOnly:list||preview});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='creative_entries'").get())
   throw Error('当前存档还没有展映厅。');

  const label=e=>'作品 '+e.id+' · '+JSON.parse(e.shots).length+' 张剧照';
  if(list)return db.prepare("SELECT id,shots FROM creative_entries WHERE state='review' ORDER BY sent,id")
   .all().map(label).join('\n')||'没有待审参赛作品。';
  if(!preview)db.exec('BEGIN IMMEDIATE');
  const item=db.prepare(`SELECT e.id,e.shots,e.cover,e.roles,t.script FROM creative_entries e
   JOIN creative_troupes t ON e.troupe=t.id AND e.version=t.version
   WHERE t.phase='done' AND e.id=? AND e.state=?`).get(id,recall?'published':'review');
  if(!item)throw Error(recall?'找不到正在展映的作品。':'找不到全组同意的待审作品。');
  if(preview){
   const s=JSON.parse(item.script),{roles}=THEATER_STORIES.find(r=>r.id==='red-riding-hood');
   const heading=label(item)+'\n《'+s.title+'》\n★ 封面　◆ 剧照\n',shots=JSON.parse(item.shots);
   const lines=s.lines.map((l,i)=>(item.cover===i?'★':shots.includes(i)?'◆':'　')+(i+1)+'　'+
    roles.find(r=>r.id===l.roleId).name+'　'+l.text);
   writeFileSync(path,heading+lines.join('\n')+'\n',{flag:'wx',mode:0o600});
   return '已保存本机预览，请勿分享未审核的内容。';
  }
  const ok=command==='approve';
  db.prepare('UPDATE creative_entries SET revision=revision+1,state=?,shots=?,cover=?,roles=?,checked=? WHERE id=?')
   .run(ok?'published':'returned',ok?item.shots:'[]',ok?item.cover:null,ok?item.roles:'[]',clock(),id);
  db.exec('COMMIT');
  return ok?'已匿名展映。':'已收回作品并清除选片。';
 }catch(e){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error('参数过多。');
  console.log(reviewShowcase(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
