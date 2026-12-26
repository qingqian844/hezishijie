// 只在本机查看参选主题和本人发布的内容。逐周逐榜选择，不提供游戏内写榜接口。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {channelTitle,channelThemes,fanCount} from '../server/tuitui-themes.mjs';
import {themeWords,themeDay} from '../server/theme-stream.mjs';
import {themeWeek} from '../server/theme-pay.mjs';
import {boardKeys,boardTitles} from '../server/theme-boards.mjs';

export function reviewThemeBoard(filename,command,id,output,clock=Date.now){
  const index=boardKeys.indexOf(command),pick=index>=0;
  const ok=typeof id==='string'&&/^[1-9][0-9]*$/.test(id)&&Number.isSafeInteger(Number(id));
  if(!filename||!statSync(filename).isFile()||!pick&&!['list','preview'].includes(command)||
    (command==='list'?id!==undefined:!ok)||(command==='preview'?!output:output!==undefined))
    throw Error('用 list 查本周主题号，preview 编号 新文件.txt 核对，star 或 popular 编号加入本周推荐。');
  const db=new DatabaseSync(filename,{readOnly:!pick});
  try{
    if(pick)db.exec('BEGIN IMMEDIATE');
    const time=clock(),week=themeWeek(themeDay(time)),midnight=day=>day*86400000-28800000;
    const from=` FROM theme_channels c JOIN theme_entries e ON c.id=e.channel
      WHERE c.state='open' AND e.state='published' AND e.day BETWEEN ? AND ?`;
    const select=`SELECT c.number,c.id,c.title,c.category,count(*) AS posts,${fanCount} AS fans`;
    const flags=db.prepare('SELECT board FROM theme_boards WHERE channel=? AND week=? ORDER BY board');
    const shares=db.prepare(`SELECT count(*) AS n FROM theme_forwards f JOIN theme_entries e ON e.id=f.post
      WHERE e.channel=? AND e.state='published' AND f.state='featured' AND f.checked>=? AND f.checked<?`);
    function stats(r){
      const picks=flags.all(r.id,week).map(x=>boardTitles[boardKeys.indexOf(x.board)]);
      const n=shares.get(r.id,midnight(week),midnight(week+7)).n;
      return [r.number+' 号',r.posts+' 条公开推推',n+' 条被转发',r.fans+' 位盒粉',picks.join('、')||'本周尚未登榜'].join('　');
    }
    if(command==='list'){
      const rows=db.prepare(select+from+' GROUP BY c.id ORDER BY c.number').all(week,week+6);
      return rows.map(stats).join('\n')||'本周暂无可推荐的主题推推。';
    }
    const m=db.prepare(select+from+' AND c.number=? GROUP BY c.id').get(week,week+6,Number(id));
    if(!m)throw Error('这个主题号本周还没有可推荐的推推。');
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      const words=db.prepare('SELECT e.words'+from+' AND c.number=? ORDER BY e.checked DESC,e.rowid DESC LIMIT 10')
        .all(week,week+6,m.number).map(r=>themeWords(r.words));
      const note=[stats(m),channelThemes[m.category][0]+'　'+channelTitle(m.title),'本周最近的公开推推，最多十条',...words,''];
      writeFileSync(output,note.join('\n'),{flag:'wx',mode:0o600});
      return '请核对主题和本周作品。';
    }
    const add=db.prepare('INSERT INTO theme_boards VALUES(?,?,?,?) ON CONFLICT DO NOTHING');
    if(add.run(week,command,m.id,time).changes!==1)throw Error('本周已在这个榜上。');
    db.exec('COMMIT');
    return '已选入本周'+boardTitles[index]+'。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewThemeBoard(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
