import {createHash,randomBytes} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {beastPage,fightBeast} from './dream-war-beast.mjs';
import {createDreamFronts,fields as mapKeys} from './dream-war-fronts.mjs';

// 2011 年报道可核的是密道集结、自选红蓝、出征和插旗。两人暗选、三局先得两分、
// 限时与平局原地重练都是本机约定。队帽与道场战绩不参与判定。
const lobby='midao',sides=['red','blue'],waitMs=600000,turnMs=120000;
const beats={strike:'charge',guard:'strike',charge:'guard'};
const forms={create:['side'],join:['side'],side:['side'],ready:[],move:['move','round'],cancel:[],leave:[],offer:['field'],accept:['field'],decline:['field'],beastStart:[],beastMove:['move','round']};
const id=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const fail=(code,message,status=409)=>{throw new ApiError(status,'DREAM_WAR_'+code,message);};
const saved=result=>{if(result.changes!==1)fail('WRITE','这一步未能记入战报，请再查看。');};
const seat=(r,a)=>r.players.find(player=>player.account===a);
const tally=r=>({red:r.flags.filter(f=>f.side==='red').length,blue:r.flags.filter(f=>f.side==='blue').length});
const flag=r=>r.flags.find(f=>f.scene===r.scene);
function validate(body){
  const {action,roomId,requestId,confirmed,side,move,round,ticket}=body||{};
  const fields=typeof action==='string'&&Object.hasOwn(forms,action)?forms[action]:null;
  if(!body||Array.isArray(body)||typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
    fail('FIELDS','请用本次操作生成的编号。',400);
  if(action==='check'&&Object.keys(body).length===2)return;
  if(!fields||Object.keys(body).length!==5+fields.length||!fields.every(k=>Object.hasOwn(body,k))||
    confirmed!==true||!id(ticket)||(action==='create'?roomId!==null:!id(roomId))||
    fields.includes('field')&&!mapKeys.includes(body.field)||
    fields.includes('side')&&!sides.includes(side)||
    action==='beastMove'&&(!Number.isInteger(round)||round<1||round>10||!['attack','defend','focus'].includes(move))||
    action==='move'&&(!Number.isInteger(round)||round<1||round>3||typeof move!=='string'||!Object.hasOwn(beats,move)))
    fail('FIELDS','请按本场的步骤操作，比分和归属由战报核算。',400);
}
function player(p,side,session){
  return {account:p.account,name:p.name,side,session,ready:null,choice:null};
}
function desert(host,side,session,time){
  return {roomId:randomBytes(16).toString('hex'),server:host.server,host:host.account,status:'waiting',
    scene:'6',kind:'first',createdAt:time,expiresAt:time+waitMs,serial:0,players:[player(host,side,session)],
    flags:[{scene:'6',side:null,version:0}],history:[],reason:null,battle:null,winner:null};
}
function reset(r,reason=null){
  r.status='travel';r.reason=reason;r.offer=null;r.expiresAt=null;r.battle=null;r.serial++;
  for(const p of r.players){p.choice=null;p.ready=null;}
}
function scoreRound(r,time,fronts){
  const {battle:b}=r;
  const [red,blue]=sides.map(side=>r.players.find(p=>p.side===side).choice);
  if(!red||!blue)return;
  const winner=red===blue?null:beats[red]===blue?'red':'blue';
  b.rounds.push({round:b.round,red,blue,winner});
  if(winner)b.score[winner]++;
  for(const p of r.players)p.choice=null;
  if(b.round<3&&Math.max(b.score.red,b.score.blue)<2){
    b.round++;r.expiresAt=time+turnMs;r.serial++;return;
  }
  const result=b.score.red===b.score.blue?null:b.score.red>b.score.blue?'red':'blue';
  const f=flag(r),report={scene:r.scene,kind:r.kind,rounds:b.rounds,score:b.score,winner:result,before:f.side,after:f.side,at:time};
  if(result&&r.kind!=='decider'){f.side=result;f.version++;report.after=result;}
  r.history.push(report);
  reset(r);
  fronts.settled(r,report);
}

export function createDreamWar({db,transaction,now,activeTrial,getLiveActor,requireProfile,blocked,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS dream_war_rooms(
    id TEXT PRIMARY KEY NOT NULL,station INTEGER NOT NULL,status TEXT NOT NULL,due INTEGER,
    state TEXT NOT NULL CHECK(json_valid(state))) STRICT;
    CREATE INDEX IF NOT EXISTS dream_war_lobby ON dream_war_rooms(station,status,due);
    CREATE TABLE IF NOT EXISTS dream_war_seats(
    room TEXT NOT NULL REFERENCES dream_war_rooms(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    left_at INTEGER,PRIMARY KEY(room,account)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS dream_war_active ON dream_war_seats(account) WHERE left_at IS NULL;
    CREATE TABLE IF NOT EXISTS dream_war_orders(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    command TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)) STRICT`);
  const sql=q=>db.prepare(q);
  const rooms=sql('SELECT * FROM dream_war_rooms WHERE id=?');
  const seated='SELECT r.* FROM dream_war_seats s JOIN dream_war_rooms r ON r.id=s.room WHERE s.account=? AND ';
  const active=sql(seated+'s.left_at IS NULL');
  const prior=sql(seated+'s.left_at IS NOT NULL ORDER BY s.left_at DESC,s.rowid DESC LIMIT 1');
  const available=sql("SELECT * FROM dream_war_rooms WHERE station=? AND status='waiting' AND due>? ORDER BY due DESC");
  const create=sql('INSERT INTO dream_war_rooms(id,station,status,due,state) VALUES(?,?,?,?,?)');
  const add=sql('INSERT INTO dream_war_seats(room,account) VALUES(?,?)');
  const write=sql('UPDATE dream_war_rooms SET status=?,due=?,state=? WHERE id=?');
  const finish=sql('UPDATE dream_war_seats SET left_at=? WHERE room=? AND account=? AND left_at IS NULL');
  const lookup=sql('SELECT command,receipt FROM dream_war_orders WHERE account=? AND request_id=?');
  const record=sql('INSERT INTO dream_war_orders(account,request_id,command,receipt) VALUES(?,?,?,?)');
  const fronts=createDreamFronts({db,activeTrial,access,reset,tally,saved,fail});
  function decode(row){
    if(!row)return null;
    const r=JSON.parse(row.state);
    if(r.roomId!==row.id||r.status!==row.status||r.server!==row.station||r.expiresAt!==row.due||
      !flag(r)||r.players.length<1||r.players.length>2||new Set(r.players.map(p=>p.side)).size!==r.players.length||
      new Set(r.players.map(p=>p.account)).size!==r.players.length||r.players.some(p=>!sides.includes(p.side)))
      fail('STATE','当前战报缺页，请稍后核对。');
    return fronts.expand(r);
  }
  function save(r){saved(write.run(r.status,r.expiresAt,JSON.stringify(r),r.roomId));}
  function close(r,time,reason){
    reset(r,reason);r.status='closed';
    for(const p of r.players)saved(finish.run(time,r.roomId,p.account));
  }
  function access(account,sessionId,scene,server){
    const live=getLiveActor(account,{sessionId,war:true});
    if(!live||live.scene!==scene||live.server!==server||live.owner||live.teamId||
      live.account!=null&&live.account!==account||sessionId&&live.sessionId!=null&&live.sessionId!==sessionId)return null;
    const p=requireProfile(account);
    return p.server===server&&p.scene===scene&&!p.visitOwner&&!p.visitTeamId?live:null;
  }
  function here(p,r){
    const scene=r.status==='waiting'?lobby:r.scene;
    return r.status!=='closed'&&!!(access(p.account,p.session,scene,r.server)||access(p.account,undefined,scene,r.server));
  }
  function uninterrupted(p,r){
    if(!p.ready)return true;
    const live=access(p.account,p.session,r.scene,r.server);
    return !!live&&p.ready.visit===(live.warVisit??p.session);
  }
  const barred=r=>r.players.length===2&&blocked?.(r.players[0].account,r.players[1].account);
  function sweep(account,time){
    const r=decode(active.get(account));
    if(!r)return;
    if(r.status==='waiting'&&time>=r.expiresAt)close(r,time,'timeout');
    else if(r.status==='won')return;
    else if(barred(r))close(r,time,'leave');
    else if(r.status==='proposal'){
      if(!fronts.expire(r,time))return;
    }
    else if(r.expiresAt!==null&&time>=r.expiresAt)reset(r,'timeout');
    else if(!r.players.every(p=>uninterrupted(p,r)))reset(r,'offline');
    else return;
    save(r);
  }
  function waiting(p,time){
    if(p.scene!==lobby||p.visitOwner||p.visitTeamId)return [];
    const list=[];
    for(const row of available.iterate(p.server,time)){
      const r=decode(row),host=r.players[0];
      if(r.host===p.account||blocked?.(r.host,p.account)||!here(host,r))continue;
      list.push({roomId:r.roomId,server:r.server,host:r.host,name:host.name,side:host.side,expiresAt:r.expiresAt});
      if(list.length===50)break;
    }
    return list;
  }
  function view(r,account,archived=false){
    if(!r)return null;
    const {roomId,server,host,status,kind,scene,serial,createdAt,expiresAt,flags,history,winner,reason}=r;
    const own=seat(r,account);
    if(!own)fail('STATE','未找到本人在这场比赛里的记录。');
    return {roomId,server,host,status,kind,scene,serial,createdAt,expiresAt,flags,history,winner,reason,
      side:own.side,score:tally(r),...fronts.details(r,own,archived),...beastPage(r,own),
      players:r.players.map(p=>({account:p.account,name:p.name,side:p.side,here:!archived&&r.status!=='won'&&here(p,r),ready:!!p.ready,sent:!!p.choice})),
      battle:r.battle?{...r.battle,mine:own.choice}:null};
  }
  function ticket(p,ctx,r){
    return createHash('sha256').update(JSON.stringify(['dream-war',p.account,ctx?.sessionId,p.server,p.scene,
      r?.roomId??prior.get(p.account)?.id??null,r?.serial??null])).digest('hex').slice(0,32);
  }
  function packet(account,ctx,time){
    const p=requireProfile(account),r=decode(active.get(account));
    return {war:{account,server:p.server,scene:p.scene,edition:767,...fronts.personal(p,time),ticket:ticket(p,ctx,r),
      waiting:r?[]:waiting(p,time),room:view(r,account),last:view(decode(prior.get(account)),account,true)},serverTime:time};
  }
  function move(r,own,body,time){
    if(r.status!=='battle'||r.battle.round!==body.round||own.choice)fail('ROUND','请等待对手出招，或重读最新回合。');
    if(!r.players.every(p=>p.ready&&uninterrupted(p,r)))fail('AWAY','有一方离场，请重新准备。');
    own.choice=body.move;
    scoreRound(r,time,fronts);
  }
  function ready(r,own,session,live,time){
    if(r.status!=='travel'||own.ready)fail('READY','本场已经准备过了。');
    fronts.checkBoth(r,time);
    own.session=session;own.ready={visit:live.warVisit??session};
    r.expiresAt=time+turnMs;r.reason=null;
    if(!r.players.every(p=>p.ready))return;
    if(!r.players.every(p=>uninterrupted(p,r)))fail('AWAY','请两位回到同一站台和场景再准备。');
    r.status='battle';r.serial++;r.quotaDay=fronts.day(time);
    r.battle={round:1,score:{red:0,blue:0},rounds:[]};
  }
  function apply(p,ctx,body,time){
    const {account,scene,server}=p,{action,roomId,side}=body;
    const session=ctx?.sessionId,live=session&&access(account,session,scene,server);
    if(!live)fail('ROOM','请回到本人所在的公共场景再试。');
    let r=decode(active.get(account));
    if(body.ticket!==ticket(p,ctx,r))fail('STALE','战报或站台已变化，请重读本场。');
    if(action==='create'||action==='join'){
      if(r)fail('BUSY','已经在一场争夺中，请先查看本场。');
      if(scene!==lobby)fail('LOBBY','请在密道选择红蓝卫队。');
      if(action==='create'){
        r=desert(p,side,session,time);
        saved(create.run(r.roomId,r.server,r.status,r.expiresAt,JSON.stringify(r)));
      }else{
        r=decode(rooms.get(roomId));
        if(!r||r.status!=='waiting'||r.host===account||r.server!==server||time>=r.expiresAt||
          blocked?.(r.host,account)||!here(r.players[0],r))fail('GONE','这场相约已不可加入，请重新选择。');
        if(r.players[0].side===side)fail('SIDE','要和对方分在不同队，才能一起出征。');
        r.players.push(player(p,side,session));
        reset(r);save(r);
      }
      saved(add.run(r.roomId,account));
      return r;
    }
    if(!r||r.roomId!==roomId)fail('MATCH','请先从本人的场次打开战报。');
    const own=seat(r,account);
    if(action==='leave'){
      if(r.status==='won')saved(finish.run(time,r.roomId,account));
      else close(r,time,'leave');
    }
    else{
      if(server!==r.server)fail('STATION','请回到本场原站台。');
      if(action==='beastStart'||action==='beastMove'){
        fightBeast(r,p,body,time,fail);
      }else if(action==='offer'||action==='accept'||action==='decline'){
        fronts.negotiate(r,p,body,session,live,time);
      }else if(action==='side'){
        if(scene!==lobby||r.status!=='waiting'||r.host!==account||own.side===side)
          fail('SIDE','仅在等对手时能回密道换队。');
        own.side=side;own.session=session;r.serial++;
      }else if(action==='cancel'){
        if(r.players.some(v=>v.ready))reset(r,'cancel');
        else if(r.status==='travel'&&r.kind==='counter')fronts.withdraw(r,'cancel');
        else fail('IDLE','还没有待取消的对局。');
      }else{
        if(scene!==r.scene)fail('PLACE','请先到达当前争夺的地点。');
        if(action==='ready')ready(r,own,session,live,time);
        else if(action==='move'&&own.session===session)move(r,own,body,time);
        else fail('ROUND','请使用准备时的身份出招。');
      }
    }
    save(r);return r;
  }
  function getDreamWar(account,ctx){
    return transaction(()=>{const time=now();sweep(account,time);return packet(account,ctx,time);});
  }
  function dreamWarAction(account,body,ctx){
    validate(body);
    const {action,requestId}=body,time=now();
    // 超时、断线等上一次的收尾独立完成。即使下一笔为过期票也不再恢复暗选。
    transaction(()=>sweep(account,time));
    return transaction(()=>{
      const old=lookup.get(account,requestId);
      const command=action==='check'?null:JSON.stringify([action,body.roomId,body.ticket,...forms[action].map(k=>body[k])]);
      if(old){
        if(command!==null&&command!==old.command)fail('CONFLICT','这一编号已经用于别的操作。');
        return {...packet(account,ctx,time),receipt:JSON.parse(old.receipt),replayed:true};
      }
      if(action==='check')fail('MISSING','还没有这次操作的回单。',404);
      if(isDeploymentDraining?.())fail('PAUSE','更新期间请稍后再战。',503);
      const p=requireProfile(account),r=apply(p,ctx,body,time);
      const receipt={account,server:p.server,scene:p.scene,roomId:r.roomId,side:seat(r,account).side,action,
        requestId,at:time,serial:r.serial,field:body.field??null,round:body.round??null,move:body.move??null};
      if(action==='beastStart'||action==='beastMove'){
        receipt.attempt=r.beast.attempt;receipt.outcome=r.beast.status;
      }
      saved(record.run(account,requestId,command,JSON.stringify(receipt)));
      return {...packet(account,ctx,time),receipt,replayed:false};
    });
  }
  return {getDreamWar,dreamWarAction};
}
