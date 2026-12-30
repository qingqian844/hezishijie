// 玩家接口不接受评审动作。本机主持人仅按投稿号审阅，命令行不输出待审正文。
import {DatabaseSync} from 'node:sqlite';
import {dirname,extname,resolve} from 'node:path';
import {realpathSync,statSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {reviewSpiritTopic} from './tuitui-spirits.mjs';

const usage='请提供本机存档路径，再选择 periods、list 期次、preview 稿号 新文件.txt、approve 稿号、reject 稿号、disqualify 稿号或 finalize 期次 优选稿号…';
const check=(ok,msg=usage)=>{if(!ok)throw Error(msg);};
const mutating=new Set(['approve','reject','disqualify','finalize']);
export function reviewSpiritFile(filename,args,clock=Date.now){
 check(filename&&statSync(filename).isFile()&&Array.isArray(args));
 const [action,key,...rest]=args;
 check(mutating.has(action)||['periods','list','preview'].includes(action));
 const db=new DatabaseSync(filename,{readOnly:!mutating.has(action),timeout:5000});
 try{
  check(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='spirit_topic_posts'").get(),'此存档尚未启用新旧精灵话题。');
  const run=command=>reviewSpiritTopic(db,command,clock());
  if(action==='periods'){
   check(args.length===1);
   return db.prepare(`SELECT p.period,sum(p.state='pending') pending,sum(p.state='approved') approved,f.at sealed
     FROM spirit_topic_posts p LEFT JOIN spirit_topic_finals f USING(period) GROUP BY p.period ORDER BY p.period DESC`).all();
  }
  if(action==='list'||action==='finalize'){
   const period=Number(key);
   check(Number.isSafeInteger(period)&&String(period)===key);
   if(action==='finalize')return run({action,period,winners:rest});
   check(!rest.length);
   return run({action,period}).map(({reason,...summary})=>summary);
  }
  if(action==='preview'){
   const output=rest[0];check(rest.length===1&&typeof output==='string');
   const directory=realpathSync(dirname(resolve(output)));
   check(extname(output).toLowerCase()==='.txt'&&
    !directory.split(/[\\/]/).some(s=>['public','dist'].includes(s.toLowerCase())),
    '请选择站点目录以外的新 .txt 文件。');
   const found=db.prepare('SELECT period FROM spirit_topic_posts WHERE id=?').get(key);
   const row=found&&run({action:'list',period:found.period}).find(post=>post.id===key);
   check(row,'这份稿件不存在或已下架。');
   const lines=['新旧精灵话题 · 本机匿名审阅',String(found.period),key,row.side==='old'?'喜欢老精灵':'喜欢新精灵',
    row.reason,'','请核实理由是否详尽。乱码、辱骂或重复灌水取消资格。不要通过含联系方式或个人资料的内容。'];
   writeFileSync(output,lines.join('\n')+'\n',{mode:0o600,flag:'wx'});
   return '已写入本机审阅文件，请勿分享待审稿。';
  }
  check(args.length===2);
  return run({action,id:key});
 }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(reviewSpiritFile(process.argv[2],process.argv.slice(3)),null,2));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
