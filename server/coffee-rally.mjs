import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 羚羚 2011-09-09 19:30 在 100 站咖啡馆一楼主持的美人计。
// 仅采用留存主持原文中有明确判答的五题，题干和选项新写。时间、题数及纪念卡为本机规则。
const questions=[
 ['东吴用联姻引刘备过江，许配给刘备的是哪位姑娘？',['貂蝉','孙尚香','大乔'],1],
 ['哪一组国号组成了三国鼎立的局面？',['魏、蜀、吴','秦、齐、燕','吴、越、楚'],0],
 ['给古典小说《三国演义》补上作者名，应写哪一位？',['施耐庵','吴承恩','罗贯中'],2],
 ['黄巾军由张氏三兄弟领头，哪一组都是他们的名字？',['张角、张飞、张辽','张角、张梁、张宝','张宝、张郃、张昭'],1],
 ['长安城里董卓遇刺，动手杀死他的是谁？',['吕布','曹操','孙策'],0]
];
const card=n=>({title:questions[n][0],choices:[...questions[n][1]]});
const duration=20000,reveal=4000,lifetime=120000;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const index=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<max;
const station=n=>index(n,121)&&n>0;
const teams=['diao','sun'];
const errors={
 FORM:'请核对选边、题号和作答选项。',ROOM:'请回到本站咖啡馆一楼，等待房间同步。',
 STALE:'场次或站队信息已变化，请重新查看。',SIDE:'请选择另一方，或先离开阵营。',
 START:'需要两方各有支持者到场，由已站队的小盒子开局。',LOCKED:'本局已锁定阵营，请回原站参赛或稍后再来。',
 TURN:'本题已封题或尚未开始。',USED:'这题已经作答，请等待揭晓。',CONFLICT:'请求编号和原单不符。',
 DATA:'本局答题记录需要核对。',PAUSE:'咖啡馆正在更新，请稍后再试。'
};
const fail=(key,status=409)=>{throw new ApiError(status,'COFFEE_RALLY_'+key,errors[key]);};
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
function parse(b){
 const action=b?.action,check=action==='check',answer=action==='answer';
 const keys=check?['action','requestId']:['action','owner','scene','server','game','ticket','requestId','confirmed',
   ...(answer?['turn','choice']:action==='side'?['team']:[])];
 if(!exact(b,keys)||!uuid(b.requestId)&&!hex(b.requestId))fail('FORM',400);
 if(!check&&(!['side','leave','start','answer'].includes(action)||b.confirmed!==true||b.scene!=='coffee'||!station(b.server)||
    typeof b.owner!=='string'||!/^[1-9]\d{6}$/.test(b.owner)||!hex(b.ticket)||action==='side'&&!teams.includes(b.team)||
    (answer?!uuid(b.game)||!index(b.turn,questions.length)||!index(b.choice,3):b.game!==null)))fail('FORM',400);
 return check;
}

// Archive membership once at the manual start. A victory card is a view of that unique
// membership after the final reveal. Polls, late arrivals and reconnects never issue prizes.
export function createCoffeeRally({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
 db.exec(`CREATE TEMP TABLE IF NOT EXISTS coffee_rally_wait(
  account TEXT PRIMARY KEY,server INTEGER NOT NULL,team TEXT NOT NULL,session_id TEXT NOT NULL,until INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS temp.coffee_wait_station ON coffee_rally_wait(server,until);
 CREATE TABLE IF NOT EXISTS coffee_rally_games(
  game TEXT PRIMARY KEY,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
  started INTEGER NOT NULL,ends INTEGER NOT NULL CHECK(ends>started),
  left_size INTEGER NOT NULL CHECK(left_size>0),right_size INTEGER NOT NULL CHECK(right_size>0),
  firsts TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(firsts)),
  diao INTEGER NOT NULL DEFAULT 0,sun INTEGER NOT NULL DEFAULT 0,CHECK(diao>=0 AND sun>=0 AND diao+sun<=5)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS coffee_games_station ON coffee_rally_games(server,started DESC);
 CREATE TABLE IF NOT EXISTS coffee_rally_members(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,game TEXT NOT NULL REFERENCES coffee_rally_games(game),
  team TEXT NOT NULL CHECK(team IN ('diao','sun')),PRIMARY KEY(account,game)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS coffee_rally_orders(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
  receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS coffee_order_latest ON coffee_rally_orders(account);
 CREATE UNIQUE INDEX IF NOT EXISTS coffee_one_attempt ON coffee_rally_orders(
  json_extract(receipt,'$.game'),account,json_extract(receipt,'$.turn')) WHERE json_extract(receipt,'$.action')='answer';
 CREATE UNIQUE INDEX IF NOT EXISTS coffee_one_point ON coffee_rally_orders(
  json_extract(receipt,'$.game'),json_extract(receipt,'$.turn')) WHERE json_extract(receipt,'$.correct')=1;`);
 const one=(sql,...args)=>db.prepare(sql).get(...args);
 const run=(sql,...args)=>db.prepare(sql).run(...args);
 const members='FROM coffee_rally_members m JOIN coffee_rally_games g ON g.game=m.game WHERE m.account=?';
 const winners=members+" AND g.ends<=? AND ((m.team='diao' AND g.diao>g.sun) OR (m.team='sun' AND g.sun>g.diao))";
 const cardCount=(a,t)=>one('SELECT COUNT(*) AS total '+winners,a,t).total;
 const latest=s=>one('SELECT * FROM coffee_rally_games WHERE server=? ORDER BY started DESC LIMIT 1',s);
 const current=(a,t)=>one('SELECT g.server,m.team,m.game '+members+' AND g.ends>?',a,t);
 const summary=g=>({game:g.game,server:g.server,startedAt:g.started,endsAt:g.ends,team:g.team,score:{diao:g.diao,sun:g.sun}});
 const winner=g=>g.diao===g.sun?null:g.diao>g.sun?'diao':'sun';
 function cards(account,time,page){
  const total=cardCount(account,time),pages=Math.max(1,Math.ceil(total/4));
  page=Math.min(page,pages);
  const rows=db.prepare('SELECT g.*,m.team '+winners+' ORDER BY g.started DESC LIMIT 4 OFFSET ?').all(account,time,(page-1)*4);
  return {cards:{account,total,page,pages,rows:rows.map(summary)}};
 }
 function present(a,sessionId,server){
  const live=sessionId&&getLiveActor(a,{sessionId});
  return !!(live&&live.scene==='coffee'&&live.server===server&&!live.owner&&live.teamId==null&&
   live.online!==false&&live.authenticated!==false&&(live.account==null||live.account===a)&&
   (live.sessionId==null||live.sessionId===sessionId));
 }
 function place(account,ctx){
  const p=requireProfile(account);
  if(p.account!==account||p.scene!=='coffee'||!station(p.server)||p.visitOwner||p.visitTeamId!=null||
     !present(account,ctx?.sessionId,p.server))fail('ROOM');
  return p.server;
 }
 const waiting=db.prepare(`SELECT q.account,q.team,q.until,q.session_id FROM coffee_rally_wait q JOIN users u ON u.account=q.account
  WHERE q.server=? AND q.until>? AND json_extract(u.profile,'$.scene')='coffee' AND json_extract(u.profile,'$.server')=q.server
  AND coalesce(json_extract(u.profile,'$.visitOwner'),'')='' AND json_extract(u.profile,'$.visitTeamId') IS NULL`);
 function lineup(server,time){
  return waiting.all(server,time).filter(r=>present(r.account,r.session_id,server));
 }

 // A first correct answer advances all later deadlines by the unused answer time.
 // Derive even multiple missed rounds from saved answers, without a timer or a GET write.
 // The common timeline contains only a side and timestamp per won round.
 // Even spectators never need another player's private answer or order.
 const answers=db.prepare(`SELECT json_extract(receipt,'$.turn') AS turn,json_extract(receipt,'$.choice') AS choice
  FROM coffee_rally_orders WHERE json_extract(receipt,'$.game')=? AND account=? AND json_extract(receipt,'$.action')='answer'`);
 function sheet(g,account,time){
  const mine=[],first=[],rounds=[],points=JSON.parse(g.firsts);
  if(!Array.isArray(points)||time<g.started||points.length!==g.diao+g.sun)fail('DATA');
  for(const p of points){
   if(!index(p?.turn,5)||first[p.turn]||!Number.isSafeInteger(p.at)||p.at>time||!teams.includes(p.team))fail('DATA');
   first[p.turn]=p;
  }
  for(const r of answers.all(g.game,account))mine[r.turn]=r.choice;
  let edge=g.started;
  for(let turn=0;turn<questions.length;turn++){
   const point=first[turn],stop=point?.at??edge+duration,choice=mine[turn]??null,question=card(turn);
   if(point&&(stop<edge||stop>=edge+duration))fail('DATA');
   if(time<stop)return {phase:'answer',until:stop,turn,question,choice,rounds};
   rounds.push({turn,...question,answer:questions[turn][2],choice,first:point?.team??null});
   edge=stop+reveal;
   if(time<edge)return {phase:'reveal',until:edge,turn,question,choice,rounds};
  }
  if(g.ends!==edge)fail('DATA');
  return {rounds};
 }
 function lastGame(account,time){
  const g=one('SELECT g.*,m.team '+members+' AND g.ends<=? ORDER BY g.started DESC LIMIT 1',account,time);
  return g?{...summary(g),winner:winner(g),rounds:sheet(g,account,time).rounds}:null;
 }
 function snapshot(account,ctx,server,time){
  const g=latest(server),active=g&&g.ends>time,mine=current(account,time);
  const otherServer=mine&&mine.server!==server?mine.server:null;
  const v={account,scene:'coffee',server,now:time,phase:'lobby',game:null,team:null,counts:{diao:0,sun:0},until:null,
   canStart:false,score:{diao:0,sun:0},turn:null,question:null,choice:null,rounds:[],otherServer,
   last:lastGame(account,time),cardCount:cardCount(account,time)};
  let roster;
  if(active){
   v.game=g.game;v.team=mine?.game===g.game?mine.team:null;
   v.counts={diao:g.left_size,sun:g.right_size};v.score={diao:g.diao,sun:g.sun};
   Object.assign(v,sheet(g,account,time));
  }else{
   roster=lineup(server,time);
   for(const p of roster){
    v.counts[p.team]++;
    if(p.account===account){v.team=p.team;v.until=p.until;}
   }
   v.canStart=!!(v.team&&!otherServer&&v.counts.diao&&v.counts.sun);
  }
  const prior=one('SELECT request_id FROM coffee_rally_orders WHERE account=? ORDER BY rowid DESC LIMIT 1',account);
  v.ticket=createHash('sha256').update(JSON.stringify(['coffee-rally-v1',account,ctx.sessionId,server,g?.game,
   otherServer,v.phase,v.turn,v.team,v.choice,prior?.request_id])).digest('hex').slice(0,32);
  return {v,roster};
 }
 function getCoffeeRally(account,ctx,options={}){
  return transaction(()=>{
   const server=place(account,ctx),time=now();
   if(exact(options,['practice'])&&options.practice===true){
    if(latest(server)?.ends>time||current(account,time))fail('LOCKED');
    return {practice:questions.map((q,i)=>({...card(i),answer:q[2]}))};
   }
   if(exact(options,['cards','page'])&&options.cards===true&&index(options.page,100000000)&&options.page>0)
    return cards(account,time,options.page);
   if(!exact(options,[]))fail('FORM',400);
   return {rally:snapshot(account,ctx,server,time).v};
  });
 }
 function begin(v,roster){
  if(!v.canStart)fail('START');
  const game=randomUUID(),end=v.now+questions.length*(duration+reveal);
  run('INSERT INTO coffee_rally_games(game,server,started,ends,left_size,right_size) VALUES(?,?,?,?,?,?)',
   game,v.server,v.now,end,v.counts.diao,v.counts.sun);
  for(const r of roster)run('INSERT INTO coffee_rally_members VALUES(?,?,?)',r.account,game,r.team);
  run('DELETE FROM coffee_rally_wait WHERE server=?',v.server);
  return game;
 }
 function coffeeRallyAction(account,b,ctx){
  const check=parse(b),key=b.requestId.replaceAll('-','');
  if(!check&&b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const server=place(account,ctx),time=now();
   const previous=one('SELECT receipt FROM coffee_rally_orders WHERE account=? AND request_id=?',account,key);
   if(previous||check){
    const r=previous?JSON.parse(previous.receipt):null;
    if(r&&(r.requestId!==b.requestId||!check&&Object.keys(b).some(k=>!(b.action==='start'&&k==='game')&&b[k]!==r[k])))fail('CONFLICT');
    return {rally:snapshot(account,ctx,server,time).v,receipt:r,replayed:!!r};
   }
   if(server!==b.server)fail('ROOM');
   if(isDeploymentDraining?.())fail('PAUSE',503);
   const {v,roster}=snapshot(account,ctx,server,time);
   if(v.otherServer||v.game&&b.action!=='answer')fail('LOCKED');
   if(b.action==='answer'){
    if(v.phase!=='answer'||b.game!==v.game||b.turn!==v.turn)fail('TURN');
    if(!v.team)fail('LOCKED');
    if(v.choice!==null)fail('USED');
   }
   if(b.ticket!==v.ticket)fail('STALE');
   const r={...b,team:v.team,turn:null,choice:null,correct:null,at:time};
   if(b.action==='side'){
    if(v.team===b.team)fail('SIDE');
    run('DELETE FROM coffee_rally_wait WHERE until<=?',time);
    run('INSERT OR REPLACE INTO coffee_rally_wait VALUES(?,?,?,?,?)',account,server,b.team,ctx.sessionId,time+lifetime);
    r.team=b.team;
   }else if(b.action==='leave'){
    if(!v.team)fail('SIDE');
    run('DELETE FROM coffee_rally_wait WHERE account=?',account);
    r.team=null;
   }else if(b.action==='start'){
    r.game=begin(v,roster);
   }else{
    r.turn=b.turn;r.choice=b.choice;r.correct=b.choice===questions[b.turn][2];
    if(r.correct)run(`UPDATE coffee_rally_games SET diao=diao+?,sun=sun+?,ends=ends-?,
     firsts=json_insert(firsts,'$[#]',json_object('turn',?,'team',?,'at',?)) WHERE game=?`,
     Number(v.team==='diao'),Number(v.team==='sun'),v.until-time,v.turn,v.team,time,v.game);
   }
   run('INSERT INTO coffee_rally_orders VALUES(?,?,?)',account,key,JSON.stringify(r));
   return {rally:snapshot(account,ctx,server,time).v,receipt:r,replayed:false};
  });
 }
 return {getCoffeeRally,coffeeRallyAction};
}
