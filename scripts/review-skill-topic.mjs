// 仅用于本机主持人离线评阅。先 list，再 preview 稿号 新文件.txt，核实后 approve 或 reject 稿号。
// 结束后用 board 期号 核对匿名作者和投稿号。并列卡在第三名时，主持人从 candidates 选足 needed 人。
// seal 期号 digest single或stack [入选的并列作者编号...]。封榜只记录资格，玩家自己回话题领一次。
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {skillPeriod} from '../server/tuitui-skills.mjs';

const elements={wood:'木',water:'水',fire:'火',thunder:'雷'};
const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const write=cmd=>['approve','reject','seal'].includes(cmd);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const usage='请指定本机存档。periods 查期号，list 查看待评稿，preview 稿号 新文件.txt 查看，approve 或 reject 稿号评定，board 期号查榜，seal 期号 digest single或stack [并列作者编号...] 封榜。';

function periodNumber(value){
  const period=Number(value);
  check(typeof value==='string'&&String(period)===value&&Number.isSafeInteger(period)&&period>0&&
    period<8e15&&skillPeriod(period).start===period,'请使用 6 月 7 日北京时间零点的毫秒期号。');
  return period;
}
function reviewPost(db,command,args,at){
  if(command==='periods'){
    check(!args.length,usage);
    return db.prepare(`SELECT p.period,count(*) FILTER(WHERE p.state='pending') AS pending,f.at AS sealed
      FROM skill_topic_posts p LEFT JOIN skill_topic_finals f USING(period)
      GROUP BY p.period ORDER BY p.period DESC`).all();
  }
  if(command==='list'){
    check(!args.length,usage);
    return db.prepare(`SELECT period,id FROM skill_topic_posts WHERE state='pending'
      ORDER BY period,submitted,rowid`).all();
  }
  const [id,output]=args,preview=command==='preview';
  check(uuid(id)&&args.length===(preview?2:1),usage);
  const row=db.prepare(`SELECT p.period,p.submitted,p.state,p.element,p.name,p.detail,a.ref,
    EXISTS(SELECT 1 FROM skill_topic_posts other WHERE other.period=p.period AND other.id<>p.id
      AND other.signature=p.signature AND other.state='approved') AS similar
    FROM skill_topic_posts p JOIN skill_topic_authors a USING(account,period) WHERE p.id=?`).get(id);
  check(row&&(row.state==='pending'||preview&&row.state==='approved'),'稿件已经处理、撤回或不存在。');
  if(preview){
    check(typeof output==='string'&&extname(output).toLowerCase()==='.txt'&&
      !realpathSync(dirname(resolve(output))).split(/[\\/]/).some(s=>['public','dist'].includes(s.toLowerCase())),
      '请选择站点目录以外的新 .txt 文件。');
    const lines=['推推 37056 · '+row.period,'匿名作者 '+row.ref,'投稿号 '+id,elements[row.element]+'系',
      row.name,row.detail,'',row.similar?'另有同名同详情稿已通过，请核实是否重复。':'',
      '请核对技能系别、名称和效果，退回乱码、辱骂、联系方式、冒名或重复灌水等不合格内容。'];
    writeFileSync(output,lines.join('\n')+'\n',{flag:'wx',mode:0o600});
    return '已写入本机预览，请勿分享未经审核的投稿。';
  }
  check(at>=row.submitted,'时间早于投稿，请核对本机时间。');
  check(!db.prepare('SELECT 1 FROM skill_topic_finals WHERE period=?').get(row.period),'该期已经封榜。');
  const approved=command==='approve',state=approved?'approved':'rejected';
  const changed=db.prepare(`UPDATE skill_topic_posts SET state=?,reviewed=?,name=?,detail=?
    WHERE id=? AND state='pending'`).run(state,at,approved?row.name:null,approved?row.detail:null,id);
  check(changed.changes===1,'稿件状态有变化，请重新核实。');
  return {period:row.period,id,state,at};
}

// 列表只按合格条数分组。作者随机编号的排序用于稳定复核，不参与同分选拔。
function proposal(db,period){
  const saved=db.prepare('SELECT record FROM skill_topic_finals WHERE period=?').get(period);
  if(saved)return JSON.parse(saved.record);
  const rows=db.prepare(`SELECT a.ref,p.id,p.submitted,p.element,p.state,p.reviewed,p.removed,p.signature,
    u.created_at<p.period AS eligible FROM skill_topic_posts p JOIN skill_topic_authors a USING(account,period)
    JOIN users u ON u.account=p.account WHERE p.period=? ORDER BY a.ref,p.id`).all(period);
  check(rows.length,'本期没有设计投稿。');
  const authors=new Map();
  let pending=0,last=0;
  for(const r of rows){
    check(r.eligible,'发现期前注册条件不符的稿件，请复核存档。');
    last=Math.max(last,r.submitted,r.reviewed??0,r.removed??0);
    if(r.state==='pending')pending++;
    if(r.state!=='approved')continue;
    if(!authors.has(r.ref))authors.set(r.ref,{author:r.ref,approved:0,posts:[]});
    const entry=authors.get(r.ref);entry.posts.push(r.id);entry.approved++;
  }
  const ranking=[...authors.values()].sort((a,b)=>b.approved-a.approved);
  const top=ranking.slice(0,3).map(r=>r.approved);
  const tied=ranking.length>3&&top[2]===ranking[3].approved;
  const automatic=(tied?ranking.filter(r=>r.approved>top[2]):ranking.slice(0,3)).map(r=>r.author);
  const candidates=tied?ranking.filter(r=>r.approved===top[2]).map(r=>r.author):[];
  const digest=createHash('sha256').update(JSON.stringify([37056,period,rows])).digest('hex');
  return {topic:37056,period,end:skillPeriod(period).end,last,pending,ranking,top,tied,
    automatic,candidates,needed:tied?3-automatic.length:0,digest,final:false};
}
function finish(db,args,at){
  const [raw,digest,policy,...selected]=args;
  const period=periodNumber(raw),plan=proposal(db,period);
  check(['stack','single'].includes(policy),
    '请明确本机领奖方式。single 为前三位只领 5000，stack 为另加 300，其他合格作者均只领一次 300。');
  check(at>=plan.end&&at>=plan.last,'尚未到 6 月 14 日北京时间零点，或本机时间早于最近操作。');
  check(!plan.pending,'还有待评投稿，请先逐条核实。');
  check(digest===plan.digest,'榜单有变化，请重新用 board 核对。');
  selected.sort();
  if(plan.final){
    check(policy===plan.policy&&same(selected,plan.selected),'该期已封榜，不可改选或改变红包方式。');
    return plan;
  }
  check(selected.length===plan.needed&&new Set(selected).size===plan.needed&&
    selected.every(ref=>plan.candidates.includes(ref)),
    plan.tied?'请仅从并列候选中选出 '+plan.needed+' 位不同作者。':'本期无需指定并列作者。');
  const winners=[...plan.automatic,...selected];
  const record={...plan,final:true,at,policy,selected,winners};
  db.prepare('INSERT INTO skill_topic_finals(period,at,policy,top,tied,record) VALUES(?,?,?,?,?,?)')
    .run(period,at,policy,JSON.stringify(plan.top),Number(plan.tied),JSON.stringify(record));
  const insert=db.prepare(`INSERT INTO skill_topic_awards(account,period,approved,winner)
    SELECT account,period,?,? FROM skill_topic_authors WHERE ref=? AND period=?`);
  for(const row of plan.ranking){
    check(insert.run(row.approved,Number(winners.includes(row.author)),row.author,period).changes===1,
      '缺少对应作者，已取消本次封榜。');
  }
  return record;
}

export function reviewSkillStore(db,command,args=[],clock=Date.now){
  check(['periods','list','preview','approve','reject','board','seal'].includes(command)&&Array.isArray(args),usage);
  check(!db.isTransaction,'请等本机存档完成当前操作。');
  check(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='skill_topic_posts'").get(),
    '当前存档还没有精灵技能设计话题。');
  db.exec(write(command)?'BEGIN IMMEDIATE':'BEGIN');
  try{
    const at=clock();
    check(Number.isSafeInteger(at)&&at>=0,'本机时间无效。');
    let result;
    if(command==='board'){
      check(args.length===1,usage);
      result=proposal(db,periodNumber(args[0]));
    }else if(command==='seal')result=finish(db,args,at);
    else result=reviewPost(db,command,args,at);
    db.exec('COMMIT');
    return result;
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }
}
export function reviewSkills(filename,command,args=[],clock=Date.now){
  check(filename&&statSync(filename).isFile(),usage);
  const db=new DatabaseSync(filename,{readOnly:!write(command),timeout:5000});
  try{return reviewSkillStore(db,command,args,clock);}
  finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [filename,command,...args]=process.argv.slice(2);
    console.log(JSON.stringify(reviewSkills(filename,command,args),null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
