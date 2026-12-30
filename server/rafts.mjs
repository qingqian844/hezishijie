import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {count,take,give} from './island-inventory.mjs';
import {islandItem} from './island-catalog.mjs';
import {createRaftDuel} from './raft-duel.mjs';

// game_503: two crew members alternate steering and throwing. The exercise,
// lane rules and effects are new; neither mode pays out currency.
const idle=15*60*1000,extras=['12098','12099','12100'];
const target=['id','revision'];
const actions=new Map([
  ['create',['solo']],['join',['code']],['leave',target],['buy',['quantity']],
  ['row',[...target,'step']],['toss',[...target,'lane','item']]
]);
function fail(code,message,status=409){throw new ApiError(status,'RAFT_'+code,message);}
function validate(body){
  const {action,requestId,step,lane,item,code,id,revision,quantity,solo}=body||{};
  const fields=actions.get(action);
  if(!fields||Array.isArray(body)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
     Object.keys(body).length!==fields.length+2||!fields.every(k=>Object.hasOwn(body,k))||
     fields.includes('id')&&(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id)||!Number.isSafeInteger(revision)||revision<1)||
     action==='create'&&typeof solo!=='boolean'||
     action==='join'&&(typeof code!=='string'||!/^[1-9]\d{5}$/.test(code))||
     action==='buy'&&(!Number.isInteger(quantity)||quantity<1||quantity>10)||
     action==='row'&&![-1,0,1].includes(step)||
     action==='toss'&&(!Number.isInteger(lane)||lane<0||lane>4||!['',...extras].includes(item)))
    fail('INPUT','请按木筏上的选项操作。',400);
  return JSON.stringify([action,...fields.map(k=>body[k])]);
}
const start=solo=>({solo,phase:solo?'row':'wait',turn:1,boat:2,enemy:3,hp:3,rival:4,
  danger:[2],wind:0,result:'',log:[]});
function toss(s,lane,item){
  if(Math.abs(lane-s.boat)>1)fail('RANGE','只能投向船头正对或相邻的水道。');
  const aim=lane+s.wind;
  const hit=Math.abs(aim-s.enemy)<=(item==='12100'?1:0)&&aim>=0&&aim<=4;
  const hurt=s.danger.includes(s.boat)&&item!=='12099';
  const damage=hit?(item==='12098'?2:1):0;
  s.hp-=Number(hurt);s.rival=Math.max(0,s.rival-damage);
  const name=item?islandItem(item).name:'小石子';
  s.log.unshift('第'+s.turn+'回 · '+name+(hit?' 命中 −'+damage:' 落空')+' · '+
    (hurt?'中弹 −1':item==='12099'?'冰盾护航':'闪过水花'));
  s.log.length=Math.min(s.log.length,3);
  if(!s.rival||!s.hp||s.turn===9){
    s.phase='over';
    s.result=s.hp&&s.rival===0?'赢了！赶跑了捣蛋的章鱼':!s.hp&&!s.rival?'平手！一起落水啦':s.hp?'潮水退了，章鱼溜走了':'木筏散架了，再接再厉！';
    return;
  }
  s.phase='row';s.turn++;
  s.enemy=(s.enemy+randomInt(1,5))%5;
  s.danger=[s.boat];
  if(s.turn>4)s.danger.push((s.boat+randomInt(1,5))%5);
  s.wind=s.turn%3===0?(s.enemy===0?-1:s.enemy===4?1:randomInt(2)?1:-1):0;
}
function next(s){
  if(s.phase!=='row'&&s.phase!=='toss')return null;
  return s.solo?0:(s.turn-1+(s.phase==='toss'?1:0))%2;
}
export function createRaftStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,blocked,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS raft_rooms(
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, server INTEGER NOT NULL,
      revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(json_valid(state)), expires INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS raft_active ON raft_rooms(server,expires);
    CREATE TABLE IF NOT EXISTS raft_members(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      room TEXT NOT NULL REFERENCES raft_rooms(id) ON DELETE CASCADE, seat INTEGER NOT NULL,
      UNIQUE(room,seat)) STRICT;
    CREATE TABLE IF NOT EXISTS raft_receipts(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, request_id TEXT NOT NULL,
      signature TEXT NOT NULL, changed INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(account,request_id)) STRICT;
    CREATE INDEX IF NOT EXISTS raft_dates ON raft_receipts(at) WHERE changed=0;`);
  const current=(account,ctx)=>{
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||p.scene!==actor.scene||p.server!==actor.server||p.visitOwner||p.visitTeamId||!['beach','3','matou'].includes(p.scene)||
       ctx.scene&&ctx.scene!==p.scene||ctx.server&&ctx.server!==p.server)
      fail('PLACE','请回到海滩、码头或巴拉布城西，等场景连接好再试。');
    return p;
  };
  const roomOf=account=>one('SELECT r.*,m.seat FROM raft_rooms r JOIN raft_members m ON m.room=r.id WHERE m.account=? AND r.expires>?',account,now());
  // Give the other client time to read a finished result even if its
  // partner returns to the dock before the next poll.
  function leave(account,r){
    if(JSON.parse(r.state).phase==='over'){
      run('DELETE FROM raft_members WHERE account=? AND room=?',account,r.id);
      if(one('SELECT 1 FROM raft_members WHERE room=?',r.id))return;
    }
    run('DELETE FROM raft_rooms WHERE id=?',r.id);
  }
  const cast=id=>db.prepare(`SELECT json_extract(u.profile,'$.name') AS name FROM raft_members m
    JOIN users u ON u.account=m.account WHERE m.room=? ORDER BY m.seat`).all(id).map(c=>c.name);
  function view(p,extra={}){
    const {account,server,scene,coins}=p,r=scene==='beach'?roomOf(account):null;
    const items=Object.fromEntries(extras.map(id=>[id,count(p.inventory.items,id)]));
    const rooms=!r&&scene==='beach'?db.prepare(`SELECT r.code,json_extract(u.profile,'$.name') AS name
      FROM raft_rooms r JOIN raft_members m ON m.room=r.id AND m.seat=0 JOIN users u ON u.account=m.account
      WHERE r.server=? AND r.expires>? AND json_extract(r.state,'$.phase')='wait'
      ORDER BY r.expires DESC,r.code LIMIT 50`).all(server,now()):[];
    let room=null;
    if(r&&r.server===server){
      const {id,code,revision,seat,expires}=r,state=JSON.parse(r.state);
      room={...state,id,code,revision,seat,expires,crew:state.crew||cast(id),active:next(state)};
    }
    return {account,server,scene,coins,rooms,room,items,price:islandItem('12100').price,...extra};
  }
  function freshCode(){
    for(let i=0;i<20;i++){
      const code=String(randomInt(100000,1000000));
      if(!one('SELECT 1 FROM raft_rooms WHERE code=?',code))return code;
    }
    fail('BUSY','海滩太热闹啦，等一会儿再来吧。');
  }
  const duel=createRaftDuel({db,transaction,now,persist,requireProfile,getLiveActor,blocked,isDeploymentDraining,legacy:roomOf});
  function play(p,b,time){
    const {account,server}=p,bag=p.inventory.items;
    if(b.action==='buy'){
      const cost=b.quantity*islandItem('12100').price;
      if(p.coins<cost)fail('WALLET','盒币不足，路易88不赊账哦！');
      give(bag,'12100',b.quantity);p.coins-=cost;return true;
    }
    if(p.scene!=='beach')fail('SEA','请到海滩的木筏上玩。');
    const mine=roomOf(account),expires=time+idle;
    if(b.action==='create'||b.action==='join'){
      if(duel.busy(account))fail('MEMBER','请先回到四人木筏离席。');
      if(mine)fail('MEMBER','你已经在一条木筏上了。');
      if(b.action==='create'){
        const id=randomUUID();
        run('INSERT INTO raft_rooms VALUES(?,?,?,1,?,?)',id,freshCode(),server,JSON.stringify(start(b.solo)),expires);
        run('INSERT INTO raft_members VALUES(?,?,0)',account,id);
      }else{
        const r=one('SELECT * FROM raft_rooms WHERE code=? AND server=? AND expires>?',b.code,server,time);
        if(!r||JSON.parse(r.state).phase!=='wait'||cast(r.id).length!==1)
          fail('FULL','同服没有这条空筏，看看别的房间吧。');
        run('INSERT INTO raft_members VALUES(?,?,1)',account,r.id);
        run('UPDATE raft_rooms SET revision=revision+1,state=?,expires=? WHERE id=?',
          JSON.stringify({...start(false),phase:'row'}),expires,r.id);
      }
      return false;
    }
    if(!mine||mine.server!==server||mine.id!==b.id||mine.revision!==b.revision)
      fail('STALE','木筏状态已改变，等海面更新后再操作。');
    if(b.action==='leave'){
      leave(account,mine);return false;
    }
    const s=JSON.parse(mine.state);
    if(s.phase!==b.action||next(s)!==mine.seat)fail('TURN','还没轮到你哟！');
    if(b.action==='row'){
      s.boat+=b.step;
      if(s.boat<0||s.boat>4)fail('EDGE','再划就搁浅啦！');
      s.phase='toss';
    }else{
      toss(s,b.lane,b.item);
      if(s.phase==='over')s.crew=cast(mine.id);
      if(b.item&&!s.solo)take(bag,b.item);
    }
    run('UPDATE raft_rooms SET state=?,revision=revision+1,expires=? WHERE id=?',JSON.stringify(s),expires,mine.id);
    return !!b.item&&!s.solo;
  }
  function raftAction(account,body,ctx){
    const signature=validate(body);
    return transaction(()=>{
      const p=current(account,ctx),time=now(),requestId=body.requestId;
      const old=one('SELECT signature,changed FROM raft_receipts WHERE account=? AND request_id=?',account,requestId);
      if(old&&old.signature!==signature)fail('REUSE','请重新确认这次操作。');
      let changed=old?.changed;
      if(!old){
        run('DELETE FROM raft_rooms WHERE expires<=?',time);
        run('DELETE FROM raft_receipts WHERE at<? AND changed=0',time-86400000);
        changed=play(p,body,time);
        if(changed)persist(p);
        run('INSERT INTO raft_receipts VALUES(?,?,?,?,?)',account,requestId,signature,Number(changed),time);
      }
      return view(p,{replayed:!!old,...changed?{profile:p}:{}});
    });
  }
  function depart(p,saved){
    if(saved?.scene!=='beach'||p.scene===saved.scene&&p.server===saved.server)return;
    duel.depart(p.account);
    const r=roomOf(p.account);if(r)leave(p.account,r);
  }
  return {getRafts:(a,ctx)=>view(current(a,ctx)),raftAction,depart,getRaftDuel:duel.get,raftDuelAction:duel.act};
}
