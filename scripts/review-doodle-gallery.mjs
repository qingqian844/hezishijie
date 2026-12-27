// 仅供本机选画。列表不输出作者，预览只画笔迹，处理推荐不会改变画室原稿。
import {DatabaseSync} from 'node:sqlite';
import {statSync,realpathSync,writeFileSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {previewSvg} from './review-studio.mjs';
import {publicDoodle,doodleId} from '../server/doodle-gallery.mjs';
import {checkDrawing} from '../server/studio-sketches.mjs';

export function reviewDoodleGallery(filename,command,id,output,now=Date.now()){
  const change=command==='feature'||command==='remove';
  if(!filename||!statSync(filename).isFile()||!change&&!['list','preview'].includes(command)||
     (command==='list'?id!==undefined:!doodleId(id))||
     (command==='preview'?typeof output!=='string'||!output:output!==undefined)||
     !Number.isSafeInteger(now)||now<0)
    throw Error('指定本机存档。用 list 看画号，preview 画号 新文件.svg 预览，feature 画号推荐，remove 画号撤下。');
  const db=new DatabaseSync(filename,{readOnly:!change});
  try{
    if(change)db.exec('BEGIN IMMEDIATE');
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='doodle_features'").get())
      throw Error('请先用支持推推涂鸦板的本机版本打开存档。');
    const from=` FROM studio_works w LEFT JOIN doodle_features f ON f.work_id=w.id WHERE ${publicDoodle}`;
    if(command==='list'){
      const rows=db.prepare('SELECT w.id,f.featured_at'+from+' ORDER BY w.reviewed_at DESC,w.id').all();
      return rows.map(r=>(r.featured_at===null?'待推荐 ':'推荐中 ')+r.id).join('\n')||'暂时没有可推荐的画作。';
    }
    const row=db.prepare('SELECT w.content,f.featured_at'+from+' AND w.id=?').get(id);
    if(!row)throw Error('请重新选择画室已公开的作品。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.svg'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .svg 文件。');
      writeFileSync(output,previewSvg(JSON.parse(row.content)),{flag:'wx',mode:0o600});
      return '已生成本机画稿预览。';
    }
    if(command==='feature'){
      if(row.featured_at!==null)throw Error('这幅画已经推荐。');
      checkDrawing(JSON.parse(row.content));
      db.prepare('INSERT INTO doodle_features(work_id,featured_at) VALUES(?,?)').run(id,now);
    }else if(db.prepare('DELETE FROM doodle_features WHERE work_id=?').run(id).changes!==1)
      throw Error('这幅画当前没有推荐。');
    db.exec('COMMIT');
    return command==='feature'?'已推荐到推推涂鸦板。':'已撤下推荐，画室原作保留。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewDoodleGallery(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
