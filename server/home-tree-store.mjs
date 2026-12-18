import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {publicMedals} from './medals-store.mjs';

// 第 34 期盒报 / app_2017、2018：两地、三种贡献、两档周奖。
// 以已成交的礼盒为准，不从每日上限或累计成就反推本周成绩。
const fail=(code,msg,status=409)=>{throw new ApiError(status,'TREE_'+code,msg);};
const hash=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,32);
function parse(input){
  const {action,value,ticket,requestId}=input||{};
  if(!input||Array.isArray(input)||Object.keys(input).length!==4||!['wish','catch','medal','boots'].includes(action)||
    !Number.isInteger(value)||(action==='wish'?value<1||value>4:action==='catch'?value<1||value>12:value!==0)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId)||typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket))
    fail('FIELDS','请从家园树或爱分享榜操作。',400);
  return {action,value,ticket,requestId};
}
function possessions(p){
  return {boots:p.inventory.caps.some(r=>String(r[0])==='10105'),medal:publicMedals(p).some(r=>r.id==='50004')};
}
export function createHomeTreeStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,reserved}){
  db.exec(`CREATE INDEX IF NOT EXISTS tree_gifts ON yard_gifts(day,stamp);
  CREATE TABLE IF NOT EXISTS home_tree_days(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,day INTEGER NOT NULL,
    mask INTEGER NOT NULL CHECK(mask BETWEEN 0 AND 4095),caught INTEGER NOT NULL CHECK(caught BETWEEN 0 AND 3),
    wish INTEGER NOT NULL CHECK(wish BETWEEN 0 AND 4),stamp INTEGER NOT NULL,PRIMARY KEY(account,day)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS tree_week ON home_tree_days(day,account);
  CREATE TABLE IF NOT EXISTS home_tree_state(
    author TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt))
  ) STRICT;`);
  // Rank before filtering the viewer's block list. Filtering must not change a prize.
  // The sharing tiebreaker ignores later visits to the tree.
  const scores=db.prepare(`WITH entries AS (
    SELECT first AS who,1 AS gift,1 AS score,stamp FROM yard_gifts WHERE day>=? AND day<?
    UNION ALL SELECT second,1,1,stamp FROM yard_gifts WHERE day>=? AND day<?
    UNION ALL SELECT account,0,caught+(wish>0),stamp FROM home_tree_days WHERE day>=? AND day<?
  ), totals AS (
    SELECT who,sum(gift) shared,sum(score) points,max(stamp) finished,max(CASE WHEN gift=1 THEN stamp END) exchanged
    FROM entries GROUP BY who
  ), ranked AS (
    SELECT *,row_number() OVER(ORDER BY points DESC,finished,who) place,
      row_number() OVER(ORDER BY shared DESC,exchanged,who) sr FROM totals
  )
  SELECT who,points,shared,place,sr,json_extract(u.profile,'$.name') AS name FROM ranked JOIN users u ON u.account=who
  WHERE who=? OR (? AND (place<=10 OR (sr<=100 AND shared>0))
    AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=who)
    AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=who AND target=?))`);
  const votes=db.prepare('SELECT wish,count(*) n FROM home_tree_days WHERE day>=? AND day<? AND wish>0 GROUP BY wish');
  function leaders(account,start,list){
    const end=start+7,share=[],contribution=[];
    let mine={points:0,shared:0,place:0,sharePlace:0};
    for(const row of scores.all(start,end,start,end,start,end,account,list?1:0,account,account)){
      const {who,shared,points,place,sr,name}=row,me=who===account;
      if(me)mine={points,shared,place,sharePlace:shared?sr:0};
      if(shared&&sr<=100)share.push({rank:sr,name,score:shared,mine:me});
      if(place<=10)contribution.push({rank:place,name,score:points,mine:me});
    }
    const byRank=(a,b)=>a.rank-b.rank;
    return {mine,share:share.sort(byRank),contribution:contribution.sort(byRank)};
  }
  function position(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    const {server,scene}=profile;
    if(!live||live.server!==server||live.scene!==scene||!['square','1'].includes(scene))
      fail('SCENE','请先到盒子广场或中央车站，等场景连接再试。');
    const time=now(),day=yardDay(time),week=day-(day+3)%7;
    const state=one('SELECT serial,receipt FROM home_tree_state WHERE author=?',account);
    const today=one('SELECT mask,caught,wish FROM home_tree_days WHERE account=? AND day=?',account,day);
    const leaves=Array.from({length:12},(_,i)=>({id:i+1,key:hash(account,day,i)}))
      .sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0).slice(0,3).map(l=>l.id);
    return {account,server,scene,profile,time,day,week,leaves,serial:state?.serial||0,last:state&&JSON.parse(state.receipt),
      mask:0,caught:0,wish:0,...today};
  }
  function hand(s){
    const {account,server,scene,day,week,serial,mask,wish,leaves}=s,owned=possessions(s.profile);
    return {account,server,scene,day,week,wish,...owned,bugs:leaves.filter(id=>!(mask&(1<<(id-1)))),
      ticket:hash('tree',account,server,scene,day,serial,mask,wish,owned)};
  }
  function view(s,previous){
    const {account,week}=s,counts=[0,0,0,0];
    for(const r of votes.all(week,week+7))counts[r.wish-1]=r.n;
    return {profile:s.profile,tree:{...hand(s),votes:counts,...leaders(account,week,true),
      previous:previous||leaders(account,week-7,false).mine}};
  }
  function getHomeTree(account,ctx){return view(position(account,ctx));}
  function homeTreeAction(account,input,ctx){
    const c=parse(input),{action,value,requestId,ticket}=c;
    return transaction(()=>{
      const s=position(account,ctx),{server,scene,profile,last,week}=s,before=hand(s);
      const proof=hash(server,scene,c);
      if(last?.receipt.requestId===requestId){
        if(last.proof!==proof)fail('CONFLICT','这张回执已用于其他操作。');
        return {...view(s),receipt:last.receipt,replayed:true};
      }
      if(ticket!==before.ticket)fail('STALE','家园树有了新变化，请刷新后再试。');
      if(scene!==(action==='medal'?'1':'square'))fail('ROOM','请到对应的榜单或家园树旁。');
      const changed=action==='boots'||action==='medal';
      let previous;
      if(changed){
        previous=leaders(account,week-7,false).mine;
        if(action==='boots'?!previous.place||previous.place>10:!previous.sharePlace||previous.sharePlace>100)
          fail('PRIZE','上周没有进入领奖名次。');
        if(before[action])fail('OWNED','你已经拥有这份奖励。');
        const bag=profile.inventory;
        if(action==='boots'){
          if(reserved(account)||bag.caps.length>=10000)fail('BAG','请确认背包空间或先取回市场托管的雪地靴。');
          bag.caps.push(['10105','融融雪地靴',0,'Infinity','tree-v1']);
        }else{
          if(bag.medals!=null&&!Array.isArray(bag.medals))fail('BAG','旧勋章资料未能读取，请先核对。');
          (bag.medals??=[]).push('50004');
        }
        persist(profile);
      }else{
        if(action==='catch'){
          if(!before.bugs.includes(value))fail('BUG','这片叶子上已经没有虫了。');
          s.mask|=1<<(value-1);s.caught++;
        }else{
          if(s.wish)fail('WISH','今天已经向树说过心愿了。');
          s.wish=value;
        }
        run(`INSERT INTO home_tree_days(account,day,mask,caught,wish,stamp) VALUES(?,?,?,?,?,?)
          ON CONFLICT(account,day) DO UPDATE SET mask=excluded.mask,caught=excluded.caught,wish=excluded.wish,stamp=excluded.stamp`,
          account,s.day,s.mask,s.caught,s.wish,s.time);
      }
      s.serial++;
      const next=view(s,previous),receipt={requestId,action,value,ticket,changed,after:next.tree.ticket};
      run('INSERT INTO home_tree_state(author,serial,receipt) VALUES(?,?,?) ON CONFLICT(author) DO UPDATE SET serial=excluded.serial,receipt=excluded.receipt',
        account,s.serial,JSON.stringify({proof,receipt}));
      return {...next,receipt,replayed:false};
    });
  }
  return {getHomeTree,homeTreeAction};
}
