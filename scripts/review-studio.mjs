// Local-only moderator. No route, permanent listener or public preview URL.
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,statSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {checkStory,STORY_TOPICS} from '../server/studio-stories.mjs';
import {checkDrawing,checkHatName} from '../server/studio-sketches.mjs';

function previewSvg(lines,hat){
  const items=checkDrawing(lines).map(([color,size,x,y,...tail])=>
    tail.length?'<polyline stroke="'+color+'" stroke-width="'+size+'" points="'+[x,y,...tail].join(' ')+'"/>':
      '<circle cx="'+x+'" cy="'+y+'" r="'+size/2+'" fill="'+color+'"/>');
  // The separately checked, plain-text title is part of the review. Never
  // add the player's name, a user-supplied URL or arbitrary markup to an SVG.
  const title=hat?'<text x="360" y="570" font-size="20" text-anchor="middle">奥运盒帽 · '+checkHatName(hat.hat_name)+'</text>':'';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="'+(hat?586:540)+'">'+title+'<rect width="720" height="540" fill="white"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">'+items.join('')+'</g></svg>';
}

export function review(filename,command,id,output){
  const grade=command==='hat-grand'?'grand':command==='hat-merit'?'merit':null;
  const writing=!!grade||['approve','reject'].includes(command);
  const listing=['list','hat-list'].includes(command);
  if(!filename||!statSync(filename).isFile()||(!writing&&!listing&&command!=='preview')||
    (listing?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('用法：node scripts/review-studio.mjs 数据库路径 list | preview 作品编号 新文件路径 | approve 作品编号 | reject 作品编号 | hat-list | hat-grand 作品编号 | hat-merit 作品编号');
  const db=new DatabaseSync(filename,{readOnly:!writing});
  try{
    const hats=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_olympic_hats'").get();
    if(grade||command==='hat-list'){
      if(!hats||!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_olympic_prizes'").get())
        throw Error('请先使用支持奥运盒帽评奖的本地版本打开存档。');
      if(command==='hat-list'){
        return db.prepare("SELECT w.id,h.hat_name FROM studio_works w JOIN studio_olympic_hats h ON w.id=h.work_id "+
          "WHERE w.channel='paint' AND w.state='approved' AND NOT EXISTS "+
          "(SELECT 1 FROM studio_olympic_prizes p WHERE p.account=w.account) ORDER BY w.reviewed_at,w.id")
          .all().map(r=>r.id+' 《'+checkHatName(r.hat_name)+'》').join('\n')||'暂无可评奖的奥运盒帽。';
      }
    }
    if(command==='list'){
      // 旧库也能离线只读检查，不在审稿工具中建表。
      const spring=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_spring'").get()?
        "EXISTS(SELECT 1 FROM studio_spring s WHERE s.work_id=w.id)":"0";
      const contest=hats?'EXISTS(SELECT 1 FROM studio_olympic_hats h WHERE h.work_id=w.id)':'0';
      return db.prepare("SELECT id,channel,submitted_at,"+spring+" AS spring,"+contest+" AS olympic FROM studio_works w WHERE state='pending' ORDER BY submitted_at LIMIT 100")
        .all().map(r=>[r.id,r.channel,new Date(r.submitted_at).toISOString(),...(r.spring?['春日画展']:r.olympic?['奥运盒帽']:[])].join(' ')).join('\n')||'暂无待审核作品。';
    }
    const row=db.prepare("SELECT * FROM studio_works WHERE id=? AND state IN ('pending','approved')").get(id);
    if(!row)throw Error('作品不存在、已撤回或已退回。');
    const story=row.channel==='story'?checkStory(JSON.parse(row.content)):null;
    const hat=!story&&hats&&db.prepare('SELECT hat_name FROM studio_olympic_hats WHERE work_id=?').get(id);
    const ext=story?'.txt':'.svg';
    const preview=story?(story.topic?'【'+STORY_TOPICS[story.topic]+'】\n':'')+story.title+'\n\n'+story.text:previewSvg(JSON.parse(row.content),hat);
    if(grade){
      if(!hat||row.state!=='approved')throw Error('只有已上墙的奥运盒帽可以评奖。');
      const result=db.prepare("INSERT INTO studio_olympic_prizes(work_id,account,kind,selected_at) "+
        "SELECT w.id,w.account,?,? FROM studio_works w JOIN studio_olympic_hats h ON w.id=h.work_id "+
        "WHERE w.id=? AND w.channel='paint' AND w.state='approved' AND w.sha=? AND h.hat_name=? ON CONFLICT DO NOTHING")
        .run(grade,Date.now(),id,row.sha,hat.hat_name);
      if(!result.changes)throw Error('作品状态已变化，或该作者已有获奖作品。');
      return '已评为'+(grade==='grand'?'特等奖':'优胜奖')+'，请作者前往 8 号站台画室领取。';
    }
    if(!writing){
      const directory=realpathSync(dirname(resolve(output)));
      if(extname(output).toLowerCase()!==ext||directory.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择网站目录以外的本地 '+ext+' 文件。');
      writeFileSync(output,preview,{flag:'wx',mode:0o600});
      return '仅供本机审核。审阅后请清理这份预览。';
    }
    const state=command==='approve'?'approved':'rejected';
    if((state==='approved'&&row.state!=='pending')||
      !db.prepare('UPDATE studio_works SET state=?,reviewed_at=? WHERE id=? AND state=? AND sha=?')
        .run(state,Date.now(),id,row.state,row.sha).changes)throw Error('作品状态已改变。');
    return state==='approved'?'已上墙。':'已退回。';
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(review(...process.argv.slice(2)));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
