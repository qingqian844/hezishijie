// 5068 /webgame/hzsj/news/115588.html, 2012-10-11. Local replay,
// anonymous exhibit numbers and awards published by a human reviewer.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {FURNITURE} from './life-catalog.mjs';
import {PATTERN_FURNITURE} from './home-model-catalog.mjs';

const day=86400000,week=7*day,zone=8*3600000;
const opening=year=>Date.UTC(year,9,11)-zone;
const eligible=new Set([...FURNITURE,...PATTERN_FURNITURE].map(piece=>piece.id));
const hat='10038',size=4;
const awards={
  first:{title:'一等奖',coins:10000,hat},second:{title:'二等奖',coins:5000,pencils:80},
  third:{title:'三等奖',coins:2000,pencils:50},participant:{title:'参与奖',coins:1000}
};
export function cutePeriod(time){
  const year=new Date(time+zone).getUTCFullYear();
  const first=opening(time<opening(year)?year-1:year);
  const start=first+Math.min(51,Math.floor((time-first)/week))*week;
  return {start,end:start+week,annual:start===first};
}
const fail=(code,message,status=409)=>{throw new ApiError(status,'CUTE_HOME_'+code,message);};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const valid=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
function parse(input){
  const {action,period,ticket,requestId,number,confirm}=input||{};
  if(!input||Array.isArray(input)||Object.keys(input).length!==5||
     !valid(period)||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
     typeof requestId!=='string'||!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(requestId)||
     !(action==='submit'&&confirm===true||['claim','withdraw'].includes(action)&&valid(number)))
    fail('FIELDS','请重新选择作品并确认操作。',400);
  return {action,period,ticket,requestId,number};
}
export function createCuteHome({db,transaction,now,requireProfile,persist,scope,reserved,grantCutePencils,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS cute_home_finals(
      period INTEGER PRIMARY KEY,published INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS cute_home_entries(
      number INTEGER PRIMARY KEY AUTOINCREMENT,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      period INTEGER NOT NULL,submitted INTEGER NOT NULL,card TEXT CHECK(card IS NULL OR json_valid(card)),
      grade TEXT NOT NULL DEFAULT 'pending' CHECK(grade IN ('pending','first','second','third','participant','rejected')),
      claim TEXT CHECK(claim IS NULL OR json_valid(claim)),UNIQUE(account,period)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS cute_home_board ON cute_home_entries(period,number);
    CREATE TABLE IF NOT EXISTS cute_home_orders(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS cute_home_author ON cute_home_orders(account);
    -- Withdrawing a published entry never cancels its prize or makes it payable twice.
    CREATE TRIGGER IF NOT EXISTS cute_home_lock AFTER UPDATE OF data ON homes
    WHEN json_extract(new.data,'$.roomsLocked')=1 AND coalesce(json_extract(old.data,'$.roomsLocked'),0)<>1
    BEGIN
      DELETE FROM cute_home_entries WHERE account=new.account AND card IS NOT NULL
        AND period NOT IN (SELECT period FROM cute_home_finals);
      UPDATE cute_home_entries SET card=NULL WHERE account=new.account AND card IS NOT NULL;
    END;
  `);
  const visible=`e.card IS NOT NULL AND NOT EXISTS(SELECT 1 FROM social_blocks
    WHERE actor=$me AND target=e.account OR actor=e.account AND target=$me)`;
  const periods=db.prepare(`SELECT DISTINCT e.period FROM cute_home_entries e
    WHERE e.account=$me OR (${visible}) ORDER BY e.period DESC`);
  const own=db.prepare('SELECT * FROM cute_home_entries WHERE account=? AND period=?');
  const done=db.prepare('SELECT published FROM cute_home_finals WHERE period=?');
  const count=db.prepare('SELECT count(*) AS n FROM cute_home_entries e WHERE e.period=$period AND '+visible);
  const cards=db.prepare(`SELECT number,card,e.account=$me AS mine,grade FROM cute_home_entries e
    WHERE e.period=$period AND ${visible} ORDER BY number DESC LIMIT ${size} OFFSET $skip`);
  const history=db.prepare('SELECT period FROM cute_home_entries JOIN cute_home_finals USING(period) WHERE account=? AND claim IS NULL AND grade<>\'rejected\' ORDER BY period DESC');
  const version=db.prepare('SELECT max(rowid) AS seq FROM cute_home_orders WHERE account=?');
  const old=db.prepare('SELECT * FROM cute_home_orders WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO cute_home_orders VALUES(?,?,?,?)');
  const enter=db.prepare('INSERT INTO cute_home_entries(account,period,submitted,card) VALUES(?,?,?,?)');
  const remove=db.prepare('DELETE FROM cute_home_entries WHERE number=? AND account=?');
  const hide=db.prepare('UPDATE cute_home_entries SET card=NULL WHERE number=? AND account=?');
  const pay=db.prepare('UPDATE cute_home_entries SET claim=? WHERE number=? AND account=? AND claim IS NULL');
  function view(account,state,time,period,page=1){
    const current=cutePeriod(time).start;
    const dates=[...new Set([current,...periods.all({me:account}).map(row=>row.period)])];
    const due=history.all(account).map(row=>row.period);
    if(!dates.includes(period))period=current;
    const {end,annual}=cutePeriod(period),open=period===current&&time<end;
    const published=done.get(period)?.published||null;
    const row=own.get(account,period);
    const mine=row?{number:row.number,card:JSON.parse(row.card),grade:published||row.grade==='rejected'?row.grade:'pending',
      receipt:JSON.parse(row.claim)}:null;
    const args={me:account,period},total=count.get(args).n,pages=Math.max(1,Math.ceil(total/size));
    page=Math.min(page,pages);
    const entries=cards.all({...args,skip:(page-1)*size}).map(r=>({
      number:r.number,card:JSON.parse(r.card),mine:!!r.mine,grade:published?r.grade:'pending'
    }));
    const ticket=digest([state.ticket,period,open,published,mine?.number,!!mine?.card,version.get(account).seq]).slice(0,32);
    const {locked,preview}=state;
    const ready=!!preview?.pieces.some(p=>eligible.has(p.itemId));
    return {cute:{period,current,annual,open,end,published,dates,due,serverTime:time,ticket,locked,preview,ready,
      mine,total,page,pages,entries,awards}};
  }
  function getCuteHome(account,ctx,period,page=1){
    if(period!==undefined&&!valid(period)||!valid(page)||page>99999999)fail('PAGE','请重新选择日期和页码。',400);
    const time=now();
    return view(account,scope(account,ctx,time),time,period,page);
  }
  function claim(account,row,receipt,time){
    if(!done.get(row.period)||!Object.hasOwn(awards,row.grade))fail('WAIT','本期还没有可领取的奖品。');
    if(row.claim)fail('TAKEN','本轮奖励已经领取。');
    const prize=awards[row.grade],p=requireProfile(account),caps=p.inventory.caps;
    if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1_000_000_000-prize.coins)
      fail('LIMIT','请先为奖励留出盒币余额。');
    if(prize.hat){
      if(caps.some(v=>String(v[0])===hat)||reserved(account,hat))receipt.kept=true;
      else{
        if(caps.length>=10000)fail('BAG','请先在背包中留一个盒帽位置。');
        caps.push([hat,'面包移动城堡',0,'Infinity']);receipt.hat=hat;
      }
    }
    if(prize.pencils){
      receipt.enrolled=grantCutePencils(account,row.number,prize.pencils,time);
      receipt.pencils=prize.pencils;
    }
    Object.assign(receipt,{grade:row.grade,changed:true,coins:prize.coins,before:p.coins,after:p.coins+prize.coins});
    if(pay.run(JSON.stringify(receipt),row.number,account).changes!==1)fail('TAKEN','本轮奖励已经领取。');
    p.coins+=prize.coins;persist(p);
    return p;
  }
  function cuteHomeAction(account,input,ctx){
    const {action,period,ticket,requestId,number}=parse(input);
    const key=requestId.toLowerCase().replaceAll('-','');
    const fingerprint=digest([action,period,ticket,requestId,number]);
    return transaction(()=>{
      const time=now(),state=scope(account,ctx,time);
      const prior=old.get(account,key);
      if(prior){
        if(prior.fingerprint!==fingerprint)fail('CONFLICT','请用最初的操作核对收据。');
        const receipt=JSON.parse(prior.receipt);
        return {...view(account,state,time,period),receipt,replayed:true,...(action==='claim'?{profile:requireProfile(account)}:{})};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const {cute}=view(account,state,time,period);
      if(cute.period!==period||ticket!==cute.ticket)fail('STALE','陈设、期次或状态有变化，请重新确认。');
      const row=own.get(account,period),receipt={action,period,requestId,number,time};
      let profile;
      if(action==='submit'){
        if(!cute.open)fail('CLOSED','本轮已经截稿。');
        if(state.locked)fail('LOCKED','请先开门再参赛。');
        if(row)fail('EXISTS','本轮已经有参赛记录。');
        if(!cute.ready)fail('EMPTY','请摆放家居店或自己打造的家具，至少一件。');
        receipt.number=Number(enter.run(account,period,time,JSON.stringify(state.preview)).lastInsertRowid);
      }else{
        if(!row||row.number!==number)fail('GONE','没有找到你的参赛记录。');
        if(action==='withdraw'){
          if(!row.card)fail('GONE','作品已经撤下。');
          (cute.published?hide:remove).run(number,account);
        }else profile=claim(account,row,receipt,time);
      }
      record.run(account,key,fingerprint,JSON.stringify(receipt));
      return {...view(account,state,time,period),receipt,replayed:false,...(profile?{profile}:{})};
    });
  }
  return {getCuteHome,cuteHomeAction};
}
