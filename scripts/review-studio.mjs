// Local-only moderator. No route, permanent listener or public preview URL.
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,statSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {checkStory,STORY_TOPICS,STORY_OPENINGS} from '../server/studio-stories.mjs';
import {checkDrawing,checkHatName} from '../server/studio-sketches.mjs';
import {closeThanks,retireThanksPrint} from '../server/studio-thanks.mjs';
import {reviewHero} from '../server/studio-hero.mjs';
import {princessRound} from '../server/princess-round.mjs';

export function previewSvg(lines,hat,princess,thanks,mother=false,snake=false){
  const items=checkDrawing(lines).map(([color,size,x,y,...tail])=>
    tail.length?'<polyline stroke="'+color+'" stroke-width="'+size+'" points="'+[x,y,...tail].join(' ')+'"/>':
      '<circle cx="'+x+'" cy="'+y+'" r="'+size/2+'" fill="'+color+'"/>');
  // The separately checked, plain-text title is part of the review. Never
  // add the player's name, a user-supplied URL or arbitrary markup to an SVG.
  const label=snake?'蛇舞新春':mother?'感谢有你！ · 母亲节匿名展':princess?'【参赛】十月涂鸦赛':thanks?'感恩盒帽 · '+checkHatName(thanks.hat_name):
    hat?'奥运盒帽 · '+checkHatName(hat.hat_name):'';
  const title=label?'<text x="360" y="570" font-size="20" text-anchor="middle">'+label+'</text>':'';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="'+(label?586:540)+'">'+title+'<rect width="720" height="540" fill="white"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">'+items.join('')+'</g></svg>';
}

export function review(filename,command,id,output,clock=Date.now){
  const grade=command==='hat-grand'?'grand':command==='hat-merit'?'merit':null;
  const heroAward=command==='hero-grand'||command==='hero-merit';
  const writing=heroAward||command==='princess-award'||!!grade||['approve','reject'].includes(command);
  const listing=['list','hat-list','princess-list','hero-list'].includes(command);
  // Programmatic reviewers may supply a caller-owned in-memory SQLite handle.
  const supplied=filename instanceof DatabaseSync;
  if(!supplied&&(!filename||!statSync(filename).isFile())||(!writing&&!listing&&command!=='preview')||
    (listing?id!==undefined:!id)||(command==='preview'?!output:output!==undefined))
    throw Error('用法：node scripts/review-studio.mjs 数据库路径 list | preview 作品编号 新文件路径 | approve 作品编号 | reject 作品编号 | hat-list | hat-grand 作品编号 | hat-merit 作品编号 | princess-list | princess-award 作品编号 | hero-list | hero-grand 作品编号 | hero-merit 作品编号');
  const db=supplied?filename:new DatabaseSync(filename,{readOnly:!writing});
  if(supplied&&db.isTransaction)throw Error('请等当前存档操作结束后再评审。');
  try{
    if(heroAward||command==='hero-list')return reviewHero(db,command,id,clock);
    const hats=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_olympic_hats'").get();
    const grateful=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_thanks'").get();
    const princess=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_princess'").get();
    const stamp=start=>new Date(start+28800000).toISOString().slice(0,10);
    if(command==='princess-list'||command==='princess-award'){
      if(!princess||!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_princess_awards'").get())
        throw Error('请先用支持十月涂鸦赛的本机版本打开存档。');
      if(command==='princess-list'){
        const ended=clock()-7*86400000;
        return db.prepare("SELECT w.id,e.period FROM studio_princess e JOIN studio_works w ON w.id=e.work_id "+
          "WHERE w.channel='paint' AND w.state='approved' AND e.period<=? AND NOT EXISTS "+
          "(SELECT 1 FROM studio_princess_awards a WHERE a.account=w.account AND a.period=e.period) "+
          "ORDER BY e.period DESC,w.reviewed_at,w.id").all(ended)
          .map(r=>stamp(r.period)+' 期开赛 【参赛】 '+r.id).join('\n')||'暂无已截稿且可评奖的十月涂鸦。';
      }
    }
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
      const april=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_hero'").get()?
        '(SELECT period FROM studio_hero h WHERE h.work_id=w.id)':'NULL';
      const year=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_year_entries'").get()?
        'EXISTS(SELECT 1 FROM studio_year_entries y WHERE y.work_id=w.id)':'0';
      const november=grateful?'(SELECT period FROM studio_thanks h WHERE h.work_id=w.id)':'NULL';
      const october=princess?'(SELECT period FROM studio_princess e WHERE e.work_id=w.id)':'NULL';
      return db.prepare("SELECT id,channel,submitted_at,"+spring+" AS spring,"+contest+" AS olympic,"+october+" AS october,"+november+" AS november,"+year+" AS new_year,"+april+" AS april FROM studio_works w WHERE state='pending' ORDER BY submitted_at LIMIT 100")
        .all().map(r=>[r.id,r.channel,new Date(r.submitted_at).toISOString(),...(r.new_year?[r.channel==='paint'?'蛇舞新春':'新年“新”气象']:r.channel==='mother'?['感谢有你！ · 母亲节匿名展']:r.april!=null?['【参赛】我的英雄梦',stamp(r.april)]:r.november!=null?['感恩盒帽',stamp(r.november)]:r.spring?['春日画展']:r.olympic?['奥运盒帽']:r.october!=null?['【参赛】十月涂鸦赛',stamp(r.october)]:[])].join(' ')).join('\n')||'暂无待审核作品。';
    }
    const row=db.prepare("SELECT * FROM studio_works WHERE id=? AND state IN ('pending','approved')").get(id);
    if(!row)throw Error('作品不存在、已撤回或已退回。');
    const story=row.channel==='story'?checkStory(JSON.parse(row.content)):null;
    if(story?.topic==='hero'&&(command==='approve'||command==='reject'))return reviewHero(db,command,id,clock);
    const hat=!story&&hats&&db.prepare('SELECT hat_name FROM studio_olympic_hats WHERE work_id=?').get(id);
    const thanks=!story&&grateful&&db.prepare('SELECT hat_name,period FROM studio_thanks WHERE work_id=?').get(id);
    const contest=!story&&princess&&db.prepare('SELECT period FROM studio_princess WHERE work_id=?').get(id);
    const snake=!story&&db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_year_entries'").get()&&
      db.prepare('SELECT 1 FROM studio_year_entries WHERE work_id=?').get(id);
    const ext=story?'.txt':'.svg';
    const opening=story&&Object.hasOwn(STORY_OPENINGS,story.topic)?STORY_OPENINGS[story.topic]:'';
    const preview=story?(story.topic?'【'+STORY_TOPICS[story.topic]+'】\n':'')+story.title+'\n\n'+
      (opening?'开头（本机新写）\n'+opening+'\n\n续文\n':'')+story.text:previewSvg(JSON.parse(row.content),hat,contest,thanks,row.channel==='mother',snake);
    if(command==='princess-award'){
      if(!contest||row.state!=='approved')throw Error('请先审核带【参赛】标记的十月涂鸦。');
      const round=princessRound(contest.period),now=clock();
      if(round.start!==contest.period||now<round.end)throw Error('本期尚未截稿。');
      const result=db.prepare("INSERT INTO studio_princess_awards(work_id,account,period,selected_at) "+
        "SELECT w.id,w.account,e.period,? FROM studio_works w JOIN studio_princess e ON w.id=e.work_id "+
        "WHERE w.id=? AND w.channel='paint' AND w.state='approved' AND w.sha=? AND e.period=? ON CONFLICT DO NOTHING")
        .run(now,id,row.sha,round.start);
      if(!result.changes)throw Error('作品已改变，或本期作者已经获奖。');
      return '本期评奖已记录。'+stamp(round.awardsAt)+' 19:30 起，作者可前往 33 号站台画室领奖。';
    }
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
    db.exec('BEGIN IMMEDIATE');
    try{
      const time=clock();
      if(thanks&&db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_thanks_publications'").get())
        closeThanks(db,thanks.period,time);
      if(state==='rejected'&&thanks&&db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_thanks_hats'").get()){
        // Offline reviews have no live store. Change only this cap and advance
        // the same profile revision inside the existing review transaction.
        const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(row.account).profile);
        if(retireThanksPrint(db,id,p)){
          const rev=p.revision??0;
          if(!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER)throw Error('角色状态版本无效。');
          p.revision=rev+1;
          db.prepare('UPDATE users SET profile=?,updated_at=? WHERE account=?').run(JSON.stringify(p),time,row.account);
        }
      }
      if((state==='approved'&&row.state!=='pending')||
        !db.prepare('UPDATE studio_works SET state=?,reviewed_at=? WHERE id=? AND state=? AND sha=?')
          .run(state,time,id,row.state,row.sha).changes)throw Error('作品状态已改变。');
      db.exec('COMMIT');
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
    if(row.channel==='mother'&&state==='approved')return '已收入本机母亲节匿名画展。';
    return state==='approved'?'已上墙。':'已退回。';
  }finally{if(!supplied)db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(review(...process.argv.slice(2)));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
