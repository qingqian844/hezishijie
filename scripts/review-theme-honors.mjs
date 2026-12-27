// 本机主持人按原活动列出的几项资料综合评选，不合成分数或自动填满十人。
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,extname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {channelTitle,channelThemes} from '../server/tuitui-themes.mjs';
import {themeDay,themeWords} from '../server/theme-stream.mjs';
import {issueDate,issueEnd,themeIssue,themeFigures} from '../server/theme-honors.mjs';

export function reviewThemeHonors(filename,command,date,id,output,clock=Date.now){
  const choose=command==='select',list=command==='list';
  const time=clock(),today=themeDay(time),current=themeIssue(today);
  const issue=list&&date===undefined?current:Date.parse(String(date)+'T00:00:00Z')/86400000;
  if(!filename||!statSync(filename).isFile()||!list&&!choose&&command!=='preview'||
     !Number.isSafeInteger(issue)||issue>current||issue!==themeIssue(issue)||issue<0||
     date!==undefined&&issueDate(issue)!==date||
     (list?id!==undefined:typeof id!=='string'||!/^[1-9][0-9]*$/.test(id)||!Number.isSafeInteger(Number(id)))||
     (command==='preview'?!output:output!==undefined))
    throw Error('用 list [起始日期] 查期次，preview 起始日期 主题编号 新文件.txt 审阅，select 起始日期 主题编号 选入十佳。');
  const db=new DatabaseSync(filename,{readOnly:!choose});
  try{
    if(choose)db.exec('BEGIN IMMEDIATE');
    const end=issueEnd(issue);
    const from=` FROM theme_channels c WHERE c.state='open' AND EXISTS(SELECT 1 FROM theme_entries e
      WHERE e.channel=c.id AND e.state='published' AND e.day>=? AND e.day<?)`;
    const query='SELECT c.number,c.id,c.title,c.owner,c.category'+from;
    const count=db.prepare('SELECT count(*) AS n FROM theme_honors WHERE issue=?').get(issue).n;
    const selected=db.prepare('SELECT 1 FROM theme_honors WHERE account=? AND issue=?');
    const marker=issueDate(issue)+' 至 '+issueDate(end-1)+'　'+(today<end?'本期进行中':'已结束')+'　入选 '+count+' / 10';
    const caption=(r,s)=>[r.number+' 号',s.posts+' 条推推',s.fans+' 位盒粉','各周转发 '+s.forwards.join('、'),
      '登明星榜 '+s.stars+' 次',selected.get(r.owner,issue)?'已入选':'待选'].join('　');
    if(list){
      const rows=db.prepare(query+' ORDER BY c.number').all(issue,end);
      return [marker,...rows.map(m=>caption(m,themeFigures(db,m.id,issue)))].join('\n');
    }
    const m=db.prepare(query+' AND c.number=?').get(issue,end,Number(id));
    if(!m)throw Error('找不到这个主题号的当期公开作品。');
    const s=themeFigures(db,m.id,issue);
    if(!choose){
      const dir=realpathSync(dirname(resolve(output)));
      if(extname(output)!=='.txt'||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error('请选择站点外的新 .txt 文件。');
      const note=[marker,caption(m,s),channelThemes[m.category][0]+'　'+channelTitle(m.title),'本期公开推推'];
      const read=db.prepare(`SELECT day,words FROM theme_entries WHERE channel=? AND state='published'
        AND day>=? AND day<? ORDER BY day,rowid`);
      for(const row of read.iterate(m.id,issue,end))note.push(issueDate(row.day)+'　'+themeWords(row.words));
      writeFileSync(output,note.join('\n')+'\n',{flag:'wx',mode:0o600});
      return '请结合内容质量、数量、盒粉、各周推荐和登榜记录评选。';
    }
    if(today<end)throw Error('本期还在征集作品，请结束后再选。');
    if(count>=10)throw Error('这期已经选满十位。');
    if(selected.get(m.owner,issue))throw Error('本期这个主盒号已入选。');
    const add=db.prepare('INSERT INTO theme_honors VALUES(?,?,?,?,?)');
    add.run(issue,m.owner,m.id,time,JSON.stringify(s));
    db.exec('COMMIT');
    return '已选入十佳，主盒号可查本期获奖记录。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>7)throw Error('参数过多。');
    console.log(reviewThemeHonors(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
