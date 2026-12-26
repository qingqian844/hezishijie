// Local review, with no corresponding HTTP route.
import {schoolTopic,publishSchool} from '../server/tuitui-school.mjs';
import {previewWave,voiceInPost} from '../server/tuitui-voice.mjs';
import {previewSvg} from './review-studio.mjs';
import {DatabaseSync} from 'node:sqlite';
import {statSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomInt} from 'node:crypto';
import {autumnPeriod,autumnTitle,inventionPrize,yearPrize,readYearDrawing} from '../server/tuitui-autumn.mjs';

// Daily entries are authors, not slips. Each eligible day gets a shuffled
// order. Moving an earlier draw to an alternate eligible author can fill a
// later day without awarding the same person twice or inventing entrants.
function drawInventions(entries,period){
  const authors=new Map(),days=Array.from({length:14},()=>new Set());
  for(const e of entries){
    const day=Math.floor((e.submitted-period)/86400000);
    if(!days[day])throw Error('投稿时间不在本轮。');
    days[day].add(e.number);
    const author=authors.get(e.number)??{id:e.id,number:e.number,total:0};
    author.total++;author.last=e.submitted;author.index=e.seq;
    authors.set(e.number,author);
  }
  const [leader]=Array.from(authors.values()).sort((a,b)=>b.total-a.total||a.last-b.last||a.index-b.index);
  const orders=days.map(set=>{
    const order=Array.from(set);
    for(let n=order.length;n>1;n--){
      const i=randomInt(n);
      [order[i],order[n-1]]=[order[n-1],order[i]];
    }
    return order;
  });
  const slots=new Map();
  function find(day,tried){
    for(const number of orders[day]){
      if(tried.has(number))continue;
      tried.add(number);
      if(!slots.has(number)||find(slots.get(number),tried)){
        slots.set(number,day);
        return true;
      }
    }
    return false;
  }
  for(let day=0;day<14;day++)find(day,new Set());
  return {leader:leader.number,authors:[...authors.values()].map(({id,number,total})=>{
    const day=slots.has(number)?slots.get(number)+1:null;
    return {id,number,total,prize:inventionPrize(number===leader.number,day)};
  })};
}

function closeRound(db,edition,choice,time){
  if(String(edition).startsWith('mirror/'))throw Error('魔镜话题只展示愿望，不评奖。');
  if(!/^(happy|inventor|year|term|firstnet|fun)\/[0-9]{1,16}$/.test(edition))throw Error('请用 list 中的话题和轮次。');
  const [topic,stamp]=edition.split('/'),period=Number(stamp);
  if(topic==='inventor'&&choice!==undefined)throw Error('发明家按稿件统计，不指定获奖者。');
  const round=autumnPeriod(topic,period);
  if(round.start!==period||time<round.end||period>8e15)throw Error('本轮未结束或轮次不正确。');
  if(schoolTopic(topic))return publishSchool(db,round,time,{choice});
  if(db.prepare('SELECT 1 FROM autumn_finals WHERE topic=? AND period=?').get(topic,period))
    throw Error('本轮已经公布。');
  const entries=db.prepare(`SELECT a.id,a.number,p.state,p.submitted,p.rowid seq FROM autumn_authors a JOIN autumn_posts p ON a.id=p.author
    WHERE a.topic=? AND a.period=? AND p.state IN ('pending','approved') ORDER BY a.number,p.submitted,p.rowid`).all(topic,period);
  if(entries.some(e=>e.state==='pending'))throw Error('请先审完本轮所有投稿。');
  if(!entries.length)throw Error('本轮没有通过审核的投稿。');
  const award=db.prepare('INSERT INTO autumn_results(author,total,prize) VALUES(?,?,?)');
  const announce=info=>db.prepare('INSERT INTO autumn_finals VALUES(?,?,?,?)').run(topic,period,time,JSON.stringify(info));
  if(topic==='inventor'){
    const {leader,authors}=drawInventions(entries,period);
    const draws=[];
    for(const {id,number,total,prize} of authors){
      if(prize.day)draws.push({day:prize.day,number});
      award.run(id,total,JSON.stringify(prize));
    }
    announce({leader,draws:draws.sort((a,b)=>a.day-b.day)});
    return '已公布「如果我是发明家」结果，西瓜帽归 '+leader+' 号，抽出 '+draws.length+' 位幸运作者。请在推推中领取。';
  }
  if(topic==='year'){
    // The editor chooses the strongest submissions. A smaller local round
    // only lists real approved authors and never pads the wall with bots.
    const seats=Math.min(10,entries.length);
    if(typeof choice!=='string'||!/^[1-9]\d*(?:,[1-9]\d*){0,9}$/.test(choice))
      throw Error('请用半角逗号隔开入选的作者编号。');
    const winners=choice.split(',').map(Number);
    if(winners.length!==seats||new Set(winners).size!==seats||
       winners.some(n=>!Number.isSafeInteger(n)||!entries.some(e=>e.number===n)))
      throw Error('请从本期通过审核的作者中选出 '+seats+' 个不同编号。');
    for(const {number,id} of entries)
      award.run(id,1,JSON.stringify(yearPrize(winners.includes(number))));
    announce(winners.sort((a,b)=>a-b));
    return '已公布「我的2012」结果。'+entries.length+' 位作者各有 2012 盒币，其中 '+seats+' 位另有 30 个照相机。请在推推中领取。';
  }
  if(!entries.some(e=>String(e.number)===choice))throw Error('请选择通过审核的作者编号作为本轮最佳。');
  for(const entry of entries){
    const prize=String(entry.number)===choice?{kind:'hat',id:'10034',quantity:1}:{kind:'prop',id:'16040',quantity:30};
    award.run(entry.id,1,JSON.stringify(prize));
  }
  announce([Number(choice)]);
  return '已公布「幸福是什么」结果，最佳为 '+choice+' 号，另有 '+(entries.length-1)+' 位参与者。请在推推中领取。';
}

export function reviewAutumn(filename,command,id,detail,clock=Date.now){
  const school=command==='publish'&&schoolTopic(String(id).split('/')[0]);
  const needsDetail=command==='preview'||command==='publish'&&!school&&!String(id).startsWith('inventor/');
  const review=command==='approve'||command==='reject',write=review||command==='publish';
  if(!filename||!statSync(filename).isFile()||!['list','preview','publish','approve','reject'].includes(command)||
     (command==='list'?id!==undefined:!id)||(!school&&(needsDetail?!detail:detail!==undefined)))
    throw Error('指定本机存档。list 列出投稿，preview 投稿号 新文件.txt（涂鸦用 .svg，语音用 .wav），approve 或 reject 投稿号，publish happy/轮次 最佳编号，publish inventor/轮次，publish year/轮次 入选编号（最多十人，以半角逗号隔开）。开学季用 publish term/轮次 [连续五天入选编号，最多五人]，publish firstnet/轮次，publish fun/轮次 [最佳编号]。');
  const db=new DatabaseSync(filename,{readOnly:!write});
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='autumn_posts'").get())
      throw Error('当前存档还没有秋季推推话题。');
    const from=` FROM autumn_posts p JOIN autumn_authors a ON p.author=a.id
      LEFT JOIN autumn_finals f ON f.topic=a.topic AND f.period=a.period
      WHERE f.finished IS NULL AND p.state IN ('pending','approved') `;
    const voices=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='year_forwards'").get();
    const isVoice=id=>voices&&voiceInPost(db,id);
    if(command==='list'){
      const rows=db.prepare('SELECT a.topic,a.period,a.number,p.submitted,p.state,p.id,p.text=\'\' AS picture'+from+'ORDER BY a.period,a.topic,a.number,p.submitted').all();
      return rows.map(v=>[v.topic+'/'+v.period,v.number+'号',v.state,v.id].join(' ')+
        (schoolTopic(v.topic)?' 第'+(1+Math.floor((v.submitted-v.period)/86400000))+'天':'')+(v.picture?(isVoice(v.id)?' 语音':' 涂鸦'):'')).join('\n');
    }
    if(write)db.exec('BEGIN IMMEDIATE');
    if(command==='publish'){
      const text=closeRound(db,id,detail,clock());
      db.exec('COMMIT');return text;
    }
    const row=db.prepare('SELECT a.number,a.topic,p.text,p.state'+from+' AND p.id=?').get(id);
    if(!row)throw Error('投稿不存在、已结榜、已退回或已撤回。');
    const media=row.topic==='year'&&row.text==='';
    const voice=media&&isVoice(id),picture=media&&!voice;
    if(command==='preview'){
      const dir=realpathSync(dirname(resolve(detail)));
      if(extname(detail).toLowerCase()!==(voice?'.wav':picture?'.svg':'.txt')||dir.split(/[\\/]/).some(v=>['public','dist'].includes(v.toLowerCase())))
        throw Error(voice?'请在网站以外选择新的 .wav 文件。':picture?'请在网站以外选择新的 .svg 文件。':'请在网站以外选择新的文本文件。');
      const preview=voice?previewWave(db,id):picture?previewSvg(readYearDrawing(db,id).drawing):
        row.number+'号小盒子 · '+autumnTitle(row.topic)+'\n'+row.text+'\n';
      writeFileSync(detail,preview,{flag:'wx',mode:0o600});
      return '本机预览已保存，请勿分享未经审核的投稿。';
    }
    const state=command==='approve'?'approved':'rejected';
    if(state===row.state)throw Error('已通过审核。');
    if(picture&&state==='approved')readYearDrawing(db,id);
    db.prepare('UPDATE autumn_posts SET state=?,checked=?,text=? WHERE id=?')
      .run(state,clock(),state==='rejected'?null:row.text,id);
    db.exec('COMMIT');return state==='approved'?'已通过。':voice?'已退回转发，原语音仅自己可听。':picture?'已退回涂鸦，原画保留在画室。':'已退回并清除文字。';
  }catch(error){
    if(db.isTransaction)db.exec('ROLLBACK');
    throw error;
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length>6)throw Error('参数过多。');
    console.log(reviewAutumn(...process.argv.slice(2)));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
