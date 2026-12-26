// 本机审核好友剧组准备分享的那份演出。只列剧组编号，私人工作本与剧照本不在审核范围内。
import {DatabaseSync} from 'node:sqlite';
import {realpathSync,statSync,writeFileSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {THEATER_STORIES} from '../server/theater-catalog.mjs';

export function reviewTroupe(filename,command,key,path,clock=Date.now){
 const list=command==='list',preview=command==='preview',recall=command==='recall';
 const id=Number(key);
 if(!filename||!statSync(filename).isFile()||!['list','preview','approve','reject','recall'].includes(command)||
    (list?key!==undefined:!Number.isSafeInteger(id)||id<1||String(id)!==String(key))||
    (preview?!path:path!==undefined))throw Error('请指定存档、剧组命令和对应的编号与文件。');
 if(preview){
  const dir=realpathSync(dirname(resolve(path)));
  if(extname(path).toLowerCase()!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
   throw Error('请使用网站目录外的纯文本文件。');
 }
 const db=new DatabaseSync(filename,{readOnly:list||preview});
 try{
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='creative_troupes'").get())
   throw Error('当前存档还没有创意杯剧组。');
  const label=r=>'剧组 '+r.id+' · 第 '+r.take+' 版';
  const pending=" FROM creative_troupes WHERE phase='review'";
  if(list)return db.prepare('SELECT id,take'+pending+' ORDER BY id').all().map(label).join('\n')||'没有待审剧本。';
  if(!preview)db.exec('BEGIN IMMEDIATE');
  const item=db.prepare('SELECT id,take,script FROM creative_troupes WHERE id=? AND '+
    (recall?"phase IN ('casting','playing','done')":"phase='review'")).get(id);
  if(!item)throw Error(recall?'找不到可以撤回的剧组。':'找不到待审剧本。');
  if(preview){
   const s=JSON.parse(item.script),{roles}=THEATER_STORIES.find(r=>r.id==='red-riding-hood');
   const heading=label(item)+'\n《'+s.title+'》\n';
   const lines=s.lines.map(l=>roles.find(r=>r.id===l.roleId).name+'　'+l.text);
   writeFileSync(path,heading+lines.join('\n')+'\n',{flag:'wx',mode:0o600});
   return '已保存本机预览，请勿分享未审核的内容。';
  }
  const ok=command==='approve';
  if(recall)db.prepare('DELETE FROM creative_parts WHERE troupe=?').run(id);
  db.prepare('UPDATE creative_troupes SET version=version+1,phase=?,script=?,cursor=0,finished=NULL,checked=? WHERE id=?')
   .run(ok?'casting':'returned',ok?item.script:null,clock(),id);
  db.exec('COMMIT');
  return ok?'剧本已通过，导演可以邀请好友。':'已退回并清除剧组副本。';
 }catch(e){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }finally{db.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length>6)throw Error('参数过多。');
  console.log(reviewTroupe(...process.argv.slice(2)));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
